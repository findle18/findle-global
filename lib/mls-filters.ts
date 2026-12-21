// Pure helpers for MLS® resale / rental list pagination + filters
// (Phase 0, Dec 16 2026). No React / Supabase imports — unit-tested in
// tests/mls-filters.test.ts. Shared by lib/proptx.ts (list query),
// app/api/mls/pins (map pins must match the list) and the filter UI.
//
// Honesty rules baked in here:
// - Lot filter is lot WIDTH in feet (lot_width_ft, the same field the
//   detail page shows as "35 × 80 ft"). The old UI offered acres
//   (0.1/0.25/0.5) but compared them against a feet/area column, so
//   every lot passed. Legacy acre values in old links are mapped to
//   the nearest width threshold instead of silently matching all.
// - Sq ft filter never drops a home whose exact size was not provided
//   (most condos only carry a size range): known-too-small is excluded,
//   unknown-size stays in and is labelled on the card.
// - Keyword features match listing remarks / structured fields only.
//   No match in the data = not shown for that feature; nothing invented.
import { buildMapUrl } from './map-bbox';

export const MLS_PAGE_SIZE = 18;
export const MLS_MAX_SHOWN = 180; // 10 Load More taps; then narrow filters

/** `shown` param -> how many list rows to render (18, 36, … capped). */
export function parseShown(raw?: string | null): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= MLS_PAGE_SIZE) return MLS_PAGE_SIZE;
  const snapped = Math.ceil(n / MLS_PAGE_SIZE) * MLS_PAGE_SIZE;
  return Math.min(snapped, MLS_MAX_SHOWN);
}

export function nextShown(shown: number): number {
  return Math.min(shown + MLS_PAGE_SIZE, MLS_MAX_SHOWN);
}

/** Load More href: every filter/search/map param preserved, anchor back. */
export function loadMoreHref(path: string, sp: Record<string, string | undefined>, shown: number): string {
  return buildMapUrl(path, sp, { shown: String(nextShown(shown)) }) + '#load-more';
}

/**
 * Lot param -> minimum lot width in feet.
 * New UI values are feet (30/40/50). Legacy acre values (<10, from the
 * old broken filter) map to the closest width threshold.
 */
export function normalizeLotFt(v?: number | null): number | undefined {
  if (v == null || !Number.isFinite(v) || v <= 0) return undefined;
  if (v < 10) return v <= 0.1 ? 30 : v <= 0.25 ? 40 : 50; // legacy acres
  return Math.min(Math.round(v), 500);
}

/** PostgREST or-clause: at least X sq ft, or exact size not provided. */
export function sqftOrClause(sqft: number): string {
  return `building_area_total.gte.${sqft},building_area_total.is.null`;
}

/**
 * PostgREST or-clause: on market at most `days` days, using
 * days_on_market where provided, else original_entry_ts (the same
 * fallback rowToListing uses for the card). Unknown both = excluded.
 */
export function domOrClause(days: number, now: Date = new Date()): string {
  const cutoff = new Date(now.getTime() - days * 86400e3).toISOString();
  return `days_on_market.lte.${days},and(days_on_market.is.null,original_entry_ts.gte."${cutoff}")`;
}

export type KeywordId = 'walkout' | 'legal' | 'ravine' | 'nosidewalk' | 'car3' | 'neargo';

export const KEYWORDS: Record<KeywordId, { label: string; orClause: string }> = {
  walkout: {
    label: 'Walkout basement',
    orClause: 'basement.ilike."%walkout%",basement.ilike."%walk-out%",public_remarks.ilike."%walkout%",public_remarks.ilike."%walk-out%"',
  },
  legal: {
    label: 'Legal basement / suite',
    orClause: 'public_remarks.ilike."%legal basement%",public_remarks.ilike."%legal suite%",public_remarks.ilike."%legal second%",public_remarks.ilike."%legal 2nd%"',
  },
  ravine: {
    label: 'Ravine lot',
    orClause: 'public_remarks.ilike."%ravine%"',
  },
  nosidewalk: {
    label: 'No sidewalk',
    orClause: 'public_remarks.ilike."%no sidewalk%"',
  },
  car3: {
    label: '3-car garage',
    orClause: 'covered_spaces.gte.3,public_remarks.ilike."%3-car%",public_remarks.ilike."%3 car%",public_remarks.ilike."%three-car%",public_remarks.ilike."%three car%"',
  },
  neargo: {
    label: 'Near GO station',
    orClause: 'public_remarks.ilike."%go station%",public_remarks.ilike."%go transit%",public_remarks.ilike."%near go %",public_remarks.ilike."%steps to go%",public_remarks.ilike."%walk to go%"',
  },
};

export const KEYWORD_IDS = Object.keys(KEYWORDS) as KeywordId[];

/** URL param per keyword, e.g. kw_walkout=1 (one param each: no repeats). */
export const keywordParam = (id: KeywordId) => `kw_${id}`;

/** Read active keywords from search params (page) or URLSearchParams (API). */
export function activeKeywords(get: (k: string) => string | null | undefined): KeywordId[] {
  return KEYWORD_IDS.filter((id) => get(keywordParam(id)) === '1');
}

/** "5 min ago" / "3 h ago" / "2 d ago" for the coverage counter. */
export function checkedAgo(iso?: string | null, now: Date = new Date()): string | undefined {
  if (!iso) return undefined;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return undefined;
  const mins = Math.max(0, Math.floor((now.getTime() - t) / 60e3));
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

export type CoverageOpts = {
  /** Set only once the delta cron is actually running (env-gated at the
   *  page); copy must never promise a refresh cadence that is not live. */
  refreshMins?: number;
};

/**
 * Honest coverage counter, e.g.
 * "19,535 active homes on Findle · checked 5 min ago · updates every 15 min".
 * Count is the real filtered DB count; checkedAt is the real last sync/delta
 * time. A stale check is called out instead of hidden. Threshold is
 * 75 min (R3, was 2 h): the 15-min delta lock-skips during the 6h
 * full run, so a kind's checked-at legitimately ages ~50 min then
 * (measured Dec 18 2026); 75 min clears that overlap yet flags a
 * paused/failing sync ~45 min sooner than the old 2 h badge did.
 */
export function coverageText(
  count: number, noun: string, checkedAt?: string | null,
  now: Date = new Date(), opts: CoverageOpts = {},
): string {
  const ago = checkedAgo(checkedAt, now);
  const parts = [`${count.toLocaleString('en-CA')} ${noun} on Findle`];
  if (ago) parts.push(`checked ${ago}`);
  const t = checkedAt ? new Date(checkedAt).getTime() : NaN;
  if (Number.isFinite(t) && now.getTime() - t > 75 * 60e3) {
    parts.push('refresh delayed');
  } else if (opts.refreshMins && opts.refreshMins > 0) {
    parts.push(`updates every ${opts.refreshMins} min`);
  }
  return parts.join(' · ');
}

// ---------------------------------------------------------------------------
// Rental taxonomy (Dec 16 2026 preview). Field audit of the 5,230 active
// synced rentals drove every clause below; nothing is inferred beyond what
// the listing itself states:
// - furnished: structured RESO field, 100% populated
//   (Unfurnished 4,582 / Furnished 440 / Partially 208).
// - unit type: property_sub_type is 100% populated but only names a level
//   for Lower Level (70) / Upper Level (14) / Room (2) / Shared Room (1);
//   condo subtypes cover 2,386. Whole/main/upper/basement/room otherwise
//   exist ONLY as remarks phrases, so those options match explicit
//   "basement apartment"-style wording, never a bare feature mention
//   (a detached home whose remarks mention its basement is not a basement
//   unit). Listings that never state a unit type match no unit filter and
//   the UI says so.
// - pets / utilities: NO structured field in the IDX sync (no pets or
//   utilities column in mls_listings; condo_fee_includes is 0% populated
//   for rentals). Remarks-only: pets-allowed phrasing 55, utilities-
//   included phrasing 151 of 5,230. Filters are labelled "mentioned in
//   the listing" and absence means "not stated", never "not allowed".
export type RentalUnitId = 'whole' | 'upper' | 'main' | 'basement' | 'room' | 'condo';

const remarksLike = (phrases: string[]) =>
  phrases.map((p) => `public_remarks.ilike."%${p}%"`).join(',');

export const RENTAL_UNITS: Record<RentalUnitId, { label: string; orClause: string }> = {
  whole: {
    label: 'Whole home (stated)',
    orClause: remarksLike(['whole house', 'entire house', 'entire home', 'full house', 'whole home', 'entire detached']),
  },
  upper: {
    label: 'Upper unit',
    orClause: `property_sub_type.eq."Upper Level",${remarksLike(['upper unit', 'upper level unit', 'upper floor unit', 'upper level for', 'upper portion'])}`,
  },
  main: {
    label: 'Main floor unit',
    orClause: remarksLike(['main floor unit', 'main level unit', 'main floor suite', 'main level suite', 'main floor apartment', 'main floor for rent', 'main floor for lease', 'main level for']),
  },
  basement: {
    label: 'Basement unit',
    orClause: `property_sub_type.eq."Lower Level",${remarksLike(['basement apartment', 'basement suite', 'basement unit', 'basement for rent', 'basement for lease', 'lower level unit', 'lower unit'])}`,
  },
  room: {
    label: 'Room / shared',
    orClause: `property_sub_type.eq."Room",property_sub_type.eq."Shared Room",${remarksLike(['room for rent', 'room rental', 'shared accommodation', 'room in shared'])}`,
  },
  condo: {
    label: 'Condo unit',
    orClause: 'property_sub_type.ilike."%condo%",property_sub_type.ilike."%co-op%",property_sub_type.ilike."%co-ownership%"',
  },
};

export const RENTAL_UNIT_IDS = Object.keys(RENTAL_UNITS) as RentalUnitId[];

export function parseRentalUnit(raw?: string | null): RentalUnitId | undefined {
  return RENTAL_UNIT_IDS.includes(raw as RentalUnitId) ? (raw as RentalUnitId) : undefined;
}

/** Structured RESO Furnished values present in the feed. */
export const FURNISHED_VALUES = ['Furnished', 'Partially', 'Unfurnished'] as const;
export type FurnishedValue = (typeof FURNISHED_VALUES)[number];
export function parseFurnished(raw?: string | null): FurnishedValue | undefined {
  return FURNISHED_VALUES.includes(raw as FurnishedValue) ? (raw as FurnishedValue) : undefined;
}
export const furnishedLabel = (v: FurnishedValue) =>
  v === 'Partially' ? 'Partially furnished' : v;

/** Remarks-only pets-allowed phrasing; "no pets" listings are excluded. */
export const PETS_OK_OR_CLAUSE = remarksLike([
  'pets allowed', 'pet friendly', 'pets welcome', 'pets considered',
  'pets negotiable', 'small pet', 'dogs allowed', 'cats allowed',
]);
export const PETS_OK_EXCLUSIONS = ['%no pet%', '%pets not%'];

/** Remarks-only utilities-included phrasing. */
export const UTILITIES_INCLUDED_OR_CLAUSE = remarksLike([
  'utilities included', 'all inclusive', 'utilities incl',
  'inclusive of utilities', 'hydro included', 'heat and hydro included',
]);


// ---------------------------------------------------------------------------
// Repair preview (Dec 18, 2026): city normalization + clean search URLs.
// Rental search arrived as ?q=Brampton&city=Brampton&max=&beds=&sort=new
// (form defaults + duplicated city in q), and city variants typed by hand
// ("brampton", "Brampton, ON", "Bramptn") missed the stored city value.
// One normalizer, shared by the page, the query layer and suggestions.
const KNOWN_CITIES = ['Brampton','Mississauga','Toronto','Caledon','Oakville','Milton','Vaughan','Markham','Richmond Hill','Burlington','Whitby','Pickering','Halton Hills','Ajax','Oshawa','Hamilton','Newmarket','Aurora','King','East Gwillimbury','Georgina','Whitchurch-Stouffville','Clarington','Uxbridge','Scugog','Bradford West Gwillimbury','Innisfil','Guelph','Cambridge','Kitchener','Waterloo'];
const CITY_TYPOS: Record<string,string> = { bramptn:'Brampton', brampton:'Brampton', missisagua:'Mississauga', mississauga:'Mississauga', caledn:'Caledon' };
export function normalizeCityInput(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  let s = raw.trim().replace(/\s+/g,' ').replace(/,?\s+(on|ontario)$/i,'').trim();
  if (!s) return undefined;
  const lower = s.toLowerCase();
  if (CITY_TYPOS[lower]) return CITY_TYPOS[lower];
  const known = KNOWN_CITIES.find((c)=>c.toLowerCase()===lower);
  if (known) return known;
  // Title-case unknown places, preserving hyphens/apostrophes; cap length
  // so a pasted paragraph never becomes a city filter.
  s = s.slice(0,60);
  return s.replace(/\b[a-z]/g,(c)=>c.toUpperCase());
}
/** True when q is just the city again (any variant) — q adds nothing. */
export function isCityOnlyQuery(q?: string|null, city?: string|null): boolean {
  const nq = normalizeCityInput(q); const nc = normalizeCityInput(city);
  return Boolean(nq && nc && nq===nc);
}
/**
 * Canonical search params: empties, defaults (sort=new, view=list,
 * shown<=page size) and a q that merely repeats the city are dropped;
 * city is normalized; q trimmed/capped. Returns a plain record so the
 * page can redirect a messy form submission to the clean URL.
 */
export function cleanMlsSearchParams(sp: Record<string,string|undefined>): Record<string,string> {
  const out: Record<string,string> = {};
  const city = normalizeCityInput(sp.city);
  for (const [k,vRaw] of Object.entries(sp)) {
    if (vRaw==null) continue;
    const v = vRaw.trim();
    if (!v) continue;
    if (k==='sort' && v==='new') continue;
    if (k==='view' && v==='list') continue;
    if (k==='shown' && !(Number(v)>MLS_PAGE_SIZE)) continue;
    if (k==='city') { if (city) out.city=city; continue; }
    if (k==='q') {
      const q=v.replace(/\s+/g,' ').slice(0,120);
      if (isCityOnlyQuery(q,city)) continue;
      // A city typed into q with no city filter becomes the city filter.
      const asCity = normalizeCityInput(q);
      if (!city && asCity && KNOWN_CITIES.includes(asCity)) { out.city=asCity; continue; }
      out.q=q; continue;
    }
    out[k]=v;
  }
  return out;
}
export function mlsSearchHref(path:string, sp:Record<string,string|undefined>): string {
  const clean = cleanMlsSearchParams(sp);
  const qs = new URLSearchParams(clean).toString();
  return qs ? `${path}?${qs}` : path;
}
