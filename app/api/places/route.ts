import { NextResponse } from 'next/server';
import { overpassTagsFor, haversineM, type Place, type PlaceCategoryId } from '../../../lib/places';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';

/**
 * POST /api/places — proxies the Overpass API (OpenStreetMap).
 *
 * Body: { latitude, longitude, radiusKm (1–20), categories: PlaceCategoryId[] }
 * Returns: { places: Place[], source: "OpenStreetMap/Overpass", fetchedAt }
 *
 * Rules: never invent places — only named OSM objects are returned, with
 * straight-line distance computed from real coordinates. OSM has no
 * ratings, so `rating` is always null. Overpass is hit at most once per
 * second (debounce) and responses are cached in memory for 10 minutes.
 */

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter', // public mirror, fallback only
];
const CACHE_TTL_MS = 10 * 60 * 1000;
const MIN_INTERVAL_MS = 1000; // 1 req/sec debounce against Overpass
const FETCH_TIMEOUT_MS = 25000;
const MAX_PLACES = 120;

interface CacheEntry {
  ts: number;
  data: { places: Place[]; source: 'OpenStreetMap/Overpass'; fetchedAt: string };
}

const cache = new Map<string, CacheEntry>();
let lastOverpassCall = 0;

function buildOverpassQuery(
  south: number,
  west: number,
  north: number,
  east: number,
  tags: string[],
): string {
  const bbox = `${south},${west},${north},${east}`;
  const clauses = tags.flatMap((tag) => {
    const [k, v] = tag.split('=');
    return [
      `node["${k}"="${v}"](${bbox});`,
      `way["${k}"="${v}"](${bbox});`,
    ];
  });
  return `[out:json][timeout:20];(${clauses.join('')});out center ${MAX_PLACES};`;
}

export async function POST(req: Request) {
  // P1-6: 60 Overpass proxies/min per IP (upstream abuse brake).
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: "api/places" });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  let body: { latitude?: number; longitude?: number; radiusKm?: number; categories?: string[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const { latitude, longitude } = body;
  const radiusKm = Math.min(20, Math.max(1, Number(body.radiusKm) || 5));
  const categories = (Array.isArray(body.categories) ? body.categories : []) as PlaceCategoryId[];

  if (typeof latitude !== 'number' || typeof longitude !== 'number' || isNaN(latitude) || isNaN(longitude)) {
    return NextResponse.json({ error: 'latitude and longitude are required.' }, { status: 400 });
  }
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return NextResponse.json({ error: 'Coordinates out of range.' }, { status: 400 });
  }

  // 'findle-projects' is served from the Findle DB on the client, not OSM.
  const osmCategories = categories.filter((c) => c !== 'findle-projects');
  const tags = [...new Set(osmCategories.flatMap((c) => overpassTagsFor(c)))];
  if (tags.length === 0) {
    return NextResponse.json({ places: [], source: 'OpenStreetMap/Overpass', fetchedAt: new Date().toISOString() });
  }

  const cacheKey = JSON.stringify({ latitude, longitude, radiusKm, tags: tags.sort() });
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return NextResponse.json(cached.data);
  }

  // Bounding box from lat/lng + radius (approx: 1° lat ≈ 111 km).
  const dLat = radiusKm / 111;
  const dLng = radiusKm / (111 * Math.cos((latitude * Math.PI) / 180));
  const query = buildOverpassQuery(
    latitude - dLat,
    longitude - dLng,
    latitude + dLat,
    longitude + dLng,
    tags,
  );

  // 1 req/sec debounce against Overpass.
  const now = Date.now();
  const waitMs = MIN_INTERVAL_MS - (now - lastOverpassCall);
  if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));
  lastOverpassCall = Date.now();

  // The public Overpass instance is capacity-limited and intermittently
  // rejects with 406/429/502: retry once on the primary, then fall back
  // to the public mirror. A failed lookup returns an error, never data.
  const queryOverpass = async (url: string): Promise<{ elements?: Array<Record<string, unknown>> }> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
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
  let lastError = '';
  const attempts: Array<{ url: string; delayMs: number }> = [
    { url: OVERPASS_ENDPOINTS[0], delayMs: 0 },
    { url: OVERPASS_ENDPOINTS[0], delayMs: 2000 },
    { url: OVERPASS_ENDPOINTS[1], delayMs: 0 },
  ];
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) await new Promise((r) => setTimeout(r, attempt.delayMs));
    try {
      data = await queryOverpass(attempt.url);
      break;
    } catch (err) {
      const name = (err as Error)?.name;
      lastError =
        name === 'AbortError'
          ? 'timed out'
          : err instanceof Error
            ? err.message
            : 'lookup failed';
      lastOverpassCall = Date.now();
    }
  }
  if (!data) {
    return NextResponse.json(
      { error: `OpenStreetMap lookup failed (${lastError}). The public Overpass service is busy — please try again shortly.` },
      { status: 502 },
    );
  }

  // Tag → category lookup so each element is classified by its real tags.
  const tagToCategory = new Map<string, PlaceCategoryId>();
  for (const cat of osmCategories) {
    for (const t of overpassTagsFor(cat)) tagToCategory.set(t, cat);
  }

  const places: Place[] = [];
  for (const el of data.elements ?? []) {
    const tagsObj = (el.tags ?? {}) as Record<string, string>;
    const name = (tagsObj.name || '').trim();
    if (!name) continue; // unnamed objects are not useful as list results
    const lat = typeof el.lat === 'number' ? el.lat : (el.center as { lat?: number } | undefined)?.lat;
    const lng = typeof el.lon === 'number' ? el.lon : (el.center as { lon?: number } | undefined)?.lon;
    if (typeof lat !== 'number' || typeof lng !== 'number') continue;

    let category: PlaceCategoryId | null = null;
    for (const [k, v] of Object.entries(tagsObj)) {
      const hit = tagToCategory.get(`${k}=${v}`);
      if (hit) { category = hit; break; }
    }
    if (!category) continue;

    const distanceM = haversineM(latitude, longitude, lat, lng);
    if (distanceM > radiusKm * 1000) continue;

    const street = [tagsObj['addr:housenumber'], tagsObj['addr:street']].filter(Boolean).join(' ');
    const address = [street || null, tagsObj['addr:city'] || null].filter(Boolean).join(', ') || null;

    places.push({
      id: `osm-${String(el.type)}-${String(el.id)}`,
      name,
      category,
      latitude: lat,
      longitude: lng,
      distanceM: Math.round(distanceM),
      address,
      // OSM opening_hours tag when present. Crowd-edited and often
      // stale — the UI labels it as such and never claims a place is
      // operating today from hours alone. Announced / under-construction
      // amenities cannot come from OSM at all; those need a builder or
      // Sam record (none exists yet — see the inspect).
      openingHours: tagsObj['opening_hours'] ?? null,
      rating: null, // OpenStreetMap has no ratings — never invented.
      source: 'OpenStreetMap/Overpass',
    });
  }

  places.sort((a, b) => a.distanceM - b.distanceM);
  const result = {
    places: places.slice(0, MAX_PLACES),
    source: 'OpenStreetMap/Overpass' as const,
    fetchedAt: new Date().toISOString(),
  };

  if (cache.size > 50) cache.clear();
  cache.set(cacheKey, { ts: Date.now(), data: result });
  return NextResponse.json(result);
}
