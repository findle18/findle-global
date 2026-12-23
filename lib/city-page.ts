// City landing-page data access (2026-11-22, P2 audit fix).
//
// The audit found /cities/brampton, /city/brampton and /brampton all
// 404 — the only "city pages" were /directory?city=X filter views, so
// Findle's #1 market had no real landing page. This module is the one
// data path for app/cities/[city]: it resolves a URL slug to the stored
// city value, reads that city's rows ONCE per request (React cache(),
// the lib/counts.ts pattern) and derives every number the page prints
// from those rows — counts, the displayStatus() split, the lowest
// published starting price and the builder / home-type mix are computed,
// never hardcoded, so the copy can never go stale the way hardcoded
// city copy did before (see lib/city-content.ts header).
//
// A city resolves only when it has rows: an unknown slug returns null
// and the route 404s. No facts are invented here — a home type is
// counted only when the row's own text names it (typeSignal, the shared
// directory/AI policy in lib/project-matching), and the lowest price
// uses parseExactLeadingPrice, which refuses decade-band floors
// ("$600,000s") as exact prices.
import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { supabase } from './supabase';
import { displayStatus, type DisplayStatus } from './status';
import { parseExactLeadingPrice, typeSignal } from './project-matching';
import { projectAbsoluteUrl } from './project-url';
import {
  canonicalCitySlug,
  displayNameForSlug,
  provinceForSlug,
  storedValuesForSlug,
} from './city-slugs';

export interface CityListingRow {
  id: string;
  slug?: string | null;
  title: string;
  price_text: string;
  beds_text: string;
  sqft_text: string;
  image_url: string;
  video_url?: string | null;
  city: string;
  developer: string;
  selling_status: string;
  neighborhood?: string | null;
  created_at?: string | null;
  /** Deposit lines as stored (text[] in the DB) — empty array when none. */
  deposit_list?: string[] | null;
  /** Highlight lines — occupancy year source for Phase 5 city hubs. */
  highlights?: string[] | null;
}

export interface CityPageData {
  /** Display name, title-cased from the slug ("Richmond Hill"). */
  cityName: string;
  /** Stored city value the rows were matched on ("BRAMPTON" query → rows carry "Brampton"). */
  storedCity: string;
  /** URL slug ("brampton", "richmond-hill"). */
  slug: string;
  /** 'Ontario' or 'Alberta' (D1) — drives titles, H1s and labels. */
  province: string;
  /** All of the city's rows, Selling first, then Registration /
   *  Coming soon, then the rest; newest first inside each group. */
  listings: CityListingRow[];
  total: number;
  /** Row counts per shared display status (lib/status.ts). */
  statusCounts: Record<DisplayStatus, number>;
  /** Rows carrying an exact published starting price. */
  pricedCount: number;
  /** Rows with no published price ("Pricing TBA" / blank / band-only). */
  unpricedCount: number;
  /** Rows literally listed "Pricing TBA" (or blank) — the only rows
   *  copy may call TBA. Pickering fix 2026-12-10: Bloom Park's range
   *  text ("Towns from $600s; detached ~$1M+") is not TBA. */
  tbaCount: number;
  /** Unpriced rows that publish a price range/band instead of an
   *  exact starting price (unpricedCount - tbaCount). */
  rangeCount: number;
  /** Lowest exact published starting price, or null when none exists. */
  lowestPrice: number | null;
  /** Title of the project carrying that lowest price, or null. */
  lowestPriceTitle: string | null;
  // C3 (Phase C, 2026-12-01) — Price Ranges Tracker method (§2.3): the
  // starting price is the smallest $ figure of $50,000 or more in
  // price_text, K/M suffixes expanded, "$700s"-style shorthand bands
  // excluded. The median pass counts with THIS parser, not with
  // parseExactLeadingPrice — the two disagree on decade-band rows — so
  // the priced count is exposed separately as trackerPricedCount.
  /** Upper median starting price over tracker-parseable rows, or null. */
  medianPrice: number | null;
  /** Rows with a tracker-parseable starting price. */
  trackerPricedCount: number;
  /** Smallest / largest tracker-parseable starting price, or null. */
  minPrice: number | null;
  maxPrice: number | null;
  /** Rows carrying any deposit information (non-empty deposit_list). */
  depositInfoCount: number;
  /** Rows with a stated deposit total (Deposit Tracker §2.4 method). */
  depositStatedTotalCount: number;
  /** Distinct builder names present, most projects first. */
  builders: { name: string; count: number }[];
  /** Home types the rows' own text names, most projects first. */
  homeTypes: { type: string; label: string; labelSingular: string; count: number }[];
}

const LIST_SELECT =
  'id, slug, title, price_text, beds_text, sqft_text, image_url, video_url, city, developer, selling_status, neighborhood, created_at, deposit_list, highlights';

const TYPE_LABELS: Record<string, { plural: string; singular: string }> = {
  town: { plural: 'Townhomes', singular: 'Townhome' },
  condo: { plural: 'Condos', singular: 'Condo' },
  detached: { plural: 'Detached homes', singular: 'Detached home' },
  commercial: { plural: 'Commercial', singular: 'Commercial' },
};

// Selling first: buyers land on the page for what they can buy now.
// Registration / Coming soon next (the launch pipeline), then the rest
// (sold out / on hold) as history.
const STATUS_RANK: Record<DisplayStatus, number> = {
  SELLING: 0,
  REGISTRATION: 1,
  COMING_SOON: 2,
  RESALE: 3,
  ON_HOLD: 4,
  SOLD_OUT: 5,
  CANCELLED: 6,
};

/** "richmond-hill" → "Richmond Hill". Stored city values are title- or
 *  upper-case municipality names, so this reconstruction + an ilike
 *  exact match resolves every city currently in the table. */
export function cityNameFromSlug(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export function citySlug(city: string): string {
  return city.trim().toLowerCase().replace(/\s+/g, '-');
}

const fetchCityPageDataUncached = cache(
  async (slugParam: string): Promise<CityPageData | null> => {
    // B1 (Phase B): the slug is canonicalised through the slug map, so
    // legacy/merged spellings (/cities/bradford, /cities/stouffville,
    // /cities/etobicoke) resolve to their canonical city, and merged
    // cities read ALL their stored values (Bradford + Bradford West
    // Gwillimbury rows together).
    const slug = canonicalCitySlug(slugParam.trim().toLowerCase());
    if (!slug) return null;
    const storedValues = storedValuesForSlug(slug);
    const { data, error } = await supabase
      .from('c21_portal_listings')
      .select(LIST_SELECT)
      .in('city', storedValues)
      .limit(1000);
    if (error || !data || data.length === 0) {
      // Dec 23, 2026: accented stored values may differ in case from
      // the override map ('SAINT JÉRÔME' vs 'Saint Jérôme') and .in()
      // is case-sensitive — retry each known stored value with ilike
      // (exact match, no wildcards) before giving up.
      for (const value of storedValues) {
        const retryValue = await supabase
          .from('c21_portal_listings')
          .select(LIST_SELECT)
          .ilike('city', value)
          .limit(1000);
        if (!retryValue.error && retryValue.data && retryValue.data.length > 0) {
          return buildCityPageData(slug, retryValue.data as CityListingRow[]);
        }
      }
      // Fall back to the old ilike path for values whose stored case
      // differs from the map (e.g. all-caps rows): never 404 a city
      // that has rows under a different case spelling.
      const candidate = cityNameFromSlug(slug);
      const retry = await supabase
        .from('c21_portal_listings')
        .select(LIST_SELECT)
        .ilike('city', candidate)
        .limit(1000);
      if (!retry.error && retry.data && retry.data.length > 0) {
        return buildCityPageData(slug, retry.data as CityListingRow[]);
      }
      // B1 fix (preview testing, Nov 30): hyphenated stored names
      // ('Adjala-Tosorontio', 'Niagara-on-the-Lake') reconstruct with
      // spaces, so both lookups above miss and the page 404s — those
      // 404s pre-date Phase B on production, but B1 lists the slugs in
      // the sitemap, so they must resolve. ilike is case-insensitive,
      // so the raw slug matches the stored hyphenated spelling exactly
      // (no wildcards — never a substring match).
      const retryHyphen = await supabase
        .from('c21_portal_listings')
        .select(LIST_SELECT)
        .ilike('city', slug)
        .limit(1000);
      if (retryHyphen.error || !retryHyphen.data || retryHyphen.data.length === 0) return null;
      return buildCityPageData(slug, retryHyphen.data as CityListingRow[]);
    }

    const rows = data as CityListingRow[];
    return buildCityPageData(slug, rows);
  },
);
// Phase 5: public city data cached 5 min across requests (no user data in
// CityPageData — listings/counts only), so ?status= views and repeat
// visits skip the Supabase read. Price changes show within 5 minutes.
export const fetchCityPageData = unstable_cache(
  async (slug: string) => fetchCityPageDataUncached(slug),
  ['city-page-data'],
  { revalidate: 300, tags: ['city-page-data'] },
);

// C3 (Phase C, 2026-12-01) — Price Ranges Tracker method
// (app/research/ontario-price-ranges/page.tsx, findle-data.md §2.3).
// Starting price = smallest $ figure of $50,000 or more in the price
// text, K/M suffixes expanded, "$700s"-style shorthand bands skipped
// (a $ amount immediately followed by 's'). Ported verbatim from the
// tracker so the city median and the tracker median can never drift
// apart by method.
const TRACKER_AMT_RE = /\$([\d,]+(?:\.\d+)?)\s*([KM])?/gi;

function trackerToDollars(num: string, unit?: string): number {
  let v = parseFloat(num.replace(/,/g, ''));
  if ((unit || '').toUpperCase() === 'K') v *= 1000;
  else if ((unit || '').toUpperCase() === 'M') v *= 1_000_000;
  return v;
}

/** All $ figures of $50,000 or more in the price text. */
function trackerPriceCandidates(text: string | null): number[] {
  const out: number[] = [];
  const s = text || '';
  TRACKER_AMT_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TRACKER_AMT_RE.exec(s)) !== null) {
    const end = m.index + m[0].length;
    if (end < s.length && s[end].toLowerCase() === 's') continue;
    // Open-ended subset floors ("detached ~$1M+") are not the
    // project's starting price — Bloom Park, Pickering (2026-12-10):
    // counting $1M made the tracker say 25 priced / 3 TBA while the
    // exact-price pass said 24 / 4 on the same page.
    if (end < s.length && s[end] === '+') continue;
    const v = trackerToDollars(m[1], m[2]);
    if (v >= 50000) out.push(v);
  }
  return out;
}

/** Starting price = the smallest stated $ figure of $50,000 or more. */
function trackerStartingPrice(text: string | null): number | null {
  const cands = trackerPriceCandidates(text);
  return cands.length ? Math.min(...cands) : null;
}

/**
 * C3 (Phase C, 2026-12-01) — Deposit Tracker method (findle-data.md
 * §2.4). A row's stated deposit total is the smallest dollar total
 * stated in its deposit_list; instalment amounts are never summed to
 * invent a total. A line states a total when, in priority order:
 * (1) a $ amount stands immediately before the word "total"
 * ("$80,000 total", "($100,000 total)"); (2) the line contains
 * "total" and exactly one $ amount appears before it ("$10,000 on
 * signing; … — 10% total over 365 days"); (3) a "greater of $X or N%"
 * clause; (4) a "$X deposit program" line; (5) a parenthetical that is
 * just a $ amount ("5 × $20,000 ($100K)"); (6) a contiguous
 * "$X over N days" line ("$80,000 deposit over 210 days" does NOT
 * match — "deposit" intervenes; nor does "10% … over 300 days:
 * $5,000", where the $ comes after "over"); (7) a single-amount
 * "$X staged" line. Lines whose "total" is a percentage with the $
 * amounts after it ("15% total — $20,000 with offer") state no dollar
 * total. Verified Dec 1, 2026 against the tracker's 26-row list
 * (findle-data.md §4.2): 26/26 rows, 15/15 per-city counts.
 */
const DEPOSIT_AMT = '\\$([\\d,]+(?:\\.\\d+)?)\\s*([KM])?';
const DEPOSIT_AMT_RE = new RegExp(DEPOSIT_AMT, 'gi');

function depositLineStatedTotal(line: string): number | null {
  const amt = (m: RegExpExecArray | null): number | null => {
    if (!m) return null;
    let v = parseFloat(m[1].replace(/,/g, ''));
    if ((m[2] || '').toUpperCase() === 'K') v *= 1000;
    else if ((m[2] || '').toUpperCase() === 'M') v *= 1_000_000;
    return v;
  };
  // (1) $ amount immediately before "total".
  let m = new RegExp(DEPOSIT_AMT + '\\s*\\)?\\s*total', 'i').exec(line);
  if (m) return amt(m);
  // (2) exactly one $ amount before the first "total".
  const totalAt = line.search(/total/i);
  if (totalAt >= 0) {
    const before = line.slice(0, totalAt);
    DEPOSIT_AMT_RE.lastIndex = 0;
    const found = [...before.matchAll(DEPOSIT_AMT_RE)];
    if (found.length === 1) return amt(found[0]);
    // Otherwise fall through: a "greater of" / program / staged total
    // may still follow the word "total" in the same line.
  }
  // (3) "greater of $X or N%".
  m = new RegExp('greater of\\s+' + DEPOSIT_AMT + '\\s+or\\s+\\d+%', 'i').exec(line);
  if (m) return amt(m);
  // (4) "$X deposit program".
  m = new RegExp(DEPOSIT_AMT + '\\s+deposit program', 'i').exec(line);
  if (m) return amt(m);
  // (5) parenthetical that is just a $ amount.
  m = new RegExp('\\(\\s*' + DEPOSIT_AMT + '\\s*\\)').exec(line);
  if (m) return amt(m);
  // (6) contiguous "$X over N days".
  m = new RegExp(DEPOSIT_AMT + '\\s+over\\s+\\d+\\s+days', 'i').exec(line);
  if (m) return amt(m);
  // (7) single-amount "$X staged" line.
  if (/staged/i.test(line)) {
    DEPOSIT_AMT_RE.lastIndex = 0;
    const found = [...line.matchAll(DEPOSIT_AMT_RE)];
    if (found.length === 1) return amt(found[0]);
  }
  return null;
}

/** Smallest stated deposit total in a row's deposit_list, or null. */
export function depositStatedTotal(depositList: string[] | null | undefined): number | null {
  const vals = (depositList || [])
    .map((l) => depositLineStatedTotal(l))
    .filter((v): v is number => v !== null);
  return vals.length ? Math.min(...vals) : null;
}

/** Shared builder for fetchCityPageData (both lookup paths). */
function buildCityPageData(slug: string, rows: CityListingRow[]): CityPageData {
    // Display spelling: prefer a stored value that round-trips to this
    // slug ("Niagara-on-the-Lake", not "Niagara On The Lake"); merged
    // slugs fall back to the canonical display name (B1 slug map).
    const storedCity =
      rows.map((r) => String(r.city || '')).find((c) => citySlug(c) === slug) ||
      displayNameForSlug(slug);

    const statusCounts: Record<DisplayStatus, number> = {
      COMING_SOON: 0,
      REGISTRATION: 0,
      SELLING: 0,
      SOLD_OUT: 0,
      ON_HOLD: 0,
      CANCELLED: 0,
      RESALE: 0,
    };
    for (const r of rows) statusCounts[displayStatus(r.selling_status).status] += 1;

    let lowestPrice: number | null = null;
    let lowestPriceTitle: string | null = null;
    let pricedCount = 0;
    for (const r of rows) {
      const n = parseExactLeadingPrice(r.price_text);
      if (n === null) continue;
      pricedCount += 1;
      if (lowestPrice === null || n < lowestPrice) {
        lowestPrice = n;
        lowestPriceTitle = r.title;
      }
    }

    // C3 — Price Ranges Tracker pass (§2.3): same rows, the tracker
    // parser. Conventional median = middle value; for an even count,
    // the average of the two middle values (sorted ascending).
    // Deposit coverage per the §2.4 method above.
    const trackerStarts = rows
      .map((r) => trackerStartingPrice(r.price_text))
      .filter((n): n is number => n !== null)
      .sort((a, b) => a - b);
    const trackerPricedCount = trackerStarts.length;
    const medianPrice =
      trackerPricedCount > 0
        ? trackerPricedCount % 2 === 1
          ? trackerStarts[Math.floor(trackerPricedCount / 2)]
          : (trackerStarts[trackerPricedCount / 2 - 1] +
              trackerStarts[trackerPricedCount / 2]) /
            2
        : null;
    const minPrice = trackerPricedCount > 0 ? trackerStarts[0] : null;
    const maxPrice =
      trackerPricedCount > 0 ? trackerStarts[trackerPricedCount - 1] : null;
    let depositInfoCount = 0;
    let depositStatedTotalCount = 0;
    for (const r of rows) {
      const list = r.deposit_list || [];
      if (list.length === 0) continue;
      depositInfoCount += 1;
      if (depositStatedTotal(list) !== null) depositStatedTotalCount += 1;
    }

    const builderCounts = new Map<string, number>();
    for (const r of rows) {
      const name = (r.developer || '').trim();
      if (!name) continue;
      builderCounts.set(name, (builderCounts.get(name) || 0) + 1);
    }
    const builders = [...builderCounts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const typeCounts = new Map<string, number>();
    for (const r of rows) {
      const t = typeSignal(r);
      if (!t) continue;
      typeCounts.set(t, (typeCounts.get(t) || 0) + 1);
    }
    const homeTypes = [...typeCounts.entries()]
      .map(([type, count]) => ({
        type,
        label: TYPE_LABELS[type]?.plural || type,
        labelSingular: TYPE_LABELS[type]?.singular || type,
        count,
      }))
      .sort((a, b) => b.count - a.count);

    const listings = [...rows].sort((a, b) => {
      const rank =
        STATUS_RANK[displayStatus(a.selling_status).status] -
        STATUS_RANK[displayStatus(b.selling_status).status];
      if (rank !== 0) return rank;
      const da = a.created_at ? new Date(a.created_at).getTime() : 0;
      const db = b.created_at ? new Date(b.created_at).getTime() : 0;
      return db - da;
    });

    return {
      // Prefer the stored spelling when it is already mixed-case
      // ("Brampton", "Whitchurch-Stouffville" — a slug round-trip would
      // lose the hyphen); all-caps stored values fall back to the
      // slug-derived title case.
      cityName: /[a-z]/.test(storedCity) ? storedCity : cityNameFromSlug(citySlug(storedCity)),
      storedCity,
      slug,
      province: provinceForSlug(slug),
      listings,
      total: rows.length,
      statusCounts,
      pricedCount,
      unpricedCount: rows.length - pricedCount,
      tbaCount: rows.filter((r) => {
        const t = String(r.price_text || '').trim();
        return t === '' || /^pricing tba$/i.test(t);
      }).length,
      rangeCount:
        rows.length -
        pricedCount -
        rows.filter((r) => {
          const t = String(r.price_text || '').trim();
          return t === '' || /^pricing tba$/i.test(t);
        }).length,
      lowestPrice,
      lowestPriceTitle,
      medianPrice,
      trackerPricedCount,
      minPrice,
      maxPrice,
      depositInfoCount,
      depositStatedTotalCount,
      builders,
      homeTypes,
    };
}

/** Absolute project URLs for the page's ItemList JSON-LD. */
export function cityItemListUrls(data: CityPageData, limit: number): string[] {
  return data.listings
    .slice(0, limit)
    .map((r) => projectAbsoluteUrl({ slug: r.slug, id: `c21-${r.id}` }));
}
