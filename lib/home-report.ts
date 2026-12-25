// Home Report (Dec 19, 2026, Sam audit): result BEFORE contact.
// The only public estimate is an ASKING-price range from active IDX
// comparable listings, computed with the existing Findle Estimate CMA
// logic (lib/purchase-test estimateFromComps, withheld under 8 comps).
// Asking prices are never presented as market value or closed/sold
// prices. Sold data stays VOW sign-in only and is never read here.
// Equity / sale proceeds are unknown (mortgage balance, costs and
// taxes are not collected) and are never included or implied.
import { estimateFromComps, MIN_COMPS, type CompHome } from './purchase-test';

export const HOME_REPORT_TYPES = ['Detached', 'Semi-Detached', 'Townhouse', 'Condo'] as const;
export type HomeReportType = (typeof HOME_REPORT_TYPES)[number];

export interface HomeReportFacts {
  address: string;
  unit?: string;
  city: string;
  type: HomeReportType;
  beds: number;
  baths: number;
  sqft?: number;
  condition?: string;
  timeline?: string;
  postalCode?: string;
}

export interface HomeReportCompRow {
  listing_key: string;
  listing_id?: string | null;
  address?: string | null;
  city?: string | null;
  list_price?: number | string | null;
  beds?: number | string | null;
  baths?: number | string | null;
  building_area_total?: number | string | null;
  property_sub_type?: string | null;
  list_office_name?: string | null;
  latitude?: number | string | null;
  longitude?: number | string | null;
  postal_code?: string | null;
  city_region?: string | null;
}

export interface HomeReportEstimate {
  low: number;
  high: number;
  compsUsed: number;
  confidence: 'High' | 'Medium' | 'Low';
  basis: 'asking';
}

export interface HomeReportResult {
  estimate: HomeReportEstimate | null;
  compsFound: number;
  reason: string;
  comps: {
    key: string;
    address: string | null;
    askingPrice: number;
    beds: number | null;
    baths: number | null;
    sqft: number | null;
    brokerage: string | null;
    mls: string;
  }[];
}

const num = (v: unknown): number | undefined => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
const clean = (v: unknown, max = 160): string =>
  typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '';

/** Validate user-confirmed facts. Returns null when anything needed
 *  for an honest comparable pool is missing/invalid — the caller then
 *  shows "not enough verified data" with no number. */
export function parseHomeReportFacts(raw: unknown): HomeReportFacts | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  const address = clean(b.address, 200);
  const city = clean(b.city, 80);
  const type = HOME_REPORT_TYPES.find(
    (t) => t.toLowerCase() === clean(b.type, 40).toLowerCase(),
  );
  const beds = Number(b.beds);
  const baths = Number(b.baths);
  const sqft = b.sqft === '' || b.sqft == null ? undefined : Number(b.sqft);
  if (address.length < 5 || city.length < 2 || !type) return null;
  if (!Number.isInteger(beds) || beds < 1 || beds > 8) return null;
  if (!Number.isFinite(baths) || baths < 1 || baths > 8) return null;
  if (sqft !== undefined && (!Number.isFinite(sqft) || sqft < 200 || sqft > 30000)) return null;
  return {
    address,
    unit: clean(b.unit, 40) || undefined,
    city,
    type,
    beds,
    baths,
    sqft,
    condition: clean(b.condition, 40) || undefined,
    timeline: clean(b.timeline, 40) || undefined,
    postalCode: (clean(b.postalCode, 12).match(/[A-Za-z]\d[A-Za-z]\s?\d[A-Za-z]\d/)?.[0]
      ?? address.match(/[A-Za-z]\d[A-Za-z]\s?\d[A-Za-z]\d/)?.[0])?.toUpperCase(),
  };
}

/** Classify an MLS property_sub_type into the Home Report type list.
 *  Semi-Detached must be tested before Detached (it contains it). */
export function classifySubtype(subType: string | null | undefined): HomeReportType | null {
  const s = (subType ?? '').toLowerCase();
  if (!s) return null;
  if (s.includes('semi')) return 'Semi-Detached';
  if (s.includes('detached')) return 'Detached';
  if (s.includes('town') || s.includes('row')) return 'Townhouse';
  if (s.includes('condo') || s.includes('apartment') || s.includes('co-op')) return 'Condo';
  return null;
}

const normAddr = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/** Build the comparable pool: same city (caller queries it), same home
 *  type, asking price present, subject's own listing excluded.
 *  Tier 1 is beds ±1; tier 2 (only if tier 1 is under the gate) is
 *  same type any beds — the CMA adjustment handles bed/bath/size. */
export function selectHomeReportComps(
  facts: HomeReportFacts,
  rows: HomeReportCompRow[],
): CompHome[] {
  const subject = normAddr(facts.address);
  const pool: CompHome[] = [];
  for (const r of rows) {
    const price = num(r.list_price);
    if (!price || price <= 50000) continue;
    if (classifySubtype(r.property_sub_type) !== facts.type) continue;
    // Never use the subject home itself as its own comparable.
    if (r.address && subject && normAddr(r.address).startsWith(subject)) continue;
    pool.push({
      key: String(r.listing_key),
      price,
      beds: num(r.beds),
      baths: num(r.baths),
      sqft: num(r.building_area_total),
      lat: num(r.latitude),
      lng: num(r.longitude),
      address: r.address ?? undefined,
      brokerage: r.list_office_name ?? undefined,
      mls: r.listing_id ?? String(r.listing_key),
      sold: false, city: r.city ?? undefined, neighbourhood: r.city_region ?? undefined, postalCode: r.postal_code ?? undefined,
    });
  }
  const nearBeds = pool.filter(
    (c) => c.beds == null || Math.abs(c.beds - facts.beds) <= 1,
  );
  return nearBeds.length >= MIN_COMPS ? nearBeds : pool;
}

export function homeReportEstimate(
  facts: HomeReportFacts,
  rows: HomeReportCompRow[],
): HomeReportResult {
  const comps = selectHomeReportComps(facts, rows);
  if (comps.length < MIN_COMPS) {
    return {
      estimate: null,
      compsFound: comps.length,
      reason:
        `Not enough verified data: only ${comps.length} comparable active ` +
        `${facts.type.toLowerCase()} listing${comps.length === 1 ? '' : 's'} in ${facts.city} ` +
        `on file, and Findle needs at least ${MIN_COMPS} before showing any range. ` +
        `No number is shown rather than inventing one.`,
      comps: [],
    };
  }
  // Subject price is unknown — that is the question. estimateFromComps
  // also computes a verdict/gap against a subject price; those are
  // stripped here and never exposed. Only the range is returned.
  const est = estimateFromComps(
    { price: 0, beds: facts.beds, baths: facts.baths, sqft: facts.sqft, city: facts.city, postalCode: facts.postalCode },
    comps,
  );
  if (!est.ok || est.low == null || est.high == null) {
    return {
      estimate: null,
      compsFound: est.compsUsed,
      reason:
        'Not enough verified data to show a range for this home yet. ' +
        'No number is shown rather than inventing one.',
      comps: [],
    };
  }
  return {
    estimate: {
      low: est.low,
      high: est.high,
      compsUsed: est.compsUsed,
      confidence: est.confidence,
      basis: 'asking',
    },
    compsFound: est.compsUsed,
    reason:
      `Range from the asking prices of ${est.compsUsed} comparable active listings ` +
      `in your neighbourhood in ${facts.city}, adjusted for beds, baths${facts.sqft ? ' and size where sq ft is on file' : ''} ` +
      `with the Findle Estimate CMA logic. Asking prices are what sellers are ` +
      `asking — not closed sale prices and not a market-value appraisal.`,
    comps: est.comps.map((c) => ({
      key: c.key,
      address: c.address ?? null,
      askingPrice: c.price,
      beds: c.beds ?? null,
      baths: c.baths ?? null,
      sqft: c.sqft ?? null,
      brokerage: c.brokerage ?? null,
      mls: c.mls ?? c.key,
    })),
  };
}

export const HOME_REPORT_DISCLAIMERS = [
  'Asking-price range only — not an appraisal, not market value, and not a closed/sold price.',
  'Closed sale prices are registered-client (VOW) data: sign in with a free account and accept the VOW terms to view sold history. Sold prices are never shown publicly or emailed.',
  'Equity and sale proceeds are not included: your mortgage balance, selling costs and taxes are unknown to Findle, so no equity or net-proceeds figure is shown.',
  'Based on the facts you confirmed, which Findle has not verified against title or MPAC records. Condition and renovations can move a real sale price outside this range.',
] as const;
