// app/components/finance/finance-ui.ts — shared Findle Finance UI helpers.
//
// The serialisable plan draft (localStorage 'findle_finance_draft' +
// the `inputs` payload stored via /api/finance/plans), money parsing,
// engine-input assembly, the Purchase Planning Report (.md) and the
// deposit calendar (.ics) builders, and the saved-plan API calls.
//
// Money in the draft is integer CENTS (or null = unknown / not entered).
// No financial value is ever put in a URL, a log, or an analytics event.

import {
  buildDepositMilestones,
  calculatePurchase,
  closingShield,
  snapshotHash,
  ENGINE_VERSION,
  RULES_VERSION,
  type PurchaseInput,
  type PurchaseResult,
  type ShieldResult,
  type PaidDeposit,
  type Incentive,
} from '../../../lib/finance-engine';
import {
  formatCentsCAD,
  parsePriceCents,
  parsePriceBasis,
  type PriceBasis,
  type BuyerIntent,
} from '../../../lib/finance';
import { parseDepositLines, buildDepositCalendarIcs, type DepositPlan } from '../../../lib/deposits';
import { RESERVE_DEFINITION } from '../../../lib/cash-needed';
import { resolveProjectRow, asLookupClient } from '../../../lib/project-resolver';
import { isPilotProject, reconciledPilotNote } from '../../../lib/finance-pilot';
import { normalizeProjectRow, hasExactPublishedPrice } from '../../../lib/normalized-project';
import { supabase } from '../../../lib/supabase';
import {
  EXAMPLE_AMORT_YEARS,
  resolveGuidedAssumptions,
  type GuidedAssumptions,
} from '../../../lib/finance-assumptions';

export const FINANCE_DRAFT_KEY = 'findle_finance_draft';
/**
 * Draft schema version. v2 (Phase A, 2026-11-10) adds the versioned
 * snapshot metadata (§9): snapshotVersion, planUpdatedAt and
 * sourceSnapshot. v1 drafts are MIGRATED, never dropped — see
 * parseDraft / migrateDraftV1ToV2. An unsupported version is never
 * silently cleared: readDraftWithStatus() returns the raw JSON for
 * recovery/export instead.
 */
export const DRAFT_VERSION = 2;
/** Version of the plan-snapshot schema (§9). Same number as the draft
 *  version while the snapshot lives inside the draft. */
export const PLAN_SCHEMA_VERSION = 2;

export type PriceSource = 'selected-unit' | 'starting-price' | 'buyer-estimate';
export type DateStatus = 'confirmed' | 'estimated' | 'unknown';
/**
 * Phase B (§10 / F06): the buyer-facing checklist has TWO states only —
 * 'todo' and 'self' (done, self-reported). A user-controlled tap must
 * NEVER be presented as independent professional verification, so the
 * old third state ('confirmed', labelled "Confirmed by a professional")
 * is REMOVED from the buyer interface. There is no professional portal
 * and no buyer action can create a professional confirmation.
 *
 * The `confirmation` field below exists ONLY for a future appropriately
 * authorized professional/team action: an independently confirmed item
 * must record who confirmed it, when, and on what evidence. No buyer UI
 * sets it, and any stored 'confirmed' state without that metadata is
 * demoted to 'self' on read (see normalizeChecklistState) — an existing
 * self-reported status is never promoted.
 */
export type ChecklistState = 'todo' | 'self';

export interface ChecklistConfirmation {
  confirmedBy: string;
  confirmedAt: string;
  evidence: string;
}

export interface ChecklistItemState {
  key: string;
  state: ChecklistState;
  /** Set ONLY by an authorized professional/team action — never by a
   *  buyer tap. Absent on every self-reported item. */
  confirmation?: ChecklistConfirmation;
}

/** The buyer tap cycle: to do → done (self-reported) → to do. It can
 *  never produce a professional confirmation. */
export function cycleChecklistState(s: ChecklistState): ChecklistState {
  return s === 'todo' ? 'self' : 'todo';
}

/**
 * Normalize a stored checklist state. 'todo' and 'self' pass through.
 * A stored 'confirmed' (written by the old three-state cycle, i.e. by a
 * buyer tap with no confirmer, date or evidence) is DEMOTED to 'self':
 * it was never an independent verification, and no independently
 * confirmed item can exist today — no authorized confirmation path has
 * ever been built. If one is ever built, this function and the
 * ChecklistState type change together; until then no stored value is
 * ever promoted to (or kept as) a professional confirmation.
 */
export function normalizeChecklistState(state: unknown): ChecklistState {
  if (state === 'self' || state === 'todo') return state;
  return 'self';
}

export const FINANCE_CHECKLIST: { key: string; label: string }[] = [
  { key: 'deposit-confirmation', label: 'Deposit confirmation' },
  { key: 'agreement-lawyer-review', label: 'Agreement / lawyer review' },
  { key: 'financing-review', label: 'Financing review' },
  { key: 'appraisal-review', label: 'Appraisal review' },
  { key: 'closing-funds', label: 'Closing funds' },
  { key: 'insurance', label: 'Insurance' },
];

export interface FinanceDraft {
  version: number;
  planName: string;
  savedPlanId: string | null;
  projectId: string | null;
  projectTitle: string;
  city: string;
  priceCents: number | null;
  priceBasis: PriceBasis;
  priceSource: PriceSource;
  priceText: string;
  unitLabel: string;
  municipality: string;
  propertyType: string;
  intent: BuyerIntent;
  occupancyDate: string;
  occupancyStatus: DateStatus;
  occupancySource: string;
  finalClosingDate: string;
  closingStatus: DateStatus;
  closingSource: string;
  startDate: string;
  depositPlans: DepositPlan[];
  /** Label of the deposit plan (collection) the buyer picked, or null
   *  when the project publishes several alternative schedules and none
   *  is picked yet. Single-plan projects never need it. */
  selectedDepositPlan: string | null;
  fundsCents: number | null;
  fundsDate: string;
  paidDeposits: PaidDeposit[];
  plannedDownCents: number | null;
  plannedDownPct: number | null;
  monthlyContributionCents: number | null;
  reserveCents: number | null;
  comfortableMonthlyCents: number | null;
  ratePct: number | null;
  amortYears: number | null;
  paymentFrequency: 'monthly' | 'bi-weekly' | 'accelerated-bi-weekly';
  monthlyTaxCents: number | null;
  monthlyCondoFeesCents: number | null;
  monthlyUtilitiesCents: number | null;
  monthlyInsuranceCents: number | null;
  monthlyOtherCents: number | null;
  legalCents: number | null;
  devChargesCents: number | null;
  /** City of Toronto municipal land transfer tax, integer cents, or null
   *  when not supplied (Toronto purchases only). */
  municipalLttCents: number | null;
  otherClosingCents: number | null;
  closingCreditsCents: number | null;
  firstTimeBuyer: boolean;
  incentives: Incentive[];
  extraClosingAllowanceCents: number | null;
  checklist: ChecklistItemState[];
  snapshotHash: string | null;
  calculatedAt: string | null;
  // --- §9 versioned snapshot metadata (v2) ---
  /** Snapshot-schema version this draft was written under. */
  snapshotVersion: number;
  /** ISO timestamp the draft's inputs were last written. */
  planUpdatedAt: string | null;
  /** The builder/source facts this plan was calculated against. */
  sourceSnapshot: PlanSourceSnapshot | null;
}

/**
 * The source facts a plan was calculated against (§9). Recorded, never
 * re-derived: when the builder data changes, the staleness check (not a
 * silent overwrite) is what surfaces it. `fetchedAt` is when Findle
 * read the prefill, when known — never invented.
 */
export interface PlanSourceSnapshot {
  projectId: string | null;
  projectTitle: string;
  priceText: string;
  priceCents: number | null;
  priceBasis: PriceBasis;
  depositPlanLabels: string[];
  fetchedAt: string | null;
  engineVersion: string;
  rulesVersion: string;
}

export function emptyDraft(): FinanceDraft {
  return {
    version: DRAFT_VERSION,
    planName: '',
    savedPlanId: null,
    projectId: null,
    projectTitle: '',
    city: '',
    priceCents: null,
    priceBasis: 'unknown',
    priceSource: 'starting-price',
    priceText: '',
    unitLabel: '',
    municipality: 'Ontario',
    propertyType: '',
    intent: 'END_USER',
    occupancyDate: '',
    occupancyStatus: 'unknown',
    occupancySource: '',
    finalClosingDate: '',
    closingStatus: 'unknown',
    closingSource: '',
    startDate: '',
    depositPlans: [],
    selectedDepositPlan: null,
    fundsCents: null,
    fundsDate: '',
    paidDeposits: [],
    plannedDownCents: null,
    plannedDownPct: null,
    monthlyContributionCents: null,
    reserveCents: null,
    comfortableMonthlyCents: null,
    // Rate: no prefill on a BLANK draft. When a project is preselected
    // (Run my numbers), seedGuidedAssumptions fills only missing fields
    // from the buyer's shared guided assumptions, falling back to the
    // disclosed editable example (lib/finance-assumptions.ts) that the
    // first screen labels as an example — never a live rate. Buyer
    // values always win. Amortization 25 years is the standard term.
    ratePct: null,
    amortYears: EXAMPLE_AMORT_YEARS,
    paymentFrequency: 'monthly',
    monthlyTaxCents: null,
    monthlyCondoFeesCents: null,
    monthlyUtilitiesCents: null,
    monthlyInsuranceCents: null,
    monthlyOtherCents: null,
    legalCents: null,
    devChargesCents: null,
    municipalLttCents: null,
    otherClosingCents: null,
    closingCreditsCents: null,
    firstTimeBuyer: false,
    incentives: [],
    extraClosingAllowanceCents: null,
    checklist: FINANCE_CHECKLIST.map((c) => ({ key: c.key, state: 'todo' as ChecklistState })),
    snapshotHash: null,
    calculatedAt: null,
    snapshotVersion: PLAN_SCHEMA_VERSION,
    planUpdatedAt: null,
    sourceSnapshot: null,
  };
}

/** "1,234,567.89" / "$1,234,567" -> integer cents, or null when blank/invalid. */
export function parseDollarsToCents(value: string): number | null {
  if (value === null || value === undefined) return null;
  const cleaned = String(value).replace(/[$,\s]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

/** Integer cents -> editable dollars string ("1234567.89"), '' when null. */
export function centsToDollarsInput(cents: number | null): string {
  if (cents === null || cents === undefined) return '';
  return (cents / 100).toString();
}

/** Percent string ("20") -> number, or null. */
export function parsePct(value: string): number | null {
  const n = Number(String(value).replace(/[%,\s]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function moneyOrUnknown(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return 'Not published';
  return formatCentsCAD(cents);
}

/** Integer cents -> whole dollars ("$121,673"), for the plain-language
 *  headline verdict. Rounds to the nearest dollar; never invents a
 *  figure — it only formats what the engine already computed. */
export function formatWholeDollars(cents: number | null | undefined): string | null {
  if (cents === null || cents === undefined) return null;
  return `$${Math.round(cents / 100).toLocaleString('en-CA')}`;
}

// ---------------------------------------------------------------------------
// Down-payment slider math (streamline 2026-11-06). The slider, the $
// field and the % field are three views of ONE value, kept in sync: the
// slider moves the percentage, the dollar amount follows from the price,
// and typing an exact dollar amount moves the slider to match.
// ---------------------------------------------------------------------------

/** Down payment in cents for a percentage of the price (rounded to cents). */
export function downPaymentCentsFromPct(priceCents: number | null, pct: number | null): number | null {
  if (priceCents === null || pct === null) return null;
  const p = Math.min(100, Math.max(0, pct));
  return Math.round((priceCents * p) / 100);
}

/** Percentage (1 decimal) that a dollar down payment represents of the price. */
export function downPaymentPctFromCents(priceCents: number | null, cents: number | null): number | null {
  if (priceCents === null || !priceCents || cents === null) return null;
  return Math.round((cents / priceCents) * 1000) / 10;
}

/**
 * Guided-flow continuity: seed ONLY the assumptions the draft is missing
 * (down %, rate, amortization) from the shared guided store, falling
 * back to the disclosed example defaults. A buyer's own entered values
 * are never overwritten, and the down-payment dollars are derived from
 * the preselected project's price so cash + monthly calculate on the
 * first screen. Project-specific facts (price, deposits, occupancy)
 * still come only from the prefill — nothing here invents them.
 */
export function seedGuidedAssumptions(
  draft: FinanceDraft,
  stored?: GuidedAssumptions | null,
): FinanceDraft {
  const resolved = resolveGuidedAssumptions(stored);
  const downPct =
    draft.plannedDownPct ??
    downPaymentPctFromCents(draft.priceCents, draft.plannedDownCents) ??
    resolved.downPct;
  return {
    ...draft,
    plannedDownPct: downPct,
    plannedDownCents:
      draft.plannedDownCents ?? downPaymentCentsFromPct(draft.priceCents, downPct),
    ratePct: draft.ratePct ?? resolved.ratePct,
    // Amortization: a fresh/prefilled draft carries the 25-year default,
    // so a stored guided value (synced from the buyer's last edit) wins
    // over that default; with nothing stored the draft value stands.
    amortYears:
      draft.amortYears !== null && draft.amortYears !== EXAMPLE_AMORT_YEARS
        ? draft.amortYears
        : (stored?.amortYears ?? draft.amortYears ?? resolved.amortYears),
  };
}

/** The shared assumptions a draft currently carries, for persistence to
 *  the guided store (down % derived from dollars when only dollars set). */
export function guidedAssumptionsFromDraft(draft: FinanceDraft): GuidedAssumptions {
  return {
    downPct:
      draft.plannedDownPct ??
      downPaymentPctFromCents(draft.priceCents, draft.plannedDownCents),
    ratePct: draft.ratePct,
    amortYears: draft.amortYears,
  };
}

// ---------------------------------------------------------------------------
// Headline verdict (streamline 2026-11-06) — answer first, in plain words.
//
// Built ONLY from engine figures (never hardcoded): total purchase cash
// + the monthly figure. When the full monthly total is known it is the
// all-in figure; when only the mortgage is known the headline says so
// and the subline points at the missing monthly costs + the Nidhi path.
// ---------------------------------------------------------------------------

export interface Verdict {
  headline: string;
  subline: string | null;
}

export function buildVerdict(result: PurchaseResult): Verdict {
  const cash = formatWholeDollars(result.totalPurchaseCashCents);
  const monthlyTotal = formatWholeDollars(result.monthlyOwnership.totalCents);
  const mortgage = formatWholeDollars(result.monthlyOwnership.mortgageCents);
  if (cash === null) {
    return {
      headline: 'Add your down payment to see your numbers.',
      subline: 'The cash and monthly figures need a down payment, a rate and an amortization first.',
    };
  }
  if (monthlyTotal !== null) {
    return {
      headline: `You need ${cash} in cash and about ${monthlyTotal} a month.`,
      subline: 'That monthly figure covers the mortgage plus the tax, fees, utilities and insurance you entered.',
    };
  }
  if (mortgage !== null) {
    return {
      headline: `You need ${cash} in cash and about ${mortgage} a month for the mortgage.`,
      subline:
        'The full monthly picture isn\u2019t known yet — your tax, fees, utilities or insurance aren\u2019t published for this project. Ask Nidhi below to fill it in.',
    };
  }
  return {
    headline: `You need ${cash} in cash.`,
    subline: 'Add your rate assumption to see the monthly figure.',
  };
}

/** Headline label for the cash-plan total (Phase 1, Nov 27, 2026).
 *  A total that excludes unknown material costs is a SUBTOTAL, not a
 *  figure that can be quoted as complete — label it "Known costs so
 *  far" and list the exclusions beside it. When no total can be
 *  computed at all the view shows "Not published" instead. */
export function cashTotalLabel(result: PurchaseResult): string {
  if (result.totalPurchaseCashCents === null) return 'Cash needed';
  return result.incompleteTotal ? 'Known costs so far' : 'Estimated cash needed';
}

/** The one HST-rebate line every surface shows (Phase 1, Nov 27, 2026).
 *  When the price basis is not stated, NO rebate amount is shown — the
 *  buyer is told why instead. Only "HST on top" (exclusive) or "HST
 *  included" (inclusive) produce a figure; a net price produces the
 *  net message. The rebate is an estimate, never subtracted from cash. */
export function hstRebateLine(result: PurchaseResult): {
  kind: 'amount' | 'cannot-estimate' | 'net';
  text: string;
} {
  if (!result.hst.basisKnown) {
    return {
      kind: 'cannot-estimate',
      text: "Can't estimate yet – we don't know whether this price already includes the rebate. Confirm with the builder.",
    };
  }
  if (result.priceBasis === 'net') {
    return {
      kind: 'net',
      text: 'This price is already net of the HST rebate — no additional rebate applies.',
    };
  }
  return {
    kind: 'amount',
    text: `Estimated HST ${formatCentsCAD(result.hst.hstCents)}; rebate ${formatCentsCAD(result.hst.rebateCents)} — the rebate is an estimate, not cash in hand, and is never subtracted from the cash required.`,
  };
}

export const BASIS_LABELS: Record<PriceBasis, string> = {
  net: 'Net of HST rebate — rebate already in the price',
  inclusive: 'HST included in the price',
  exclusive: 'HST on top of the price',
  unknown: 'Price basis not stated — confirm with the builder',
};

export const PRICE_SOURCE_LABELS: Record<PriceSource, string> = {
  'selected-unit': 'Selected unit / model price',
  'starting-price': 'Starting price as listed',
  'buyer-estimate': 'Buyer-entered estimate',
};

export interface DraftReadResult {
  /** The draft when it could be read (migrated when stored as v1). */
  draft: FinanceDraft | null;
  /** Stored version the draft was migrated from, or null. */
  migratedFrom: number | null;
  /** Non-fatal warning: migration applied, or the draft is unsupported. */
  warning: string | null;
  /** Raw stored JSON when the draft could not be read at all — for
   *  recovery / export. Never silently discarded. */
  rawForExport: string | null;
}

/** Coerce money/percent fields that arrive in the wrong shape to null
 *  instead of throwing: a stored draft with a bad field still opens,
 *  with that field treated as not entered. Negative amounts are never
 *  valid buyer assumptions, so they are dropped, not kept. */
function sanitizeDraftNumbers(draft: FinanceDraft): FinanceDraft {
  const clean = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
  const moneyKeys: (keyof FinanceDraft)[] = [
    'priceCents', 'fundsCents', 'plannedDownCents', 'monthlyContributionCents',
    'reserveCents', 'comfortableMonthlyCents', 'monthlyTaxCents',
    'monthlyCondoFeesCents', 'monthlyUtilitiesCents', 'monthlyInsuranceCents',
    'monthlyOtherCents', 'legalCents', 'devChargesCents', 'municipalLttCents',
    'otherClosingCents', 'closingCreditsCents', 'extraClosingAllowanceCents',
  ];
  const out = { ...draft };
  for (const k of moneyKeys) (out as Record<string, unknown>)[k] = clean(out[k]);
  out.plannedDownPct =
    typeof out.plannedDownPct === 'number' && Number.isFinite(out.plannedDownPct) && out.plannedDownPct >= 0
      ? out.plannedDownPct
      : null;
  out.ratePct =
    typeof out.ratePct === 'number' && Number.isFinite(out.ratePct) && out.ratePct >= 0 ? out.ratePct : null;
  out.amortYears =
    typeof out.amortYears === 'number' && Number.isFinite(out.amortYears) && out.amortYears > 0
      ? out.amortYears
      : 25;
  if (!Array.isArray(out.paidDeposits)) out.paidDeposits = [];
  if (!Array.isArray(out.depositPlans)) out.depositPlans = [];
  if (!Array.isArray(out.incentives)) out.incentives = [];
  if (!Array.isArray(out.checklist) || out.checklist.length === 0) {
    out.checklist = FINANCE_CHECKLIST.map((c) => ({ key: c.key, state: 'todo' as ChecklistState }));
  } else {
    // Phase B (§10 / F06): a stored 'confirmed' state (old three-state
    // cycle = a buyer tap) is demoted to self-reported on read. Reopening
    // a plan can never promote checklist state.
    out.checklist = out.checklist.map((c) => ({
      ...c,
      state: normalizeChecklistState((c as { state?: unknown }).state),
    }));
  }
  return out;
}

/**
 * Non-destructive v1 → v2 migration. Every v1 field is preserved; the
 * v2 metadata is derived from what v1 already stored (the source
 * snapshot is built from the v1 project fields — its fetchedAt stays
 * null because v1 never recorded when the prefill was read).
 */
export function migrateDraftV1ToV2(parsed: Record<string, unknown>): FinanceDraft {
  const base = { ...emptyDraft(), ...(parsed as Partial<FinanceDraft>) };
  base.version = DRAFT_VERSION;
  base.snapshotVersion = PLAN_SCHEMA_VERSION;
  base.planUpdatedAt =
    typeof parsed.calculatedAt === 'string' ? (parsed.calculatedAt as string) : null;
  const plans = Array.isArray(parsed.depositPlans) ? (parsed.depositPlans as DepositPlan[]) : [];
  base.sourceSnapshot = {
    projectId: typeof parsed.projectId === 'string' ? (parsed.projectId as string) : null,
    projectTitle: typeof parsed.projectTitle === 'string' ? (parsed.projectTitle as string) : '',
    priceText: typeof parsed.priceText === 'string' ? (parsed.priceText as string) : '',
    priceCents: typeof parsed.priceCents === 'number' ? (parsed.priceCents as number) : null,
    priceBasis: (parsed.priceBasis as PriceBasis) ?? 'unknown',
    depositPlanLabels: plans.map((p) => p.label || 'Deposit'),
    fetchedAt: null,
    engineVersion: ENGINE_VERSION,
    rulesVersion: RULES_VERSION,
  };
  return sanitizeDraftNumbers(base);
}

/**
 * Parse stored draft JSON without touching storage. v1 drafts migrate;
 * v2 drafts pass through; anything else (unknown version, corrupt JSON)
 * returns draft null WITH the raw JSON and a warning — the stored draft
 * is never silently cleared, and the caller can offer recovery/export.
 */
export function parseDraft(raw: string | null): DraftReadResult {
  if (!raw) return { draft: null, migratedFrom: null, warning: null, rawForExport: null };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      draft: null,
      migratedFrom: null,
      warning: 'Your saved plan could not be read — the stored data is damaged. It has been kept for recovery; start a new plan or export the stored data.',
      rawForExport: raw,
    };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      draft: null,
      migratedFrom: null,
      warning: 'Your saved plan could not be read — the stored data is not a plan. It has been kept for recovery.',
      rawForExport: raw,
    };
  }
  const record = parsed as Record<string, unknown>;
  if (record.version === DRAFT_VERSION) {
    return { draft: sanitizeDraftNumbers({ ...emptyDraft(), ...(record as Partial<FinanceDraft>) }), migratedFrom: null, warning: null, rawForExport: null };
  }
  if (record.version === 1) {
    return {
      draft: migrateDraftV1ToV2(record),
      migratedFrom: 1,
      warning: 'Your saved plan was updated to the current format — all your values were kept.',
      rawForExport: null,
    };
  }
  return {
    draft: null,
    migratedFrom: null,
    warning: `Your saved plan was written by a newer format (version ${String(record.version)}) and cannot be opened by this version. It has been kept for recovery — export it before starting a new plan.`,
    rawForExport: raw,
  };
}

/** Read the guest draft (migrating v1 → v2). Null only when nothing is
 *  stored or the stored data is unreadable — use readDraftWithStatus()
 *  when the caller needs the warning / raw JSON for recovery. */
export function readDraft(): FinanceDraft | null {
  try {
    return parseDraft(localStorage.getItem(FINANCE_DRAFT_KEY)).draft;
  } catch {
    return null;
  }
}

/** Read the guest draft with migration / recovery status. */
export function readDraftWithStatus(): DraftReadResult {
  try {
    return parseDraft(localStorage.getItem(FINANCE_DRAFT_KEY));
  } catch {
    return { draft: null, migratedFrom: null, warning: 'Your saved plan could not be read.', rawForExport: null };
  }
}

export function writeDraft(draft: FinanceDraft): void {
  try {
    localStorage.setItem(FINANCE_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Draft persistence must never break the flow.
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(FINANCE_DRAFT_KEY);
  } catch {}
}

// ---------------------------------------------------------------------------
// Project prefill (client-side Supabase read, same pattern as the
// comparison tool). Returns null when the project cannot be found.
// ---------------------------------------------------------------------------

export interface ProjectPrefill {
  id: string;
  /** SEO Phase 1b: canonical slug (DB column, NOT NULL). */
  slug: string;
  title: string;
  city: string;
  developer: string;
  priceText: string;
  priceCents: number | null;
  priceBasis: PriceBasis;
  depositPlans: DepositPlan[];
  depositPayee: string | null;
  incentives: Incentive[];
  occupancyLines: string[];
  closingLines: string[];
  /** True when the listing itself states there are no condo fees
   * (remediation 2026-11-13, F4): a CONFIRMED $0, which must reach the
   * plan as 0 — not degrade to "unknown" and mark the monthly total
   * incomplete. */
  noCondoFees: boolean;
  isPilot: boolean;
  pilotNote: string;
  /**
   * Phase 3 (2026-11-27, audit item 9): true when an exact published price
   * is on file — the SAME field the project page's Source & freshness panel
   * reads (hasExactPublishedPrice on the normalized row). Test My Purchase
   * labels pricing from this, never from pilot membership alone: a pilot
   * project with only a price band (e.g. Rolling Woods, "from the
   * $600,000s") is labelled unconfirmed here, matching its own panel.
   */
  priceVerified: boolean;
  /**
   * Phase 3 (item 12): the selected verified unit when ?unit= names one of
   * this project's rows in project_units — its price replaces the project
   * starting price in the draft (priceSource 'selected-unit'). Attached by
   * the Test My Purchase server page (or the client fallback); never set
   * from an unvalidated id — the caller checks project_id matches.
   */
  unit?: { id: string; label: string; priceCents: number | null; priceBasis: PriceBasis } | null;
}

function findLines(lines: string[], re: RegExp): string[] {
  return lines.filter((l) => re.test(l));
}

export async function fetchProjectPrefill(routeId: string): Promise<ProjectPrefill | null> {
  // Phase A (§4): resolve through the shared resolver — c21-<uuid>,
  // bare UUID, or slug — instead of assuming a UUID.
  const resolved = await resolveProjectRow(routeId, asLookupClient(supabase));
  if (!resolved.ok) return null;
  return buildPrefillFromRow(resolved.row);
}

/** Pure row -> prefill (shared by the client fetch above and the server
 *  prefill in app/finance/test-my-purchase/page.tsx, so ?project= resolves
 *  deterministically in the initial render instead of after a client fetch). */
export function buildPrefillFromRow(row: Record<string, unknown>): ProjectPrefill {
  const str = (v: unknown): string => (typeof v === 'string' ? v : '');
  const arr = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : []);
  const bare = str(row.id);
  const priceText = str(row.price_text);
  const depositLines = arr(row.deposit_list);
  const parsed = parseDepositLines(depositLines);
  const highlights = arr(row.highlights);
  const facts = arr(row.facts_list);
  const allText = [...highlights, ...facts, str(row.description)];
  const incentives: Incentive[] = arr(row.incentives_list)
    .filter((line) => !/hst relief|rebate/i.test(line))
    .map((line) => ({ label: line, amountCents: null, status: 'unknown' as const }));
  return {
    id: bare,
    slug: str(row.slug),
    title: str(row.title),
    city: str(row.city),
    developer: str(row.developer),
    priceText,
    priceCents: parsePriceCents(priceText),
    // Remediation 2026-11-13 (Q4): the typed price_basis column wins when
    // set — the same precedence as the normalized adapter. Surfaces that
    // re-derived basis from price text alone reported "not stated" for
    // rows (e.g. Queensville, basis `net`) whose column carries the fact.
    priceBasis: ((): ReturnType<typeof parsePriceBasis> => {
      const col = str(row.price_basis);
      if (col === 'net' || col === 'inclusive' || col === 'exclusive' || col === 'unknown') return col;
      return parsePriceBasis(priceText);
    })(),
    depositPlans: parsed.plans,
    depositPayee: parsed.payee,
    incentives,
    occupancyLines: findLines(allText, /occupancy|move.?in/i),
    closingLines: findLines(allText, /closing|completion|ready/i),
    noCondoFees: allText.some((l) => /no condo fees/i.test(l)),
    isPilot: isPilotProject(bare),
    pilotNote: reconciledPilotNote(bare, parsed.plans.length > 0),
    priceVerified: hasExactPublishedPrice(normalizeProjectRow(row)),
  };
}

/** Phase 3 (item 12): client-side fallback for ?unit= — reads one verified
 *  unit row by id. The caller validates it belongs to the prefilled
 *  project; a unit of another project is never applied. */
export async function fetchProjectUnit(unitId: string): Promise<{
  id: string;
  projectId: string;
  label: string;
  priceCents: number | null;
  priceBasis: PriceBasis;
} | null> {
  const { data, error } = await supabase
    .from('project_units')
    .select('id,project_id,unit_label,price_cents,price_basis')
    .eq('id', unitId)
    .single();
  if (error || !data) return null;
  const basis = typeof data.price_basis === 'string' ? data.price_basis : 'unknown';
  return {
    id: String(data.id),
    projectId: String(data.project_id),
    label: typeof data.unit_label === 'string' ? data.unit_label : '',
    priceCents: typeof data.price_cents === 'number' ? data.price_cents : null,
    priceBasis:
      basis === 'net' || basis === 'inclusive' || basis === 'exclusive' || basis === 'unknown'
        ? basis
        : 'unknown',
  };
}

export interface VerifiedUnit {
  id: string;
  label: string;
  priceCents: number | null;
  priceBasis: PriceBasis;
}

/** Verified units for ONE project (project_units), for the in-flow
 *  unit selector. Empty when none are published — the selector then
 *  does not render and no unit price is ever guessed. */
export async function fetchProjectUnits(projectId: string): Promise<VerifiedUnit[]> {
  const { data, error } = await supabase
    .from('project_units')
    .select('id,unit_label,price_cents,price_basis')
    .eq('project_id', projectId)
    .order('unit_label', { ascending: true })
    .limit(100);
  if (error || !data) return [];
  return data
    .filter((d) => typeof d.unit_label === 'string' && d.unit_label.trim())
    .map((d) => {
      const basis = typeof d.price_basis === 'string' ? d.price_basis : 'unknown';
      return {
        id: String(d.id),
        label: d.unit_label as string,
        priceCents: typeof d.price_cents === 'number' ? d.price_cents : null,
        priceBasis:
          basis === 'net' || basis === 'inclusive' || basis === 'exclusive' || basis === 'unknown'
            ? basis
            : 'unknown',
      } as VerifiedUnit;
    });
}

/**
 * Explicit unit swap inside Test My Purchase (Phase 3): choosing a
 * verified unit — or back to the project starting price — updates
 * price, basis, source and unit label TOGETHER, refreshes the
 * deposit schedules from the project prefill (percent-based deposits
 * then recompute against the new price in the engine; a collection
 * selection that no longer exists is cleared, never kept stale),
 * recomputes planned-down dollars from the buyer's down % against
 * the NEW price, and refreshes the source snapshot. A unit with no
 * published price yields priceCents null — the old starting price is
 * never kept and relabelled as the unit's. Buyer assumptions (rate,
 * amortization, funds, paid deposits) are preserved. Pure.
 */
export function applyUnitSwap(
  draft: FinanceDraft,
  p: ProjectPrefill,
  unit: VerifiedUnit | null,
): FinanceDraft {
  const priceCents = unit ? unit.priceCents : p.priceCents;
  const priceBasis: PriceBasis = unit
    ? unit.priceBasis !== 'unknown'
      ? unit.priceBasis
      : p.priceBasis
    : p.priceBasis;
  const eff: ProjectPrefill = {
    ...p,
    priceCents,
    priceBasis,
    unit: unit
      ? { id: unit.id, label: unit.label, priceCents: unit.priceCents, priceBasis: unit.priceBasis }
      : null,
  };
  const planLabels = new Set(p.depositPlans.map((d) => d.label));
  return {
    ...draft,
    projectId: p.id,
    projectTitle: p.title,
    city: p.city,
    priceCents,
    priceBasis,
    priceSource: unit ? 'selected-unit' : 'starting-price',
    priceText: p.priceText,
    unitLabel: unit ? unit.label : '',
    depositPlans: p.depositPlans,
    selectedDepositPlan:
      draft.selectedDepositPlan && planLabels.has(draft.selectedDepositPlan)
        ? draft.selectedDepositPlan
        : null,
    incentives: p.incentives,
    plannedDownCents:
      draft.plannedDownPct !== null
        ? downPaymentCentsFromPct(priceCents, draft.plannedDownPct)
        : draft.plannedDownCents,
    planUpdatedAt: new Date().toISOString(),
    sourceSnapshot: buildSourceSnapshot(eff),
  };
}

/** Build the source snapshot for a prefill (the builder facts the plan
 *  now references). fetchedAt is now — the moment Findle read them. */
export function buildSourceSnapshot(p: ProjectPrefill): PlanSourceSnapshot {
  return {
    projectId: p.id,
    projectTitle: p.title,
    priceText: p.priceText,
    priceCents: p.priceCents,
    priceBasis: p.priceBasis,
    depositPlanLabels: p.depositPlans.map((d) => d.label || 'Deposit'),
    fetchedAt: new Date().toISOString(),
    engineVersion: ENGINE_VERSION,
    rulesVersion: RULES_VERSION,
  };
}

export type PrefillMode = 'full' | 'same-project';

/**
 * Phase B (§9): the "update to current listing price" offer. Returns
 * the before/after prices when the SAME project's listing price has
 * changed since this plan's source snapshot was recorded — otherwise
 * null (no change, no snapshot, or a different project). The caller
 * shows the offer and applies it ONLY on explicit buyer acceptance
 * (applyListingPriceUpdate); the price is never silently replaced.
 */
/**
 * Phase 3 (item 7): a published fixed deposit total on a project with no
 * exact price. The engine only builds milestones when the draft has an
 * exact price (percent-based schedules need one), so a project with a
 * published FIXED total but only a price band (Rolling Woods: "$80,000
 * deposit program spread over 180 days", price "from the $600,000s")
 * arrives in Test My Purchase with no milestones and a null engine
 * total — and the milestones section would call the published total
 * "Not published". The parsed plan itself carries the published total;
 * return it (single schedule only — alternatives keep their own totals,
 * ranges carry total null by design) so the section can show it,
 * labelled as a total with no instalment breakdown. Cash totals still
 * exclude it until a price exists (engine behaviour, unchanged — this
 * helper is display-only). Returns null when the engine already has a
 * total, when there is no single fixed-total schedule, or when the plan
 * has instalments (those stay engine-computed, never re-summed here).
 */
export function singleSchedulePublishedTotal(
  depositPlans: DepositPlan[],
  engineTotalCents: number | null,
  isAlternative: boolean,
): { cents: number; summary: string } | null {
  if (engineTotalCents !== null || isAlternative) return null;
  const schedules = depositPlans.filter((p) => p.kind !== 'supplement');
  if (schedules.length !== 1) return null;
  const plan = schedules[0];
  if (plan.total === null || plan.instalments !== null) return null;
  return {
    cents: Math.round(plan.total * 100),
    summary: plan.summary ?? plan.totalText ?? '',
  };
}

export function listingPriceUpdateOffer(
  draft: FinanceDraft,
  p: ProjectPrefill,
): { fromCents: number; toCents: number } | null {
  if (draft.projectId === null || draft.projectId !== p.id) return null;
  // Phase 3 (item 12): a unit-priced draft has NO listing-price change to
  // offer. Its snapshot price is the selected unit's price ($674,990 for
  // Maya Unit 62), while p.priceCents is the project's STARTING price
  // ($599,990) — a different figure, not a newer version of the same
  // one. Offering to "update" would downgrade a verified unit price to
  // the starting price and tell the buyer the listing changed when it
  // did not. A unit's own repricing has no live feed; the offer stays
  // for starting-price drafts only.
  if (draft.priceSource === 'selected-unit') return null;
  const fromCents = draft.sourceSnapshot?.priceCents ?? null;
  const toCents = p.priceCents;
  if (fromCents === null || toCents === null || fromCents === toCents) return null;
  return { fromCents, toCents };
}

/**
 * Apply an accepted listing-price update: the price (and only the price)
 * moves to the current listing price. Every other buyer input — basis,
 * collection, unit, rate, down payment, funds, monthly costs, checklist
 * — is preserved. The source snapshot refreshes to the new listing
 * facts, so the offer does not reappear until the listing changes again.
 * This is the ONLY same-project path that replaces the buyer's price,
 * and it runs only on explicit buyer acceptance.
 */
export function applyListingPriceUpdate(draft: FinanceDraft, p: ProjectPrefill): FinanceDraft {
  return {
    ...draft,
    priceCents: p.priceCents,
    priceSource: 'starting-price',
    priceText: p.priceText,
    planUpdatedAt: new Date().toISOString(),
    sourceSnapshot: buildSourceSnapshot(p),
  };
}

/**
 * Apply a project prefill to a draft (project fields only — the buyer's
 * Step 2 assumptions are preserved). Used by the server-prefill init and
 * by the client-fetch fallback alike, so both paths behave identically.
 *
 * Phase A / F05 gating — a restored plan's buyer inputs are NEVER
 * overwritten by server prefill:
 *  - SAME project (draft.projectId === prefill id): the buyer's price,
 *    price basis, price source, unit label and collection selection are
 *    PRESERVED. Only genuinely absent fields are filled from the
 *    prefill (no price yet → the listing price; basis unknown → the
 *    listed basis). The deposit schedules refresh to the builder's
 *    current list, but the buyer's selected collection stays selected.
 *  - DIFFERENT project (or no project yet): full prefill — the listing
 *    price / basis / collection replace the draft's, because they belong
 *    to another project. Pass { force: true } to apply a full prefill
 *    even for the same project (explicit buyer action only, e.g. an
 *    "update to current listing price" offer with a before/after view).
 */
export function applyPrefillToDraft(
  draft: FinanceDraft,
  p: ProjectPrefill,
  opts?: { force?: boolean },
): FinanceDraft {
  const sameProject = draft.projectId !== null && draft.projectId === p.id && !opts?.force;
  const now = new Date().toISOString();
  // Phase 3 (item 12): a selected unit is the price authority — its price
  // (when published) replaces the project starting price, and the snapshot
  // records the effective figures the plan was calculated against.
  const eff: ProjectPrefill =
    p.unit && p.unit.priceCents !== null
      ? {
          ...p,
          priceCents: p.unit.priceCents,
          priceBasis: p.unit.priceBasis !== 'unknown' ? p.unit.priceBasis : p.priceBasis,
        }
      : p;
  if (sameProject) {
    const fillPrice = draft.priceCents === null && p.priceCents !== null;
    const fillBasis = draft.priceBasis === 'unknown' && p.priceBasis !== 'unknown';
    const unitPrice = p.unit && p.unit.priceCents !== null ? p.unit.priceCents : null;
    return {
      ...draft,
      projectTitle: p.title,
      city: p.city,
      priceCents: unitPrice !== null ? unitPrice : fillPrice ? p.priceCents : draft.priceCents,
      priceBasis:
        p.unit && p.unit.priceBasis !== 'unknown'
          ? p.unit.priceBasis
          : fillBasis
            ? p.priceBasis
            : draft.priceBasis,
      priceSource: unitPrice !== null ? 'selected-unit' : fillPrice ? 'starting-price' : draft.priceSource,
      priceText: p.priceText,
      unitLabel: p.unit ? p.unit.label : draft.unitLabel,
      // Unit swap via ?unit=: down dollars follow the buyer's % against
      // the NEW unit price — never the previous price's dollars.
      plannedDownCents:
        unitPrice !== null && draft.plannedDownPct !== null
          ? downPaymentCentsFromPct(unitPrice, draft.plannedDownPct)
          : draft.plannedDownCents,
      depositPlans: p.depositPlans,
      // selectedDepositPlan is PRESERVED — the buyer's collection choice
      // survives reopening, refresh and late project fetches.
      incentives: p.incentives,
      occupancySource: p.occupancyLines[0] ?? draft.occupancySource,
      closingSource: p.closingLines[0] ?? draft.closingSource,
      // F4: a published "no condo fees" fact fills a blank as a
      // confirmed $0; a value the buyer already entered is never
      // overwritten.
      monthlyCondoFeesCents:
        draft.monthlyCondoFeesCents === null && p.noCondoFees ? 0 : draft.monthlyCondoFeesCents,
      planName: draft.planName || `${p.title} purchase plan`,
      planUpdatedAt: now,
      // Phase B (§9): the source snapshot is the builder facts the plan
      // was CALCULATED against — a late fetch must not silently replace
      // it with today's listing facts, or the plan could never tell the
      // buyer the listing changed. It is refreshed only when absent, or
      // when the buyer explicitly accepts a listing-price update (see
      // applyListingPriceUpdate). Keeping it is what makes the
      // before/after update offer below possible.
      // …except an explicit ?unit= swap, which is a new price authority:
      // its snapshot replaces the old one so no stale price survives.
      sourceSnapshot:
        unitPrice !== null ? buildSourceSnapshot(eff) : (draft.sourceSnapshot ?? buildSourceSnapshot(eff)),
    };
  }
  const fresh = emptyDraft();
  return {
    ...fresh,
    fundsCents: draft.fundsCents,
    fundsDate: draft.fundsDate,
    monthlyContributionCents: draft.monthlyContributionCents,
    reserveCents: draft.reserveCents,
    comfortableMonthlyCents: draft.comfortableMonthlyCents,
    firstTimeBuyer: draft.firstTimeBuyer,
    intent: draft.intent,
    projectId: p.id,
    projectTitle: p.title,
    city: p.city,
    priceCents: eff.priceCents,
    priceBasis: eff.priceBasis,
    priceSource: p.unit && p.unit.priceCents !== null ? 'selected-unit' : 'starting-price',
    priceText: p.priceText,
    unitLabel: p.unit ? p.unit.label : '',
    depositPlans: p.depositPlans,
    selectedDepositPlan: null,
    incentives: p.incentives,
    occupancySource: p.occupancyLines[0] ?? '',
    closingSource: p.closingLines[0] ?? '',
    monthlyCondoFeesCents: p.noCondoFees ? 0 : null,
    planName: `${p.title}${p.unit ? ` — ${p.unit.label}` : ''} purchase plan`,
    planUpdatedAt: now,
    sourceSnapshot: buildSourceSnapshot(eff),
  };
}

/** True when the listed price is a range or a "From $X" starting price —
 *  i.e. the lowest figure across collections, never a selected unit's price. */
export function isRangeOrFromPrice(priceText: string): boolean {
  if (!priceText) return false;
  if (/from/i.test(priceText)) return true;
  const amounts = priceText.match(/\$[\d,]+(?:\.\d{2})?/g);
  return (amounts ?? []).length >= 2;
}

/** Build the engine input from a draft. Milestones come from the parsed
 *  deposit plans via buildDepositMilestones — never hand-built. When the
 *  project publishes several alternative schedules, only the buyer's
 *  selected plan is applied (none until they pick one). */
export function draftToPurchaseInput(draft: FinanceDraft): PurchaseInput {
  const built =
    draft.priceCents !== null
      ? buildDepositMilestones(
          draft.depositPlans,
          draft.priceCents,
          draft.startDate || null,
          draft.selectedDepositPlan,
        )
      : {
          milestones: [],
          warnings: [],
          totalCents: null,
          totalKnown: false,
          alternativePlans: draft.depositPlans.length > 1,
          perPlanTotals: [],
          selectedPlanLabel: null,
          supplements: [],
        };
  return {
    priceCents: draft.priceCents,
    priceBasis: draft.priceBasis,
    intent: draft.intent,
    municipality: draft.city || null,
    comfortableMonthlyCents: draft.comfortableMonthlyCents,
    depositMilestones: built.milestones,
    supplements: built.supplements,
    depositAlternativePlans: built.alternativePlans,
    depositPerPlanTotals: built.perPlanTotals,
    fundsCents: draft.fundsCents,
    fundsDate: draft.fundsDate || null,
    paidDeposits: draft.paidDeposits,
    plannedDownCents: draft.plannedDownCents,
    plannedDownPct: draft.plannedDownPct,
    monthlyContributionCents: draft.monthlyContributionCents,
    reserveCents: draft.reserveCents,
    ratePct: draft.ratePct,
    amortYears: draft.amortYears,
    monthlyCosts: {
      taxCents: draft.monthlyTaxCents,
      condoFeesCents: draft.monthlyCondoFeesCents,
      utilitiesCents: draft.monthlyUtilitiesCents,
      insuranceCents: draft.monthlyInsuranceCents,
      otherCents: draft.monthlyOtherCents,
    },
    closingAdjustments: {
      legalCents: draft.legalCents,
      devChargesCents: draft.devChargesCents,
      otherCents: draft.otherClosingCents,
      creditsCents: draft.closingCreditsCents,
      municipalLttCents: draft.municipalLttCents,
    },
    firstTimeBuyer: draft.firstTimeBuyer,
    occupancyDate: draft.occupancyDate || null,
    finalClosingDate: draft.finalClosingDate || null,
    closingDateStatus: draft.closingStatus,
    occupancyDateStatus: draft.occupancyStatus,
    startDate: draft.startDate || null,
    incentives: draft.incentives,
  };
}

export function calculateDraft(draft: FinanceDraft): {
  result: PurchaseResult;
  shield: ShieldResult;
  hash: string;
} {
  const input = draftToPurchaseInput(draft);
  const result = calculatePurchase(input);
  const shield = closingShield(input, result, {
    extraClosingAllowanceCents: draft.extraClosingAllowanceCents,
    comfortableMonthlyCents: draft.comfortableMonthlyCents,
  });
  return { result, shield, hash: snapshotHash(result) };
}

// ---------------------------------------------------------------------------
// Versioned finance-plan snapshot (§9)
// ---------------------------------------------------------------------------

/** The full raw input snapshot for a plan — every buyer input the
 *  calculation ran on, as entered (buyer values are assumptions, never
 *  builder-verified). */
export interface FinancePlanInputs {
  planName: string;
  canonicalProjectId: string | null;
  priceCents: number | null;
  priceBasis: PriceBasis;
  priceSource: PriceSource;
  unitLabel: string;
  selectedDepositPlan: string | null;
  intent: BuyerIntent;
  occupancyDate: string;
  occupancyStatus: DateStatus;
  finalClosingDate: string;
  closingStatus: DateStatus;
  startDate: string;
  fundsCents: number | null;
  fundsDate: string;
  paidDeposits: PaidDeposit[];
  plannedDownCents: number | null;
  plannedDownPct: number | null;
  monthlyContributionCents: number | null;
  reserveCents: number | null;
  comfortableMonthlyCents: number | null;
  ratePct: number | null;
  amortYears: number | null;
  paymentFrequency: FinanceDraft['paymentFrequency'];
  monthlyTaxCents: number | null;
  monthlyCondoFeesCents: number | null;
  monthlyUtilitiesCents: number | null;
  monthlyInsuranceCents: number | null;
  monthlyOtherCents: number | null;
  legalCents: number | null;
  devChargesCents: number | null;
  municipalLttCents: number | null;
  otherClosingCents: number | null;
  closingCreditsCents: number | null;
  firstTimeBuyer: boolean;
  incentives: Incentive[];
  extraClosingAllowanceCents: number | null;
  checklist: ChecklistItemState[];
}

/**
 * A versioned plan snapshot: raw inputs and recalculated results are
 * kept SEPARATE, so a reopened plan can be re-run under the same engine
 * and inputs and must produce the same result. The snapshot carries the
 * plan/schema version, the canonical project id, the calculation-engine
 * version and the source snapshot the inputs were calculated against.
 */
export interface FinancePlanSnapshot {
  // Phase B: a snapshot is a JSON record — it is stored in the
  // finance_plans.source_snapshot jsonb column and round-trips through
  // the API as Record<string, unknown> (ApiPlan.snapshot). The index
  // signature makes the typed snapshot assignable at that boundary
  // instead of failing tsc (tests/phase-b.test.ts:237).
  [key: string]: unknown;
  schemaVersion: number;
  planName: string;
  canonicalProjectId: string | null;
  engineVersion: string;
  rulesVersion: string;
  calculatedAt: string;
  snapshotHash: string;
  sourceSnapshot: PlanSourceSnapshot | null;
  inputs: FinancePlanInputs;
  results: PurchaseResult;
}

export function buildPlanSnapshot(
  draft: FinanceDraft,
  result: PurchaseResult,
  hash: string,
): FinancePlanSnapshot {
  const inputs: FinancePlanInputs = {
    planName: draft.planName,
    canonicalProjectId: draft.projectId ? `c21-${draft.projectId}` : null,
    priceCents: draft.priceCents,
    priceBasis: draft.priceBasis,
    priceSource: draft.priceSource,
    unitLabel: draft.unitLabel,
    selectedDepositPlan: draft.selectedDepositPlan,
    intent: draft.intent,
    occupancyDate: draft.occupancyDate,
    occupancyStatus: draft.occupancyStatus,
    finalClosingDate: draft.finalClosingDate,
    closingStatus: draft.closingStatus,
    startDate: draft.startDate,
    fundsCents: draft.fundsCents,
    fundsDate: draft.fundsDate,
    paidDeposits: draft.paidDeposits,
    plannedDownCents: draft.plannedDownCents,
    plannedDownPct: draft.plannedDownPct,
    monthlyContributionCents: draft.monthlyContributionCents,
    reserveCents: draft.reserveCents,
    comfortableMonthlyCents: draft.comfortableMonthlyCents,
    ratePct: draft.ratePct,
    amortYears: draft.amortYears,
    paymentFrequency: draft.paymentFrequency,
    monthlyTaxCents: draft.monthlyTaxCents,
    monthlyCondoFeesCents: draft.monthlyCondoFeesCents,
    monthlyUtilitiesCents: draft.monthlyUtilitiesCents,
    monthlyInsuranceCents: draft.monthlyInsuranceCents,
    monthlyOtherCents: draft.monthlyOtherCents,
    legalCents: draft.legalCents,
    devChargesCents: draft.devChargesCents,
    municipalLttCents: draft.municipalLttCents,
    otherClosingCents: draft.otherClosingCents,
    closingCreditsCents: draft.closingCreditsCents,
    firstTimeBuyer: draft.firstTimeBuyer,
    incentives: draft.incentives,
    extraClosingAllowanceCents: draft.extraClosingAllowanceCents,
    checklist: draft.checklist,
  };
  return {
    schemaVersion: PLAN_SCHEMA_VERSION,
    planName: draft.planName,
    canonicalProjectId: inputs.canonicalProjectId,
    engineVersion: result.engineVersion,
    rulesVersion: result.rulesVersion,
    calculatedAt: result.calculatedAt,
    snapshotHash: hash,
    sourceSnapshot: draft.sourceSnapshot,
    inputs,
    results: result,
  };
}

// ---------------------------------------------------------------------------
// Saved-plan API (Bearer JWT via the Supabase session; 401 when signed out)
// ---------------------------------------------------------------------------

export interface ApiPlan {
  id: string;
  name: string;
  project_id: string | null;
  inputs: Record<string, unknown>;
  snapshot: Record<string, unknown> | null;
  checklist: unknown[];
  created_at: string;
  updated_at: string;
}

async function authHeaders(): Promise<Record<string, string> | null> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) return null;
    return { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  } catch {
    return null;
  }
}

export async function fetchSavedPlans(): Promise<{ plans: ApiPlan[]; signedIn: boolean }> {
  const headers = await authHeaders();
  if (!headers) return { plans: [], signedIn: false };
  const res = await fetch('/api/finance/plans', { headers, signal: AbortSignal.timeout(8000) });
  if (res.status === 401) return { plans: [], signedIn: false };
  if (!res.ok) throw new Error('Could not load saved plans.');
  const data = await res.json();
  return { plans: (data.plans ?? []) as ApiPlan[], signedIn: true };
}

export async function savePlanToApi(
  draft: FinanceDraft,
  result: PurchaseResult,
  hash: string,
  opts: { duplicate?: boolean } = {},
): Promise<{ plan: ApiPlan; deduped: boolean }> {
  const headers = await authHeaders();
  if (!headers) throw new Error('Sign in to save a plan to your account.');
  const baseName = draft.planName.trim() || draft.projectTitle || 'My purchase plan';
  const name = opts.duplicate ? `${baseName} (copy)` : baseName;
  const idempotencyKey = opts.duplicate
    ? `finance-plan-${Date.now()}-copy`
    : `finance-plan-${draft.projectId ?? 'no-project'}-${hash}`;
  // §9: the stored inputs carry the versioned snapshot metadata
  // (schema + engine + rules + source snapshot) so a saved plan can be
  // validated and migrated on read, and so the server can tell a v1
  // plan from a v2 plan without parsing the whole draft.
  const snapshotMeta = {
    schemaVersion: PLAN_SCHEMA_VERSION,
    engineVersion: result.engineVersion,
    rulesVersion: result.rulesVersion,
    sourceSnapshot: draft.sourceSnapshot,
    snapshotHash: hash,
  };
  const inputs = { ...draft, snapshotHash: hash, snapshotMeta } as unknown as Record<string, unknown>;
  const res = await fetch('/api/finance/plans', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name,
      project_id: draft.projectId,
      inputs,
      snapshot: result as unknown as Record<string, unknown>,
      checklist: draft.checklist,
      idempotencyKey,
    }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error || 'Could not save the plan.');
  }
  return (await res.json()) as { plan: ApiPlan; deduped: boolean };
}

export async function updatePlanOnApi(
  planId: string,
  patch: { name?: string; inputs?: Record<string, unknown>; snapshot?: Record<string, unknown> | null; checklist?: unknown[] },
): Promise<ApiPlan> {
  const headers = await authHeaders();
  if (!headers) throw new Error('Sign in to update a plan.');
  const res = await fetch(`/api/finance/plans/${planId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error('Could not update the plan.');
  const body = (await res.json()) as { plan: ApiPlan };
  return body.plan;
}

export async function deletePlanOnApi(planId: string): Promise<void> {
  const headers = await authHeaders();
  if (!headers) throw new Error('Sign in to delete a plan.');
  const res = await fetch(`/api/finance/plans/${planId}`, { method: 'DELETE', headers });
  if (!res.ok) throw new Error('Could not delete the plan.');
}

export function draftFromApiPlan(plan: ApiPlan): FinanceDraft {
  const inputs = (plan.inputs ?? {}) as Partial<FinanceDraft> & Record<string, unknown>;
  // Stored inputs may be v1 (written before the §9 snapshot metadata)
  // or version-less: migrate them the same way guest drafts migrate —
  // never silently drop a saved plan because its schema is old.
  let merged: FinanceDraft;
  if (inputs.version === 1) {
    merged = migrateDraftV1ToV2(inputs as Record<string, unknown>);
  } else {
    merged = sanitizeDraftNumbers({ ...emptyDraft(), ...inputs });
    merged.version = DRAFT_VERSION;
    merged.snapshotVersion = PLAN_SCHEMA_VERSION;
  }
  merged.savedPlanId = plan.id;
  merged.planName = plan.name;
  if (Array.isArray(plan.checklist) && plan.checklist.length > 0) {
    // Phase B (§10 / F06): stored checklist states are normalized on
    // read — an old 'confirmed' (buyer tap) becomes self-reported, never
    // kept as a professional confirmation. Reopening a plan cannot
    // promote checklist state.
    merged.checklist = (plan.checklist as ChecklistItemState[]).map((c) => ({
      ...c,
      state: normalizeChecklistState((c as { state?: unknown }).state),
    }));
  }
  return merged;
}

// ---------------------------------------------------------------------------
// Purchase Planning Report (.md download, client-side Blob)
// ---------------------------------------------------------------------------

function line(label: string, cents: number | null | undefined): string {
  return `- ${label}: ${cents === null || cents === undefined ? 'Not published / not provided' : formatCentsCAD(cents)}`;
}

export function buildPlanReport(draft: FinanceDraft, result: PurchaseResult, shield: ShieldResult): string {
  const L: string[] = [];
  L.push(`# Purchase Planning Report — ${draft.projectTitle || 'Untitled plan'}`);
  L.push('');
  L.push(`Prepared ${new Date().toLocaleDateString('en-CA')} · Findle Finance · Engine v${ENGINE_VERSION} · Rules ${result.rulesVersion}`);
  L.push('');
  L.push('This is a planning estimate, not an offer, approval or affordability assessment. Verify pricing, deposits, dates and incentives with the builder and a Findle Expert before making decisions.');
  L.push('');
  L.push('## Project');
  L.push(`- Project: ${draft.projectTitle || 'Not selected'}${draft.city ? ` — ${draft.city}` : ''}`);
  if (draft.unitLabel) L.push(`- Unit / model: ${draft.unitLabel}`);
  L.push(`- Price: ${draft.priceCents !== null ? formatCentsCAD(draft.priceCents) : 'Not provided'} (${PRICE_SOURCE_LABELS[draft.priceSource]}; ${BASIS_LABELS[draft.priceBasis]})`);
  L.push(`- Intended use: ${draft.intent === 'INVESTOR' ? 'Rental / investment' : 'Primary residence'}`);
  L.push(`- Occupancy: ${draft.occupancyDate || 'Not provided'} (${draft.occupancyStatus})${draft.occupancySource ? ` — ${draft.occupancySource}` : ''}`);
  L.push(`- Final closing: ${draft.finalClosingDate || 'Not provided'} (${draft.closingStatus})${draft.closingSource ? ` — ${draft.closingSource}` : ''}`);
  L.push('');
  L.push('## Key results (estimated)');
  // Phase B (§7): a material unknown cost marks every exact total in
  // this report an incomplete estimate, named beside the figure — the
  // missing costs survive into the download, never only on screen.
  if (result.incompleteTotal) {
    L.push(`- **Incomplete estimate** — this report's totals exclude: ${result.incompleteCostReasons.join('; ')}. Confirm these with the builder or your lawyer before relying on the figures.`);
  }
  L.push(line('Next cash milestone', result.nextMilestone?.amountCents ?? null) + (result.nextMilestone ? ` — ${result.nextMilestone.label}, ${result.nextMilestone.dueLabel}` : ''));
  L.push(line('Planned total down payment', result.plannedDownCents));
  L.push(line('Deposits already credited', result.creditedDepositsCents));
  L.push(line('Total planned purchase cash', result.totalPurchaseCashCents) + (result.incompleteTotal ? ' — Incomplete estimate (see above)' : ''));
  L.push(line('Down payment still to pay in total (includes future deposits)', result.additionalDownCents));
  L.push(line('Of that, down payment balance due on closing day', result.closingDayDownBalanceCents));
  L.push(line('Cash still to pay from today', result.additionalClosingCashCents) + (result.incompleteTotal ? ' — Incomplete estimate (see above)' : ''));
  L.push(line('Cash due on the actual closing day', result.closingDayCashCents) + (result.incompleteTotal ? ' — Incomplete estimate (see above)' : ''));
  L.push(line('Estimated monthly ownership cost', result.monthlyOwnership.totalCents));
  L.push(line('Funds projected after closing', result.postClosingFundsCents));
  const reserveCents = result.inputs.reserveCents;
  if (reserveCents !== null && reserveCents > 0) {
    L.push(line('Reserve (earmarked — not spendable, not a cost)', reserveCents));
    L.push(line('Cash to plan for, reserve included', result.totalPurchaseCashCents !== null ? result.totalPurchaseCashCents + reserveCents : null));
  }
        // Phase B (T09): the report must carry the single reserve
        // definition verbatim — the previous hand-written paraphrase
        // ("Reserve definition: money...") did not match the canonical
        // RESERVE_DEFINITION string used by the tool and the wizard.
        L.push('- ' + RESERVE_DEFINITION);
  L.push('');
  L.push('## Not included in the totals above');
  L.push(`- Toronto municipal land transfer tax: ${result.municipalLttCents !== null ? formatCentsCAD(result.municipalLttCents) + ' (included in closing costs)' : 'not included — add it if the home is in Toronto (same marginal rates as provincial LTT).'}`);
  L.push('- CMHC mortgage insurance premium (where the down payment is under 20%): usually added to the mortgage, not paid in cash at closing — shown separately in the results, not in the cash totals.');
  L.push('- HST: the rebate is an estimate, never cash in hand, and is never subtracted from the cash required. Where the price basis is not stated, HST is assumed charged on top of the price — confirm with the builder.');
  L.push('- Carrying costs during any closing delay: not estimated.');
  L.push('');
  L.push('');
  L.push('## Monthly ownership breakdown (estimated)');
  L.push(line('Mortgage payment', result.monthlyOwnership.mortgageCents));
  L.push(line('Property tax', result.monthlyOwnership.taxCents));
  L.push(line('Condo fees', result.monthlyOwnership.condoFeesCents));
  L.push(line('Utilities', result.monthlyOwnership.utilitiesCents));
  L.push(line('Insurance', result.monthlyOwnership.insuranceCents));
  L.push(line('Other', result.monthlyOwnership.otherCents));
  L.push(line('Total', result.monthlyOwnership.totalCents));
  if (result.monthlyOwnership.partial) L.push('- Note: the monthly total is incomplete — one or more monthly costs are unknown and are shown as unknown, not $0.');
  L.push('');
  L.push('## Deposit milestones');
  if (result.depositAlternativePlans && result.depositPerPlanTotals.length > 0) {
    L.push('- Deposit schedules are published per collection — these are alternatives for one purchase, never parts of it, so no combined total is shown:');
    for (const p of result.depositPerPlanTotals) {
      L.push(`  - ${p.label}: ${p.totalCents !== null ? formatCentsCAD(p.totalCents) : 'amount not published'}`);
    }
  }
  if (result.milestones.length === 0) {
    L.push(
      result.depositAlternativePlans
        ? '- No collection selected in this plan — no deposit schedule is applied in the cash totals above.'
        : '- No deposit structure published for this project — nothing is counted in cash totals.',
    );
  } else {
    for (const m of result.milestones) {
      L.push(`- ${m.label} — ${m.dueLabel}${m.dueDate ? ` (${m.dueDate})` : ''}: ${m.amountCents !== null ? formatCentsCAD(m.amountCents) : 'Amount not published'}${m.paid ? ' — paid' : ''}`);
    }
  }
  L.push('');
  L.push('## Closing costs (estimated)');
  L.push(line('Land transfer tax (Ontario)', result.closingCosts.landTransferTaxCents));
  L.push(line('First-time buyer LTT rebate', -result.closingCosts.lttRebateCents));
  L.push(line('Toronto municipal land transfer tax', result.closingCosts.municipalLttCents));
  L.push(line('Legal and disbursements', result.closingCosts.legalAndDisbursementsCents));
  L.push(line('Development charges', result.closingCosts.devChargesCents));
  L.push(line('Other adjustments', result.closingCosts.otherAdjustmentsCents));
  L.push(line('Credits', -result.closingCosts.creditsCents));
  L.push(line('Estimated closing costs', result.closingCosts.estimatedClosingCents));
  L.push('');
  L.push('## Dated cash ledger');
  if (result.ledger.length === 0) {
    L.push('- No dated cash events — add a funds balance date and deposit dates to build the ledger.');
  } else {
    for (const row of result.ledger) {
      L.push(`- ${row.dateLabel} — ${row.label}: ${row.amountCents !== null ? formatCentsCAD(row.amountCents) : 'Unknown'}${row.runningFundsCents !== null ? ` (funds after: ${formatCentsCAD(row.runningFundsCents)})` : ''}${row.shortfallCents ? ` — TIMING SHORTFALL ${formatCentsCAD(row.shortfallCents)}` : ''}${row.note ? ` — ${row.note}` : ''}`);
    }
  }
  L.push('');
  L.push('## What-if scenarios — illustrative only (closing readiness)');
  for (const s of shield.scenarios) {
    L.push(`- ${s.label} [${s.status}]: monthly ${s.monthlyOwnershipCents !== null ? formatCentsCAD(s.monthlyOwnershipCents) : 'unknown'}; additional closing cash ${s.additionalClosingCashCents !== null ? formatCentsCAD(s.additionalClosingCashCents) : 'unknown'}. ${s.note}`);
  }
  L.push('');
  L.push('## Assumptions');
  if (result.assumptions.length === 0) L.push('- None recorded.');
  for (const a of result.assumptions) L.push(`- ${a}`);
  L.push('');
  L.push('## Missing information');
  if (result.completeness.missing.length === 0) L.push('- None — all inputs provided.');
  for (const m of result.completeness.missing) L.push(`- ${m}`);
  L.push('');
  L.push('## Warnings');
  if (result.warnings.length === 0) L.push('- None.');
  for (const w of result.warnings) L.push(`- ${w}`);
  L.push('');
  L.push('## Sources');
  L.push('- Engine: lib/finance-engine.ts v' + ENGINE_VERSION + ', rules ' + result.rulesVersion + '.');
  L.push('- Ontario land transfer tax brackets and $4,000 first-time buyer rebate: Ontario Land Transfer Tax Act / ontario.ca.');
  L.push('- Enhanced Ontario new-housing HST rebate tiers to $130,000 combined cap; window April 1, 2026 – March 31, 2027: Ontario Budget 2026 / Bill 114; Ontario ONHAP.');
  L.push('- CMHC premium tiers: existing model tiers in lib/finance.ts, not re-verified this week.');
  L.push('- Project facts, prices and deposit terms: as published on Findle for this project; confirm with the builder.');
  L.push('');
  L.push(`Snapshot hash: ${snapshotHash(result)} · Calculated ${result.calculatedAt}`);
  return L.join('\n');
}

/**
 * Pure encoding for a client-side text download (Issue 2, Nov 10, 2026).
 * Windows-safe: CRLF endings, explicit UTF-8 charset, and an optional
 * UTF-8 BOM (Markdown only — never for .ics, where a BOM before
 * BEGIN:VCALENDAR breaks strict iCalendar parsers). Pure so unit tests
 * can assert on the exact bytes the browser will save.
 */
export function encodeTextDownload(
  text: string,
  mime: string,
  options?: { bom?: boolean },
): { parts: string[]; type: string } {
  const normalized = text.replace(/\r?\n/g, '\r\n');
  const parts: string[] = options?.bom ? ['\uFEFF', normalized] : [normalized];
  const type = mime.includes('charset') ? mime : `${mime};charset=utf-8`;
  return { parts, type };
}

export function downloadTextFile(filename: string, text: string, mime: string, options?: { bom?: boolean }): void {
  // Windows-safe download (Issue 2, Nov 10, 2026): the .md file downloaded
  // fine but would not open on the user's Windows machine. Root causes:
  // (1) LF-only line endings — classic Notepad renders them as one long
  // line; (2) UTF-8 content (em-dashes, middle dots) with no BOM and a
  // bare `text/markdown` MIME, so Windows had no encoding hint and no
  // default .md app to open it with; (3) the blob URL was revoked after
  // 1s, which can truncate the download on a slow machine before the
  // browser's download manager picks it up. Fix: CRLF endings, explicit
  // charset, a UTF-8 BOM for the Markdown file only, and a 10s revoke
  // delay (see encodeTextDownload above).
  const { parts, type } = encodeTextDownload(text, mime, options);
  const blob = new Blob(parts, { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// ---------------------------------------------------------------------------
// Deposit calendar (.ics) — KNOWN deposit dates only. Event-based
// milestones without dates are excluded, never invented.
// ---------------------------------------------------------------------------

export function buildDepositIcs(result: PurchaseResult, projectTitle: string): string | null {
  // Phase B (§8): one shared date-only .ics builder (lib/deposits.ts) —
  // dated events only, DTSTART;VALUE=DATE, no timezone shift. Event-based
  // milestones without dates are excluded, never invented.
  return buildDepositCalendarIcs(
    result.milestones
      .filter((m) => m.dueDate && m.amountCents !== null && !m.paid)
      .map((m) => ({ date: m.dueDate as string, label: `${m.label} (${m.dueLabel})`, amountCents: m.amountCents as number })),
    projectTitle,
  );
}

export { ENGINE_VERSION };
