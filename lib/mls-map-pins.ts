// Map pin accuracy tiers (Dec 16, 2026 preview). A pin is only as exact as
// its stored geocode; tiers are labelled honestly in legend/info/draw:
// - exact:  geo_source='address' (house-number-validated address geocode)
// - postal: geo_source='postal' (full-postal-code centroid, ~building/block)
// - city:   no stored coords, or geo_source='city' — city centre with a
//           small deterministic spread so pins never stack. This is an
//           area pin, never the home's location, and its basis says so
//           (previously the basis claimed the FSA while coords were the
//           city centre — fixed).
// As address geocoding lands (geo_source='address') the exact pin replaces
// the fallback automatically. Coordinates are never invented beyond the
// labelled city-centre spread.
export type PinTier = 'exact' | 'postal' | 'city';
export type PinPrecision = 'exact' | 'approximate';
export type ResolvedPin = { lat: number; lng: number; precision: PinPrecision; tier: PinTier; basis: string };
export const TIER_CODE: Record<PinTier, number> = { exact: 0, postal: 1, city: 2 };
export const tierFromCode = (c: number | undefined): PinTier => (c === 0 ? 'exact' : c === 1 ? 'postal' : 'city');
export const tierLabel = (t: PinTier): string =>
  t === 'exact' ? 'Exact address pin.' : t === 'postal' ? 'Postal-area pin (~) — near the home, exact location pending.' : 'City-area pin (~) — exact location pending.';

// City centres (lng, lat) — same values as the pre-construction directory map.
const CITY_CENTRES: Record<string, [number, number]> = {
  TORONTO: [-79.3839347, 43.6534817], MISSISSAUGA: [-79.643658, 43.5884727],
  OAKVILLE: [-79.666672, 43.447436], BRAMPTON: [-79.7599366, 43.685832],
  WHITBY: [-78.9421751, 43.87982], VAUGHAN: [-79.5268023, 43.7941544],
  BURLINGTON: [-79.7966835, 43.3248924], OSHAWA: [-78.8635324, 43.8975558],
  PICKERING: [-79.090576, 43.835765], 'RICHMOND HILL': [-79.4392925, 43.8801166],
  MARKHAM: [-79.3376825, 43.8563707], CALEDON: [-79.9066871, 43.8320698],
  GUELPH: [-80.2493276, 43.5460516], MILTON: [-79.882817, 43.513671],
  CAMBRIDGE: [-80.3123023, 43.3600536], KITCHENER: [-80.4927815, 43.451291],
  'WHITCHURCH-STOUFFVILLE': [-79.2467398, 43.9715452], CLARINGTON: [-78.6513545, 43.9686695],
  WOODSTOCK: [-80.7562977, 43.1301111], ORANGEVILLE: [-80.0973754, 43.9193171],
  AURORA: [-79.467545, 43.99973], BRANTFORD: [-80.2631733, 43.1408157],
  HAMILTON: [-79.8728583, 43.2560802], 'NIAGARA FALLS': [-79.0639039, 43.1065603],
  ETOBICOKE: [-79.565, 43.62], SCARBOROUGH: [-79.23, 43.77], 'NORTH YORK': [-79.42, 43.77],
  AJAX: [-79.02, 43.85], NEWMARKET: [-79.46, 44.06], GEORGETOWN: [-79.92, 43.65],
  'HALTON HILLS': [-79.92, 43.65], BOLTON: [-79.74, 43.88], KING: [-79.53, 43.92],
  WATERLOO: [-80.52, 43.46], LONDON: [-81.25, 42.98], BARRIE: [-79.69, 44.39],
  'ST. CATHARINES': [-79.25, 43.16], 'ST CATHARINES': [-79.25, 43.16],
  KINGSTON: [-76.49, 44.23], OTTAWA: [-75.7, 45.42], PETERBOROUGH: [-78.32, 44.31],
  'KING CITY': [-79.53, 43.92], INNISFIL: [-79.61, 44.3], BRADFORD: [-79.56, 44.11],
  'EAST GWILLIMBURY': [-79.45, 44.13], UXBRIDGE: [-79.12, 44.11], SCUGOG: [-78.95, 44.1],
};

function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; }

export function resolvePin(l: { ListingKey: string; Latitude?: number; Longitude?: number; GeoSource?: string; City?: string; PostalCode?: string }): ResolvedPin | null {
  const { Latitude: lat, Longitude: lng } = l;
  if (lat != null && lng != null && lat > 41 && lat < 57 && lng > -96 && lng < -73) {
    // A stored postal/city centroid is still approximate, never exact.
    if (l.GeoSource === 'postal') return { lat, lng, precision: 'approximate', tier: 'postal', basis: `${(l.PostalCode ?? '').trim() || 'postal'} area` };
    if (l.GeoSource && l.GeoSource !== 'address') return { lat, lng, precision: 'approximate', tier: 'city', basis: `${l.City ?? l.GeoSource} area` };
    // Null geo_source = unknown provenance (feed/legacy coords): NEVER exact.
    if (!l.GeoSource) return { lat, lng, precision: 'approximate', tier: l.PostalCode ? 'postal' : 'city', basis: 'unverified coordinates — exact location pending' };
    return { lat, lng, precision: 'exact', tier: 'exact', basis: 'address' };
  }
  const centre = CITY_CENTRES[(l.City ?? '').trim().toUpperCase()];
  if (!centre) return null;
  const seed = `${l.City}|${l.ListingKey}`;
  const angle = hash(seed) * Math.PI * 2;
  const radius = 0.004 + hash(seed + 'r') * 0.01; // ~0.4–1.5 km spread, area-level only
  return {
    lat: centre[1] + Math.sin(angle) * radius,
    lng: centre[0] + Math.cos(angle) * radius * 1.35,
    precision: 'approximate',
    tier: 'city',
    basis: `${l.City} area`,
  };
}

/**
 * Normalize an MLS address for geocoding. PropTx addresses embed the unit
 * after the street ("10 Edgecliff Golfway 206, Toronto, ON M3C 3A3"), which
 * defeats house-number geocoders and fragments the cache per unit. Strip the
 * unit so one building geocode serves every unit in it:
 * "10 Edgecliff Golfway, Toronto, ON M3C 3A3".
 * Pure + unit-tested; scripts/mls-geocode.mjs mirrors this logic.
 */
export function normalizeAddressForGeocode(address: string, opts: { unit?: string | null; city?: string | null; postalCode?: string | null } = {}): string | null {
  const raw = (address ?? '').trim();
  if (!raw) return null;
  const streetPart = raw.split(',')[0].trim();
  if (!/^\d{1,6}[A-Za-z]?\s+\S/.test(streetPart)) return null; // no house number: never guess
  let street = streetPart
    .replace(/\s+#\s*[\w-]+$/i, '')
    .replace(/\s+(?:unit|suite|ste|apt|apartment|ph|penthouse)\.?\s+[\w-]+$/i, '')
    .trim();
  const unit = (opts.unit ?? '').trim();
  if (unit && street.toLowerCase().endsWith(` ${unit.toLowerCase()}`)) street = street.slice(0, -unit.length).trim();
  // Trailing bare unit token after a street suffix: "55 Mercer Street 4102".
  street = street.replace(/(\b(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Court|Ct|Crescent|Cres|Lane|Ln|Way|Trail|Parkway|Pkwy|Place|Pl|Circle|Cir|Square|Sq|Gardens|Gate|Heights|Hill|Point|Common|Esplanade|Golfway|Walk|Row|Terrace|Terr)\.?)\s+(?:[A-Za-z]?\d[\w-]*)$/i, '$1').trim();
  const city = (opts.city ?? raw.split(',')[1] ?? '').trim();
  const postal = (opts.postalCode ?? raw.match(/[A-Za-z]\d[A-Za-z]\s?\d[A-Za-z]\d/)?.[0] ?? '').trim().toUpperCase();
  return [street, city, ['ON', postal].filter(Boolean).join(' ')].filter(Boolean).join(', ');
}

/** Cache/dedupe key: one geocode per building, shared by all its units. */
export function buildingKey(address: string, opts: { unit?: string | null; city?: string | null; postalCode?: string | null } = {}): string | null {
  const n = normalizeAddressForGeocode(address, opts);
  return n ? n.toUpperCase().replace(/[^A-Z0-9]/g, '') : null;
}
