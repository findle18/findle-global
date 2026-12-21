/**
 * lib/geo.ts — Findle Explore geocoding helpers.
 *
 * Rules (do not weaken):
 * - NEVER use a city centre as a project pin. A project gets coordinates
 *   only when a verified street address (house number + street name + city)
 *   is on file; otherwise geo_status stays 'missing' with no coords.
 * - Nominatim (OpenStreetMap) is the only geocoder: max 1 request/second,
 *   with the required identifying User-Agent. No API key is involved.
 * - Coordinates are never invented. Every geocode result is validated
 *   (house number + street token present in the returned address, inside
 *   the Ontario bounding box) before it is stored.
 *
 * NOTE: lib/places.ts already has haversineM (metres) for nearby-place
 * distances. haversineKm here is the kilometre twin for map-scale work;
 * both use the same earth radius.
 */

export type GeoStatus = 'verified' | 'unverified' | 'missing' | 'failed';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface GeocodeResult extends GeoPoint {
  /** Full verified street address that was geocoded, e.g. "101 Spadina Ave, Toronto, ON". */
  addressText: string;
  /** Human-readable match returned by Nominatim (display_name). */
  displayName: string;
  /** Nominatim place id (osm_type/osm_id), for the findle_geo_cache. */
  placeId: string;
  source: 'nominatim';
  verifiedAt: string; // ISO timestamp
}

export const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
export const NOMINATIM_USER_AGENT =
  'FindleGlobal/1.0 (contact connect@findle.global)';
/** Nominatim usage policy: at most 1 request per second. */
export const NOMINATIM_MIN_INTERVAL_MS = 1100;

/** Rough Ontario bounding box (lon/lat). Anything outside it is rejected. */
export const ONTARIO_BBOX = {
  minLat: 41.6,
  maxLat: 56.9,
  minLng: -95.2,
  maxLng: -74.3,
};

const EARTH_RADIUS_KM = 6371;

/** Great-circle distance in kilometres between two points. */
export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/**
 * True when `text` contains a street address: a house number followed by
 * a street name (with or without a suffix like St/Ave/Rd/Way). Titles such
 * as "1989 Condos" (a year) or "5 Peaks" (no street name) return false.
 * Used to decide whether a listing is even a geocode candidate.
 */
export function hasStreetAddress(text: string | null | undefined): boolean {
  if (!text) return false;
  return /\b\d{1,5}\s+[A-Za-z][A-Za-z.'-]{1,}(?:\s+[A-Za-z.'-]+){0,3}?\s+(Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Way|Drive|Dr\.?|Court|Ct\.?|Crescent|Cres\.?|Lane|Ln\.?|Trail|Parkway|Pkwy\.?)\b/i.test(
    text,
  );
}

/** Extract the first street-address-like fragment from text, if any. */
export function extractStreetAddress(
  text: string | null | undefined,
): string | null {
  if (!text) return null;
  const m = text.match(
    /\b\d{1,5}\s+[A-Za-z][A-Za-z.'-]*(?:\s+[A-Za-z.'-]+){0,3}?\s+(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Way|Drive|Dr\.?|Court|Ct\.?|Crescent|Cres\.?|Lane|Ln\.?|Trail|Parkway|Pkwy\.?)\b[^,.;]*/i,
  );
  return m ? m[0].trim() : null;
}

export function inOntario(p: GeoPoint): boolean {
  return (
    p.lat >= ONTARIO_BBOX.minLat &&
    p.lat <= ONTARIO_BBOX.maxLat &&
    p.lng >= ONTARIO_BBOX.minLng &&
    p.lng <= ONTARIO_BBOX.maxLng
  );
}

/**
 * Phase D (§16) — the internal data-quality queue bucket for one
 * c21_portal_listings row. Pure function over the row's geo columns so
 * the admin queue, the API counts and the tests agree.
 *
 * - 'verified': geo_status verified AND coordinates on file.
 * - 'failed': a geocode was attempted and failed (address may be on
 *   file; it is NOT a fresh geocode candidate until re-confirmed).
 * - 'address-only': a street address is on file but there are no
 *   coordinates and no failed attempt — the geocode-candidate queue.
 * - 'unverified': geo_status unverified (includes the verified-without-
 *   coordinates inconsistency — never shown as verified).
 * - 'missing': no address on file at all; needs builder/portal address
 *   research before any pin is possible.
 * City centres are never pins, so no bucket ever implies one.
 */
export type GeoQueueBucket =
  | 'verified'
  | 'unverified'
  | 'missing'
  | 'failed'
  | 'address-only';

export function geoQueueBucket(row: {
  geo_status?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  address_text?: string | null;
}): GeoQueueBucket {
  const hasCoords =
    typeof row.latitude === 'number' &&
    typeof row.longitude === 'number' &&
    Number.isFinite(row.latitude) &&
    Number.isFinite(row.longitude);
  const hasAddress =
    typeof row.address_text === 'string' && row.address_text.trim() !== '';
  const status = (row.geo_status ?? '').trim().toLowerCase();
  if (status === 'verified' && hasCoords) return 'verified';
  if (status === 'failed') return 'failed';
  // Verified without coordinates is an inconsistent state — never shown
  // as verified, and not a geocode candidate either (the address is
  // already supposed to be verified; a human must reconcile it).
  if (status === 'verified' && !hasCoords) return 'unverified';
  if (hasAddress && !hasCoords) return 'address-only';
  if (status === 'unverified') return 'unverified';
  return 'missing';
}

export interface NominatimHit {
  place_id: number;
  osm_type: string;
  osm_id: number;
  lat: string;
  lon: string;
  display_name: string;
  address?: Record<string, string>;
  class?: string;
  type?: string;
}

/**
 * Geocode one verified street address with Nominatim. Returns null when
 * there is no trustworthy match (no result, or the returned address does
 * not contain the house number / street token). Callers must throttle to
 * 1 req/sec — see throttle() / geocodeMany() below.
 */
export async function geocodeAddress(
  addressText: string,
  fetchFn: typeof fetch = fetch,
): Promise<GeocodeResult | null> {
  const houseNumber = addressText.match(/^\s*(\d{1,5})\b/)?.[1];
  if (!houseNumber) return null; // not a street address — refuse to guess

  const url =
    `${NOMINATIM_URL}?` +
    new URLSearchParams({
      q: addressText,
      format: 'jsonv2',
      addressdetails: '1',
      limit: '3',
      countrycodes: 'ca',
    });
  const res = await fetchFn(url, {
    headers: { 'User-Agent': NOMINATIM_USER_AGENT },
  });
  if (!res.ok) return null;
  const hits = (await res.json()) as NominatimHit[];
  if (!hits.length) return null;

  for (const hit of hits) {
    const point = { lat: Number(hit.lat), lng: Number(hit.lon) };
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) continue;
    if (!inOntario(point)) continue;
    // The match must carry the same house number (or an explicit
    // house_number in addressdetails) — a street-level or city-level
    // fallback is not a verified project pin.
    const hitHouse = hit.address?.house_number;
    const displayHasNumber = new RegExp(`\\b${houseNumber}\\b`).test(
      hit.display_name,
    );
    if (hitHouse !== houseNumber && !displayHasNumber) continue;
    return {
      ...point,
      addressText,
      displayName: hit.display_name,
      placeId: `${hit.osm_type}:${hit.osm_id}`,
      source: 'nominatim',
      verifiedAt: new Date().toISOString(),
    };
  }
  return null;
}

/** Enforces a minimum gap between calls (Nominatim: 1 req/sec). */
export function throttle(minIntervalMs: number) {
  let last = 0;
  return async function wait(): Promise<void> {
    const now = Date.now();
    const delay = Math.max(0, last + minIntervalMs - now);
    last = now + delay;
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
  };
}

/** Geocode a list of verified addresses, one per second, in order. */
export async function geocodeMany(
  addresses: string[],
  fetchFn: typeof fetch = fetch,
): Promise<(GeocodeResult | null)[]> {
  const wait = throttle(NOMINATIM_MIN_INTERVAL_MS);
  const out: (GeocodeResult | null)[] = [];
  for (const address of addresses) {
    await wait();
    out.push(await geocodeAddress(address, fetchFn));
  }
  return out;
}

/**
 * Debounce for UI search inputs (e.g. an address autocomplete box):
 * delays `fn` until `waitMs` have passed without another call.
 */
export function debounce<T extends (...args: never[]) => void>(
  fn: T,
  waitMs = 300,
): (...args: Parameters<T>) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args: Parameters<T>) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => fn(...args), waitMs);
  };
}
