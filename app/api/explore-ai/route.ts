import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { chatCompletion } from '../../../lib/ai';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';
import {
  overpassTagsFor,
  haversineM,
  CATEGORY_BY_ID,
  type Place,
  type PlaceCategoryId,
} from '../../../lib/places';
import {
  parseExploreIntent,
  parseLeadingPrice,
  geocodeLandmark,
  type ExploreIntent,
} from '../../../lib/explore-ai';

/**
 * POST /api/explore-ai — AI Neighbourhood Assistant + smart location search.
 *
 * Body: { projectId?, lat?, lng?, question, radiusKm?, compareProjectIds?[] }
 * Returns: { answer, intent, places?, projects?, compared?, landmark?,
 *   sources[], fetchedAt }
 *
 * Grounding rules (do not weaken):
 * - Places come ONLY from OpenStreetMap/Overpass (live query below).
 * - Projects come ONLY from Supabase c21_portal_listings (read-only select).
 * - Drive times come ONLY from OSRM. Straight-line distance is never
 *   presented as a drive time.
 * - Landmarks are resolved at runtime via Nominatim, never hardcoded coords.
 * - When the data is unavailable the answer says so explicitly:
 *   "I don't have verified data for that yet."
 * - Every factual answer carries `sources` + verification dates
 *   (geocode_verified_at / fetchedAt).
 */

export const dynamic = 'force-dynamic';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
);

const NO_DATA = "I don't have verified data for that yet.";

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

interface ProjectRow {
  id: string;
  title: string;
  city: string | null;
  price_text: string | null;
  latitude: number | null;
  longitude: number | null;
  geocode_verified_at: string | null;
  selling_status: string | null;
  beds_text: string | null;
}

const PROJECT_SELECT =
  'id,title,city,price_text,latitude,longitude,geocode_verified_at,selling_status,beds_text';

async function fetchGeocodedProjects(): Promise<ProjectRow[]> {
  const { data, error } = await supabase
    .from('c21_portal_listings')
    .select(PROJECT_SELECT)
    .not('latitude', 'is', null)
    .not('longitude', 'is', null)
    .limit(500);
  if (error || !data) return [];
  return data as ProjectRow[];
}

async function fetchProjectById(id: string): Promise<ProjectRow | null> {
  const clean = id.replace(/^c21-/, '');
  const { data } = await supabase
    .from('c21_portal_listings')
    .select(PROJECT_SELECT)
    .eq('id', clean)
    .maybeSingle();
  return (data as ProjectRow | null) ?? null;
}

/** Server-side Overpass query (same tag map + bbox logic as /api/places).
 * Returns { places, failed }: `failed` is true ONLY when every Overpass
 * endpoint failed — callers must report that as a lookup failure, never
 * as "none found". Includes the same 1 req/sec throttle + retry/mirror
 * behaviour as /api/places so bursts (e.g. compare ×4 projects) do not
 * get throttled into false empty results. */
let lastOverpassCall = 0;

async function queryOverpass(
  lat: number,
  lng: number,
  radiusKm: number,
  categories: PlaceCategoryId[],
): Promise<{ places: Place[]; failed: boolean }> {
  const tags = [...new Set(categories.flatMap((c) => overpassTagsFor(c)))];
  if (!tags.length) return { places: [], failed: false };
  const dLat = radiusKm / 111;
  const dLng = radiusKm / (111 * Math.cos((lat * Math.PI) / 180));
  const bbox = `${lat - dLat},${lng - dLng},${lat + dLat},${lng + dLng}`;
  const clauses = tags.flatMap((tag) => {
    const [k, v] = tag.split('=');
    return [`node["${k}"="${v}"](${bbox});`, `way["${k}"="${v}"](${bbox});`];
  });
  const query = `[out:json][timeout:20];(${clauses.join('')});out center 120;`;

  const tagToCategory = new Map<string, PlaceCategoryId>();
  for (const cat of categories) {
    for (const t of overpassTagsFor(cat)) tagToCategory.set(t, cat);
  }

  // 1 req/sec throttle against Overpass (shared with /api/places policy).
  const now = Date.now();
  const waitMs = 1000 - (now - lastOverpassCall);
  if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
  lastOverpassCall = Date.now();

  const queryOnce = async (url: string): Promise<{ elements?: Array<Record<string, unknown>> }> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'FindleGlobal/1.0 (OpenStreetMap place lookup)',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as { elements?: Array<Record<string, unknown>> };
    } finally {
      clearTimeout(timeout);
    }
  };

  let data: { elements?: Array<Record<string, unknown>> } | null = null;
  const attempts: Array<{ url: string; delayMs: number }> = [
    { url: OVERPASS_ENDPOINTS[0], delayMs: 0 },
    { url: OVERPASS_ENDPOINTS[0], delayMs: 2000 },
    { url: OVERPASS_ENDPOINTS[1], delayMs: 0 },
  ];
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) await new Promise((r) => setTimeout(r, attempt.delayMs));
    try {
      data = await queryOnce(attempt.url);
      break;
    } catch {
      lastOverpassCall = Date.now();
      continue;
    }
  }
  if (!data) return { places: [], failed: true };

  const places: Place[] = [];
  for (const el of data.elements ?? []) {
    const tagsObj = (el.tags ?? {}) as Record<string, string>;
    const name = (tagsObj.name || '').trim();
    if (!name) continue;
    const pLat = typeof el.lat === 'number' ? el.lat : (el.center as { lat?: number } | undefined)?.lat;
    const pLng = typeof el.lon === 'number' ? el.lon : (el.center as { lon?: number } | undefined)?.lon;
    if (typeof pLat !== 'number' || typeof pLng !== 'number') continue;
    let category: PlaceCategoryId | null = null;
    for (const [k, v] of Object.entries(tagsObj)) {
      const hit = tagToCategory.get(`${k}=${v}`);
      if (hit) { category = hit; break; }
    }
    if (!category) continue;
    const distanceM = haversineM(lat, lng, pLat, pLng);
    if (distanceM > radiusKm * 1000) continue;
    const street = [tagsObj['addr:housenumber'], tagsObj['addr:street']].filter(Boolean).join(' ');
    const address = [street || null, tagsObj['addr:city'] || null].filter(Boolean).join(', ') || null;
    places.push({
      id: `osm-${String(el.type)}-${String(el.id)}`,
      name, category, latitude: pLat, longitude: pLng,
      distanceM: Math.round(distanceM), address, rating: null,
      source: 'OpenStreetMap/Overpass',
    });
  }
  places.sort((a, b) => a.distanceM - b.distanceM);
  return { places: places.slice(0, 60), failed: false };
}

/** OSRM driving duration (seconds) between two points, or null. */
async function osrmDriveSeconds(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
): Promise<number | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/car/${from.lng},${from.lat};${to.lng},${to.lat}?overview=false`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      const data = (await res.json()) as { code?: string; routes?: Array<{ duration?: number }> };
      const d = data.routes?.[0]?.duration;
      return typeof d === 'number' ? Math.round(d) : null;
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    return null;
  }
}

const VALID_CATEGORIES = new Set<string>(Object.keys(CATEGORY_BY_ID));

/** Intent parse via lib/ai (Groq 120b first, Gemini Flash-Lite
    fallback, Nov 29, 2026); falls back to regex parsing. */
async function parseIntent(question: string, radiusFallback: number): Promise<ExploreIntent> {
  const fallback = parseExploreIntent(question, radiusFallback);
  const key = process.env.GROQ_API_KEY;
  if (!key) return fallback;
  try {
    const res = await chatCompletion(
      [
        {
          role: 'system',
          content: `Extract a neighbourhood-search intent. Return ONLY JSON:
{"category": string|null (one of schools, daycare, grocery, malls, restaurants, parks, hospitals, transit, go-rail, highway, gyms, banks, libraries), "radiusKm": number|null, "maxPrice": number|null, "city": string|null, "destination": string|null (named landmark/place, e.g. "Square One"), "propertyType": string|null (condo|town|detached), "driveMinutes": number|null}
"closest GO station" → category "go-rail". "grocery within 5km" → category "grocery", radiusKm 5. "condos under $700k" → propertyType "condo", maxPrice 700000. "within 15-min drive" → driveMinutes 15. Do not invent values that are not in the question.`,
        },
        { role: 'user', content: question },
      ],
      { response_format: { type: 'json_object' }, max_tokens: 250 },
    );
    const p = JSON.parse(res.content || '{}');
    const merged: ExploreIntent = { ...fallback };
    if (typeof p.category === 'string' && VALID_CATEGORIES.has(p.category)) {
      merged.category = p.category as PlaceCategoryId;
    }
    if (typeof p.radiusKm === 'number' && p.radiusKm >= 1 && p.radiusKm <= 20) merged.radiusKm = p.radiusKm;
    if (typeof p.maxPrice === 'number' && p.maxPrice > 0) merged.maxPrice = p.maxPrice;
    if (typeof p.city === 'string' && p.city.trim()) merged.city = p.city.trim();
    if (typeof p.destination === 'string' && p.destination.trim()) {
      merged.destination = p.destination.trim();
      // Keep the regex landmark resolution unless Groq named a known one.
      if (!merged.landmarkQuery) {
        merged.landmarkQuery = merged.city
          ? `${p.destination.trim()}, ${merged.city}, Ontario`
          : `${p.destination.trim()}, Ontario`;
      }
    }
    if (p.propertyType === 'condo' || p.propertyType === 'town' || p.propertyType === 'detached') {
      merged.propertyType = p.propertyType;
    }
    if (typeof p.driveMinutes === 'number' && p.driveMinutes >= 1 && p.driveMinutes <= 120) {
      merged.driveMinutes = p.driveMinutes;
    }
    return merged;
  } catch {
    return fallback;
  }
}

function typeConflicts(row: ProjectRow, want: string): boolean {
  const hay = `${row.title || ''} ${row.beds_text || ''}`.toLowerCase();
  const keys: Record<string, string[]> = {
    condo: ['condo', 'apartment', 'suite'],
    town: ['town', 'townhouse', 'townhome'],
    detached: ['detached', 'single', 'singles'],
  };
  const wantKeys = keys[want] || [];
  if (wantKeys.some((k) => hay.includes(k))) return false;
  for (const [type, ks] of Object.entries(keys)) {
    if (type === want) continue;
    if (ks.some((k) => hay.includes(k))) return true;
  }
  return false;
}

export async function POST(req: Request) {
  // P1-6: 30 AI requests/min per IP (Groq + Overpass/OSRM cost brake).
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: "api/explore-ai" });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const fetchedAt = new Date().toISOString();
  let body: {
    projectId?: string;
    lat?: number;
    lng?: number;
    question?: string;
    radiusKm?: number;
    compareProjectIds?: string[];
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const question = (body.question || '').trim();
  if (!question) {
    return NextResponse.json({ error: 'question is required.' }, { status: 400 });
  }
  const radiusFallback = Math.min(20, Math.max(1, Number(body.radiusKm) || 5));

  // Resolve the anchor point: explicit coords win, else the project row.
  let lat = typeof body.lat === 'number' ? body.lat : null;
  let lng = typeof body.lng === 'number' ? body.lng : null;
  let anchorProject: ProjectRow | null = null;
  if ((lat === null || lng === null) && body.projectId) {
    anchorProject = await fetchProjectById(body.projectId);
    if (anchorProject?.latitude != null && anchorProject?.longitude != null) {
      lat = anchorProject.latitude;
      lng = anchorProject.longitude;
    }
  }
  const hasAnchor = typeof lat === 'number' && typeof lng === 'number';

  const intent = await parseIntent(question, radiusFallback);
  const isCompare =
    /compare/i.test(question) || (body.compareProjectIds?.length ?? 0) >= 2;

  const sources: string[] = ['Findle · builder listings'];
  const answerParts: string[] = [];

  // ---------------------------------------------------------- compare -----
  if (isCompare) {
    const ids = (body.compareProjectIds ?? []).slice(0, 4);
    const rows: ProjectRow[] = [];
    for (const id of ids) {
      const row = await fetchProjectById(id);
      if (row) rows.push(row);
    }
    // "compare X and Y" without ids: match named titles in the question.
    if (rows.length < 2) {
      const all = await fetchGeocodedProjects();
      const lower = question.toLowerCase();
      for (const r of all) {
        const title = (r.title || '').toLowerCase();
        const words = title.split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
        if (words.some((w) => lower.includes(w)) && !rows.some((x) => x.id === r.id)) {
          rows.push(r);
        }
        if (rows.length >= 4) break;
      }
    }
    if (rows.length < 2) {
      return NextResponse.json({
        answer: `${NO_DATA} I need two or more geocoded projects to compare — pick them from the compare panel, or name two projects with verified locations.`,
        intent, sources, fetchedAt,
      });
    }
    const compared = [];
    let compareLookupFailed = false;
    for (const row of rows) {
      let nearest: Record<string, { name: string; distanceM: number } | null> = {};
      if (row.latitude != null && row.longitude != null) {
        const { places, failed } = await queryOverpass(row.latitude, row.longitude, 5, ['schools', 'grocery', 'go-rail']);
        if (failed) compareLookupFailed = true;
        for (const cat of ['schools', 'grocery', 'go-rail'] as const) {
          const hit = places.filter((p) => p.category === cat).sort((a, b) => a.distanceM - b.distanceM)[0];
          nearest[cat] = hit ? { name: hit.name, distanceM: hit.distanceM } : null;
        }
      }
      compared.push({
        id: row.id, title: row.title, city: row.city, price_text: row.price_text,
        latitude: row.latitude, longitude: row.longitude,
        selling_status: row.selling_status,
        geocode_verified_at: row.geocode_verified_at,
        nearest,
      });
    }
    sources.push('OpenStreetMap/Overpass');
    const lines = compared.map(
      (c) =>
        `${c.title} (${c.city ?? 'Ontario'}) — ${c.price_text ?? 'price on request'}; ` +
        `nearest school ${c.nearest.schools ? `${c.nearest.schools.name} (${(c.nearest.schools.distanceM / 1000).toFixed(1)} km)` : 'none found within 5 km'}; ` +
        `nearest grocery ${c.nearest.grocery ? `${c.nearest.grocery.name} (${(c.nearest.grocery.distanceM / 1000).toFixed(1)} km)` : 'none found within 5 km'}; ` +
        `nearest GO/rail ${c.nearest['go-rail'] ? `${c.nearest['go-rail'].name} (${(c.nearest['go-rail'].distanceM / 1000).toFixed(1)} km)` : 'none found within 5 km'}.`,
    );
    return NextResponse.json({
      answer: `Comparing ${compared.length} projects — distances are straight-line from OpenStreetMap data:\n${lines.join('\n')}` +
        (compareLookupFailed
          ? '\nNote: the OpenStreetMap lookup failed for at least one project — a "none found" above may mean the lookup failed, not that nothing exists. Please try again shortly.'
          : ''),
      intent, compared, sources, fetchedAt,
    });
  }

  // ------------------------------------------------- landmark / near X ----
  if (intent.landmarkQuery) {
    const landmark = await geocodeLandmark(intent.landmarkQuery);
    if (!landmark) {
      return NextResponse.json({
        answer: `${NO_DATA} I couldn't verify the location of "${intent.destination ?? intent.landmarkQuery}" in Ontario.`,
        intent, sources, fetchedAt,
      });
    }
    sources.push('Nominatim (OpenStreetMap)');
    const projects = await fetchGeocodedProjects();
    let matches = projects
      .filter((p) => p.latitude != null && p.longitude != null)
      .map((p) => ({
        ...p,
        distanceToLandmarkM: Math.round(haversineM(landmark.lat, landmark.lng, p.latitude!, p.longitude!)),
      }))
      .filter((p) => p.distanceToLandmarkM <= intent.radiusKm * 1000);
    if (intent.city) matches = matches.filter((p) => (p.city || '').toLowerCase().includes(intent.city!.toLowerCase()));
    if (intent.propertyType) matches = matches.filter((p) => !typeConflicts(p, intent.propertyType!));
    if (intent.maxPrice) {
      matches = matches.filter((p) => {
        const price = parseLeadingPrice(p.price_text);
        return price === null ? true : price <= intent.maxPrice!;
      });
    }
    matches.sort((a, b) => a.distanceToLandmarkM - b.distanceToLandmarkM);
    const top = matches.slice(0, 10);
    if (!top.length) {
      return NextResponse.json({
        answer: `${NO_DATA} No geocoded Findle projects found within ${intent.radiusKm} km of ${landmark.displayName}.`,
        intent,
        landmark: { ...landmark, label: intent.destination },
        sources, fetchedAt,
      });
    }
    const lines = top.map(
      (p) => `${p.title} (${p.city ?? 'Ontario'}) — ${p.price_text ?? 'price on request'} — ${(p.distanceToLandmarkM / 1000).toFixed(1)} km from ${intent.destination}.`,
    );
    return NextResponse.json({
      answer: `${top.length} project${top.length > 1 ? 's' : ''} within ${intent.radiusKm} km of ${landmark.displayName}:\n${lines.join('\n')}`,
      intent,
      landmark: { ...landmark, label: intent.destination },
      projects: top,
      sources, fetchedAt,
    });
  }

  // ------------------------------------------- drive-time to GO station ---
  if (intent.driveMinutes && intent.category === 'go-rail') {
    if (!hasAnchor) {
      return NextResponse.json({
        answer: `${NO_DATA} I need this project's verified location to check drive times to a GO station.`,
        intent, sources, fetchedAt,
      });
    }
    const { places: stations, failed: stationsFailed } = await queryOverpass(lat!, lng!, 20, ['go-rail']);
    if (stationsFailed) {
      return NextResponse.json({
        answer: `${NO_DATA} The OpenStreetMap lookup failed just now — please try again shortly. No station data was returned, so I can't confirm drive times.`,
        intent, sources: [...sources, 'OpenStreetMap/Overpass'], fetchedAt,
      });
    }
    if (!stations.length) {
      return NextResponse.json({
        answer: `${NO_DATA} No rail stations found within 20 km in OpenStreetMap data.`,
        intent, sources: [...sources, 'OpenStreetMap/Overpass'], fetchedAt,
      });
    }
    sources.push('OpenStreetMap/Overpass', 'OSRM');
    const budgetS = intent.driveMinutes * 60;
    const within: Array<{ name: string; distanceM: number; driveS: number }> = [];
    for (const st of stations.slice(0, 5)) {
      const driveS = await osrmDriveSeconds({ lat: lat!, lng: lng! }, { lat: st.latitude, lng: st.longitude });
      if (driveS !== null && driveS <= budgetS) {
        within.push({ name: st.name, distanceM: st.distanceM, driveS });
      }
    }
    if (!within.length) {
      const nearest = stations[0];
      const driveS = await osrmDriveSeconds({ lat: lat!, lng: lng! }, { lat: nearest.latitude, lng: nearest.longitude });
      return NextResponse.json({
        answer: `${NO_DATA} No GO/rail station is within a ${intent.driveMinutes}-minute drive (OSRM). The closest station in OpenStreetMap data is ${nearest.name}, ${(nearest.distanceM / 1000).toFixed(1)} km away${driveS !== null ? ` — about ${Math.round(driveS / 60)} min by car (OSRM)` : ''}.`,
        intent, places: stations.slice(0, 5), sources, fetchedAt,
      });
    }
    within.sort((a, b) => a.driveS - b.driveS);
    const lines = within.map((w) => `${w.name} — ${(w.distanceM / 1000).toFixed(1)} km, about ${Math.round(w.driveS / 60)} min by car (OSRM).`);
    return NextResponse.json({
      answer: `GO/rail stations within a ${intent.driveMinutes}-minute drive (OSRM):\n${lines.join('\n')}`,
      intent, places: stations.slice(0, 5), sources, fetchedAt,
    });
  }

  // ------------------------------------------------- price / project search
  if (intent.maxPrice || intent.propertyType || intent.city) {
    let projects = await fetchGeocodedProjects();
    if (intent.city) {
      projects = projects.filter((p) => (p.city || '').toLowerCase().includes(intent.city!.toLowerCase()));
    }
    if (intent.propertyType) {
      projects = projects.filter((p) => !typeConflicts(p, intent.propertyType!));
    }
    if (intent.maxPrice) {
      projects = projects.filter((p) => {
        const price = parseLeadingPrice(p.price_text);
        // Rows with no parseable price are kept only when no price cap is
        // the sole filter — with a cap, an unpriced row cannot be confirmed
        // under budget, so it is excluded and the answer says so.
        return price !== null && price <= intent.maxPrice!;
      });
    }
    // Sort: cheapest parseable price first when a cap was set.
    projects.sort((a, b) => (parseLeadingPrice(a.price_text) ?? Infinity) - (parseLeadingPrice(b.price_text) ?? Infinity));
    const top = projects.slice(0, 10);
    const bits: string[] = [];
    if (intent.propertyType) bits.push(intent.propertyType);
    if (intent.city) bits.push(`in ${intent.city}`);
    if (intent.maxPrice) bits.push(`under $${intent.maxPrice.toLocaleString()}`);
    if (!top.length) {
      return NextResponse.json({
        answer: `${NO_DATA} No geocoded Findle projects match ${bits.join(' ') || 'that search'} right now. Projects without a parseable price or verified coordinates are not shown.`,
        intent, sources, fetchedAt,
      });
    }
    const lines = top.map(
      (p) => `${p.title} (${p.city ?? 'Ontario'}) — ${p.price_text ?? 'price on request'}.`,
    );
    return NextResponse.json({
      answer: `${top.length} geocoded project${top.length > 1 ? 's' : ''} ${bits.join(' ')}:\n${lines.join('\n')}`,
      intent, projects: top, sources, fetchedAt,
    });
  }

  // ------------------------------------------------- nearby amenity query -
  if (intent.category) {
    if (!hasAnchor) {
      return NextResponse.json({
        answer: `${NO_DATA} I need this project's verified location to look up nearby ${CATEGORY_BY_ID[intent.category]?.label ?? 'places'}.`,
        intent, sources, fetchedAt,
      });
    }
    const { places, failed } = await queryOverpass(lat!, lng!, intent.radiusKm, [intent.category]);
    sources.push('OpenStreetMap/Overpass');
    if (failed) {
      return NextResponse.json({
        answer: `${NO_DATA} The OpenStreetMap lookup failed just now — please try again shortly. No place data was returned.`,
        intent, places: [], sources, fetchedAt,
      });
    }
    if (!places.length) {
      return NextResponse.json({
        answer: `${NO_DATA} No ${CATEGORY_BY_ID[intent.category]?.label ?? 'places'} found within ${intent.radiusKm} km in OpenStreetMap data. Try a larger radius.`,
        intent, places: [], sources, fetchedAt,
      });
    }
    const label = CATEGORY_BY_ID[intent.category]?.label ?? 'places';
    const top = places.slice(0, 10);
    const lines = top.map(
      (p) => `${p.name} — ${(p.distanceM / 1000).toFixed(1)} km${p.address ? ` · ${p.address}` : ''}.`,
    );
    const closest = top[0];
    answerParts.push(
      `The closest ${label.toLowerCase()} is ${closest.name}, ${(closest.distanceM / 1000).toFixed(1)} km away.`,
      `${top.length} found within ${intent.radiusKm} km:\n${lines.join('\n')}`,
    );
    return NextResponse.json({
      answer: answerParts.join('\n'),
      intent, places: top, sources, fetchedAt,
    });
  }

  // ------------------------------------------------------------ fallback ---
  return NextResponse.json({
    answer: `${NO_DATA} Try asking about nearby schools, groceries or GO stations, condos under a budget, projects near a landmark like Square One, or comparing two projects.`,
    intent, sources, fetchedAt,
  });
}
