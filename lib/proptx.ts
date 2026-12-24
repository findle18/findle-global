// PropTx MLS data, synced to Supabase (agreements ACTIVE Dec 14, 2026:
// IDX #1894919, VOW #1894922, findle.global). Sync runs outside the web app
// (custom.proptx-idx/bin/mls_sync.py, vault tokens); the site only reads tables.
// IDX table is public-read (display-permitted active only). VOW sold table has
// no RLS policies: reads here use the service role and ONLY behind the gated
// /api/mls/sold route (session + VOW terms). Never import sold reads elsewhere.
import { createClient } from '@supabase/supabase-js';
import { timedServerFetch } from './supabase';
import { unstable_cache } from 'next/cache';
import { inBBox, type BBox } from './map-bbox';
import { resolvePin, type PinTier } from './mls-map-pins';
import { KEYWORDS, normalizeCityInput, isCityOnlyQuery, MLS_MAX_SHOWN, PETS_OK_EXCLUSIONS, PETS_OK_OR_CLAUSE, RENTAL_UNITS, UTILITIES_INCLUDED_OR_CLAUSE, domOrClause, normalizeLotFt, sqftOrClause, type FurnishedValue, type KeywordId, type RentalUnitId } from './mls-filters';
import { fetchOpenHouses, todayToronto, weekendWindow } from './open-house';
import { freshnessCutoff, syncFresh, FRESH_WINDOW_MS, type SyncKind } from './mls-freshness';

export type MlsListing = {
  ListingKey: string; ListingId?: string; ListPrice?: number; ClosePrice?: number;
  City?: string; BedroomsTotal?: number; BathroomsTotalInteger?: number;
  PropertyType?: string; PropertySubType?: string; StandardStatus?: string; MlsStatus?: string;
  UnparsedAddress?: string; ListOfficeName?: string; ListAgentFullName?: string;
  ModificationTimestamp?: string; PublicRemarks?: string; PostalCode?: string;
  StateOrProvince?: string; CloseDate?: string; OriginalListPrice?: number;
  Media?: { MediaURL?: string; Order?: number }[];
  LivingArea?: number; YearBuilt?: number; ParkingTotal?: number;
  Latitude?: number; Longitude?: number; DaysOnMarket?: number; ListingKind?: string; Basement?: string; LotWidth?: number; TaxAnnual?: number; CondoFee?: number;
  CityRegion?: string; CrossStreet?: string; LivingAreaRange?: string; LotWidthFt?: number; LotDepthFt?: number;
  RoomsAbove?: number; RoomsBelow?: number; KitchensTotal?: number; BedsAbove?: number; BedsBelow?: number;
  Style?: string; Construction?: string; Heating?: string; Cooling?: string; GarageType?: string; CoveredSpaces?: number;
  ParkingFeatures?: string; TaxYear?: number; CondoFeeIncludes?: string; Amenities?: string; BuildingName?: string;
  Exposure?: string; Balcony?: string; Possession?: string; Occupant?: string; Furnished?: string; Pool?: string;
  Fireplace?: string; Laundry?: string; InteriorFeatures?: string; ApproxAge?: string; OriginalEntryTs?: string;
  VirtualTourUrl?: string; CoListOffice?: string; UnitNumber?: string; Den?: boolean; EnsuiteLaundry?: boolean; GeoSource?: string;
};

type Row = Record<string, unknown>;
const num = (v: unknown) => (v == null ? undefined : Number(v));
export function rowToListing(r: Row): MlsListing {
  const media = Array.isArray(r.media) ? (r.media as string[]) : r.media0 ? [String(r.media0)] : [];
  return {
    ListingKey: String(r.listing_key), ListingId: (r.listing_id as string) ?? undefined,
    ListPrice: num(r.list_price), ClosePrice: num(r.close_price),
    OriginalListPrice: num(r.original_list_price),
    City: (r.city as string) ?? undefined, BedroomsTotal: num(r.beds),
    BathroomsTotalInteger: num(r.baths), PropertyType: (r.property_type as string) ?? undefined,
    PropertySubType: (r.property_sub_type as string) ?? undefined,
    StandardStatus: (r.status as string) ?? undefined, MlsStatus: (r.mls_status as string) ?? undefined,
    UnparsedAddress: (r.address as string) ?? undefined,
    ListOfficeName: (r.list_office_name as string) ?? undefined,
    ListAgentFullName: (r.list_agent_name as string) ?? undefined,
    ModificationTimestamp: (r.modification_ts as string) ?? undefined,
    PublicRemarks: (r.public_remarks as string) ?? undefined,
    PostalCode: (r.postal_code as string) ?? undefined,
    StateOrProvince: (r.province as string) ?? undefined,
    CloseDate: (r.close_date as string) ?? undefined,
    // Speed/broken Dec 16: ~1/3 of first media items are PDF documents
    // (raw:true/...pdf) rendered as <img> = broken card + wasted ~500KB
    // download. Keep image-like media only, order preserved.
    Media: media.filter((u) => !/\.pdf(\?|$)/i.test(u) && !/raw:true/i.test(u)).map((u, i) => ({ MediaURL: u, Order: i })),
    LivingArea: num(r.building_area_total) || undefined,
    YearBuilt: num(r.year_built), ParkingTotal: num(r.parking_total),
    Latitude: num(r.latitude), Longitude: num(r.longitude),
    DaysOnMarket: num(r.days_on_market) ?? (r.original_entry_ts ? Math.max(0, Math.floor((Date.now() - new Date(r.original_entry_ts as string).getTime()) / 86400e3)) : undefined), Basement:(r.basement as string)??undefined, LotWidth:num(r.lot_width), TaxAnnual:num(r.tax_annual), CondoFee:num(r.condo_fee), ListingKind: (r.listing_kind as string) ?? undefined,
    CityRegion: (r.city_region as string) ?? undefined, CrossStreet: (r.cross_street as string) ?? undefined,
    LivingAreaRange: (r.living_area_range as string) ?? undefined, LotWidthFt: num(r.lot_width_ft), LotDepthFt: num(r.lot_depth_ft),
    RoomsAbove: num(r.rooms_above), RoomsBelow: num(r.rooms_below), KitchensTotal: num(r.kitchens_total),
    BedsAbove: num(r.beds_above), BedsBelow: num(r.beds_below), Style: (r.style as string) ?? undefined,
    Construction: (r.construction as string) ?? undefined, Heating: (r.heating as string) ?? undefined,
    Cooling: (r.cooling as string) ?? undefined, GarageType: (r.garage_type as string) ?? undefined,
    CoveredSpaces: num(r.covered_spaces), ParkingFeatures: (r.parking_features as string) ?? undefined,
    TaxYear: num(r.tax_year), CondoFeeIncludes: (r.condo_fee_includes as string) ?? undefined,
    Amenities: (r.amenities as string) ?? undefined, BuildingName: (r.building_name as string) ?? undefined,
    Exposure: (r.exposure as string) ?? undefined, Balcony: (r.balcony as string) ?? undefined,
    Possession: (r.possession as string) ?? undefined, Occupant: (r.occupant as string) ?? undefined,
    Furnished: (r.furnished as string) ?? undefined, Pool: (r.pool as string) ?? undefined,
    Fireplace: (r.fireplace as string) ?? undefined, Laundry: (r.laundry as string) ?? undefined,
    InteriorFeatures: (r.interior_features as string) ?? undefined, ApproxAge: (r.approx_age as string) ?? undefined,
    OriginalEntryTs: (r.original_entry_ts as string) ?? undefined, VirtualTourUrl: (r.virtual_tour_url as string) ?? undefined,
    CoListOffice: (r.co_list_office as string) ?? undefined, UnitNumber: (r.unit_number as string) ?? undefined,
    Den: (r.den as boolean) ?? undefined, EnsuiteLaundry: (r.ensuite_laundry as boolean) ?? undefined,
    GeoSource: (r.geo_source as string) ?? undefined,
  };
}

const COLS = 'listing_kind,synced_at,listing_key,listing_id,list_price,original_list_price,city,address,postal_code,province,beds,baths,property_type,property_sub_type,status,mls_status,list_office_name,list_agent_name,public_remarks,year_built,parking_total,building_area_total,basement,lot_width,tax_annual,condo_fee,days_on_market,latitude,longitude,media,modification_ts,city_region,cross_street,living_area_range,lot_width_ft,lot_depth_ft,rooms_above,rooms_below,kitchens_total,beds_above,beds_below,style,construction,heating,cooling,garage_type,covered_spaces,parking_features,tax_year,condo_fee_includes,amenities,building_name,exposure,balcony,possession,occupant,furnished,pool,fireplace,laundry,interior_features,approx_age,original_entry_ts,virtual_tour_url,co_list_office,unit_number,den,ensuite_laundry,geo_source';
const LIST_COLS = 'furnished,list_agent_name,listing_kind,synced_at,listing_key,listing_id,list_price,original_list_price,city,city_region,address,postal_code,province,beds,baths,property_type,property_sub_type,list_office_name,parking_total,building_area_total,living_area_range,days_on_market,original_entry_ts,latitude,longitude,geo_source,media';
const SOLD_COLS = COLS.replace('original_list_price', 'close_price,close_date').replace(',cross_street,living_area_range,lot_width_ft,lot_depth_ft,rooms_above,rooms_below,kitchens_total,beds_above,beds_below,style,construction,heating,cooling,garage_type,covered_spaces,parking_features,tax_year,condo_fee_includes,amenities,building_name,exposure,balcony,possession,occupant,furnished,pool,fireplace,laundry,interior_features,approx_age,original_entry_ts,virtual_tour_url,co_list_office,unit_number,den,ensuite_laundry,geo_source', '');

export type MlsQuery = { bbox?: BBox; city?: string; q?: string; min?: number; max?: number; beds?: number; baths?: number; type?: string; parking?: number; sqft?: number; basement?: string; lot?: number; sort?: string; sold?: boolean; rental?: boolean; top?: number; key?: string; dom?: number; drop?: boolean; kw?: KeywordId[]; unit?: RentalUnitId; furnished?: FurnishedValue; pets?: boolean; utilities?: boolean; openHouse?: 'weekend' | 'upcoming'; office?: string; agent?: string; region?: string; anyKind?: boolean };

export type MlsResult = { configured: boolean; listings: MlsListing[]; count: number; checkedAt?: string; filterWarning?: string; error?: string; tiers?: Record<PinTier, number> };
async function fetchListingsUncached(kind: 'idx' | 'vow', oIn: MlsQuery, dropEnabled = true): Promise<MlsResult> {
  // Repair preview: normalize city variants once, here, so every caller
  // (rentals, resale, pins, detail similar) queries the stored value.
  const city = normalizeCityInput(oIn.city);
  const o: MlsQuery = { ...oIn, city, q: isCityOnlyQuery(oIn.q, city) ? undefined : oIn.q?.trim().slice(0,120) || undefined };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const key = kind === 'vow' ? process.env.SUPABASE_SERVICE_ROLE_KEY : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { configured: false as const, listings: [] as MlsListing[], count: 0, checkedAt: undefined as string | undefined, filterWarning: undefined as string | undefined };
  const sb = createClient(url, key, { auth: { persistSession: false }, global: { fetch: timedServerFetch } });
  // Open house filter: keys come from mls_open_houses (PropTx OpenHouse
  // resource). Until the sync fills that table this returns an honest
  // empty result with a warning - never remarks-scraped or sample times.
  let openHouseKeys: string[] | undefined;
  if (kind === 'idx' && o.openHouse) {
    const today = todayToronto();
    const to = o.openHouse === 'weekend' ? weekendWindow().sun : today;
    const oh = await fetchOpenHouses(today, to >= today ? to : today);
    if (!oh.available) return { configured: true as const, listings: [] as MlsListing[], count: 0, checkedAt: undefined as string | undefined, filterWarning: 'Open house times are not in Findle\'s synced MLS® feed yet, so this filter cannot show homes yet. It switches on once the open-house sync is live.' };
    openHouseKeys = [...new Set(oh.rows.map((r) => r.listingKey))];
    if (openHouseKeys.length === 0) return { configured: true as const, listings: [] as MlsListing[], count: 0, checkedAt: undefined as string | undefined, filterWarning: undefined as string | undefined };
  }
  let q = sb.from(kind === 'vow' ? 'mls_sold_listings' : 'mls_listings')
    .select(kind === 'vow' ? SOLD_COLS : o.key ? COLS : o.bbox ? 'listing_key,synced_at,city,postal_code,latitude,longitude,geo_source' : LIST_COLS, { count: 'exact' });
  // Freshness: hide stale rows if sync lapses (refresh at least every 24h).
  // Changed-rows-only sync: unchanged rows keep an old synced_at, so the
  // gate is mls_sync_state.last_full_at per kind; per-row cutoff is the
  // fallback when state is missing/stale (lib/mls-freshness.ts). Detail
  // (key) lookups post-check below once the row's kind is known.
  const stateKinds: SyncKind[] = kind === 'vow' ? ['vow'] : o.anyKind ? ['sale', 'rental'] : [o.rental ? 'rental' : 'sale'];
  if (!o.key) {
    const cutoff = await freshnessCutoff(sb, stateKinds);
    if (cutoff) q = q.gte('synced_at', cutoff);
  }
  if (kind === 'idx') { q = q.eq('status', 'Active'); if (!o.key && !o.anyKind) q = q.eq('listing_kind', o.rental ? 'rental' : 'sale'); } // sold/terminated/expired never shown; rentals separate from resale
  if (o.key) q = q.eq('listing_key', o.key);
  // My Listings (Dec 16 preview): listing brokerage / listing agent name
  // filters on the same synced IDX table. Display-off rows never enter
  // this table (sync keeps display-permitted active only); sold/expired
  // are excluded by the Active status filter above.
  if (o.office) q = q.ilike('list_office_name', `%${o.office.replace(/[%_]/g, '')}%`);
  if (o.agent) q = q.ilike('list_agent_name', `%${o.agent.replace(/[%_]/g, '')}%`);
  if (openHouseKeys) q = q.in('listing_key', openHouseKeys);
  if (o.city) q = q.ilike('city', `%${o.city.replace(/[%_]/g, '')}%`);
  if (o.region) q = q.ilike('city_region', `%${o.region.replace(/[%_]/g, '')}%`);
  // "Search this area": IDX includes exact+postal+city tiers (filtered on
  // the resolved pin below; approximate pins have no stored coords for SQL).
  // VOW sold stays exact-only behind its gate.
  if (o.bbox && kind === 'vow') q = q.gte('latitude', o.bbox.minLat).lte('latitude', o.bbox.maxLat)
    .gte('longitude', o.bbox.minLng).lte('longitude', o.bbox.maxLng)
    .or('geo_source.is.null,geo_source.eq.address');
  if (o.q) { const t=o.q.replace(/[%_,()]/g,'').trim(); if(t) q=q.or(`address.ilike.%${t}%,city.ilike.%${t}%,postal_code.ilike.%${t}%,listing_key.ilike.%${t}%`); }
  if (o.parking) q=q.gte('parking_total',o.parking);
  // Sq ft: exclude known-too-small, keep unknown-size (most condos carry
  // only a size range, no exact area) — labelled on the card, never dropped.
  if (o.sqft) q=q.or(sqftOrClause(o.sqft));
  // Lot: minimum lot WIDTH in feet (lot_width_ft). Old UI compared acres
  // against a feet/area column so everything passed. Sold table has no
  // lot_width_ft (sync strips it), so the lot filter is IDX-only.
  const lotFt = kind === 'idx' ? normalizeLotFt(o.lot) : undefined;
  if (lotFt) q=q.gte('lot_width_ft',lotFt);
  if (o.basement==='finished') q=q.ilike('basement','%Finished%'); else if (o.basement) q=q.not('basement','is',null);
  if (kind === 'idx') {
    if (o.dom) q=q.or(domOrClause(o.dom));
    // Price-reduced: generated column (original > current); PostgREST
    // cannot compare two columns. Migration 20261216_phase0_mls_price_drop.
    if (o.drop && dropEnabled) q=q.eq('price_drop',true);
    for (const id of o.kw ?? []) q=q.or(KEYWORDS[id].orClause);
    // Rental taxonomy (Dec 16 preview): unit/pets/utilities match what the
    // listing states (subtype or explicit remarks phrasing); furnished is
    // the structured RESO field. See lib/mls-filters.ts field audit.
    if (o.unit) q=q.or(RENTAL_UNITS[o.unit].orClause);
    if (o.furnished) q=q.eq('furnished',o.furnished);
    if (o.pets) { q=q.or(PETS_OK_OR_CLAUSE); for (const x of PETS_OK_EXCLUSIONS) q=q.not('public_remarks','ilike',x); }
    if (o.utilities) q=q.or(UTILITIES_INCLUDED_OR_CLAUSE);
  }
  const priceCol = kind === 'vow' ? 'close_price' : 'list_price';
  if (o.min) q = q.gte(priceCol, o.min);
  if (o.max) q = q.lte(priceCol, o.max);
  if (o.beds) q = q.gte('beds', o.beds);
  if (o.baths) q = q.gte('baths', o.baths);
  if (o.type) q = q.ilike('property_sub_type', `%${o.type.replace(/[%_]/g, '')}%`);
  const sortCol = o.sort==='price-asc'||o.sort==='price-desc' ? (kind==='vow'?'close_price':'list_price') : o.sort==='beds' ? 'beds' : o.sort==='dom' ? 'days_on_market' : (kind==='vow'?'close_date':'modification_ts');
  // Secondary listing_key order: stable pages for Load More (no dupes/gaps
  // when sort values tie between taps).
  const ascending = o.sort==='price-asc'||o.sort==='dom';
  // Dec 17, 2026 MAP_ALERT features=0: ORDER BY modification_ts DESC
  // NULLS LAST cannot use mls_listings_kind_status_mod_idx (DESC =
  // NULLS FIRST in Postgres), so the unfiltered sale query seq-scanned
  // all ~32k wide rows (5-7s) and intermittently hit the DB statement
  // timeout -> error -> homepage map 503/empty. modification_ts is
  // never null in the synced feed (verified Dec 17: 0 nulls sale +
  // rental), so NULLS FIRST is a no-op ordering-wise and restores the
  // index scan. Other sort columns keep NULLS LAST.
  const nullsFirst = sortCol === 'modification_ts';
  if (kind === 'idx' && o.bbox && !o.key) {
    // Light scan (pin fields only, same filters/sort), tier-filter in JS,
    // then fetch full card rows for the page slice only.
    const tiers: Record<PinTier, number> = { exact: 0, postal: 0, city: 0 };
    const inArea: string[] = [];
    let checkedAt: string | undefined;
    for (let from = 0; from < 30000; from += 1000) {
      const { data: rows, error: scanErr } = await q
        .order(sortCol, { ascending, nullsFirst })
        .order('listing_key', { ascending: true })
        .range(from, from + 999);
      if (scanErr) {
        if (o.drop && dropEnabled && /price_drop|42703|PGRST204|column/i.test(`${scanErr.code ?? ''} ${scanErr.message ?? ''}`)) {
          const r = await fetchListingsUncached(kind, o, false);
          return { ...r, filterWarning: 'The price-reduced filter is not available yet — showing all homes matching your other filters.' };
        }
        return { configured: true as const, listings: [] as MlsListing[], count: 0, checkedAt: undefined as string | undefined, filterWarning: undefined as string | undefined, error: 'Listings temporarily unavailable' };
      }
      for (const r of rows ?? []) {
        const row = r as unknown as Row;
        const sync = row.synced_at as string | undefined;
        if (sync && (!checkedAt || sync > checkedAt)) checkedAt = sync;
        const pin = resolvePin({ ListingKey: String(row.listing_key), Latitude: num(row.latitude), Longitude: num(row.longitude), GeoSource: (row.geo_source as string) ?? undefined, City: (row.city as string) ?? undefined, PostalCode: (row.postal_code as string) ?? undefined });
        if (pin && inBBox(o.bbox, pin.lat, pin.lng)) { tiers[pin.tier] += 1; inArea.push(String(row.listing_key)); }
      }
      if (!rows || rows.length < 1000) break;
    }
    const pageKeys = inArea.slice(0, Math.min(o.top ?? 18, MLS_MAX_SHOWN));
    let listings: MlsListing[] = [];
    if (pageKeys.length) {
      const { data: full } = await sb.from('mls_listings').select(LIST_COLS).in('listing_key', pageKeys);
      const byKey = new Map((full ?? []).map((r) => [String((r as unknown as Row).listing_key), r]));
      listings = pageKeys.flatMap((k) => { const r = byKey.get(k); if (!r) return []; const l = rowToListing(r as unknown as Row); if (l.Media) l.Media = l.Media.slice(0, 1); return [l]; });
    }
    return { configured: true, listings, count: inArea.length, checkedAt, tiers, filterWarning: undefined as string | undefined };
  }
  q = q.order(sortCol, { ascending, nullsFirst })
       .order('listing_key', { ascending: true })
       .limit(Math.min(o.top ?? 18, MLS_MAX_SHOWN));
  const { data, count, error } = await q;
  if (error) {
    // Price-drop column not migrated yet: retry without it and say so,
    // rather than breaking the whole list or silently ignoring the filter.
    if (o.drop && dropEnabled && /price_drop|42703|PGRST204|column/i.test(`${error.code ?? ''} ${error.message ?? ''}`)) {
      const r = await fetchListingsUncached(kind, o, false);
      return { ...r, filterWarning: 'The price-reduced filter is not available yet — showing all homes matching your other filters.' };
    }
    return { configured: true as const, listings: [] as MlsListing[], count: 0, checkedAt: undefined as string | undefined, filterWarning: undefined as string | undefined, error: 'Listings temporarily unavailable' };
  }
  if (o.key && (data ?? []).length) {
    // Detail freshness post-check (kind known only from the row): show the
    // home when its kind's full sync reconciled within 48h, or when the
    // row itself synced within 48h (pre-change rule as fallback).
    const row = (data ?? [])[0] as unknown as Row;
    const rowKind: SyncKind = kind === 'vow' ? 'vow' : row.listing_kind === 'rental' ? 'rental' : 'sale';
    const rowSynced = row.synced_at ? new Date(row.synced_at as string).getTime() : 0;
    if (!(await syncFresh(sb, [rowKind])) && Date.now() - rowSynced >= FRESH_WINDOW_MS) {
      return { configured: false as const, listings: [] as MlsListing[], count: 0, checkedAt: undefined as string | undefined, filterWarning: undefined as string | undefined };
    }
  }
  const listings = (data ?? []).map((r) => { const l = rowToListing(r as unknown as Row); if (!o.key && l.Media) l.Media = l.Media.slice(0, 1); return l; });
  // Coverage counter freshness: the sync-state row (last full/delta check,
  // migration 20261216_mls_sync_state) when it exists; otherwise newest
  // sync time among the rows shown. Delta runs only touch changed rows, so
  // row synced_at alone would understate how recently the feed was checked.
  let checkedAt = (data ?? []).reduce<string | undefined>((m, r) => {
    const s = (r as unknown as Row).synced_at as string | undefined;
    return s && (!m || s > m) ? s : m;
  }, undefined);
  if (kind === 'idx' && !o.key) {
    try {
      const { data: st } = await sb.from('mls_sync_state')
        .select('last_checked_at').eq('kind', o.rental ? 'rental' : 'sale').maybeSingle();
      const s = (st as { last_checked_at?: string } | null)?.last_checked_at;
      if (s && (!checkedAt || s > checkedAt)) checkedAt = s;
    } catch { /* table not migrated yet — row-based fallback above stands */ }
  }
  return { configured: listings.length > 0 || (count ?? 0) > 0, listings, count: count ?? listings.length, checkedAt, filterWarning: undefined as string | undefined };
}

export const fmtPrice = (n?: number) => (n ? `$${n.toLocaleString('en-CA')}` : 'Price on request');
export const MLS_DISCLAIMER = 'Operated by Sam Sharma, REALTOR®, Century 21 Property Zone Realty Inc., Brokerage. The listing brokerage is shown on every listing. MLS® listing data is provided under an approved IDX/VOW agreement for personal, non-commercial use only, for consumers with a bona fide interest in buying, selling or leasing real estate. Information is deemed reliable but not guaranteed. This display is not a complete reflection of all properties available through the MLS® System. Not intended to solicit buyers or sellers currently under written agreement. Listing data is refreshed at least every 24 hours; sold, leased, terminated, expired and suspended listings are removed. For corrections or removal requests contact connect@findle.global.';

const cachedIdx = unstable_cache(
  async (o: MlsQuery) => { const r = await fetchListingsUncached('idx', o); if (r.error) throw new Error('MLS error result, not caching'); if (r.count === 0) throw new Error('empty MLS result, not caching'); return r; },
  ['mls-idx-listings-v10-my-listings'],
  { revalidate: 300, tags: ['mls-listings'] },
);
export async function fetchListings(kind: 'idx' | 'vow', o: MlsQuery) {
  // Build phase (2026-12-17): MLS pages prerender at build; when Supabase
  // throttles, each query burns the 10s fetch timeout and retries in
  // cachedIdx, blowing the 180s static timeout (/my-listings) and killing
  // deploys. Skip DB at build — dynamic MLS pages render fresh per
  // request and /my-listings ISR-revalidates every 300s at runtime.
  if (process.env.NEXT_PHASE === 'phase-production-build') {
    return { configured: false as const, listings: [] as MlsListing[], count: 0, checkedAt: undefined as string | undefined, filterWarning: undefined as string | undefined };
  }
  // IDX public data: 2-min server cache kills cold DB/TTFB spikes; sync is 6h.
  // VOW sold stays uncached behind its gated route.
  if (kind !== 'idx') return fetchListingsUncached(kind, o);
  try { return await cachedIdx(o); } catch {
    const r = await fetchListingsUncached('idx', o);
    // Zero-on-error repair: a failed rental query retries once and, if it
    // still fails, returns error set — callers must show "temporarily
    // unavailable", never "0 rentals match".
    if (r.error && o.rental) {
      const retry = await fetchListingsUncached('idx', o);
      return retry.error ? { ...retry, count: 0, listings: [] } : retry;
    }
    return r;
  }
}
