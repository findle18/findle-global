// lib/project-matching.ts — ONE shared matching / filtering policy (Phase C, §13 S02/S04).
//
// Directory discovery, Ask Findle (/api/ask) and the chat assistant
// (/api/chat) used to apply three different policies to the same rows:
// the directory dropped unknown-bedroom rows but kept unknown-price
// rows; /api/ask kept unknown-bedroom rows but dropped unknown-price
// rows; /api/chat enforced neither. Every surface now evaluates a
// candidate through `evaluateCandidate`, built on Phase A's resolver +
// normalized facts (lib/normalized-project.ts), so AI and directory
// agree on project identity, price basis and the treatment of unknown
// attributes.
//
// The policy, in one place:
//
//   - Every active criterion is evaluated separately as
//     'confirmed' | 'unknown' | 'does-not-match'.
//   - A blank bedroom field, "See documents", or any placeholder text
//     is NEVER a verified match: it is 'unknown'.
//   - Verdict: any 'does-not-match' → does-not-match; else any
//     'unknown' → possible-match; else confirmed-match.
//   - A project starting price is a PROJECT-level candidate signal:
//     it can confirm "starting price within budget", but it never
//     confirms the price of an exact layout (e.g. a 3-bedroom unit) —
//     see `priceIsProjectLevel` + the unit-price note on the evaluation.
//     Joint gating (Phase 1, item 1.5): bedrooms AND price together
//     confirm ONLY when the same unit / floor-plan record satisfies
//     both. Project-level data (starting price + bedroom range) can
//     confirm each criterion on its own, but the combination is a
//     possible match with an 'Exact unit' unknown until a unit record
//     (or a single-home demo row) evidences the pair together.
//   - Incomplete candidates are possible matches only: they appear
//     under a clearly labelled possible-match section (directory) or
//     with a "Possible match" badge (AI), with the missing criterion
//     named — never under "Matches your search".
//   - Demo resale samples are a labelled namespace, never live
//     inventory: `shouldIncludeDemoResale` is true ONLY for explicit
//     resale/demo intent (tenure explicitly 'resale', or an explicit
//     demo request) — never for an unset tenure or a plain pre-con
//     query — and never when the buyer explicitly excludes demo data.
//
// Nothing here invents a fact: unknown stays unknown, and the raw
// source wording is preserved in the normalized record for review.

import { normalizeProjectRow, parseBedsTextRange } from './normalized-project';
import { classifyPriceEvidence } from './project-conflicts';
import { parsePriceBand, type PriceBand } from './finance';

export { parsePriceBand };
export type { PriceBand };

export type CriterionStatus = 'confirmed' | 'unknown' | 'does-not-match';

export interface CriterionEvaluation {
  key: string;
  label: string;
  status: CriterionStatus;
  /** Human-readable detail, e.g. "Starting price $665,000 within budget". */
  detail: string;
}

export type CandidateVerdict = 'confirmed-match' | 'possible-match' | 'does-not-match';

export interface CandidateEvaluation {
  verdict: CandidateVerdict;
  criteria: CriterionEvaluation[];
  /** Labels of criteria that are unknown (empty when fully confirmed). */
  missingLabels: string[];
  /** Labels of criteria that are confirmed. */
  confirmedLabels: string[];
  /**
   * True when the price criterion was judged on the PROJECT starting
   * price. An exact-layout price is never verified from it — callers
   * must show the unit-price note, not a per-unit budget claim.
   */
  priceIsProjectLevel: boolean;
  /** Shown whenever a bedroom criterion is active: the exact-unit caveat. */
  unitPriceNote: string | null;
}

/** The row shape every matcher accepts (a c21_portal_listings row, or a demo row). */
export interface MatchableRow {
  id?: string;
  slug?: string | null;
  title?: string | null;
  city?: string | null;
  neighborhood?: string | null;
  developer?: string | null;
  price_text?: string | null;
  beds_text?: string | null;
  sqft_text?: string | null;
  selling_status?: string | null;
  property_type?: string | null;
  /** Structured ownership when a caller has it ('Freehold' | 'Condominium' | …). */
  ownership_type?: string | null;
  /** Published description / facts lines — type & tenure evidence (Dec 9, 2026). */
  description?: string | null;
  facts_list?: string[] | null;
  price_basis?: string | null;
  highlights?: string[] | null;
  incentives_list?: string[] | null;
  is_demo?: boolean;
  /**
   * Published occupancy lines (mined from highlights / incentives),
   * e.g. ["estimated occupancy 2027–2028"]. Judged only through
   * parseOccupancyWindow — a line with no parseable year is unknown,
   * never a date. Absent on /api/ask rows before highlights are
   * selected (there the occupancy criterion is always unknown).
   */
  occupancyLines?: string[] | null;
  /**
   * Verified unit / floor-plan labels for this project, e.g.
   * "The Archdale — 21 ft Urban Town". Unit labels are the project's
   * own published wording, so they count as type evidence for the
   * townhome/condo question exactly like the title does — a project
   * whose title never says "town" but whose verified plans are all
   * "Urban Town" is a townhome. Absent outside the homepage, where
   * units are loaded.
   */
  unitLabels?: string[] | null;
  /**
   * Unit / floor-plan evidence (Phase 1, item 1.5): the bedrooms and
   * price of ONE specific unit. Present only when a caller actually
   * has a unit record — project rows never carry these, so their
   * absence is what keeps a beds+price combination a possible match
   * (see the joint gating in evaluateCandidate). Demo resale rows are
   * single homes, so they are unit-level by is_demo instead.
   */
  unitBeds?: number | null;
  unitPrice?: number | null;
}

export interface MatchCriteria {
  city?: string | null;
  /** Budget cap in whole dollars (project starting price). */
  maxPrice?: number | null;
  /** Price floor in whole dollars (directory price-range chips). */
  minPrice?: number | null;
  /** Minimum bedrooms the buyer needs. */
  minBeds?: number | null;
  propertyType?: 'detached' | 'semi' | 'town' | 'stacked' | 'condo' | 'commercial' | null;
  /** Directory stage filter: SELLING / COMING SOON / REGISTRATION / CONSTRUCTION / ALL. */
  statusStage?: string | null;
  tenure?: 'pre-con' | 'resale' | 'rent' | 'commercial' | null;
  /** Buyer explicitly asked to exclude demo/sample listings. */
  excludeDemo?: boolean;
  /**
   * Buyer explicitly asked for demo/sample listings (Phase 1, item
   * 1.5) — e.g. "show me demo listings". The ONLY opt-in besides an
   * explicit resale tenure; an unset tenure never opts in.
   */
  demoRequested?: boolean;
  /**
   * STRICT mode (remediation 2026-11-13, §4): the buyer demanded homes
   * matching ALL filters only. Evaluation itself is unchanged (verdicts
   * already separate confirmed / possible / does-not-match); strictness
   * is enforced by the callers — possible matches are never carded, and
   * an unknown required attribute can never satisfy the request.
   */
  strict?: boolean;
  /**
   * Legal tenure the buyer requires ('freehold' | 'condo'), distinct
   * from the sales-channel `tenure` above. Judged from the listing's own
   * published text via the normalized adapter — there is no legal-tenure
   * column, so an unstated tenure is unknown, never assumed.
   */
  legalTenure?: 'freehold' | 'condo' | null;
  /** Required HST price basis ('net' | 'inclusive' | 'exclusive'). */
  priceBasis?: 'net' | 'inclusive' | 'exclusive' | null;
  /**
   * Occupancy deadline (Phase 2, Nov 27, 2026): ISO date the buyer
   * wants occupancy before, e.g. "2028-01-01". Judged from the
   * listing's published occupancy text via parseOccupancyWindow.
   */
  occupancyBefore?: string | null;
}

export const UNIT_PRICE_NOTE = 'Model price needs confirmation.';

// ---------------------------------------------------------------------------
// Price / bedroom parsing (moved here from /api/ask so every surface
// parses the same way). Behaviour is unchanged.
// ---------------------------------------------------------------------------

/** Leading $ number from price_text like "From $559,990". Null when none — never invented. */
export function parseLeadingPrice(text?: string | null): number | null {
  const m = String(text || '').replace(/,/g, '').match(/\$?\s*(\d{5,7})/);
  return m ? parseInt(m[1], 10) : null;
}

/**
 * Leading $ number for COMPUTED money (compare cost estimates, monthly
 * / upfront math). Unlike parseLeadingPrice (display only — the raw
 * text is what the buyer sees), this returns null for a decade band:
 * the floor of "$600,000s" must never initialise a cost estimate
 * (F07, same rule as lib/finance's parsePriceCents).
 */
export function parseExactLeadingPrice(text?: string | null): number | null {
  const cleaned = String(text || '').replace(/,/g, '');
  const m = cleaned.match(/\$?\s*(\d{5,7})([A-Za-z]*)/);
  if (!m) return null;
  if (/^(s|ms)$/i.test(m[2] || '')) return null;
  return parseInt(m[1], 10);
}

/**
 * beds_text like "2 Bed", "1–3 Bed", "Studio–3 Bed", "3+ Bed" → [min, max].
 * A listing qualifies for minBeds when its MAX offered beds reach it.
 * Null for blank / "See documents" / placeholder text — never a match.
 */
export function parseBedsRange(text?: string | null): [number, number] | null {
  const t = String(text || '').toLowerCase();
  if (!t) return null;
  const nums = [...t.matchAll(/(\d+)/g)].map((m) => parseInt(m[1], 10));
  if (!nums.length) return null;
  let lo=Infinity,hi=-Infinity; for (const n of nums.slice(0,64)) { if(n<lo)lo=n; if(n>hi)hi=n; }
  const min = /studio/.test(t) ? 0 : lo;
  return [min, hi];
}

/**
 * Unit-level evidence for the joint beds+price gate (Phase 1, item
 * 1.5): the bedrooms and price of ONE specific unit, or null when the
 * row only carries project-level figures. A demo resale row is a
 * single home, so its beds_text / price_text ARE that home's — the
 * range parse collapses to the one bedroom count it names. An
 * explicit unit record (unitBeds + unitPrice) wins over the demo
 * reading when both are present. Null is "no unit evidence", never
 * an assumed confirmation.
 */
export function unitLevelEvidence(row: MatchableRow): { beds: number; price: number } | null {
  if (row.unitBeds != null && row.unitPrice != null) {
    return { beds: row.unitBeds, price: row.unitPrice };
  }
  if (row.is_demo) {
    const range = parseBedsTextRange(row.beds_text);
    const price = parseLeadingPrice(row.price_text);
    if (range && price !== null) return { beds: range.max, price };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Plan-level matching (customer journey, Nov 28, 2026)
//
// A project qualifies at the PLAN level only when ONE verified floor
// plan satisfies bedrooms AND price together — the project's starting
// price alone never qualifies a home. bestQualifyingUnit is the
// shared selector the homepage and /api/ask both use: the cheapest
// verified unit meeting every unit-checkable criterion, or null.
// Unverified / project-level units are never qualifying evidence
// (Rolling Woods' "Classic 3-storey" rows carry no unit price, so
// they can never confirm a budget); a unit over budget never
// qualifies, however cheap the project's starting price is. The
// returned label is the project's own published plan name — the card
// names the plan that qualifies, with its verified price.
// ---------------------------------------------------------------------------

/** One floor-plan row, as the journey needs it (verified state + price + beds). */
export interface PlanUnitEvidence {
  unitLabel: string;
  beds: number | null;
  priceCents: number | null;
  verificationState: string | null;
}

export function bestQualifyingUnit(
  units: PlanUnitEvidence[],
  criteria: { minBeds?: number | null; maxPrice?: number | null; minPrice?: number | null },
): { unitLabel: string; beds: number; priceCents: number } | null {
  const ok = units.filter(
    (u) =>
      u.verificationState === 'verified' &&
      u.beds !== null &&
      u.priceCents !== null &&
      (criteria.minBeds == null || u.beds >= criteria.minBeds) &&
      (criteria.maxPrice == null || u.priceCents / 100 <= criteria.maxPrice) &&
      (criteria.minPrice == null || u.priceCents / 100 >= criteria.minPrice),
  );
  if (ok.length === 0) return null;
  ok.sort((a, b) => (a.priceCents as number) - (b.priceCents as number));
  const best = ok[0];
  return { unitLabel: best.unitLabel, beds: best.beds as number, priceCents: best.priceCents as number };
}

export const TYPE_KEYWORDS: Record<string, string[]> = {
  detached: ['detached', 'single', 'singles'],
  town: ['town', 'townhouse', 'townhome'],
  condo: ['condo', 'apartment', 'suite'],
  commercial: ['commercial', 'office', 'retail'],
};

/**
 * The home type a row's own text names, or null when it names none.
 * Null is "not stated", never a default type. The price text is part of
 * the row's own wording too: "Townhomes from the $600,000s" names the
 * type exactly as "3 - 5 bedrooms" names the beds. Without it a
 * townhome community whose title and beds text never say "town" (e.g.
 * Rolling Woods) reads as type-unknown and can never confirm a
 * townhome brief, even though the builder's own price line says so.
 */
export function typeSignal(row: MatchableRow): string | null {
  const { types } = normalizeTypeEvidence(row);
  if (types.includes('detached') || types.includes('semi')) return 'detached';
  if (types.includes('town') || types.includes('stacked')) return 'town';
  if (types.includes('condo')) return 'condo';
  if (types.includes('commercial')) return 'commercial';
  return null;
}

/**
 * True when the row's title/beds text names a type that conflicts with
 * the requested type. Rows with no type signal at all do NOT conflict —
 * they are unknown, not a mismatch.
 */
export function typeConflicts(row: MatchableRow, want: string): boolean {
  const signal = typeSignal(row);
  if (!signal) return false;
  return signal !== want;
}

// ---------------------------------------------------------------------------
// Occupancy windows (Phase 2, Nov 27, 2026)
//
// Occupancy exists in the data only as published TEXT ("estimated
// occupancy 2027–2028", "Fall 2027") — never a confirmed date, and
// the site never DISPLAYS a date derived from it (cards show the
// published line verbatim, or "Occupancy not published"). Matching
// against an occupancy deadline still needs a coarse comparison, so
// parseOccupancyWindow reduces the text to a YEAR-MONTH window only:
//
//   "estimated occupancy 2027–2028" -> earliest 2027-01, latest 2028-12
//   "Fall 2027"                     -> earliest 2027-09, latest 2027-11
//   "Sep-Oct 2026"                  -> earliest 2026-09, latest 2026-10
//   "move-in ready" / no year       -> null (unknown, never guessed)
//
// A deadline is CONFIRMED only when the window STARTS before it: a
// project whose published window opens in 2027 has occupancy beginning
// before Jan 1, 2028. A window starting on/after the deadline does
// not match; a window with no parseable year is unknown. The window
// itself is never shown to the buyer — only the published line.
// ---------------------------------------------------------------------------

export interface OccupancyWindow {
  earliest: { year: number; month: number };
  latest: { year: number; month: number };
  /** The published line the window came from, verbatim. */
  raw: string;
}

const OCC_MONTH_WORDS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9,
  september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
  spring: 3, summer: 6, fall: 9, autumn: 9, winter: 12,
  q1: 1, q2: 4, q3: 7, q4: 10,
};

/** Seasons and quarters span three months; a plain month spans one. */
const OCC_SPAN_WORDS = new Set(['spring', 'summer', 'fall', 'autumn', 'winter', 'q1', 'q2', 'q3', 'q4']);

const OCC_MONTH_RE = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|spring|summer|fall|autumn|winter|q[1-4])\b/gi;

/** Month words in `text`, in order, as { word, month, span, index }. */
function occMonthWords(text: string): { month: number; span: number; index: number }[] {
  const out: { month: number; span: number; index: number }[] = [];
  let m: RegExpExecArray | null;
  OCC_MONTH_RE.lastIndex = 0;
  while ((m = OCC_MONTH_RE.exec(text)) !== null) {
    const word = m[1].toLowerCase();
    const month = OCC_MONTH_WORDS[word];
    if (month) out.push({ month, span: OCC_SPAN_WORDS.has(word) ? 3 : 1, index: m.index });
  }
  return out;
}

export function parseOccupancyWindow(lines: string[] | null | undefined): OccupancyWindow | null {
  const list = (lines ?? []).filter((l) => typeof l === 'string' && l.trim());
  for (const line of list) {
    const years: { year: number; index: number }[] = [];
    const re4 = /(20[2-3]\d)/g;
    let m: RegExpExecArray | null;
    while ((m = re4.exec(line)) !== null) {
      years.push({ year: parseInt(m[1], 10), index: m.index });
      // Short second year of a range: "2027–28" / "2027-28".
      const after = line.slice(m.index + 4);
      const short = after.match(/^\s*[–—-]\s*(\d\d)\b/);
      if (short) {
        const y = 2000 + parseInt(short[1], 10);
        if (y > parseInt(m[1], 10)) years.push({ year: y, index: m.index + 4 });
      }
    }
    if (years.length === 0) continue;
    const earliestYear = Math.min(...years.map((y) => y.year));
    const latestYear = Math.max(...years.map((y) => y.year));
    const firstYearAt = years.find((y) => y.year === earliestYear)?.index ?? 0;
    const lastYearAt = years.filter((y) => y.year === latestYear).pop()?.index ?? 0;
    const months = occMonthWords(line);
    // Month words usually precede the year ("Fall 2027"); accept them
    // after it too ("occupancy 2027, Fall") when none precede it.
    const beforeFirst = months.filter((w) => w.index < firstYearAt);
    const afterFirst = months.filter((w) => w.index > firstYearAt);
    const firstWord = beforeFirst.length ? beforeFirst[0] : afterFirst[0];
    const beforeLast = months.filter((w) => w.index < lastYearAt);
    const afterLast = months.filter((w) => w.index > lastYearAt);
    const lastWord = beforeLast.length ? beforeLast[beforeLast.length - 1] : afterLast[afterLast.length - 1];
    // A season/quarter spans three months, so the window's end is the
    // end of that span (rolling into the next year for "Winter 2027").
    let endYear = latestYear;
    let latestMonth = 12;
    if (lastWord) {
      latestMonth = lastWord.month + lastWord.span - 1;
      if (latestMonth > 12) {
        latestMonth -= 12;
        endYear += 1;
      }
    }
    return {
      earliest: { year: earliestYear, month: firstWord ? firstWord.month : 1 },
      latest: { year: endYear, month: latestMonth },
      raw: line.trim(),
    };
  }
  return null;
}

/** "2028-01-01" → { year: 2028, month: 1, day: 1 } or null when malformed. */
export function parseIsoDate(iso: string | null | undefined): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || '').trim());
  if (!m) return null;
  const year = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  const day = parseInt(m[3], 10);
  if (year < 2020 || year > 2040 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

/** "2028-01-01" → "Jan 1, 2028" (falls back to the raw string). */
export function formatCutoffLabel(iso: string | null | undefined): string {
  const d = parseIsoDate(iso);
  if (!d) return String(iso || '');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.month - 1]} ${d.day}, ${d.year}`;
}

/** "2027-09" → "Sep 2027". */
function monthYearLabel(year: number, month: number): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[month - 1]} ${year}`;
}

// ---------------------------------------------------------------------------
// Richer home-type inference (search-UX pass, Nov 23, 2026)
//
// typeSignal above answers the four broad families the matching policy
// has always used. Buyers also ask for two narrower forms — semi-
// detached and stacked towns — which the substring families misread
// ("semi-detached" contains "detached"; "stacked towns" contains
// "town"). inferHomeType checks the narrow forms FIRST, over the same
// listing-owned text (title, beds text, price line, highlights), and
// returns null when the listing names no type at all — null is "not
// stated", never a default. /api/parse-search, /api/ask, /api/chat and
// the directory type chips all read this one helper, so every surface
// agrees on what a project is.
// ---------------------------------------------------------------------------

export type HomeType = 'detached' | 'semi' | 'town' | 'stacked' | 'condo' | 'commercial';

export const HOME_TYPE_LABELS: Record<HomeType, string> = {
  detached: 'detached',
  semi: 'semi-detached',
  town: 'townhome',
  stacked: 'stacked townhome',
  condo: 'condo',
  commercial: 'commercial',
};

/**
 * Normalize a free-form home-type value (LLM output, URL param, client
 * state) onto the shared HomeType list. Synonyms map to their family;
 * anything unrecognized is dropped (null), never passed through.
 */
const HOME_TYPE_ALIASES: Record<string, HomeType> = {
  condo: 'condo', condos: 'condo', apartment: 'condo', apartments: 'condo',
  town: 'town', towns: 'town', townhome: 'town', townhomes: 'town',
  townhouse: 'town', townhouses: 'town',
  detached: 'detached',
  semi: 'semi', 'semi-detached': 'semi', semidetached: 'semi',
  stacked: 'stacked',
  commercial: 'commercial',
};

export function normalizeHomeTypeValue(raw: unknown): HomeType | null {
  if (typeof raw !== 'string') return null;
  return HOME_TYPE_ALIASES[raw.trim().toLowerCase()] ?? null;
}

export type OwnershipEvidence = 'freehold' | 'condo';

export interface TypeEvidence {
  /** Every home type the listing's own evidence names (mixed projects keep all). */
  types: HomeType[];
  /** Narrow townhome forms named, e.g. 'stacked' | 'back-to-back'. */
  forms: string[];
  /** Ownerships explicitly stated (mixed-tenure projects can carry both). */
  ownerships: OwnershipEvidence[];
  /** Where the evidence came from: structured fields and/or published text. */
  sources: ('structured' | 'description')[];
}

function evidenceFromText(raw: string): Omit<TypeEvidence, 'sources'> {
  // Negations first: "no condo fees" is evidence AGAINST condo tenure,
  // never for it; "not freehold" / "town centre" name no home type.
  const t = ` ${raw.toLowerCase()} `
    .replace(/\bno condo (?:fees?|maintenance)\b/g, ' ')
    .replace(/\bnot (?:a )?condo(?:minium)?\b/g, ' ')
    .replace(/\bnot freehold\b/g, ' ')
    .replace(/\btown (?:centre|center|hall|of)\b/g, ' ');
  const types = new Set<HomeType>();
  const forms: string[] = [];
  const ownerships = new Set<OwnershipEvidence>();
  if (/\bcommercial\b|\boffice\b|\bretail\b/.test(t)) types.add('commercial');
  if (/\bstacked\s+(?:townhomes?|townhouses?|towns?)\b|\bstacked\b/.test(t)) {
    types.add('stacked'); types.add('town'); forms.push('stacked');
  }
  if (/\bback[-\s]to[-\s]back\s+(?:townhomes?|townhouses?|towns?)\b/.test(t)) {
    types.add('town'); forms.push('back-to-back');
  }
  if (/\bsemi[-\s]?detached\b|\bsemis\b/.test(t)) types.add('semi');
  // Detached, excluding the "detached" inside "semi-detached".
  if (/\bdetached\b|\bsingles\b/.test(t.replace(/semi[-\s]?detached/g, ' '))) types.add('detached');
  if (/\btownhomes?\b|\btownhouses?\b|\btowns\b|\b(?:freehold|condo|rear[-\s]lane|traditional|urban|executive|luxury|\d+[-\s]storey)\s+town\b/.test(t)) {
    types.add('town');
  }
  // Condo as a HOME TYPE only for suites/apartments/condominiums — a
  // "condo townhome" is a townhome with condo ownership, handled below.
  if (/\bcondominiums?\b|\bcondos\b|\bcondo\s+(?:suites?|residences?|apartments?|units?|towers?)\b|\bapartments?\b/.test(t)) {
    types.add('condo');
  }
  if (/\bfreehold\b/.test(t)) ownerships.add('freehold');
  if (/\bcondo(?:minium)?\s+(?:townhomes?|townhouses?|towns?|tenure|ownership)\b|\bcondominiums?\b|\bcondo\s+(?:suites?|residences?|apartments?|units?|towers?|fees?)\b|\bcondos\b/.test(t)) {
    ownerships.add('condo');
  }
  return { types: [...types], forms, ownerships: [...ownerships] };
}

/**
 * Normalize home type + ownership from structured fields first, then
 * the listing's published description evidence (title, beds/price
 * lines, highlights, facts, description, unit labels). Dimension-wise
 * precedence: a structured property_type settles the type, while
 * ownership can still come from the description (and vice versa).
 * Root-cause fix (Dec 9, 2026): Arbor Grove states "Freehold
 * townhomes" only in its highlights, which the old typeSignal never
 * read — so its type showed unverified. Empty sets mean "not stated",
 * never a guessed default.
 */
export function normalizeTypeEvidence(row: MatchableRow): TypeEvidence {
  const structured = evidenceFromText(
    `${row.property_type || ''} ${row.ownership_type || ''}`,
  );
  const described = evidenceFromText(
    [
      row.title || '', row.beds_text || '', row.price_text || '',
      ...(row.highlights || []), ...(row.facts_list || []),
      row.description || '', ...(row.unitLabels || []),
    ].join(' '),
  );
  const sources: TypeEvidence['sources'] = [];
  if (structured.types.length || structured.ownerships.length) sources.push('structured');
  if (described.types.length || described.ownerships.length) sources.push('description');
  return {
    types: structured.types.length ? structured.types : described.types,
    forms: structured.forms.length ? structured.forms : described.forms,
    ownerships: structured.ownerships.length ? structured.ownerships : described.ownerships,
    sources,
  };
}

export function inferHomeType(row: MatchableRow): HomeType | null {
  const { types } = normalizeTypeEvidence(row);
  const priority: HomeType[] = ['commercial', 'stacked', 'semi', 'detached', 'condo', 'town'];
  return priority.find((t) => types.includes(t)) ?? null;
}

// ---------------------------------------------------------------------------
// Result ranking (search-UX pass, Nov 23, 2026)
//
// One ordering policy for AI answers and the directory sort control:
//   - 'cheapest' / 'priciest': by published starting price; a project
//     with NO published price is never ranked as cheapest — it goes
//     last and the answer says it is unpriced, it is never treated as
//     $0 (the release-check rule for Pricing TBA).
//   - 'largest': by the largest published floor-plan size.
//   - 'newest': the pool order (created_at desc) — unchanged.
//   - null (default browse): priced projects before Pricing-TBA ones,
//     stable within each group, so a TBA launch never leads a list it
//     cannot be priced into.
// ---------------------------------------------------------------------------

export type RankIntent = 'cheapest' | 'priciest' | 'newest' | 'largest';

/**
 * The published starting price used for RANKING: the leading figure,
 * or a decade band's floor ("from the $600,000s" starts at $600,000).
 * Null when no price is published — never invented, never zero.
 */
export function startingPriceOf(row: MatchableRow): number | null {
  const lead = parseLeadingPrice(row.price_text);
  if (lead !== null) return lead;
  const band = parsePriceBand(row.price_text);
  return band ? band.floor : null;
}

/** Largest floor-plan size named in sqft_text ("1,393 - 3,008 sqft" → 3008). Null when unpublished. */
export function maxSqftOf(row: MatchableRow): number | null {
  const nums = [...String(row.sqft_text || '').replace(/,/g, '').matchAll(/(\d{3,6})/g)].map((m) =>
    parseInt(m[1], 10),
  );
  if (!nums.length) return null; let hi=-Infinity; for (const n of nums.slice(0,64)) if(n>hi)hi=n; return hi;
}

export function sortRowsByIntent<T extends MatchableRow>(rows: T[], intent: RankIntent | null): T[] {
  if (intent === 'newest') return [...rows];
  const keyed = rows.map((row, i) => ({ row, i }));
  const byNullLast = (va: number | null, vb: number | null, cmp: number, i: number, j: number) =>
    va === null && vb === null ? i - j : va === null ? 1 : vb === null ? -1 : cmp || i - j;
  if (intent === 'cheapest' || intent === 'priciest') {
    const dir = intent === 'cheapest' ? 1 : -1;
    keyed.sort((a, b) => {
      const pa = startingPriceOf(a.row);
      const pb = startingPriceOf(b.row);
      return byNullLast(pa, pb, pa !== null && pb !== null ? (pa - pb) * dir : 0, a.i, b.i);
    });
  } else if (intent === 'largest') {
    keyed.sort((a, b) => {
      const sa = maxSqftOf(a.row);
      const sb = maxSqftOf(b.row);
      return byNullLast(sa, sb, sa !== null && sb !== null ? sb - sa : 0, a.i, b.i);
    });
  } else {
    // Default browse: priced first, Pricing-TBA last, stable otherwise.
    keyed.sort((a, b) => {
      const pa = startingPriceOf(a.row) !== null;
      const pb = startingPriceOf(b.row) !== null;
      if (pa === pb) return a.i - b.i;
      return pa ? -1 : 1;
    });
  }
  return keyed.map((k) => k.row);
}

// ---------------------------------------------------------------------------
// Per-criterion evaluation
// ---------------------------------------------------------------------------

export function hasActiveCriteria(c: MatchCriteria): boolean {
  return Boolean(
    c.city || c.maxPrice || c.minPrice || c.minBeds || c.propertyType || c.tenure ||
    c.legalTenure || c.priceBasis ||
    (c.statusStage && c.statusStage !== 'ALL'),
  );
}

function statusMatchesStage(rawStatus: string | null | undefined, stage: string): CriterionStatus {
  const s = (rawStatus || '').toLowerCase();
  if (!s) return 'unknown';
  const st = stage.toUpperCase();
  if (st === 'SELLING') return /selling|active/.test(s) ? 'confirmed' : 'does-not-match';
  if (st === 'COMING SOON') return /coming soon|launching soon/.test(s) ? 'confirmed' : 'does-not-match';
  if (st === 'REGISTRATION') return /registr/.test(s) ? 'confirmed' : 'does-not-match';
  if (st === 'CONSTRUCTION') return /construction/.test(s) ? 'confirmed' : 'does-not-match';
  return 'confirmed';
}

// ---------------------------------------------------------------------------
// Decade-band prices ("$600,000s", "$700,000s", "$1.1Ms", "$600s")
//
// lib/finance's parsePriceCents deliberately refuses a band floor as an
// EXACT price (F07, Nov 10, 2026: a $700,000s floor is not a purchasable
// model, so it must never initialise a purchase calculation). That rule
// stays untouched — this helper is for MATCHING only, where the question
// is different: does the band guarantee every model is within budget?
// A band is a range [floor, ceiling], never a single price:
//   "$600,000s" -> [600000, 699999]   "$1.1Ms" -> [1100000, 1199999]
//   "$600s"     -> [600000, 699999]   (thousands shorthand in price text)
// The ceiling comes from the last significant digit's place: the
// decade step is 10^(trailing zeros of the floor). A band confirms a
// budget only when its CEILING is within budget; when the floor is over
// budget nothing in the band fits; when the band straddles the cap the
// fit is unknown (possible match), never confirmed and never excluded.
// Returns null when the text carries no band — the caller then falls
// back to the exact-price path, unchanged.
// parsePriceBand + PriceBand moved to lib/finance.ts (remediation
// 2026-11-13, R1) and are re-exported at the top of this file; the
// matching semantics described above are unchanged.

// ---------------------------------------------------------------------------
// City aliases — community / district names normalized into their canonical
// municipality by the Nov 11, 2026 region cleanup. Listings are no longer
// filed under these names (the community name is preserved in the row's
// `neighborhood`), but buyers still search by them, so matching
// translates: the canonical municipality is the region, and the community
// name is a neighborhood signal inside it. Keys are lowercase.
// ---------------------------------------------------------------------------

/** Lowercase community/district name -> canonical municipality (the stored city value). */
export const CITY_ALIASES: Record<string, string> = {
  'north york': 'Toronto',
  'scarborough': 'Toronto',
  'etobicoke': 'Toronto',
  'york': 'Toronto',
  'east york': 'Toronto',
  'keswick': 'Georgina',
  'maple': 'Vaughan',
  'bolton': 'Caledon',
  'georgetown': 'Halton Hills',
  'paris': 'Brant',
  'king city': 'King',
  'courtice': 'Clarington',
  'bowmanville': 'Clarington',
  'alliston': 'New Tecumseth',
  'breslau': 'Woolwich',
  'seaton': 'Pickering',
  'stouffville': 'Whitchurch-Stouffville',
  'stittsville': 'Ottawa',
  'elora': 'Centre Wellington',
  'creemore': 'Clearview',
  'hillsdale': 'Springwater',
  'new hamburg': 'Wilmot',
  'wasaga': 'Wasaga Beach',
  'blue mountains': 'The Blue Mountains',
  'prince edward': 'Prince Edward County',
  'bradford': 'Bradford West Gwillimbury',
};

/** Canonical municipality for a searched place name, or null when the name is not a known alias. */
export function cityAliasTarget(name?: string | null): string | null {
  if (!name) return null;
  return CITY_ALIASES[name.trim().toLowerCase()] ?? null;
}

/** The stored city value for a searched place name: aliases resolve to their canonical municipality. */
export function canonicalCityName(name: string): string {
  return cityAliasTarget(name) ?? name;
}

/**
 * Value to use for a substring (ilike) pool fetch for a searched place
 * name. When the alias term is itself a substring of the canonical name
 * ("bradford" in "Bradford West Gwillimbury", "wasaga" in "Wasaga
 * Beach"), the term matches both canonical rows and any rows still filed
 * under the community name; otherwise the canonical name is the pool.
 */
export function cityPoolTerm(name: string): string {
  const target = cityAliasTarget(name);
  if (!target) return name;
  return target.toLowerCase().includes(name.trim().toLowerCase()) ? name : target;
}

export function evaluateCandidate(row: MatchableRow, criteria: MatchCriteria): CandidateEvaluation {
  const criteriaOut: CriterionEvaluation[] = [];
  // Normalized facts (Phase A): price / beds / status come from the
  // typed record, so "See documents" is unknown here exactly as it is
  // on the detail page's answer tracker.
  const normalized = normalizeProjectRow(row as unknown as Record<string, unknown>);
  let priceIsProjectLevel = false;

  if (criteria.city) {
    const city = (row.city || '').trim();
    const wanted = criteria.city.trim();
    if (!city) {
      criteriaOut.push({ key: 'city', label: 'City', status: 'unknown', detail: 'City not published for this project.' });
    } else if (city.toLowerCase() === wanted.toLowerCase()) {
      criteriaOut.push({ key: 'city', label: 'City', status: 'confirmed', detail: `In ${city}.` });
    } else {
      // Community / district search (e.g. "Scarborough"): since the
      // region cleanup the row is filed under the canonical municipality
      // and the community name lives in `neighborhood`. Confirmed when
      // the neighborhood names the community; possible (unknown) when
      // the project is in the right municipality but its community is
      // not stated — never a silent exclusion.
      const aliasTarget = cityAliasTarget(wanted);
      if (aliasTarget && city.toLowerCase() === aliasTarget.toLowerCase()) {
        const nb = (row.neighborhood || '').toLowerCase();
        if (nb.includes(wanted.toLowerCase())) {
          criteriaOut.push({ key: 'city', label: 'City', status: 'confirmed', detail: `In ${wanted}, ${aliasTarget}.` });
        } else {
          criteriaOut.push({ key: 'city', label: 'City', status: 'unknown', detail: `In ${aliasTarget}; the ${wanted} area is not stated for this project.` });
        }
      } else {
        criteriaOut.push({ key: 'city', label: 'City', status: 'does-not-match', detail: `In ${city}, not ${criteria.city}.` });
      }
    }
  }

  if (criteria.maxPrice != null || criteria.minPrice != null) {
    priceIsProjectLevel = true;
    const lo = criteria.minPrice ?? null;
    const hi = criteria.maxPrice ?? null;
    const rangeLabel = lo !== null && hi !== null
      ? `the $${lo.toLocaleString('en-CA')}–$${hi.toLocaleString('en-CA')} range`
      : lo !== null
        ? `the $${lo.toLocaleString('en-CA')}+ range`
        : `the $${(hi as number).toLocaleString('en-CA')} budget`;
    const price = normalized.priceCents;
    const priceClass = classifyPriceEvidence(row.price_text, [
      ...(row.highlights ?? []), ...(row.incentives_list ?? []),
      ...(row.facts_list ?? []), ...(row.description ? [row.description] : []),
    ]);
    const verifiedUnit =
      row.unitBeds != null && row.unitPrice != null
        ? { beds: row.unitBeds, price: row.unitPrice }
        : null;
    if (
      verifiedUnit &&
      (lo === null || verifiedUnit.price >= lo) &&
      (hi === null || verifiedUnit.price <= hi)
    ) {
      // A verified unit record is exact evidence even when the
      // headline price is a band/TBA/conflict (Rolling Woods with a
      // priced floor plan confirms; without one it stays possible).
      criteriaOut.push({ key: 'price', label: 'Budget', status: 'confirmed', detail: `Verified unit at $${verifiedUnit.price.toLocaleString('en-CA')} is within ${rangeLabel}.` });
    } else if (priceClass.kind === 'conflict') {
      // Cornerstone shape: claims are modelled per home type. The
      // conflicting type's figure is withheld (possible only); a
      // corroborated claim for the exact type the buyer asked for
      // can still confirm budget fit. Never silently excluded.
      const usable = priceClass.usableExactDollars;
      const typeMatches =
        usable !== null &&
        priceClass.usableType !== null &&
        criteria.propertyType === priceClass.usableType;
      if (
        typeMatches &&
        (lo === null || usable >= lo) &&
        (hi === null || usable <= hi)
      ) {
        criteriaOut.push({ key: 'price', label: 'Budget', status: 'confirmed', detail: `${priceClass.usableType} homes from $${usable.toLocaleString('en-CA')} are within ${rangeLabel}; the conflicting ${priceClass.conflictingTypes.join(', ') || 'other'} price is withheld until the builder confirms it.` });
      } else {
        criteriaOut.push({ key: 'price', label: 'Budget', status: 'unknown', detail: `${priceClass.label}. Budget fit cannot be confirmed until the builder confirms which figure governs.` });
      }
    } else if (price.state === 'known' && price.value !== null) {
      const dollars = priceClass.exactDollars ?? Math.round(price.value / 100);
      if (lo !== null && dollars < lo) {
        criteriaOut.push({ key: 'price', label: 'Budget', status: 'does-not-match', detail: `Project starting price $${dollars.toLocaleString('en-CA')} is below ${rangeLabel}.` });
      } else if (hi !== null && dollars > hi) {
        criteriaOut.push({ key: 'price', label: 'Budget', status: 'does-not-match', detail: `Project starting price $${dollars.toLocaleString('en-CA')} is over $${hi.toLocaleString('en-CA')}.` });
      } else if (lo === null && hi !== null) {
        criteriaOut.push({ key: 'price', label: 'Budget', status: 'confirmed', detail: `Project starting price $${dollars.toLocaleString('en-CA')} is within $${hi.toLocaleString('en-CA')}.` });
      } else {
        criteriaOut.push({ key: 'price', label: 'Budget', status: 'confirmed', detail: `Project starting price $${dollars.toLocaleString('en-CA')} is within ${rangeLabel}.` });
      }
    } else {
      // No exact starting price (Rolling Woods shape: "Townhomes from
      // the $600,000s"). A band/TBA price is possible-only, never a
      // confirmed budget fit — even when the whole band sits inside
      // the budget, no exact purchasable price is published (QA
      // Dec 18: Rolling Woods showed confirmed on price-only briefs).
      // A band wholly outside the bounds still excludes soundly.
      const band = parsePriceBand(row.price_text);
      if (band && (lo === null || band.floor >= lo) && (hi === null || band.ceiling <= hi)) {
        criteriaOut.push({ key: 'price', label: 'Budget', status: 'unknown', detail: `Price band $${band.floor.toLocaleString('en-CA')}–$${band.ceiling.toLocaleString('en-CA')} sits within ${rangeLabel}, but no exact price is published — possible match only, not confirmed.` });
      } else if (band && hi !== null && band.floor > hi) {
        criteriaOut.push({ key: 'price', label: 'Budget', status: 'does-not-match', detail: `Price band starts at $${band.floor.toLocaleString('en-CA')}, over $${hi.toLocaleString('en-CA')}.` });
      } else if (band && lo !== null && band.ceiling < lo) {
        criteriaOut.push({ key: 'price', label: 'Budget', status: 'does-not-match', detail: `Price band tops out at $${band.ceiling.toLocaleString('en-CA')}, below ${rangeLabel}.` });
      } else if (band) {
        criteriaOut.push({ key: 'price', label: 'Budget', status: 'unknown', detail: `Price band $${band.floor.toLocaleString('en-CA')}–$${band.ceiling.toLocaleString('en-CA')} straddles ${rangeLabel} — the exact model price is not published.` });
      } else {
        criteriaOut.push({ key: 'price', label: 'Budget', status: 'unknown', detail: 'Pricing TBA — possible match only, not confirmed. Budget fit cannot be verified until the builder publishes a price.' });
      }
    }
  }

  if (criteria.minBeds != null) {
    // Unit-aware beds parse (remediation 2026-11-13, Q5): the generic
    // range parser harvests bathroom counts as bedroom figures.
    const range = parseBedsTextRange(row.beds_text);
    if (range) {
      if (range.max >= criteria.minBeds) {
        criteriaOut.push({ key: 'beds', label: 'Bedrooms', status: 'confirmed', detail: `Offers up to ${range.max} bedrooms.` });
      } else {
        criteriaOut.push({ key: 'beds', label: 'Bedrooms', status: 'does-not-match', detail: `Offers up to ${range.max} bedrooms, below ${criteria.minBeds}.` });
      }
    } else {
      const raw = (row.beds_text || '').trim();
      criteriaOut.push({
        key: 'beds',
        label: 'Bedrooms',
        status: 'unknown',
        detail: raw ? `Bedrooms not published (${raw}) — not a verified ${criteria.minBeds}+ bedroom home.` : 'Bedrooms not published — not a verified bedroom count.',
      });
    }
  }

  if (criteria.propertyType) {
    // Judged on the normalized evidence SET (structured fields +
    // description/highlights), so mixed projects confirm any type
    // they actually offer and Arbor Grove's highlight-only "Freehold
    // townhomes" confirms its type. Narrow-form trap (S6): stacked /
    // back-to-back / semi forms are not freehold townhomes — when the
    // buyer asked for freehold or strict matching and ONLY such a form
    // is evidenced, that is a conflict, not a match.
    const ev = normalizeTypeEvidence(row);
    const want = criteria.propertyType;
    const wantLabel = HOME_TYPE_LABELS[want];
    const formOnly =
      want === 'town' &&
      (criteria.strict || criteria.legalTenure) &&
      ev.types.includes('town') &&
      (ev.forms.length > 0 || ev.types.includes('semi')) &&
      !/\b(?:freehold|traditional|rear[-\s]lane)\s+(?:townhomes?|townhouses?|towns?)\b/i.test(
        `${row.title || ''} ${row.beds_text || ''} ${row.price_text || ''} ${(row.highlights || []).join(' ')} ${(row.facts_list || []).join(' ')} ${row.description || ''}`,
      );
    if (formOnly) {
      const form = ev.forms[0] ?? 'semi-detached';
      criteriaOut.push({ key: 'type', label: 'Home type', status: 'does-not-match', detail: `Listed as ${form} homes, not freehold townhomes.` });
    } else if (ev.types.includes(want)) {
      criteriaOut.push({ key: 'type', label: 'Home type', status: 'confirmed', detail: `Listed as ${wantLabel} homes.` });
    } else if (ev.types.length === 0) {
      criteriaOut.push({ key: 'type', label: 'Home type', status: 'unknown', detail: `Home type not stated in the listing — not verified as ${wantLabel}.` });
    } else if (
      // A semi is ground-oriented like a detached/town brief but is
      // neither: possible (mixed phases may offer it), never confirmed
      // and never silently excluded on a relaxed search.
      ev.types.every((t) => t === 'semi') && !criteria.strict && !criteria.legalTenure
    ) {
      criteriaOut.push({ key: 'type', label: 'Home type', status: 'unknown', detail: `Listing names semi-detached homes — a ${wantLabel} layout is not verified from published data.` });
    } else {
      criteriaOut.push({ key: 'type', label: 'Home type', status: 'does-not-match', detail: `Listed as ${ev.types.map((t) => HOME_TYPE_LABELS[t]).join(' / ')}, not ${wantLabel}.` });
    }
  }

  if (criteria.legalTenure) {
    // Structured ownership first, then explicit description evidence;
    // "no condo fees" never reads as condo tenure. Unknown can never
    // satisfy a stated tenure requirement.
    const { ownerships } = normalizeTypeEvidence(row);
    const want = criteria.legalTenure;
    if (ownerships.includes(want)) {
      criteriaOut.push({ key: 'legalTenure', label: 'Tenure', status: 'confirmed', detail: `Listing states ${want} tenure (from its published text — not a legal tenure record).` });
    } else if (ownerships.length > 0) {
      criteriaOut.push({ key: 'legalTenure', label: 'Tenure', status: 'does-not-match', detail: `Listing states ${ownerships.join(' / ')} tenure, not ${want}.` });
    } else {
      criteriaOut.push({ key: 'legalTenure', label: 'Tenure', status: 'unknown', detail: 'Tenure not stated in the listing — freehold/condo status cannot be verified from published data.' });
    }
  }

  if (criteria.priceBasis) {
    const b = normalized.priceBasis;
    const wantMap: Record<string, string> = { net: 'net_of_rebate', inclusive: 'hst_included', exclusive: 'hst_extra' };
    const wantLabel: Record<string, string> = { net: 'net of HST rebate', inclusive: 'HST-inclusive', exclusive: 'HST-extra' };
    if (b.state === 'known' && b.value === wantMap[criteria.priceBasis]) {
      criteriaOut.push({ key: 'priceBasis', label: 'Price basis', status: 'confirmed', detail: `Prices are ${wantLabel[criteria.priceBasis]} as required.` });
    } else if (b.state === 'known') {
      criteriaOut.push({ key: 'priceBasis', label: 'Price basis', status: 'does-not-match', detail: `Price basis is not ${wantLabel[criteria.priceBasis]}.` });
    } else {
      criteriaOut.push({ key: 'priceBasis', label: 'Price basis', status: 'unknown', detail: 'Price basis not stated for this project.' });
    }
  }

  if (criteria.occupancyBefore) {
    // Occupancy deadline (Phase 2, Nov 27, 2026): judged ONLY from the
    // published occupancy window. Confirmed when the window STARTS
    // before the deadline ("estimated occupancy 2027–2028" starts in
    // 2027, so it confirms "before Jan 1, 2028"); does-not-match when
    // the window starts on/after it; unknown when no occupancy is
    // published or no year can be read from it. The derived window is
    // never displayed — the detail quotes the published line.
    const cutoff = parseIsoDate(criteria.occupancyBefore);
    const label = `Occupancy before ${formatCutoffLabel(criteria.occupancyBefore)}`;
    const win = parseOccupancyWindow(row.occupancyLines);
    if (!cutoff) {
      criteriaOut.push({ key: 'occupancy', label: 'Occupancy', status: 'unknown', detail: 'Occupancy deadline could not be read — please rephrase the date.' });
    } else if (!win) {
      criteriaOut.push({ key: 'occupancy', label: 'Occupancy', status: 'unknown', detail: `Occupancy date not published — cannot verify occupancy before ${formatCutoffLabel(criteria.occupancyBefore)}.` });
    } else if (
      win.earliest.year < cutoff.year ||
      (win.earliest.year === cutoff.year && win.earliest.month < cutoff.month)
    ) {
      criteriaOut.push({ key: 'occupancy', label: 'Occupancy', status: 'confirmed', detail: `Occupancy published as “${win.raw}” — window starts ${monthYearLabel(win.earliest.year, win.earliest.month)}, before ${formatCutoffLabel(criteria.occupancyBefore)}.` });
    } else {
      criteriaOut.push({ key: 'occupancy', label: 'Occupancy', status: 'does-not-match', detail: `Occupancy published as “${win.raw}” — starts ${monthYearLabel(win.earliest.year, win.earliest.month)}, not before ${formatCutoffLabel(criteria.occupancyBefore)}.` });
    }
  }

  if (criteria.statusStage && criteria.statusStage !== 'ALL') {
    const st = statusMatchesStage(row.selling_status, criteria.statusStage);
    criteriaOut.push({
      key: 'status',
      label: 'Status',
      status: st,
      detail:
        st === 'confirmed'
          ? `Status matches ${criteria.statusStage.toLowerCase()}.`
          : st === 'unknown'
            ? 'Status not published.'
            : `Status is “${row.selling_status || 'not published'}”, not ${criteria.statusStage.toLowerCase()}.`,
    });
  }

  if (criteria.tenure) {
    if (criteria.tenure === 'pre-con') {
      if (row.is_demo) {
        criteriaOut.push({ key: 'tenure', label: 'Pre-construction', status: 'does-not-match', detail: 'Demo resale sample — not a pre-construction project.' });
      } else {
        criteriaOut.push({ key: 'tenure', label: 'Pre-construction', status: 'confirmed', detail: 'Pre-construction builder data.' });
      }
    } else if (criteria.tenure === 'resale') {
      if (row.is_demo) {
        criteriaOut.push({ key: 'tenure', label: 'Resale', status: 'confirmed', detail: 'Demo resale sample.' });
      } else {
        criteriaOut.push({ key: 'tenure', label: 'Resale', status: 'does-not-match', detail: 'Pre-construction project, not resale.' });
      }
    }
    // 'rent' / 'commercial' tenure is not verifiable from pre-con rows:
    // callers say so in the answer instead of filtering on it here.
  }

  // Joint gating (Phase 1, item 1.5): bedrooms AND price together
  // confirm ONLY when the same unit / floor-plan record satisfies
  // both. Project-level data can confirm each on its own — a starting
  // price within budget, a bedroom range reaching the minimum — but
  // the $599,990 starting price may belong to a 2-bedroom model while
  // the 3-bedroom model costs more, so the combination stays
  // possible-match with the missing evidence ('Exact unit') named.
  // It runs only when both criteria individually confirmed; when
  // either is already unknown / does-not-match the verdict is already
  // possible / does-not-match and there is nothing joint to add.
  // Unit-level evidence is either an explicit unit record
  // (unitBeds + unitPrice) or a demo resale row, which is a single
  // home — its beds and price describe that one home, so the pair
  // genuinely confirms together.
  const bedsEv = criteriaOut.find((c) => c.key === 'beds');
  const priceEv = criteriaOut.find((c) => c.key === 'price');
  if (
    criteria.minBeds != null &&
    (criteria.maxPrice != null || criteria.minPrice != null) &&
    bedsEv?.status === 'confirmed' &&
    priceEv?.status === 'confirmed'
  ) {
    const unit = unitLevelEvidence(row);
    if (!unit) {
      criteriaOut.push({
        key: 'unit-fit',
        label: 'Exact unit',
        status: 'unknown',
        detail:
          'Project starting price and bedroom range are project-level — no single unit is verified to satisfy bedrooms and price together.',
      });
    } else {
      const unitBedsOk = unit.beds >= criteria.minBeds;
      const unitPriceOk =
        (criteria.maxPrice == null || unit.price <= criteria.maxPrice) &&
        (criteria.minPrice == null || unit.price >= criteria.minPrice);
      if (unitBedsOk && unitPriceOk) {
        criteriaOut.push({
          key: 'unit-fit',
          label: 'Exact unit',
          status: 'confirmed',
          detail: `This unit is ${unit.beds} bedrooms at $${unit.price.toLocaleString('en-CA')}, within the stated budget.`,
        });
      } else {
        criteriaOut.push({
          key: 'unit-fit',
          label: 'Exact unit',
          status: 'does-not-match',
          detail: `This unit is ${unit.beds} bedrooms at $${unit.price.toLocaleString('en-CA')} — it does not satisfy bedrooms and price together.`,
        });
      }
    }
  }

  const missingLabels = criteriaOut.filter((c) => c.status === 'unknown').map((c) => c.label);
  const confirmedLabels = criteriaOut.filter((c) => c.status === 'confirmed').map((c) => c.label);
  const verdict: CandidateVerdict = criteriaOut.some((c) => c.status === 'does-not-match')
    ? 'does-not-match'
    : criteriaOut.some((c) => c.status === 'unknown')
      ? 'possible-match'
      : 'confirmed-match';

  return {
    verdict,
    criteria: criteriaOut,
    missingLabels,
    confirmedLabels,
    priceIsProjectLevel,
    unitPriceNote: criteria.minBeds != null && priceIsProjectLevel ? UNIT_PRICE_NOTE : null,
  };
}

/**
 * "This filter couldn't be checked" lines for a results header (Phase
 * 2, Nov 27, 2026) — one per active criterion that is unknown for some
 * shown results, e.g. "Occupancy before Jan 1, 2028: 1 project confirms
 * (Rolling Woods, estimated occupancy 2027–2028). 2 don't publish
 * occupancy, shown as unknown." Items are { title, occupancyLines,
 * evaluation } triples; criteria is the shared MatchCriteria.
 */
export function criterionNotices(
  items: { title: string; occupancyLines: string[]; evaluation: CandidateEvaluation | null }[],
  criteria: MatchCriteria,
): string[] {
  if (items.length === 0) return [];
  const notes: string[] = [];
  const statusOf = (item: { evaluation: CandidateEvaluation | null }, key: string) =>
    item.evaluation?.criteria.find((c) => c.key === key)?.status ?? null;
  if (criteria.occupancyBefore) {
    const conf = items.filter((s) => statusOf(s, 'occupancy') === 'confirmed');
    const unk = items.filter((s) => statusOf(s, 'occupancy') === 'unknown');
    if (unk.length > 0) {
      const first = conf[0];
      const firstBit = first
        ? ` (${first.title}${first.occupancyLines[0] ? `, ${first.occupancyLines[0]}` : ''})`
        : '';
      notes.push(
        `Occupancy before ${formatCutoffLabel(criteria.occupancyBefore)}: ${conf.length} project${conf.length === 1 ? '' : 's'} confirm${conf.length === 1 ? 's' : ''}${firstBit}. ${unk.length} ${unk.length === 1 ? "doesn't" : "don't"} publish occupancy, shown as unknown.`,
      );
    }
  }
  const generic: [string, string, boolean][] = [
    ['beds', 'Bedrooms', criteria.minBeds != null],
    ['price', 'Budget', criteria.maxPrice != null || criteria.minPrice != null],
    ['type', 'Home type', !!criteria.propertyType],
    ['city', 'City', !!criteria.city],
  ];
  for (const [key, label, isActive] of generic) {
    if (!isActive) continue;
    const conf = items.filter((s) => statusOf(s, key) === 'confirmed').length;
    const unk = items.filter((s) => statusOf(s, key) === 'unknown').length;
    if (unk > 0) {
      notes.push(`${label}: ${conf} confirm${conf === 1 ? 's' : ''}. ${unk} can't be checked from published data, shown as possible matches.`);
    }
  }
  return notes;
}

/**
 * The rows a search page actually shows, and the notices about them
 * (defect fix, Nov 27, 2026) — the notice counts are computed from
 * the DISPLAYED rows, never the full pool. The homepage used to pass
 * the full confirmed+possible pool to criterionNotices while rendering
 * only the first 24 cards, so the notice read "1 project confirms.
 * 26 don't publish occupancy" above 24 cards — and the one confirmer,
 * Rolling Woods, never appeared at all. Its price is a decade band
 * ("Townhomes from the $600,000s"), so its display price is null and
 * the cheapest-first sort (null → Infinity) put it last, where the
 * 24-card cap cut it off. Two rules fix both halves:
 *   1. when an occupancy deadline is active, possible matches that
 *      CONFIRM occupancy sort first (a stable sort keeps price order
 *      inside each group), so the project the notice names is visible;
 *   2. the cap is applied first and the notices are computed from the
 *      capped rows, so the counts always add up to the cards on
 *      screen. Exclusion policy is untouched — only ordering, and
 *      which rows the notice counts.
 */
export interface DisplayableSearchItem {
  title: string;
  occupancyLines: string[];
  /** Starting price in cents; null/undefined when unpublished (a band or TBA). */
  priceCents?: number | null;
  evaluation: CandidateEvaluation | null;
}

export function visibleSearchResults<T extends DisplayableSearchItem>(
  confirmedIn: T[],
  possibleIn: T[],
  criteria: MatchCriteria,
  cap = 24,
): { confirmed: T[]; possible: T[]; notices: string[] } {
  const byPrice = (a: T, b: T) => (a.priceCents ?? Infinity) - (b.priceCents ?? Infinity);
  const confirmed = [...confirmedIn];
  const possible = [...possibleIn];
  if (criteria.maxPrice != null) {
    confirmed.sort(byPrice);
    possible.sort(byPrice);
  }
  if (criteria.occupancyBefore) {
    const confirmsOccupancy = (item: T) =>
      item.evaluation?.criteria.find((c) => c.key === 'occupancy')?.status === 'confirmed';
    possible.sort((a, b) => Number(confirmsOccupancy(b)) - Number(confirmsOccupancy(a)));
  }
  const shownConfirmed = confirmed.slice(0, cap);
  const shownPossible = possible.slice(0, cap);
  const notices = criterionNotices(
    [...shownConfirmed, ...shownPossible].map((s) => ({
      title: s.title,
      occupancyLines: s.occupancyLines,
      evaluation: s.evaluation,
    })),
    criteria,
  );
  return { confirmed: shownConfirmed, possible: shownPossible, notices };
}

/** One-line human summary: confirmed criteria, then what is not verified. */
export function matchSummary(ev: CandidateEvaluation): string {
  const confirmed = ev.confirmedLabels.length ? `Confirmed: ${ev.confirmedLabels.join(', ')}` : '';
  const missing = ev.missingLabels.length ? `Not verified: ${ev.missingLabels.join(', ')}` : '';
  return [confirmed, missing].filter(Boolean).join(' · ') || 'No criteria to check.';
}

/**
 * Concrete reasons a possible match is not confirmed (Phase 2, Nov 27,
 * 2026) — one short, evidence-named reason per unknown criterion, for
 * the "◐ Possible match — …" label on result cards. The generic
 * missingLabels ("Exact unit", "Occupancy") are internal; buyers see
 * what is actually missing, e.g. "Three-bedroom price needs
 * confirmation" or "Occupancy date not published".
 */
export function possibleMatchReasons(ev: CandidateEvaluation, criteria: MatchCriteria): string[] {
  const reasons: string[] = [];
  for (const c of ev.criteria) {
    if (c.status !== 'unknown') continue;
    switch (c.key) {
      case 'unit-fit':
        reasons.push(
          criteria.minBeds != null
            ? `${criteria.minBeds}-bedroom price needs confirmation`
            : 'Exact unit price needs confirmation',
        );
        break;
      case 'occupancy':
        reasons.push('Occupancy date not published');
        break;
      case 'beds':
        reasons.push('Bedrooms not published');
        break;
      case 'price':
        reasons.push('Pricing TBA / price needs builder confirmation — possible match only');
        break;
      case 'type': {
        const want = criteria.propertyType
          ? (HOME_TYPE_LABELS[criteria.propertyType as HomeType] ?? criteria.propertyType)
          : 'requested type';
        reasons.push(`Home type not verified as ${want}`);
        break;
      }
      case 'city':
        reasons.push('City not published');
        break;
      case 'legalTenure':
        reasons.push('Tenure not stated');
        break;
      case 'priceBasis':
        reasons.push('Price basis not stated');
        break;
      case 'status':
        reasons.push('Status not published');
        break;
      default:
        reasons.push(`${c.label} not verified`);
    }
  }
  return reasons;
}

// ---------------------------------------------------------------------------
// Result group + detail labels (Dec 9, 2026) — one vocabulary for
// shortlist / Ask results. No confidence percentages: the label says
// what level of evidence backs the card.
// ---------------------------------------------------------------------------

export type MatchGroup = 'confirmed-unit' | 'matching-project' | 'possible' | 'alternative';

export const MATCH_GROUP_LABELS: Record<MatchGroup, string> = {
  'confirmed-unit': 'Confirmed unit matches',
  'matching-project': 'Matching projects',
  possible: 'Possible matches',
  alternative: 'Alternatives',
};

export type DetailStatusLabel =
  | 'Details verified'
  | 'Project-level information'
  | 'Some details pending'
  | 'Availability needs confirmation';

/**
 * Group for one evaluation. A confirmed verdict backed by a single
 * verified unit (unit-fit confirmed) is a confirmed UNIT match; a
 * confirmed verdict on project-level data is a matching PROJECT.
 * Excluded rows are only ever 'alternative' when a caller explicitly
 * surfaces them as such — never silently mixed into matches.
 */
export function matchGroupFor(
  ev: CandidateEvaluation,
  opts: { alternative?: boolean } = {},
): MatchGroup {
  if (opts.alternative || ev.verdict === 'does-not-match') return 'alternative';
  if (ev.verdict === 'possible-match') return 'possible';
  const unitFit = ev.criteria.find((c) => c.key === 'unit-fit');
  return unitFit?.status === 'confirmed' ? 'confirmed-unit' : 'matching-project';
}

export function detailStatusLabel(
  ev: CandidateEvaluation,
  opts: { alternative?: boolean } = {},
): DetailStatusLabel {
  const group = matchGroupFor(ev, opts);
  if (group === 'confirmed-unit') return 'Details verified';
  const availabilityUnknown = ev.criteria.some(
    (c) => (c.key === 'status' || c.key === 'availability') && c.status !== 'confirmed',
  );
  if (group === 'alternative' || availabilityUnknown) return 'Availability needs confirmation';
  if (group === 'possible') return 'Some details pending';
  return 'Project-level information';
}

export interface PartitionedCandidates<T extends MatchableRow> {
  confirmed: { row: T; evaluation: CandidateEvaluation }[];
  possible: { row: T; evaluation: CandidateEvaluation }[];
  excluded: { row: T; evaluation: CandidateEvaluation }[];
}

/** Split rows into confirmed / possible / excluded under one policy. */
export function partitionCandidates<T extends MatchableRow>(
  rows: T[],
  criteria: MatchCriteria,
): PartitionedCandidates<T> {
  const out: PartitionedCandidates<T> = { confirmed: [], possible: [], excluded: [] };
  for (const row of rows) {
    const evaluation = evaluateCandidate(row, criteria);
    if (evaluation.verdict === 'confirmed-match') out.confirmed.push({ row, evaluation });
    else if (evaluation.verdict === 'possible-match') out.possible.push({ row, evaluation });
    else out.excluded.push({ row, evaluation });
  }
  return out;
}

/**
 * Featured strip under active filters (S01): only featured rows that
 * CONFIRM every active criterion stay featured. Possible matches are
 * not promoted to the featured strip. With no active criteria the
 * input order is preserved (the unfiltered strip is unchanged).
 */
export function filterFeatured<T extends MatchableRow>(rows: T[], criteria: MatchCriteria): T[] {
  if (!hasActiveCriteria(criteria)) return rows;
  return rows.filter((row) => evaluateCandidate(row, criteria).verdict === 'confirmed-match');
}

/**
 * Live-vs-demo scope (S04, tightened Phase 1 item 1.5): demo resale
 * samples are included ONLY on explicit resale/demo intent — tenure
 * explicitly 'resale', or an explicit demo request — and never when
 * the buyer excluded demo data. A plain pre-con query (tenure unset)
 * never includes them: unset tenure is not consent to sample data.
 * A pre-construction request never includes them either.
 */
export function shouldIncludeDemoResale(criteria: {
  tenure?: string | null;
  excludeDemo?: boolean;
  demoRequested?: boolean;
}): boolean {
  if (criteria.excludeDemo) return false;
  if (criteria.tenure === 'resale') return true;
  if (criteria.demoRequested) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Directory filter URL contract (§12 S01): one normalized contract for
// city, budget, bedrooms, type, status and pagination. The URL is the
// source of truth, so Back/Forward and shared URLs reproduce the state.
// ---------------------------------------------------------------------------

export interface DirectoryFilterParams {
  city: string | null;
  maxPrice: number | null;
  minPrice: number | null;
  beds: number | null;
  type: string | null;
  status: string | null;
  developer: string | null;
  q: string | null;
  /** Result ordering: newest first (default), or by published starting price. */
  sort: DirectorySort;
  page: number | null;
}

export const DIRECTORY_TYPES = ['town', 'condo', 'detached', 'semi', 'stacked', 'commercial'] as const;

export type DirectorySort = 'complete' | 'newest' | 'price-asc' | 'price-desc';

export const DIRECTORY_SORTS: readonly DirectorySort[] = ['complete', 'newest', 'price-asc', 'price-desc'];

export function parseDirectoryFilters(
  sp: Record<string, string | string[] | undefined>,
): DirectoryFilterParams {
  const one = (v: string | string[] | undefined): string | null =>
    typeof v === 'string' ? v : Array.isArray(v) ? v[0] ?? null : null;
  const cityRaw = one(sp.city);
  const typeRaw = one(sp.type);
  const sortRaw = one(sp.sort);
  return {
    city: cityRaw && cityRaw.toUpperCase() !== 'ALL' ? cityRaw.toUpperCase() : null,
    maxPrice: (() => {
      const n = Number(one(sp.maxPrice));
      return Number.isFinite(n) && n > 0 ? n : null;
    })(),
    minPrice: (() => {
      const n = Number(one(sp.minPrice));
      return Number.isFinite(n) && n > 0 ? n : null;
    })(),
    sort: sortRaw && (DIRECTORY_SORTS as readonly string[]).includes(sortRaw)
      ? (sortRaw as DirectorySort)
      : 'complete',
    beds: (() => {
      const n = Number(one(sp.beds));
      return Number.isFinite(n) && n > 0 ? n : null;
    })(),
    type: typeRaw && (DIRECTORY_TYPES as readonly string[]).includes(typeRaw.toLowerCase())
      ? typeRaw.toLowerCase()
      : null,
    status: one(sp.status),
    developer: (() => {
      const d = one(sp.developer);
      return d && d.trim() ? d.trim() : null;
    })(),
    q: (() => {
      const q = one(sp.q);
      return q && q.trim() ? q.trim() : null;
    })(),
    page: (() => {
      const n = Number(one(sp.page));
      return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
    })(),
  };
}

/** Canonical query string for a filter set (fixed key order; page only when > 1). */
export function directoryFilterQuery(f: DirectoryFilterParams): string {
  const ps = new URLSearchParams();
  if (f.city) ps.set('city', f.city.toLowerCase());
  if (f.minPrice) ps.set('minPrice', String(f.minPrice));
  if (f.maxPrice) ps.set('maxPrice', String(f.maxPrice));
  if (f.beds) ps.set('beds', String(f.beds));
  if (f.type) ps.set('type', f.type);
  if (f.status) ps.set('status', f.status);
  if (f.developer) ps.set('developer', f.developer);
  if (f.q) ps.set('q', f.q);
  if (f.sort && f.sort !== 'complete') ps.set('sort', f.sort);
  if (f.page && f.page > 1) ps.set('page', String(f.page));
  return ps.toString();
}

const FILTER_KEYS = ['city', 'minPrice', 'maxPrice', 'beds', 'type', 'status', 'developer', 'q', 'sort'] as const;

/**
 * Merge one filter change into the current URL params — the pure core
 * of the directory's pushParams. Any filter change resets pagination
 * (page is deleted); changing only the page keeps the filters. Used by
 * the client with the last INTENDED params (not the possibly-stale
 * router snapshot), so rapid consecutive selections cannot drop an
 * earlier choice — see DirectoryInteractive.pushParams.
 */
export function mergeDirectoryParams(
  current: Record<string, string>,
  overrides: Record<string, string | null>,
): string {
  const ps = new URLSearchParams();
  for (const [k, v] of Object.entries(current)) ps.set(k, v);
  let filterChanged = false;
  for (const [k, v] of Object.entries(overrides)) {
    const before = ps.get(k);
    if (v === null || v === '') {
      if (before !== null) filterChanged = filterChanged || (FILTER_KEYS as readonly string[]).includes(k);
      ps.delete(k);
    } else {
      if (before !== v) filterChanged = filterChanged || (FILTER_KEYS as readonly string[]).includes(k);
      ps.set(k, v);
    }
  }
  if (filterChanged) ps.delete('page');
  return ps.toString();
}

/** Clamp a requested page into [1, totalPages] after filters change. */
export function clampPage(page: number, totalPages: number): number {
  const total = Math.max(1, totalPages);
  if (!Number.isFinite(page) || page < 1) return 1;
  return Math.min(Math.floor(page), total);
}

// ---------------------------------------------------------------------------
// Deterministic natural-language filter extraction (moved here from
// /api/ask so /api/chat can use the same ground truth). The LLM parse in
// /api/ask only fills gaps this misses; filters never depend on the
// model returning them.
// ---------------------------------------------------------------------------

export interface SearchFilters {
  city: string | null;
  maxPrice: number | null;
  minBeds: number | null;
  minBaths: number | null;
  minParking: number | null;
  propertyType: string | null;
  tenure: string | null;
  transit: boolean;
  accessibility: boolean;
  mustHaves: string[];
  /** Buyer explicitly asked to exclude demo/sample listings. */
  excludeDemo: boolean;
  /**
   * Buyer explicitly asked for demo/sample listings (Phase 1, item
   * 1.5) — deterministic-only, like tenure: the LLM never sets it.
   * The only opt-in for demo resale besides tenure 'resale'.
   */
  demoRequested: boolean;
  /**
   * STRICT mode (remediation 2026-11-13, §4): the buyer demanded homes
   * matching ALL filters only ("only return homes matching all
   * filters", "no possible matches"). Possible matches are never
   * carded while this is on; it persists across turns until the buyer
   * relaxes it.
   */
  strict: boolean;
  /**
   * Legal tenure requirement ('freehold' | 'condo') — separate from the
   * sales-channel `tenure` above. Parsed deterministically from the
   * buyer's own words ("freehold townhomes"); judged from the listing's
   * published text, never from a database column (none exists).
   */
  legalTenure: 'freehold' | 'condo' | null;
  /** Required HST price basis, when the buyer states one. */
  priceBasis: 'net' | 'inclusive' | 'exclusive' | null;
  /**
   * Occupancy deadline (Phase 2, Nov 27, 2026): ISO date the buyer
   * wants occupancy before, e.g. "2028-01-01" for "occupancy before
   * 2028". Parsed deterministically from occupancy / move-in language
   * only — a bare "before 2028" is not an occupancy ask. Judged from
   * the listing's published occupancy text (see parseOccupancyWindow),
   * never from an invented date.
   */
  occupancyBefore: string | null;
}

export function emptySearchFilters(): SearchFilters {
  return {
    city: null, maxPrice: null, minBeds: null, minBaths: null, minParking: null,
    propertyType: null, tenure: null, transit: false, accessibility: false,
    mustHaves: [], excludeDemo: false, demoRequested: false,
    strict: false, legalTenure: null, priceBasis: null,
    occupancyBefore: null,
  };
}

const WORD_NUM: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
};

function wordOrDigitNum(s?: string | null): number | null {
  if (!s) return null;
  const d = parseInt(s, 10);
  if (!isNaN(d)) return d;
  return WORD_NUM[s.toLowerCase()] ?? null;
}

const GTA_CITIES = [
  'Brampton', 'Mississauga', 'Oakville', 'Toronto', 'Vaughan', 'Markham',
  'Milton', 'Burlington', 'Hamilton', 'Ajax', 'Pickering', 'Whitby', 'Oshawa',
  'Richmond Hill', 'Cambridge', 'Kitchener', 'Waterloo', 'Guelph', 'Caledon',
  'Georgetown', 'Aurora', 'Newmarket', 'Scarborough', 'Etobicoke', 'North York',
];

/** Curated GTA city list (same list the deterministic parser uses). */
export { GTA_CITIES };

export function parseFiltersDeterministic(query: string, prior: SearchFilters): SearchFilters {
  const q = query.toLowerCase();
  const f: SearchFilters = { ...prior, mustHaves: [...(prior.mustHaves || [])] };

  const priceM = q.match(/(?:under|below|less than|up to|maximum|max|budget(?: of)?)\s*\$?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|m|million)?/);
  if (priceM) {
    let v = parseFloat(priceM[1].replace(/,/g, ''));
    const unit = (priceM[2] || '').toLowerCase();
    if (unit === 'k' || unit === 'thousand') v *= 1000;
    if (unit === 'm' || unit === 'million') v *= 1000000;
    // Rental budgets are monthly ("rentals under $2,500"): the $10K
    // floor silently dropped them (Dec 3, 2026 baseline). Allow small
    // budgets only on explicit rent language or a rent prior.
    const rentContext = /\brent\b|\brental|\blease\b/.test(q) || prior.tenure === 'rent';
    if (v >= (rentContext ? 300 : 10000)) f.maxPrice = Math.round(v);
  }
  // Constraint removal (Dec 3, 2026): follow-ups must be able to
  // CLEAR a constraint, not only add/replace — "any budget" after
  // "under $900K" previously kept the $900K cap forever.
  if (/\bany (budget|price)\b|\bno budget( limit)?\b|\bremove (the )?budget\b/.test(q)) f.maxPrice = null;
  if (/\banywhere\b|\bany (city|area|location)\b|\bremove (the )?(city|area)\b/.test(q)) f.city = null;
  if (/\bany (bedrooms?|beds?)\b|\bremove (the )?bed/.test(q)) f.minBeds = null;
  if (/\bany (home )?type\b|\bremove (the )?(home )?type\b/.test(q)) f.propertyType = null;
  if (/\bno (transit|go) (requirement|filter)?\b|\bremove transit\b/.test(q)) f.transit = false;
  if (/\bnot (only )?freehold\b|\bany tenure\b/.test(q)) f.legalTenure = null;

  const bedsM = q.match(/(\d+|one|two|three|four|five|six)[\s-]*(?:bedrooms?|beds?)\b/);
  const beds = wordOrDigitNum(bedsM?.[1]);
  if (beds !== null) f.minBeds = beds;
  const bathsM = q.match(/(\d+|one|two|three|four|five)[\s-]*(?:bathrooms?|baths?)\b/);
  const baths = wordOrDigitNum(bathsM?.[1]);
  if (baths !== null) f.minBaths = baths;
  const parkM = q.match(/parking\s*(?:for\s*)?(\d+|one|two|three|four)|(\d+|one|two|three|four)\s*(?:car\s*)?parking/);
  const parking = wordOrDigitNum(parkM?.[1] || parkM?.[2]);
  if (parking !== null) f.minParking = parking;

  for (const city of GTA_CITIES) {
    if (new RegExp(`\\b${city.toLowerCase()}\\b`).test(q)) { f.city = city; break; }
  }
  // Narrow forms first (Nov 23, 2026): "semi-detached" contains
  // "detached" and "stacked towns" contains "towns" — checking the
  // broad families first would silently widen a narrow ask.
  if (/\bstacked\b/.test(q)) f.propertyType = 'stacked';
  else if (/\bsemi[\s-]?detached\b|\bsemis?\b/.test(q)) f.propertyType = 'semi';
  else if (/\bdetached\b|\bsingle\b/.test(q)) f.propertyType = 'detached';
  // Plural included (Phase 1 accuracy, A11): "Towns in Brampton" must
  // parse as the town type — \btown\b alone never matched "towns", so
  // the criterion silently vanished and condos leaked into town answers.
  else if (/\btownhomes?\b|\btownhouses?\b|\btowns?\b/.test(q)) f.propertyType = 'town';
  else if (/\bcondo|\bapartment|\bsuite\b/.test(q)) f.propertyType = 'condo';
  else if (/\bcommercial|\boffice|\bretail\b/.test(q)) f.propertyType = 'commercial';

  if (/\brent\b|\brental|\blease\b|\bfor rent\b/.test(q)) f.tenure = 'rent';
  else if (/\bresale\b/.test(q)) f.tenure = 'resale';
  else if (/\bpre-?con|\bpreconstruction|\bnew build|\bnew-build\b/.test(q)) f.tenure = 'pre-con';
  else if (/\bcommercial\b/.test(q)) f.tenure = 'commercial';

  if (/\bexclude demo|\bno demo|\bwithout demo|\bnot demo|\bdemo listings? excluded\b/.test(q)) f.excludeDemo = true;

  // Explicit demo request (Phase 1, item 1.5): demo resale samples
  // are opt-in only. "demo/sample listings|homes" or "show me the
  // demo(s)" opts in — but never when the same message excludes demos
  // ("exclude demo listings" must not trip the "demo listings" arm).
  if (
    !f.excludeDemo &&
    (/\bdemo (listings?|homes?|resale|data)\b/.test(q) ||
      /\bsample (listings?|homes?|resale)\b/.test(q) ||
      /\binclude (the )?demos?\b/.test(q) ||
      /\bshow (me )?(the )?(demo|sample)s?\b/.test(q))
  ) f.demoRequested = true;

  // STRICT mode (remediation 2026-11-13, S1): set only on the buyer's
  // own exact-match language; cleared only on explicit relaxation.
  // Prior state persists through follow-up turns (the spread above).
  if (/\brelax|\bbroaden|\bwiden the search|\bshow (me )?(more|everything|all results)\b|\bnot strict\b/.test(q)) f.strict = false;
  else if (
    /\bonly (return|show|give|list|send)\b/.test(q) ||
    /\bmatching all\b|\bmatch all\b|\ball of those\b|\bno possible matches\b|\bexact matches?\b|\bstrict(ly)?\b|\bmust match\b/.test(q)
  ) f.strict = true;

  // Legal tenure (S5): "freehold" is a tenure word, not a channel word —
  // the channel `tenure` handling above deliberately never touches it
  // (F2 guardrail). A condo-tenure ask is carried by propertyType.
  if (/\bfreehold\b/.test(q)) f.legalTenure = 'freehold';

  // Price basis (S8): only on the buyer's explicit basis language.
  if (/\bnet of (the )?hst\b|\bnet price\b|\bafter (the )?hst rebate\b/.test(q)) f.priceBasis = 'net';
  else if (/\bhst included\b|\bincluding hst\b|\binclusive of hst\b/.test(q)) f.priceBasis = 'inclusive';
  else if (/\bplus hst\b|\bexcluding hst\b|\bhst extra\b/.test(q)) f.priceBasis = 'exclusive';

  // Occupancy deadline (Phase 2, Nov 27, 2026): only on explicit
  // occupancy / move-in / possession / completion language — a bare
  // "before 2028" is not an occupancy ask. "before YYYY" → Jan 1 of
  // YYYY; "by YYYY" → Jan 1 of YYYY+1 (occupancy any time during YYYY
  // satisfies "by"); an explicit month pins that month's 1st.
  const occM = q.match(/(?:occupancy|move[ -]?in|possession|completion|closing)\s+(?:before|by|no later than|in)\s+([a-z]+)?\s*(20\d\d)/);
  if (occM) {
    const monthWord = (occM[1] || '').toLowerCase();
    const occYear = parseInt(occM[2], 10);
    const occMonth = OCC_MONTH_WORDS[monthWord] ?? null;
    if (occMonth) {
      f.occupancyBefore = `${occYear}-${String(occMonth).padStart(2, '0')}-01`;
    } else if (/\b(by|in)\b/.test(occM[0])) {
      f.occupancyBefore = `${occYear + 1}-01-01`;
    } else {
      f.occupancyBefore = `${occYear}-01-01`;
    }
  }

  if (/\bnear (the )?go\b|\bnear transit|\bclose to (the )?(go|transit|station)\b|\bgo station\b/.test(q)) f.transit = true;
  if (/\baccessible\b|\bwheelchair\b|\bstep-?free\b|\belevator\b/.test(q)) f.accessibility = true;

  const mh = new Set(f.mustHaves);
  if (/separate.?entrance|basement.?entrance|in.?law|separate.?unit|rental unit/i.test(query)) mh.add('separate entrance');
  f.mustHaves = [...mh];
  return f;
}

/** Map the ask/chat SearchFilters onto the shared MatchCriteria. */
export function criteriaFromSearchFilters(f: SearchFilters): MatchCriteria {
  return {
    city: f.city,
    maxPrice: f.maxPrice,
    minBeds: f.minBeds,
    propertyType: (f.propertyType as MatchCriteria['propertyType']) ?? null,
    tenure: (f.tenure as MatchCriteria['tenure']) ?? null,
    excludeDemo: f.excludeDemo,
    demoRequested: f.demoRequested,
    strict: f.strict,
    legalTenure: f.legalTenure ?? null,
    priceBasis: f.priceBasis ?? null,
    occupancyBefore: f.occupancyBefore ?? null,
  };
}

// ---------------------------------------------------------------------------
// Search turns, readable query text, and the homepage URL contract
// (Phase 2, Nov 27, 2026)
//
// A follow-up NARROWS the current search — it never restarts it. The
// deterministic parser already merges (spread prior, override what
// this message states); applySearchTurn adds the only reset rule: the
// buyer says "new search" (or taps Clear), and only then is the prior
// state dropped. Everything else — including a message that mentions
// a new city or a new price — keeps the criteria it does not mention.
// ---------------------------------------------------------------------------

/**
 * Parse one typed turn against the prior filters. Returns the merged
 * filters and whether this turn was an explicit fresh search ("new
 * search" in the text — the phrase is stripped before parsing, so
 * "new build" never trips it).
 */
export function applySearchTurn(text: string, prior: SearchFilters): { filters: SearchFilters; fresh: boolean } {
  const fresh = /\bnew search\b/i.test(text);
  const cleaned = fresh ? text.replace(/\bnew search\b/gi, ' ').replace(/\s+/g, ' ').trim() : text;
  return { filters: parseFiltersDeterministic(cleaned, fresh ? emptySearchFilters() : prior), fresh };
}

const FILTER_TYPE_PLURAL: Record<string, string> = {
  town: 'townhomes', condo: 'condos', detached: 'detached homes',
  semi: 'semi-detached homes', stacked: 'stacked townhomes', commercial: 'commercial properties',
};

/**
 * Plain-language phrase for a filter set, for the search box after a
 * chip is removed or a search is restored from the URL — e.g.
 * "3-bedroom pre-construction townhomes in Brampton under $900,000
 * with occupancy before Jan 1, 2028". Display text only; never parsed
 * back as a source of truth (the chips are).
 */
export function filtersToQueryText(f: SearchFilters): string {
  const parts: string[] = [];
  if (f.minBeds) parts.push(`${f.minBeds}-bedroom`);
  if (f.legalTenure) parts.push(f.legalTenure);
  if (f.tenure === 'pre-con') parts.push('pre-construction');
  if (f.propertyType) parts.push(FILTER_TYPE_PLURAL[f.propertyType] ?? f.propertyType);
  else if (f.minBeds) parts.push('homes');
  if (f.city) parts.push(`in ${f.city}`);
  if (f.maxPrice) parts.push(`under $${f.maxPrice.toLocaleString('en-CA')}`);
  if (f.occupancyBefore) parts.push(`with occupancy before ${formatCutoffLabel(f.occupancyBefore)}`);
  return parts.join(' ');
}

/**
 * Canonical homepage search query string (fixed key order):
 * /?city=brampton&type=town&beds=3&max=900000&occ=2028-01-01
 * Only non-null criteria are present. `max` is the buyer's budget
 * cap — a search filter, not a deal figure; no contact details ever
 * go into a URL (see the directory contract, which already carries
 * maxPrice in its URL the same way). `transit=1` carries the
 * "near GO / transit" flag (customer journey, Nov 28, 2026): it is
 * not a matchable criterion — GO-station distance is not published
 * per project — but it is part of the search, so it survives a
 * refresh and a shared link exactly like the other chips.
 */
export function searchQueryFromFilters(f: SearchFilters): string {
  const ps = new URLSearchParams();
  if (f.city) ps.set('city', f.city.toLowerCase());
  if (f.propertyType) ps.set('type', f.propertyType);
  if (f.minBeds) ps.set('beds', String(f.minBeds));
  if (f.maxPrice) ps.set('max', String(f.maxPrice));
  if (f.occupancyBefore) ps.set('occ', f.occupancyBefore);
  if (f.tenure) ps.set('tenure', f.tenure);
  if (f.legalTenure) ps.set('legal', f.legalTenure);
  if (f.transit) ps.set('transit', '1');
  return ps.toString();
}

/**
 * Parse a homepage search query string back into filters. Returns
 * null when no known search param is present (plain homepage visit).
 * Unknown/invalid values are dropped, never passed through.
 */
export function filtersFromSearchQuery(sp: URLSearchParams): SearchFilters | null {
  const f = emptySearchFilters();
  let found = false;
  const cityRaw = sp.get('city');
  if (cityRaw && cityRaw.trim()) {
    const hit = GTA_CITIES.find((c) => c.toLowerCase() === cityRaw.trim().toLowerCase());
    f.city = hit ?? cityRaw.trim();
    found = true;
  }
  const type = normalizeHomeTypeValue(sp.get('type'));
  if (type) { f.propertyType = type; found = true; }
  const beds = Number(sp.get('beds'));
  if (Number.isFinite(beds) && beds > 0) { f.minBeds = Math.floor(beds); found = true; }
  const max = Number(sp.get('max'));
  if (Number.isFinite(max) && max > 0) { f.maxPrice = Math.floor(max); found = true; }
  const occ = sp.get('occ');
  if (occ && parseIsoDate(occ)) { f.occupancyBefore = occ; found = true; }
  const tenure = sp.get('tenure');
  if (tenure === 'pre-con' || tenure === 'resale' || tenure === 'rent' || tenure === 'commercial') {
    f.tenure = tenure;
    found = true;
  }
  const legal = sp.get('legal');
  if (legal === 'freehold' || legal === 'condo') {
    f.legalTenure = legal;
    found = true;
  }
  if (sp.get('transit') === '1') {
    f.transit = true;
    found = true;
  }
  return found ? f : null;
}

// ---------------------------------------------------------------------------
// Customer journey (Nov 28, 2026) — plain-English search routing,
// the one clarifying question, and the no-match path.
//
// The homepage search bar takes a question before sign-in and routes
// it to the right experience. Routing is deterministic (the same
// regexes the homepage used inline before this move — behaviour
// unchanged, now unit-tested): a rental question goes to Rentals, a
// money question to Finance, everything else to New Projects. Only
// ONE clarifying question is ever asked, and only when the answer
// materially changes the results: a transit search with no city
// ("new townhomes near the GO train") cannot be answered well for
// all of Ontario — the city decides the results. Every other
// question runs as typed; a missing city on a plain search is not a
// question, it is an Ontario-wide search.
// ---------------------------------------------------------------------------

export type SearchIntent = 'buy' | 'rent' | 'finance';

/**
 * Which experience a plain-English question belongs to. Order
 * matters: "rent" wins over "finance" ("rent vs buy" is a rental
 * question first), and both win over the buy default.
 */
export function detectSearchIntent(q: string): SearchIntent {
  const lq = q.toLowerCase();
  if (/\brent\b|rentals?|for rent|lease|\/mo|per month|tenant/.test(lq)) return 'rent';
  if (/cash|closing|mortgage|afford|down payment|monthly cost|cost each month|interest rate|pre-approval|finance|closing cost/.test(lq)) return 'finance';
  return 'buy';
}

/**
 * Savings / down-payment amount named in the question, in whole
 * dollars — "I have $80,000 saved", "savings of $80k", "$80,000 down
 * payment". Null when the question names no savings: in particular a
 * HOME price ("I'm looking at an $850K home") is NOT savings, and
 * must never be carried into Finance as one. The Finance branch
 * treats a savings amount as funds available, never as a home price
 * (an $80,000 "home" was the old misread of "I have $80,000 saved").
 */
export function parseSavingsDollars(q: string): number | null {
  const text = String(q || '');
  const m =
    text.match(/\$\s*([\d,]+(?:\.\d+)?)\s*(k|thousand|m|million)?\s*(?:saved|in savings|save\b|down payment\b)/i) ||
    text.match(/(?:saved|savings|down payment)(?:\s+(?:of|are|is|at))?\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k|thousand|m|million)?/i);
  if (!m) return null;
  let v = parseFloat(m[1].replace(/,/g, ''));
  if (!Number.isFinite(v) || v <= 0) return null;
  const unit = (m[2] || '').toLowerCase();
  if (unit === 'k' || unit === 'thousand') v *= 1000;
  if (unit === 'm' || unit === 'million') v *= 1000000;
  return Math.round(v);
}

export interface ClarifyingQuestion {
  question: string;
  hint: string;
}

/**
 * The ONE clarifying question, or null. It fires only for a buy
 * search that asks about transit / GO proximity without naming a
 * city: the station or city decides which projects are relevant, so
 * the answer materially changes the results. It never fires when a
 * city is already set, when transit was never mentioned, or for rent
 * / finance questions (the caller checks intent first).
 */
export function clarifyingQuestionFor(f: SearchFilters): ClarifyingQuestion | null {
  if (!f.transit || f.city) return null;
  return {
    question: 'Which city or GO station are you near?',
    hint: 'GO-station distance isn\u2019t published per project, so pick the city and check the listing for the nearest station.',
  };
}

export interface NoMatchChoice {
  /** The filter key removing this choice clears (BuyFilterKey in the client). */
  key: 'city' | 'maxPrice' | 'propertyType';
  label: string;
  detail: string;
}

/**
 * The no-match path's choices (brief §5): widen the area, adjust the
 * budget, change the property type — exactly those three, and only
 * the ones that apply to this search (a search with no city set has
 * no area to widen; a search with no price limit has no budget to
 * adjust). Each choice removes ONE criterion and keeps the rest, so
 * the search is preserved, never restarted and never silently
 * substituted with a different city or an over-budget home. Details
 * name the live filter value — never a hardcoded number.
 */
export function noMatchChoices(f: SearchFilters): NoMatchChoice[] {
  const out: NoMatchChoice[] = [];
  if (f.city) {
    out.push({
      key: 'city',
      label: 'Widen the area',
      detail: `Search all of Ontario instead of ${f.city}`,
    });
  }
  if (f.maxPrice !== null) {
    out.push({
      key: 'maxPrice',
      label: 'Adjust the budget',
      detail: `Remove the $${f.maxPrice.toLocaleString('en-CA')} limit`,
    });
  }
  if (f.propertyType) {
    const label = FILTER_TYPE_PLURAL[f.propertyType] ?? f.propertyType;
    out.push({
      key: 'propertyType',
      label: 'Change the property type',
      detail: `Show all home types, not just ${label}`,
    });
  }
  return out;
}
