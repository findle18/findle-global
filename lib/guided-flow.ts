// lib/guided-flow.ts — homepage guided intake + smart shortlist (preview slice).
//
// Pure helpers only: intent parse/serialize, journey persistence shape,
// and ranking for project-like rows. No I/O, no invented facts.
//
// Ranking policy (never silently relax a stated criterion):
//   - City / budget / home type / timeline are each judged
//     confirmed | unknown | does-not-match via lib/project-matching
//     (timeline is judged here from the published occupancy window).
//   - Any does-not-match excludes the row. Any unknown makes it a
//     POSSIBLE match, shown separately — never as confirmed.
//   - A project starting price alone does not prove a matching
//     layout/type is in budget: budget + type together stay possible
//     unless a single unit record (unitBeds/unitPrice) proves the pair.
//   - Within confirmed / possible, complete-data rows rank first
//     (published price, basis, beds, deposits, occupancy, …), then
//     lower starting price. Purpose (live vs invest) never filters:
//     Findle publishes no yield/return data to judge it by.

import {
  canonicalCityName,
  detailStatusLabel,
  evaluateCandidate,
  inferHomeType,
  matchGroupFor,
  MATCH_GROUP_LABELS,
  parseOccupancyWindow,
  startingPriceOf,
  type DetailStatusLabel,
  type MatchGroup,
  type CriterionEvaluation,
  type HomeType,
  type MatchableRow,
} from './project-matching';
import { displayStatus } from './status';

export const GUIDED_JOURNEY_KEY = 'findle_guided_journey_v1';

export type GuidedHomeType = Exclude<HomeType, 'commercial'>;
export type GuidedTimeline = 'by-2027' | 'by-2028' | '2029-plus' | 'flexible';
export type GuidedPurpose = 'end-user' | 'investor';

export interface GuidedIntent {
  /** Municipality name as stored, or null = anywhere in Ontario. */
  city: string | null;
  /** Budget cap in whole dollars, or null = no cap stated. */
  maxPrice: number | null;
  type: GuidedHomeType | null;
  /** Minimum bedrooms, or null = not stated. Never silently dropped. */
  minBeds: number | null;
  /** Legal tenure requirement, or null = not stated. Never silently dropped. */
  legalTenure: 'freehold' | 'condo' | null;
  timeline: GuidedTimeline | null;
  purpose: GuidedPurpose | null;
}

export const EMPTY_GUIDED_INTENT: GuidedIntent = {
  city: null,
  maxPrice: null,
  type: null,
  minBeds: null,
  legalTenure: null,
  timeline: null,
  purpose: null,
};

export const GUIDED_CITIES = [
  'Toronto', 'Mississauga', 'Brampton', 'Oakville', 'Vaughan', 'Markham',
  'Richmond Hill', 'Milton', 'Burlington', 'Caledon', 'Hamilton', 'Whitby',
  'Oshawa', 'Pickering', 'Ajax', 'Newmarket', 'Aurora', 'Barrie', 'Guelph',
  'Kitchener', 'Cambridge', 'Waterloo', 'London', 'Niagara Falls',
  'St. Catharines', 'Woodstock', 'Brantford', 'Clarington', 'Halton Hills',
  'Whitchurch-Stouffville', 'East Gwillimbury', 'King', 'Ottawa',
] as const;

export const GUIDED_BUDGETS: { value: number; label: string }[] = [
  { value: 600_000, label: 'Under $600K' },
  { value: 750_000, label: 'Under $750K' },
  { value: 900_000, label: 'Under $900K' },
  { value: 1_100_000, label: 'Under $1.1M' },
  { value: 1_500_000, label: 'Under $1.5M' },
];

export const GUIDED_TYPES: { value: GuidedHomeType; label: string }[] = [
  { value: 'condo', label: 'Condo' },
  { value: 'town', label: 'Townhome' },
  { value: 'semi', label: 'Semi-detached' },
  { value: 'detached', label: 'Detached' },
  { value: 'stacked', label: 'Stacked town' },
];

export const GUIDED_TIMELINES: { value: GuidedTimeline; label: string }[] = [
  { value: 'by-2027', label: 'Move in by 2027' },
  { value: 'by-2028', label: 'Move in by 2028' },
  { value: '2029-plus', label: '2029 or later' },
  { value: 'flexible', label: 'Flexible' },
];

export const GUIDED_PURPOSES: { value: GuidedPurpose; label: string }[] = [
  { value: 'end-user', label: "I'll live there" },
  { value: 'investor', label: 'Investor' },
];

const TYPE_VALUES = new Set<string>(GUIDED_TYPES.map((t) => t.value));
const TIMELINE_VALUES = new Set<string>(GUIDED_TIMELINES.map((t) => t.value));
const PURPOSE_VALUES = new Set<string>(GUIDED_PURPOSES.map((t) => t.value));

function first(raw: string | string[] | null | undefined): string | null {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

/** Parse intent from URL search params (object or URLSearchParams). Invalid values are dropped, never guessed. */
export function parseGuidedIntent(
  sp: Record<string, string | string[] | undefined> | URLSearchParams,
): GuidedIntent {
  const get = (k: string) =>
    sp instanceof URLSearchParams ? first(sp.get(k)) : first(sp[k]);
  const cityRaw = get('city');
  const city =
    cityRaw && !/^(any|anywhere|all|ontario)\b/i.test(cityRaw)
      ? cityRaw.slice(0, 80)
      : null;
  const priceRaw = get('maxPrice');
  const priceNum = priceRaw ? Number(priceRaw.replace(/[$,]/g, '')) : NaN;
  const maxPrice =
    Number.isFinite(priceNum) && priceNum >= 50_000 && priceNum <= 50_000_000
      ? Math.round(priceNum)
      : null;
  const typeRaw = get('type')?.toLowerCase() ?? null;
  const bedsNum = Number(get('beds'));
  const minBeds =
    Number.isFinite(bedsNum) && bedsNum >= 1 && bedsNum <= 10 ? Math.floor(bedsNum) : null;
  const legalRaw = get('legal')?.toLowerCase() ?? null;
  const legalTenure =
    legalRaw === 'freehold' || legalRaw === 'condo' ? legalRaw : null;
  const timelineRaw = get('timeline')?.toLowerCase() ?? null;
  const purposeRaw = get('purpose')?.toLowerCase() ?? null;
  return {
    city,
    maxPrice,
    type: typeRaw && TYPE_VALUES.has(typeRaw) ? (typeRaw as GuidedHomeType) : null,
    minBeds,
    legalTenure,
    timeline:
      timelineRaw && TIMELINE_VALUES.has(timelineRaw)
        ? (timelineRaw as GuidedTimeline)
        : null,
    purpose:
      purposeRaw && PURPOSE_VALUES.has(purposeRaw)
        ? (purposeRaw as GuidedPurpose)
        : null,
  };
}

/** Serialize to /shortlist?… omitting every empty field. */
export function guidedShortlistUrl(intent: GuidedIntent): string {
  const p = new URLSearchParams();
  if (intent.city) p.set('city', intent.city);
  if (intent.maxPrice) p.set('maxPrice', String(intent.maxPrice));
  if (intent.type) p.set('type', intent.type);
  if (intent.minBeds) p.set('beds', String(intent.minBeds));
  if (intent.legalTenure) p.set('legal', intent.legalTenure);
  if (intent.timeline) p.set('timeline', intent.timeline);
  if (intent.purpose) p.set('purpose', intent.purpose);
  const qs = p.toString();
  return qs ? `/shortlist?${qs}` : '/shortlist';
}

/** Editable-intent link back to the homepage intake, carrying current answers. */
export function guidedIntakeUrl(intent: GuidedIntent): string {
  const url = guidedShortlistUrl(intent);
  const qs = url.includes('?') ? url.slice(url.indexOf('?') + 1) : '';
  return qs ? `/?guided=1&${qs}#guided-intake` : '/?guided=1#guided-intake';
}

export function hasGuidedCriteria(intent: GuidedIntent): boolean {
  return Boolean(
    intent.city ||
      intent.maxPrice ||
      intent.type ||
      intent.minBeds ||
      intent.legalTenure ||
      (intent.timeline && intent.timeline !== 'flexible'),
  );
}

export function guidedIntentLabels(intent: GuidedIntent): string[] {
  const out: string[] = [];
  out.push(intent.city ?? 'Anywhere in Ontario');
  if (intent.maxPrice) out.push(`Under $${intent.maxPrice.toLocaleString('en-CA')}`);
  const t = GUIDED_TYPES.find((x) => x.value === intent.type);
  if (t) out.push(t.label);
  if (intent.minBeds) out.push(`${intent.minBeds}+ bedrooms`);
  if (intent.legalTenure) out.push(intent.legalTenure === 'freehold' ? 'Freehold' : 'Condo tenure');
  const tl = GUIDED_TIMELINES.find((x) => x.value === intent.timeline);
  if (tl) out.push(tl.label);
  const pu = GUIDED_PURPOSES.find((x) => x.value === intent.purpose);
  if (pu) out.push(pu.label);
  return out;
}

// ---------------------------------------------------------------------------
// Journey persistence (localStorage shape; storage injected for tests)
// ---------------------------------------------------------------------------

export interface GuidedJourney {
  version: 1;
  intent: GuidedIntent;
  step: 'intake' | 'shortlist' | 'compare' | 'numbers' | 'next-step';
  updatedAt: string;
}

export function serializeGuidedJourney(
  intent: GuidedIntent,
  step: GuidedJourney['step'],
  now: Date = new Date(),
): string {
  return JSON.stringify({ version: 1, intent, step, updatedAt: now.toISOString() });
}

export function parseGuidedJourney(raw: string | null | undefined): GuidedJourney | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<GuidedJourney>;
    if (data.version !== 1 || !data.intent || typeof data.intent !== 'object') return null;
    // Re-validate every field through the URL parser — stored junk is dropped.
    const i = data.intent as unknown as Record<string, unknown>;
    const intent = parseGuidedIntent({
      city: typeof i.city === 'string' ? i.city : undefined,
      maxPrice: typeof i.maxPrice === 'number' ? String(i.maxPrice) : undefined,
      type: typeof i.type === 'string' ? i.type : undefined,
      beds: typeof i.minBeds === 'number' ? String(i.minBeds) : undefined,
      legal: typeof i.legalTenure === 'string' ? i.legalTenure : undefined,
      timeline: typeof i.timeline === 'string' ? i.timeline : undefined,
      purpose: typeof i.purpose === 'string' ? i.purpose : undefined,
    });
    const steps = ['intake', 'shortlist', 'compare', 'numbers', 'next-step'];
    return {
      version: 1,
      intent,
      step: steps.includes(data.step as string) ? (data.step as GuidedJourney['step']) : 'intake',
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
    };
  } catch {
    return null;
  }
}

export function saveGuidedJourney(
  store: Pick<Storage, 'setItem'> & Partial<Pick<Storage, 'getItem'>>,
  intent: GuidedIntent,
  step: GuidedJourney['step'],
): void {
  try {
    // Merge-write: finance slice stores assumptions/selectedProjectId in
    // the same key — never erase fields this writer does not own.
    let existing: Record<string, unknown> = {};
    try {
      const raw = store.getItem?.(GUIDED_JOURNEY_KEY);
      if (raw) existing = JSON.parse(raw) as Record<string, unknown>;
    } catch { existing = {}; }
    const next = { ...existing, ...JSON.parse(serializeGuidedJourney(intent, step)) };
    store.setItem(GUIDED_JOURNEY_KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable — the URL still carries the intent.
  }
}

export function loadGuidedJourney(
  store: Pick<Storage, 'getItem'>,
): GuidedJourney | null {
  try {
    return parseGuidedJourney(store.getItem(GUIDED_JOURNEY_KEY));
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------

/** A project-like row: the shared MatchableRow plus display/completeness fields. */
export interface GuidedRow extends MatchableRow {
  id: string;
  depositPublished?: boolean;
  /** Lowest published deposit total (dollars), null when unpublished. */
  depositTotal?: number | null;
  /** ISO date of the latest dated builder source on file, if any. */
  verifiedAt?: string | null;
  image_url?: string | null;
}

export type GuidedVerdict = 'confirmed' | 'possible' | 'excluded';

export interface GuidedRanked<T extends GuidedRow> {
  row: T;
  verdict: GuidedVerdict;
  criteria: CriterionEvaluation[];
  /** Human "why it matches" lines (confirmed criteria details). */
  reasons: string[];
  /** What could not be verified from published data. */
  unknowns: string[];
  /** 0–100 share of key fields actually published. */
  completeness: number;
  confidence: 'High' | 'Medium' | 'Low';
  /** Result group + buyer-facing labels (no confidence %). */
  group: MatchGroup;
  groupLabel: string;
  detailLabel: DetailStatusLabel;
  /** Requirements this row does NOT meet (alternatives name them). */
  misses: string[];
  startingPrice: number | null;
}

const COMPLETENESS_FIELDS: { label: string; weight: number; has: (r: GuidedRow) => boolean }[] = [
  { label: 'starting price', weight: 25, has: (r) => startingPriceOf(r) !== null },
  { label: 'price basis', weight: 10, has: (r) => Boolean((r.price_basis || '').trim()) },
  { label: 'bedrooms', weight: 15, has: (r) => /\d/.test(r.beds_text || '') },
  { label: 'deposit schedule', weight: 20, has: (r) => Boolean(r.depositPublished) },
  {
    label: 'occupancy',
    weight: 15,
    has: (r) => parseOccupancyWindow(r.occupancyLines) !== null,
  },
  { label: 'home type', weight: 5, has: (r) => inferHomeType(r) !== null },
  { label: 'city', weight: 5, has: (r) => Boolean((r.city || '').trim()) },
  { label: 'builder', weight: 5, has: (r) => Boolean((r.developer || '').trim()) },
];

export function guidedCompleteness(row: GuidedRow): {
  score: number;
  published: string[];
  missing: string[];
} {
  let score = 0;
  const published: string[] = [];
  const missing: string[] = [];
  for (const f of COMPLETENESS_FIELDS) {
    if (f.has(row)) {
      score += f.weight;
      published.push(f.label);
    } else {
      missing.push(f.label);
    }
  }
  return { score, published, missing };
}

export function guidedConfidence(score: number): 'High' | 'Medium' | 'Low' {
  return score >= 80 ? 'High' : score >= 55 ? 'Medium' : 'Low';
}

function timelineCriterion(
  row: GuidedRow,
  timeline: GuidedTimeline,
): CriterionEvaluation | null {
  if (timeline === 'flexible') return null;
  const label = 'Timeline';
  const win = parseOccupancyWindow(row.occupancyLines);
  if (!win) {
    return {
      key: 'timeline',
      label,
      status: 'unknown',
      detail: 'Occupancy not published — move-in timing cannot be verified.',
    };
  }
  const raw = win.raw;
  if (timeline === '2029-plus') {
    if (win.earliest.year >= 2029) {
      return { key: 'timeline', label, status: 'confirmed', detail: `Occupancy published as “${raw}” — 2029 or later.` };
    }
    if (win.latest.year < 2029) {
      return { key: 'timeline', label, status: 'does-not-match', detail: `Occupancy published as “${raw}” — before 2029.` };
    }
    return { key: 'timeline', label, status: 'unknown', detail: `Occupancy published as “${raw}” — the window straddles 2029, so timing is not confirmed.` };
  }
  const byYear = timeline === 'by-2027' ? 2027 : 2028;
  if (win.earliest.year <= byYear) {
    return { key: 'timeline', label, status: 'confirmed', detail: `Occupancy published as “${raw}” — window starts by ${byYear}.` };
  }
  return { key: 'timeline', label, status: 'does-not-match', detail: `Occupancy published as “${raw}” — starts after ${byYear}.` };
}

export function evaluateGuidedRow<T extends GuidedRow>(
  row: T,
  intent: GuidedIntent,
): GuidedRanked<T> {
  const criteria: CriterionEvaluation[] = [];

  const status = displayStatus(row.selling_status).status;
  if (status === 'SOLD_OUT' || status === 'CANCELLED' || status === 'ON_HOLD') {
    criteria.push({
      key: 'status',
      label: 'Availability',
      status: 'does-not-match',
      detail: `Status is ${displayStatus(row.selling_status).label.toLowerCase()} — not shortlisted.`,
    });
  }

  // Canonical municipality on both sides (Etobicoke rows are Toronto,
  // Stouffville rows are Whitchurch-Stouffville) — same merge the
  // directory/city pages use, never a silent relaxation to a neighbour.
  const evaluation = evaluateCandidate(
    { ...row, city: row.city ? canonicalCityName(row.city) : row.city },
    {
      city: intent.city ? canonicalCityName(intent.city) : null,
      maxPrice: intent.maxPrice,
      minBeds: intent.minBeds,
      propertyType: intent.type,
      legalTenure: intent.legalTenure,
    },
  );
  criteria.push(...evaluation.criteria);

  // Narrow-form trap: "semi-detached" contains "detached" and "stacked
  // towns" contains "town", so the broad matcher can confirm a type the
  // listing never offered. When the narrow inference names a different
  // form, downgrade to possible (mixed projects may still offer it —
  // it is simply not verified), never leave it confirmed.
  if (intent.type) {
    const inferred = inferHomeType(row);
    const typeCriterion = criteria.find((c) => c.key === 'type');
    if (inferred && inferred !== intent.type && typeCriterion?.status === 'confirmed') {
      typeCriterion.status = 'unknown';
      typeCriterion.detail = `Listing names ${inferred === 'semi' ? 'semi-detached' : inferred} homes — a ${intent.type === 'town' ? 'townhome' : intent.type} layout is not verified from published data.`;
    }
  }

  if (intent.timeline) {
    const tc = timelineCriterion(row, intent.timeline);
    if (tc) criteria.push(tc);
  }

  // Joint gating: budget + type. A starting price may belong to a
  // different layout in a mixed project, so the pair confirms only
  // with single-unit evidence (unitPrice on the row).
  const priceEv = criteria.find((c) => c.key === 'price');
  const typeEv = criteria.find((c) => c.key === 'type');
  if (
    intent.maxPrice &&
    intent.type &&
    priceEv?.status === 'confirmed' &&
    typeEv?.status === 'confirmed' &&
    !criteria.some((c) => c.key === 'unit-fit')
  ) {
    const unitPrice = typeof row.unitPrice === 'number' ? row.unitPrice : null;
    if (unitPrice !== null && unitPrice <= intent.maxPrice) {
      criteria.push({
        key: 'unit-fit',
        label: 'Exact layout',
        status: 'confirmed',
        detail: `A published unit is $${unitPrice.toLocaleString('en-CA')}, within budget.`,
      });
    } else if (unitPrice !== null) {
      criteria.push({
        key: 'unit-fit',
        label: 'Exact layout',
        status: 'does-not-match',
        detail: `The published unit price $${unitPrice.toLocaleString('en-CA')} is over budget.`,
      });
    } else {
      criteria.push({
        key: 'unit-fit',
        label: 'Exact layout',
        status: 'unknown',
        detail:
          'Model price needs confirmation.',
      });
    }
  }

  const verdict: GuidedVerdict = criteria.some((c) => c.status === 'does-not-match')
    ? 'excluded'
    : criteria.some((c) => c.status === 'unknown')
      ? 'possible'
      : 'confirmed';

  const { score } = guidedCompleteness(row);
  const pseudoEvaluation = {
    verdict:
      verdict === 'confirmed'
        ? ('confirmed-match' as const)
        : verdict === 'possible'
          ? ('possible-match' as const)
          : ('does-not-match' as const),
    criteria,
    missingLabels: criteria.filter((c) => c.status === 'unknown').map((c) => c.label),
    confirmedLabels: criteria.filter((c) => c.status === 'confirmed').map((c) => c.label),
    priceIsProjectLevel: Boolean(intent.maxPrice),
    unitPriceNote: null,
  };
  const group = matchGroupFor(pseudoEvaluation);
  return {
    row,
    verdict,
    criteria,
    reasons: criteria.filter((c) => c.status === 'confirmed').map((c) => c.detail),
    unknowns: criteria.filter((c) => c.status === 'unknown').map((c) => c.detail),
    completeness: score,
    confidence: guidedConfidence(score),
    group,
    groupLabel: MATCH_GROUP_LABELS[group],
    detailLabel: detailStatusLabel(pseudoEvaluation),
    misses: criteria.filter((c) => c.status === 'does-not-match').map((c) => c.detail),
    startingPrice: startingPriceOf(row),
  };
}

/**
 * Rank rows for an intent: excluded dropped, confirmed before possible,
 * complete-data first within each group, then lower starting price
 * (unpriced last — never treated as $0), stable otherwise.
 */
export function rankGuidedRows<T extends GuidedRow>(
  rows: T[],
  intent: GuidedIntent,
): {
  confirmed: GuidedRanked<T>[];
  possible: GuidedRanked<T>[];
  /** Excluded rows, for an explicitly-labelled Alternatives section only. */
  alternatives: GuidedRanked<T>[];
  excludedCount: number;
} {
  const evaluated = rows.map((row, i) => ({ ranked: evaluateGuidedRow(row, intent), i }));
  const kept = evaluated.filter((e) => e.ranked.verdict !== 'excluded');
  kept.sort((a, b) => {
    const va = a.ranked.verdict === 'confirmed' ? 0 : 1;
    const vb = b.ranked.verdict === 'confirmed' ? 0 : 1;
    if (va !== vb) return va - vb;
    if (a.ranked.completeness !== b.ranked.completeness) {
      return b.ranked.completeness - a.ranked.completeness;
    }
    const pa = a.ranked.startingPrice;
    const pb = b.ranked.startingPrice;
    if (pa === null && pb !== null) return 1;
    if (pa !== null && pb === null) return -1;
    if (pa !== null && pb !== null && pa !== pb) return pa - pb;
    return a.i - b.i;
  });
  // Alternatives: rows that miss a stated requirement, fewest misses
  // first. Sold-out/cancelled rows are never alternatives. Callers
  // show these ONLY under the Alternatives label with misses named —
  // a requirement is never silently dropped to fill the list.
  const alternatives = evaluated
    .filter(
      (e) =>
        e.ranked.verdict === 'excluded' &&
        !e.ranked.criteria.some((c) => c.key === 'status'),
    )
    .sort(
      (a, b) =>
        a.ranked.misses.length - b.ranked.misses.length ||
        b.ranked.completeness - a.ranked.completeness ||
        a.i - b.i,
    )
    .map((e) => e.ranked);
  return {
    confirmed: kept.filter((e) => e.ranked.verdict === 'confirmed').map((e) => e.ranked),
    possible: kept.filter((e) => e.ranked.verdict === 'possible').map((e) => e.ranked),
    alternatives,
    excludedCount: evaluated.length - kept.length,
  };
}

// ---------------------------------------------------------------------------
// Sorting + shared preference chips (Dec 9, 2026)
// ---------------------------------------------------------------------------

export type GuidedSortMode =
  | 'best-match'
  | 'lowest-price'
  | 'lowest-deposit'
  | 'earliest-occupancy'
  | 'recently-verified';

export const GUIDED_SORTS: { value: GuidedSortMode; label: string }[] = [
  { value: 'best-match', label: 'Best match' },
  { value: 'lowest-price', label: 'Lowest price' },
  { value: 'lowest-deposit', label: 'Lowest deposit' },
  { value: 'earliest-occupancy', label: 'Earliest occupancy' },
  { value: 'recently-verified', label: 'Recently verified' },
];

/**
 * Re-order WITHIN one result group (groups are never mixed by a sort).
 * Unpublished values always go last — never treated as $0 / earliest.
 * Shared by the ranked rows and the shortlist cards.
 */
export function sortByGuidedMode<T>(
  list: T[],
  mode: GuidedSortMode,
  keys: (item: T) => {
    price: number | null;
    deposit: number | null;
    occupancyKey: number | null;
    verifiedAt: string | null;
  },
): T[] {
  if (mode === 'best-match') return [...list];
  const key = (item: T): number | null => {
    const k = keys(item);
    switch (mode) {
      case 'lowest-price':
        return k.price;
      case 'lowest-deposit':
        return k.deposit;
      case 'earliest-occupancy':
        return k.occupancyKey;
      case 'recently-verified': {
        const t = k.verifiedAt ? Date.parse(k.verifiedAt) : NaN;
        return Number.isFinite(t) ? -t : null;
      }
      default:
        return null;
    }
  };
  return list
    .map((item, i) => ({ item, i, k: key(item) }))
    .sort((a, b) =>
      a.k === null && b.k === null
        ? a.i - b.i
        : a.k === null
          ? 1
          : b.k === null
            ? -1
            : a.k - b.k || a.i - b.i,
    )
    .map((x) => x.item);
}

export function sortGuidedRanked<T extends GuidedRow>(
  list: GuidedRanked<T>[],
  mode: GuidedSortMode,
): GuidedRanked<T>[] {
  return sortByGuidedMode(list, mode, (r) => {
    const win = parseOccupancyWindow(r.row.occupancyLines);
    return {
      price: r.startingPrice,
      deposit: r.row.depositTotal ?? null,
      occupancyKey: win ? win.earliest.year * 100 + win.earliest.month : null,
      verifiedAt: r.row.verifiedAt ?? null,
    };
  });
}

export interface GuidedPreferenceChip {
  key: 'city' | 'maxPrice' | 'type' | 'minBeds' | 'legalTenure' | 'timeline' | 'purpose';
  label: string;
  /** Intent with ONLY this requirement removed (explicit user action). */
  without: GuidedIntent;
}

/**
 * The shared editable preference chips: every stated requirement —
 * including bedrooms and freehold/condo tenure — appears as a chip,
 * so nothing is silently dropped between Ask, intake and shortlist.
 */
export function guidedPreferenceChips(intent: GuidedIntent): GuidedPreferenceChip[] {
  const chips: GuidedPreferenceChip[] = [];
  if (intent.city)
    chips.push({ key: 'city', label: intent.city, without: { ...intent, city: null } });
  if (intent.maxPrice)
    chips.push({
      key: 'maxPrice',
      label: `Under $${intent.maxPrice.toLocaleString('en-CA')}`,
      without: { ...intent, maxPrice: null },
    });
  const t = GUIDED_TYPES.find((x) => x.value === intent.type);
  if (t) chips.push({ key: 'type', label: t.label, without: { ...intent, type: null } });
  if (intent.minBeds)
    chips.push({
      key: 'minBeds',
      label: `${intent.minBeds}+ bedrooms`,
      without: { ...intent, minBeds: null },
    });
  if (intent.legalTenure)
    chips.push({
      key: 'legalTenure',
      label: intent.legalTenure === 'freehold' ? 'Freehold' : 'Condo tenure',
      without: { ...intent, legalTenure: null },
    });
  const tl = GUIDED_TIMELINES.find((x) => x.value === intent.timeline);
  if (tl) chips.push({ key: 'timeline', label: tl.label, without: { ...intent, timeline: null } });
  const pu = GUIDED_PURPOSES.find((x) => x.value === intent.purpose);
  if (pu) chips.push({ key: 'purpose', label: pu.label, without: { ...intent, purpose: null } });
  return chips;
}

// --- Typed-query synchronisation (UX spec Dec 10) ---
export function parseTypedGuidedQuery(q:string):Partial<GuidedIntent>{
  const s=` ${q.toLowerCase()} `; const out:Partial<GuidedIntent>={};
  const city=[...GUIDED_CITIES].sort((a,b)=>b.length-a.length).find(c=>s.includes(` ${c.toLowerCase()} `)||s.includes(` ${c.toLowerCase()},`));
  if(city) out.city=city;
  const money=q.match(/\$\s*([\d,]+(?:\.\d+)?)\s*([km])?\b/i)||q.match(/under\s+([\d,]{5,})/i);
  if(money){let n=Number(money[1].replace(/,/g,'')); const suf=(money[2]||'').toLowerCase(); if(suf==='k')n*=1000; if(suf==='m')n*=1000000; if(n>=50000&&n<=50000000)out.maxPrice=Math.round(n);}
  const beds=q.match(/(\d)\s*(?:\+)?\s*(?:bed|bedroom)/i); if(beds)out.minBeds=Number(beds[1]);
  if(/townhome|townhouse|\btown\b/.test(s))out.type='town';
  else if(/stacked/.test(s))out.type='stacked';
  else if(/semi/.test(s))out.type='semi';
  else if(/detached/.test(s))out.type='detached';
  else if(/condo/.test(s))out.type='condo';
  if(/freehold/.test(s))out.legalTenure='freehold';
  return out;
}
export function guidedConflicts(intent:GuidedIntent,typed:Partial<GuidedIntent>):string[]{
  const out:string[]=[];
  if(typed.city&&intent.city&&typed.city.toLowerCase()!==intent.city.toLowerCase())out.push('City');
  if(typed.maxPrice&&intent.maxPrice&&typed.maxPrice!==intent.maxPrice)out.push('Budget');
  if(typed.type&&intent.type&&typed.type!==intent.type)out.push('Home type');
  if(typed.minBeds&&intent.minBeds&&typed.minBeds!==intent.minBeds)out.push('Bedrooms');
  return out;
}
