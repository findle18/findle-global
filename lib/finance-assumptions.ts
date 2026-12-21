// lib/finance-assumptions.ts — ONE shared set of disclosed planning
// assumptions for the guided journey (project → compare → numbers).
//
// The rate is an EDITABLE EXAMPLE, never a live/market rate and never a
// lender quote. Surfaces that seed a calculation from these values must
// label them as example assumptions beside the figure and let the buyer
// change them. Buyer-entered values always win over the example.
//
// Guided-journey persistence ('findle_guided_journey_v1') carries only
// { assumptions: { downPct, ratePct, amortYears }, selectedProjectId }
// from this slice. Writes MERGE into any existing object so other
// journey fields (shortlist, filters, …) written by other surfaces are
// never clobbered, and a null assumption never overwrites a stored one.

export const EXAMPLE_RATE_PCT = 4.79;
export const EXAMPLE_DOWN_PCT = 20;
export const EXAMPLE_AMORT_YEARS = 25;

export const EXAMPLE_RATE_LABEL =
  `${EXAMPLE_RATE_PCT}% example rate (editable — not a live rate or lender quote)`;

/** Exact rate display: 4.79 stays "4.79" — never rounded to "5" (or
 *  padded in a way that changes the value the buyer entered). */
export function formatRatePct(ratePct: number): string {
  return String(ratePct);
}

/** Rate label that keeps the example/entered distinction explicit.
 *  `isExample` is about provenance (seeded from the shared example),
 *  not the numeric value alone. */
export function rateAssumptionLabel(ratePct: number, isExample: boolean): string {
  return isExample
    ? EXAMPLE_RATE_LABEL
    : `${formatRatePct(ratePct)}% rate (your assumption — not a live rate or lender quote)`;
}

/** Down payment in whole dollars for a price/percentage pair, rounded
 *  to the cent first so $711,000 at 20% is exactly $142,200 and at
 *  15% exactly $106,650 on every surface that uses this helper. */
export function downPaymentDollars(priceDollars: number, downPct: number): number {
  return Math.round(priceDollars * downPct) / 100;
}

export const GUIDED_JOURNEY_KEY = 'findle_guided_journey_v1';

export interface GuidedAssumptions {
  downPct: number | null;
  ratePct: number | null;
  amortYears: number | null;
}

export interface GuidedJourneyState {
  assumptions: GuidedAssumptions;
  selectedProjectId: string | null;
}

export interface GuidedStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

const EMPTY: GuidedAssumptions = { downPct: null, ratePct: null, amortYears: null };

function valid(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
    ? value
    : null;
}

/** Coerce untrusted stored/input assumptions; invalid fields become
 *  null (not entered) rather than a guessed number. */
export function sanitizeGuidedAssumptions(input: unknown): GuidedAssumptions {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ...EMPTY };
  const rec = input as Record<string, unknown>;
  const amort = valid(rec.amortYears, 1, 40);
  return {
    downPct: valid(rec.downPct, 0, 100),
    ratePct: valid(rec.ratePct, 0, 30),
    amortYears: amort === null ? null : Math.floor(amort),
  };
}

/** Fill only the missing fields from the disclosed example defaults.
 *  Stored/buyer values are preserved exactly. */
export function resolveGuidedAssumptions(
  stored: GuidedAssumptions | null | undefined,
): { downPct: number; ratePct: number; amortYears: number } {
  const clean = sanitizeGuidedAssumptions(stored ?? null);
  return {
    downPct: clean.downPct ?? EXAMPLE_DOWN_PCT,
    ratePct: clean.ratePct ?? EXAMPLE_RATE_PCT,
    amortYears: clean.amortYears ?? EXAMPLE_AMORT_YEARS,
  };
}

export interface ResolvedGuidedAssumptions {
  downPct: number;
  ratePct: number;
  amortYears: number;
  /** True only when the rate was seeded from the shared example. */
  rateIsExample: boolean;
  downIsExample: boolean;
  amortIsExample: boolean;
}

/** resolveGuidedAssumptions plus provenance, so surfaces can label the
 *  example rate exactly instead of guessing from the numeric value. */
export function resolveGuidedAssumptionsWithSource(
  stored: GuidedAssumptions | null | undefined,
): ResolvedGuidedAssumptions {
  const clean = sanitizeGuidedAssumptions(stored ?? null);
  return {
    ...resolveGuidedAssumptions(clean),
    rateIsExample: clean.ratePct === null,
    downIsExample: clean.downPct === null,
    amortIsExample: clean.amortYears === null,
  };
}

function parseRecord(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** Parse the guided-journey store. Corrupt/absent data reads as empty —
 *  never throws, never invents a project or an assumption. */
export function parseGuidedJourney(raw: string | null): GuidedJourneyState {
  const rec = parseRecord(raw);
  return {
    assumptions: sanitizeGuidedAssumptions(rec.assumptions),
    selectedProjectId:
      typeof rec.selectedProjectId === 'string' && rec.selectedProjectId.trim()
        ? rec.selectedProjectId
        : null,
  };
}

function defaultStorage(): GuidedStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function readGuidedJourney(storage?: GuidedStorage | null): GuidedJourneyState {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return { assumptions: { ...EMPTY }, selectedProjectId: null };
  try {
    return parseGuidedJourney(store.getItem(GUIDED_JOURNEY_KEY));
  } catch {
    return { assumptions: { ...EMPTY }, selectedProjectId: null };
  }
}

/**
 * Merge assumptions + selected project into the guided store, preserving
 * every other field already there. Null assumption fields do not erase
 * stored values (clearing a field mid-edit must not wipe the shared
 * assumptions other surfaces rely on); a null selectedProjectId likewise
 * leaves the stored selection alone unless a project is named.
 * Returns the merged object that was written (or would be, with no store).
 */
export function writeGuidedAssumptions(
  patch: { assumptions?: Partial<GuidedAssumptions>; selectedProjectId?: string | null },
  storage?: GuidedStorage | null,
): Record<string, unknown> {
  const store = storage === undefined ? defaultStorage() : storage;
  let existing: Record<string, unknown> = {};
  if (store) {
    try {
      existing = parseRecord(store.getItem(GUIDED_JOURNEY_KEY));
    } catch {
      existing = {};
    }
  }
  const prior = sanitizeGuidedAssumptions(existing.assumptions);
  const next = sanitizeGuidedAssumptions(patch.assumptions ?? null);
  const assumptions: GuidedAssumptions = {
    downPct: next.downPct ?? prior.downPct,
    ratePct: next.ratePct ?? prior.ratePct,
    amortYears: next.amortYears ?? prior.amortYears,
  };
  const merged: Record<string, unknown> = {
    ...existing,
    assumptions,
    selectedProjectId:
      typeof patch.selectedProjectId === 'string' && patch.selectedProjectId.trim()
        ? patch.selectedProjectId
        : typeof existing.selectedProjectId === 'string'
          ? existing.selectedProjectId
          : null,
  };
  if (store) {
    try {
      store.setItem(GUIDED_JOURNEY_KEY, JSON.stringify(merged));
    } catch {
      // Persistence must never break the flow.
    }
  }
  return merged;
}
