/**
 * lib/explore-ai.ts — shared helpers for Findle Explore AI + advanced features.
 *
 * Rules (do not weaken):
 * - Never invent places, prices, routes or future developments. Every
 *   factual claim in an AI answer must come from Overpass (OpenStreetMap),
 *   Nominatim, OSRM, or a Findle Supabase row — and carry its source +
 *   verification date.
 * - Drive times come only from OSRM. Straight-line distance is never
 *   presented as a drive time.
 * - Landmarks are resolved at runtime via Nominatim (name -> coordinates),
 *   never from a hardcoded coordinate table.
 */

import { haversineM, type PlaceCategoryId } from './places';
import { haversineKm } from './geo';

export { haversineM, haversineKm };

// ------------------------------------------------------------ intent ------

export interface ExploreIntent {
  /** OSM amenity category the question is about, if any. */
  category: PlaceCategoryId | null;
  /** Search radius in km (default 5, clamped 1–20). */
  radiusKm: number;
  /** Price ceiling in dollars, if the question sets one. */
  maxPrice: number | null;
  /** City named in the question, if any. */
  city: string | null;
  /** Project ids named for a comparison, if any. */
  compareProjectIds: string[];
  /** Named destination/landmark, e.g. "Square One". */
  destination: string | null;
  /** Named landmark query for Nominatim, e.g. "Square One, Mississauga". */
  landmarkQuery: string | null;
  /** Home type named in the question (condo|town|detached), if any. */
  propertyType: string | null;
  /** Drive-time budget in minutes, if the question sets one. */
  driveMinutes: number | null;
  /** Raw question, for echo/debugging. */
  rawQuestion: string;
}

const CATEGORY_KEYWORDS: Array<{ re: RegExp; category: PlaceCategoryId }> = [
  { re: /go\s*station|go\s*train|rail\s*station|train\s*station/, category: 'go-rail' },
  { re: /grocery|supermarket|groceries|food\s*store/, category: 'grocery' },
  { re: /school/, category: 'schools' },
  { re: /daycare|kindergarten|childcare/, category: 'daycare' },
  { re: /mall|shopping\s*centre|shopping\s*center/, category: 'malls' },
  { re: /restaurant|cafe|coffee|eat/, category: 'restaurants' },
  { re: /park|playground|trail/, category: 'parks' },
  { re: /hospital|pharmacy|clinic|doctor/, category: 'hospitals' },
  { re: /bus\s*stop|transit|bus\b/, category: 'transit' },
  { re: /highway|motorway/, category: 'highway' },
  { re: /gym|fitness/, category: 'gyms' },
  { re: /bank|atm/, category: 'banks' },
  { re: /librar/, category: 'libraries' },
];

/** Well-known named landmarks: name -> Nominatim search text (resolved live). */
export const KNOWN_LANDMARKS: Array<{ re: RegExp; query: string; label: string }> = [
  { re: /square\s*one/i, query: 'Square One Shopping Centre, Mississauga, Ontario', label: 'Square One' },
  { re: /sherway/i, query: 'Sherway Gardens, Toronto, Ontario', label: 'Sherway Gardens' },
  { re: /yorkdale/i, query: 'Yorkdale Shopping Centre, Toronto, Ontario', label: 'Yorkdale' },
  { re: /vaughan\s*mills/i, query: 'Vaughan Mills, Vaughan, Ontario', label: 'Vaughan Mills' },
  { re: /bramalea/i, query: 'Bramalea City Centre, Brampton, Ontario', label: 'Bramalea City Centre' },
  { re: /heart\s*lake/i, query: 'Heart Lake Conservation Park, Brampton, Ontario', label: 'Heart Lake' },
  { re: /pearson|airport/i, query: 'Toronto Pearson International Airport, Mississauga, Ontario', label: 'Toronto Pearson Airport' },
];

export const ONTARIO_CITIES = [
  'Toronto', 'Mississauga', 'Brampton', 'Vaughan', 'Markham', 'Oakville',
  'Burlington', 'Milton', 'Ajax', 'Pickering', 'Whitby', 'Oshawa',
  'Richmond Hill', 'Caledon', 'Georgetown', 'Halton Hills', 'Scarborough',
  'Etobicoke', 'North York', 'Hamilton', 'Kitchener', 'Waterloo', 'Guelph',
] as const;

export function parseLeadingPrice(text?: string | null): number | null {
  const m = String(text || '').replace(/,/g, '').match(/\$?\s*(\d{5,7})/);
  return m ? parseInt(m[1], 10) : null;
}

function parseRadiusKm(q: string, fallback: number): number {
  const m = q.match(/within\s+(\d+(?:\.\d+)?)\s*(km|kilometres|kilometers|k)\b/i)
    || q.match(/(\d+(?:\.\d+)?)\s*km\b/i);
  if (!m) return fallback;
  return Math.min(20, Math.max(1, Number(m[1])));
}

function parseMaxPrice(q: string): number | null {
  const m = q.match(/(?:under|below|less than|max(?:imum)?|up to)\s*\$?\s*(\d{2,3}(?:,\d{3})*|\d{3,7})\s*(k|thousand)?/i);
  if (!m) return null;
  let n = Number(m[1].replace(/,/g, ''));
  if (m[2]) n *= 1000;
  // "$700k" without "under" also counts.
  return n >= 10000 ? n : null;
}

function parseDriveMinutes(q: string): number | null {
  const m = q.match(/within\s+(\d+)\s*(?:-|\s)?min(?:ute)?s?\s*(?:drive|driving|by\s*car)?/i)
    || q.match(/(\d+)\s*(?:-|\s)?min(?:ute)?s?\s*(?:drive|driving|by\s*car)/i);
  return m ? Math.min(120, Math.max(1, Number(m[1]))) : null;
}

/**
 * Deterministic (no-LLM) intent parser. Used as the fallback when Groq is
 * unavailable, and as the ground truth the Groq result is validated
 * against (a Groq category must be a real PlaceCategoryId to be kept).
 */
export function parseExploreIntent(question: string, radiusFallback = 5): ExploreIntent {
  const q = question.trim();
  const lower = q.toLowerCase();
  const intent: ExploreIntent = {
    category: null,
    radiusKm: parseRadiusKm(lower, radiusFallback),
    maxPrice: parseMaxPrice(lower),
    city: null,
    compareProjectIds: [],
    destination: null,
    landmarkQuery: null,
    propertyType: null,
    driveMinutes: parseDriveMinutes(lower),
    rawQuestion: q,
  };
  for (const { re, category } of CATEGORY_KEYWORDS) {
    if (re.test(lower)) { intent.category = category; break; }
  }
  if (/condo|apartment|suite/.test(lower)) intent.propertyType = 'condo';
  else if (/town|townhouse|townhome/.test(lower)) intent.propertyType = 'town';
  else if (/detached|single|house/.test(lower)) intent.propertyType = 'detached';
  for (const city of ONTARIO_CITIES) {
    if (new RegExp(`\\b${city.toLowerCase()}\\b`).test(lower)) { intent.city = city; break; }
  }
  for (const lm of KNOWN_LANDMARKS) {
    if (lm.re.test(lower)) {
      intent.destination = lm.label;
      intent.landmarkQuery = lm.query;
      break;
    }
  }
  // "near <X>" / "near parks in Oakville": generic landmark after "near".
  if (!intent.landmarkQuery) {
    const near = lower.match(/near\s+([a-z][a-z\s&.'-]{2,40}?)(?:\s+in\s+[a-z]+)?$/);
    if (near && !/^(a|the|me|here|this|parks?|schools?|go\b)/.test(near[1].trim())) {
      const name = near[1].trim().replace(/\s+in$/, '');
      intent.destination = name.replace(/\b\w/g, (c) => c.toUpperCase());
      intent.landmarkQuery = intent.city
        ? `${name}, ${intent.city}, Ontario`
        : `${name}, Ontario`;
    }
  }
  return intent;
}

// ------------------------------------------------------- geo helpers ------

/** Ray-casting point-in-polygon test (lat/lng pairs). */
export function pointInPolygon(
  point: { lat: number; lng: number },
  polygon: Array<{ lat: number; lng: number }>,
): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lng;
    const yi = polygon[i].lat;
    const xj = polygon[j].lng;
    const yj = polygon[j].lat;
    const intersects =
      yi > point.lat !== yj > point.lat &&
      point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** True when the point lies inside a Leaflet circle (centre + radius metres). */
export function pointInCircle(
  point: { lat: number; lng: number },
  centre: { lat: number; lng: number },
  radiusM: number,
): boolean {
  return haversineM(centre.lat, centre.lng, point.lat, point.lng) <= radiusM;
}

// ------------------------------------------------------- share links ------

export interface ExploreShareState {
  projectId?: string;
  view?: string;
  radiusKm?: number;
  categories?: string[];
  lat?: number;
  lng?: number;
  zoom?: number;
}

/** Public-only share params — never user ids, saved places or auth state. */
export const EXPLORE_SHARE_PARAMS = ['project', 'view', 'radius', 'cats', 'lat', 'lng', 'zoom'] as const;

export function buildExploreShareUrl(base: string, state: ExploreShareState): string {
  const params = new URLSearchParams();
  if (state.projectId) params.set('project', state.projectId);
  if (state.view) params.set('view', state.view);
  if (state.radiusKm) params.set('radius', String(state.radiusKm));
  if (state.categories?.length) params.set('cats', state.categories.join(','));
  if (typeof state.lat === 'number' && typeof state.lng === 'number') {
    params.set('lat', String(state.lat));
    params.set('lng', String(state.lng));
  }
  if (state.zoom) params.set('zoom', String(state.zoom));
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export function parseExploreShareParams(search: string): ExploreShareState {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const out: ExploreShareState = {};
  const project = params.get('project');
  if (project) out.projectId = project;
  const view = params.get('view');
  if (view === 'split' || view === 'map' || view === 'list') out.view = view;
  const radius = Number(params.get('radius'));
  if (Number.isFinite(radius) && radius >= 1 && radius <= 20) out.radiusKm = radius;
  const cats = params.get('cats');
  if (cats) out.categories = cats.split(',').map((c) => c.trim()).filter(Boolean);
  const lat = Number(params.get('lat'));
  const lng = Number(params.get('lng'));
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
    out.lat = lat;
    out.lng = lng;
  }
  const zoom = Number(params.get('zoom'));
  if (Number.isFinite(zoom) && zoom >= 1 && zoom <= 19) out.zoom = zoom;
  return out;
}

// ------------------------------------------------------- nominatim --------

export interface NominatimResult {
  lat: number;
  lng: number;
  displayName: string;
  fetchedAt: string;
}

/** Resolve a landmark name to coordinates via Nominatim (Ontario only). */
export async function geocodeLandmark(query: string): Promise<NominatimResult | null> {
  const url =
    'https://nominatim.openstreetmap.org/search?' +
    new URLSearchParams({ q: query, format: 'jsonv2', limit: '1', countrycodes: 'ca' });
  const res = await fetch(url, {
    headers: { 'User-Agent': 'FindleGlobal/1.0 (contact connect@findle.global)' },
  });
  if (!res.ok) return null;
  const hits = (await res.json()) as Array<{ lat?: string; lon?: string; display_name?: string }>;
  const hit = hits?.[0];
  if (!hit?.lat || !hit?.lon) return null;
  const lat = Number(hit.lat);
  const lng = Number(hit.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < 41.6 || lat > 56.9 || lng < -95.2 || lng > -74.3) return null;
  return { lat, lng, displayName: hit.display_name ?? query, fetchedAt: new Date().toISOString() };
}
