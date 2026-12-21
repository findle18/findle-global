// Neighbourhood guide data (Dec 17, 2026). Nearby places come from
// OpenStreetMap (Overpass API, ODbL — attribution shown in UI), cached
// 24h, exact-pin listings only. Scores are transparent Findle proxies
// computed from counts/distances — never presented as Walk Score® or
// any third-party score. Market stats come from Findle's synced IDX
// data. Anything unavailable is labelled a gap, never invented.
import { unstable_cache } from 'next/cache';
import { distanceKm } from './purchase-test';

export interface NearbyPlace { name: string; kind: string; distanceKm: number }
export interface NeighbourhoodPlaces {
  available: boolean;
  reason?: string;
  schools: NearbyPlace[]; parks: NearbyPlace[]; grocery: NearbyPlace[];
  transit: NearbyPlace[]; stations: NearbyPlace[];
  counts: { schools1km: number; parks1km: number; grocery1km: number; transit800m: number };
  proxies?: { walk: number; transit: number; bike: number; basis: string };
}

const empty = (reason: string): NeighbourhoodPlaces => ({
  available: false, reason, schools: [], parks: [], grocery: [], transit: [], stations: [],
  counts: { schools1km: 0, parks1km: 0, grocery1km: 0, transit800m: 0 },
});

async function fetchPlaces(lat: number, lng: number): Promise<NeighbourhoodPlaces> {
  const q = `[out:json][timeout:12];(
    nwr["amenity"="school"](around:2000,${lat},${lng});
    nwr["leisure"="park"](around:2000,${lat},${lng});
    nwr["shop"~"supermarket|convenience|grocery"](around:2000,${lat},${lng});
    nwr["highway"="bus_stop"](around:800,${lat},${lng});
    nwr["railway"~"station|halt|tram_stop|subway_entrance"](around:3000,${lat},${lng});
  );out center 120;`;
  try {
    // Public Overpass endpoints rate-limit under load; try main, then
    // the Kumi mirror, then show an honest gap. Results cache 24h.
    let res: Response | null = null;
    for (const host of ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']) {
      try {
        const r = await fetch(host, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'Findle/1.0 (findle.global neighbourhood guide)' },
          body: `data=${encodeURIComponent(q)}`,
          signal: AbortSignal.timeout(12000),
        });
        if (r.ok) { res = r; break; }
      } catch { /* try next mirror */ }
    }
    if (!res) return empty('OpenStreetMap lookup is at capacity right now — nearby places will load on a later visit.');
    const json = (await res.json()) as { elements?: Record<string, unknown>[] };
    const els = json.elements ?? [];
    const toPlace = (e: Record<string, unknown>, kind: string): NearbyPlace | null => {
      const tags = (e.tags ?? {}) as Record<string, string>;
      const center = (e.center ?? {}) as { lat?: number; lon?: number };
      const plat = (e.lat as number) ?? center.lat;
      const plng = (e.lon as number) ?? center.lon;
      const d = distanceKm(lat, lng, plat, plng);
      if (d == null) return null;
      return { name: tags.name ?? kind, kind, distanceKm: Math.round(d * 100) / 100 };
    };
    const pick = (test: (t: Record<string, string>) => boolean, kind: string, limit: number) =>
      els.filter((e) => test((e.tags ?? {}) as Record<string, string>))
        .map((e) => toPlace(e, kind)).filter((p): p is NearbyPlace => !!p)
        .sort((a, b) => a.distanceKm - b.distanceKm)
        .filter((p, i, arr) => arr.findIndex((x) => x.name === p.name) === i)
        .slice(0, limit);
    const schools = pick((t) => t.amenity === 'school', 'School', 6);
    const parks = pick((t) => t.leisure === 'park', 'Park', 6);
    const grocery = pick((t) => /supermarket|convenience|grocery/.test(t.shop ?? ''), 'Grocery', 6);
    const transit = pick((t) => t.highway === 'bus_stop', 'Bus stop', 4);
    const stations = pick((t) => /station|halt|tram_stop|subway_entrance/.test(t.railway ?? ''), 'Station', 4);
    const within = (rows: NearbyPlace[], km: number) => rows.filter((r) => r.distanceKm <= km).length;
    const counts = {
      schools1km: within(schools, 1), parks1km: within(parks, 1),
      grocery1km: within(grocery, 1), transit800m: within(transit, 0.8),
    };
    // Transparent proxies (0-100): counts of everyday destinations
    // within walking distance, capped. Labelled as Findle proxies.
    const walk = Math.min(100, Math.round(counts.grocery1km * 18 + counts.parks1km * 12 + counts.schools1km * 12 + counts.transit800m * 6));
    const transitScore = Math.min(100, Math.round(counts.transit800m * 14 + (stations[0] ? Math.max(0, 40 - stations[0].distanceKm * 12) : 0)));
    const bike = Math.min(100, Math.round(counts.parks1km * 16 + counts.grocery1km * 10 + counts.schools1km * 8 + 10));
    return { available: true, schools, parks, grocery, transit, stations, counts,
      proxies: { walk, transit: transitScore, bike,
        basis: 'Findle proxy from OpenStreetMap counts within 1 km (transit 800 m) — not Walk Score®. Verify routes in person.' } };
  } catch {
    return empty('OpenStreetMap lookup timed out.');
  }
}

const cachedPlaces = unstable_cache(
  async (lat: number, lng: number) => {
    const r = await fetchPlaces(lat, lng);
    if (!r.available) throw new Error('places unavailable, not caching');
    return r;
  },
  ['neighbourhood-places-v1'],
  { revalidate: 86400 },
);

export async function neighbourhoodPlaces(lat?: number, lng?: number, exact = false): Promise<NeighbourhoodPlaces> {
  if (!exact || lat == null || lng == null)
    return empty('Exact address pin not confirmed yet, so nearby places are withheld rather than guessed from an approximate location.');
  const rLat = Math.round(lat * 1000) / 1000;
  const rLng = Math.round(lng * 1000) / 1000;
  try { return await cachedPlaces(rLat, rLng); }
  catch { return fetchPlaces(rLat, rLng); }
}

export interface MarketStats {
  activeCount: number; medianAsking?: number; medianDom?: number;
  priceReducedShare?: number; new7d?: number; checkedLabel: string;
}
export function marketStats(rows: { price?: number; dom?: number; originalPrice?: number; entryTs?: string }[]): MarketStats {
  const prices = rows.map((r) => r.price ?? 0).filter((p) => p > 50000).sort((a, b) => a - b);
  const doms = rows.map((r) => r.dom).filter((d): d is number => d != null).sort((a, b) => a - b);
  const med = (a: number[]) => (a.length ? a[Math.floor(a.length / 2)] : undefined);
  const reduced = rows.filter((r) => r.originalPrice && r.price && r.originalPrice > r.price).length;
  const weekAgo = Date.now() - 7 * 86400e3;
  const new7d = rows.filter((r) => r.entryTs && new Date(r.entryTs).getTime() >= weekAgo).length;
  return {
    activeCount: rows.length,
    medianAsking: med(prices), medianDom: med(doms),
    priceReducedShare: rows.length ? Math.round((reduced / rows.length) * 100) : undefined,
    new7d,
    checkedLabel: `Findle synced MLS® IDX data, checked ${new Date().toLocaleDateString('en-CA')}. Asking prices, not sold prices.`,
  };
}
