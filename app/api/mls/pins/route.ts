import { NextResponse } from 'next/server';
import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import { resolvePin, TIER_CODE } from '../../../../lib/mls-map-pins';
import { inBBox } from '../../../../lib/map-bbox';
import { pinLabel, parseBBox } from '../../../../lib/map-bbox';
import { KEYWORDS, PETS_OK_EXCLUSIONS, PETS_OK_OR_CLAUSE, RENTAL_UNITS, UTILITIES_INCLUDED_OR_CLAUSE, activeKeywords, domOrClause, normalizeLotFt, parseFurnished, parseRentalUnit, sqftOrClause } from '../../../../lib/mls-filters';
import { fetchOpenHouses, todayToronto, weekendWindow } from '../../../../lib/open-house';
import { freshnessCutoff } from '../../../../lib/mls-freshness';

// All matching IDX listings as lightweight map pins (Sam Dec 15: map showed
// only the 18 list-page rows). Same filters as /mls + /rentals list, so map
// and list stay in sync. Public display-permitted IDX only; sold/VOW never
// served here. No MLS data to AI. Compact tuples:
// [key, label, lat, lng, approx(0/1), title, brokerage, tier(0 exact/1 postal/2 city),
//  price, address, city, beds, baths, type, mls, photo, sqft, days]
// Card fields ride along so a pin tap opens the bottom listing card with no
// extra fetch; sqft/days are 0/-1 when the feed has none (omitted on card).
// bbox ("Search this area") includes every tier, filtered on the resolved
// pin in JS — approximate pins have no stored coords to filter in SQL, and
// exact-only bbox hid ~97% of homes. Tier counts ride along for the legend.
// Speed Dec 16: uncached pins = ~20 sequential Supabase queries + 2.5MB
// JSON (measured 4.7-9.1s). Cache per filter-set 300s server-side.
async function computePins(search: string) {
  const sp = new URLSearchParams(search);
  const rental = sp.get('kind') === 'rental';
  const num = (v: string | null) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : undefined; };
  const bbox = parseBBox(sp.get('bbox') ?? undefined);
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', { auth: { persistSession: false } });
  const pins: unknown[] = [];
  const tiers = { exact: 0, postal: 0, city: 0 };
  let count = 0;
  let drop = sp.get('drop') === '1';
  // Open-house filter mirrors the list (merged Dec 16): pins honour the
  // same oh=weekend keys; unsynced table = honest empty pins.
  let openHouseKeys: string[] | undefined;
  if (sp.get('oh') === 'weekend') {
    const today = todayToronto();
    const sun = weekendWindow().sun;
    const oh = await fetchOpenHouses(today, sun >= today ? sun : today);
    if (!oh.available) return { pins: [] as unknown[], count: 0, tiers };
    openHouseKeys = [...new Set(oh.rows.map((r) => r.listingKey))];
    if (openHouseKeys.length === 0) return { pins: [] as unknown[], count: 0, tiers };
  }
  // Freshness via sync state (changed-rows-only sync); per-row cutoff fallback.
  const cutoff = await freshnessCutoff(sb, [rental ? 'rental' : 'sale']);
  for (let from = 0; from < 30000; from += 1000) {
    let q = sb.from('mls_listings')
      .select('listing_key,list_price,city,postal_code,latitude,longitude,geo_source', { count: from === 0 ? 'exact' : undefined })
      .eq('status', 'Active').eq('listing_kind', rental ? 'rental' : 'sale');
    if (cutoff) q = q.gte('synced_at', cutoff);
    const city = sp.get('city'); if (city) q = q.ilike('city', `%${city.replace(/[%_]/g, '')}%`);
    // bbox applied after resolvePin below (all tiers, honestly labelled).
    const term = (sp.get('q') ?? '').replace(/[%_,()]/g, '').trim();
    if (term) q = q.or(`address.ilike.%${term}%,city.ilike.%${term}%,postal_code.ilike.%${term}%,listing_key.ilike.%${term}%`);
    const parking = num(sp.get('parking')); if (parking) q = q.gte('parking_total', parking);
    const sqft = num(sp.get('sqft')); if (sqft) q = q.or(sqftOrClause(sqft));
    const lotFt = normalizeLotFt(num(sp.get('lot'))); if (lotFt) q = q.gte('lot_width_ft', lotFt);
    const dom = num(sp.get('dom')); if (dom) q = q.or(domOrClause(dom));
    if (drop) q = q.eq('price_drop', true);
    for (const id of activeKeywords((k) => sp.get(k))) q = q.or(KEYWORDS[id].orClause);
    // Rental taxonomy mirrors lib/proptx.ts list filters (merged Dec 16).
    const unit = parseRentalUnit(sp.get('unit')); if (unit) q = q.or(RENTAL_UNITS[unit].orClause);
    const furnished = parseFurnished(sp.get('furnished')); if (furnished) q = q.eq('furnished', furnished);
    if (sp.get('pets') === '1') { q = q.or(PETS_OK_OR_CLAUSE); for (const x of PETS_OK_EXCLUSIONS) q = q.not('public_remarks', 'ilike', x); }
    if (sp.get('utilities') === '1') q = q.or(UTILITIES_INCLUDED_OR_CLAUSE);
    if (openHouseKeys) q = q.in('listing_key', openHouseKeys);
    const basement = sp.get('basement');
    if (basement === 'finished') q = q.ilike('basement', '%Finished%'); else if (basement) q = q.not('basement', 'is', null);
    const min = num(sp.get('min')); if (min) q = q.gte('list_price', min);
    const max = num(sp.get('max')); if (max) q = q.lte('list_price', max);
    const beds = num(sp.get('beds')); if (beds) q = q.gte('beds', beds);
    const baths = num(sp.get('baths')); if (baths) q = q.gte('baths', baths);
    const type = sp.get('type'); if (type) q = q.ilike('property_sub_type', `%${type.replace(/[%_]/g, '')}%`);
    const { data, count: c, error } = await q.order('listing_key').range(from, from + 999);
    if (error) {
      // Price-drop column not migrated yet: retry pins without it (list
      // page shows the notice); never break the map.
      if (drop && from === 0 && /price_drop|42703|PGRST204|column/i.test(`${error.code ?? ''} ${error.message ?? ''}`)) { drop = false; from = -1000; continue; }
      // Throw so unstable_cache never caches an error-empty result for
      // 300s (Dec 16: DB throttle cached 0 pins after recovery); GET
      // catch retries uncached and a real error still returns empty
      // only via that path's own failure handling below.
      throw new Error('pins query failed');
    }
    if (from === 0) count = c ?? 0;
    for (const r of data ?? []) {
      const p = resolvePin({ ListingKey: r.listing_key, Latitude: r.latitude ?? undefined, Longitude: r.longitude ?? undefined, GeoSource: r.geo_source ?? undefined, City: r.city ?? undefined, PostalCode: r.postal_code ?? undefined });
      if (!p) continue;
      if (bbox && !inBBox(bbox, p.lat, p.lng)) continue;
      tiers[p.tier] += 1;
      const approx = p.precision === 'approximate';
      // Slim tuple only (Dec 19 map fix): card fields fetched on tap via
      // /api/mls/pin-card. [key,label,lat,lng,approx,tierCode,price]
      if (pins.length < 2500) pins.push([r.listing_key, pinLabel(r.list_price, { rental, approximate: approx, fallback: r.city ?? '' }),
        Math.round(p.lat * 1e5) / 1e5, Math.round(p.lng * 1e5) / 1e5, approx ? 1 : 0,
        TIER_CODE[p.tier], r.list_price ?? 0]);
    }
    if (!data || data.length < 1000) break;
  }
  if (bbox) count = pins.length; // in-area count across all tiers
  return { pins, count, tiers, truncated: count > pins.length };
}

const cachedPins = unstable_cache(computePins, ['mls-pins-v3-slim-bbox'], { revalidate: 600, tags: ['mls-listings'] });

export async function GET(req: Request) {
  const search = new URL(req.url).searchParams.toString();
  let failed = false;
  const body = await cachedPins(search).catch(() => computePins(search).catch(() => { failed = true; return { pins: [] as unknown[], count: 0, tiers: { exact: 0, postal: 0, city: 0 } }; }));
  // Dec 16, 2026 4:17 PM: DB throttle during sync made this return
  // error-empty; the unstable_cache fix stopped server-side caching,
  // but the s-maxage header still let the CDN cache 0 pins for
  // 5-15 min after recovery. Empty (error or legit no-match) is
  // never HTTP-cached; errors are 503 so monitors see the failure.
  // Body shape is unchanged — map clients parse JSON and ignore
  // empty pins either way.
  if (failed || body.pins.length === 0) {
    return NextResponse.json(body, { status: failed ? 503 : 200, headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.json(body, { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=600, stale-while-revalidate=1800' } });
}
