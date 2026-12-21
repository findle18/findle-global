// lib/help-me-choose.ts — "Help me choose" (2026-11-26).
//
// Pure, deterministic logic for the Help-me-choose comparison. ALL dollar
// math here is integer cents; the AI never computes numbers — it only
// explains results in plain English. The deterministic summary is
// code-templated, NOT LLM-generated, so the acceptance fixture below
// reproduces verbatim.
//
// Rules enforced here (findle_release_checks):
// - Instalments are summed in cents and compared with the stated total;
//   a mismatch renders a summary, never a table that pretends to add up.
// - A project-level "starting from" price is NEVER a verified unit price.
//   Until project_units holds verified unit data, every figure is
//   labelled project-level.
// - Relative due dates with an unknown signing date display as
//   "30 days after signing" — no date is ever invented.
// - Missing deposit terms show "Needs confirmation" naming which total
//   is incomplete. Estimated occupancy stays distinct from final closing.

import { COMPARE_STORE_KEY } from './compare-store';
import { cleanOccupancyLines } from './data-quality';

/** The ONE compare store key (lib/compare-store, F02). */
export const HELP_ME_CHOOSE_TRAY_KEY = COMPARE_STORE_KEY;
export const HELP_ME_CHOOSE_MAX_HOMES = 2;

/** Format integer cents as $X,XXX (whole dollars only — deposits and
 *  prices are whole-dollar figures on Findle). */
export function fmtCents(cents: number): string {
  const dollars = Math.round(cents / 100);
  return '$' + dollars.toLocaleString('en-CA');
}

export function toCents(dollars: number): number {
  return Math.round(dollars * 100);
}

// ---------------------------------------------------------------------------
// Deposit instalments (integer cents)
// ---------------------------------------------------------------------------

export interface DepositInput {
  /** Days after signing. 0 = at signing. null = due point not stated. */
  dueDays: number | null;
  /** Fixed amount in cents. */
  amountCents?: number;
  /** Percentage of the purchase price (e.g. 5 = 5%). Used only when no
   *  fixed amount is given. */
  percentOfPrice?: number;
  /** Label as published, e.g. "At signing", "30 days". */
  label?: string;
}

export interface ResolvedInstalment {
  dueDays: number | null;
  amountCents: number;
  /** 'fixed' | 'percent' — how the amount was derived. */
  basis: 'fixed' | 'percent';
  label: string;
}

/** Resolve instalments against a purchase price (percent-based instalments
 *  need the price; a missing price leaves them unresolved). */
export function resolveInstalments(
  inputs: DepositInput[],
  priceCents: number | null,
): { instalments: ResolvedInstalment[]; unresolvedPercent: boolean } {
  const instalments: ResolvedInstalment[] = [];
  let unresolvedPercent = false;
  for (const input of inputs) {
    if (typeof input.amountCents === 'number' && Number.isFinite(input.amountCents)) {
      instalments.push({
        dueDays: input.dueDays,
        amountCents: Math.round(input.amountCents),
        basis: 'fixed',
        label: input.label ?? dueLabel(input.dueDays),
      });
    } else if (typeof input.percentOfPrice === 'number' && priceCents !== null) {
      instalments.push({
        dueDays: input.dueDays,
        amountCents: Math.round((priceCents * input.percentOfPrice) / 100),
        basis: 'percent',
        label: input.label ?? dueLabel(input.dueDays),
      });
    } else if (typeof input.percentOfPrice === 'number') {
      unresolvedPercent = true;
    }
  }
  return { instalments, unresolvedPercent };
}

/** "30 days after signing" for a relative due point; "At signing" for 0;
 *  "Due date not stated" when the due point is unknown. */
export function dueLabel(dueDays: number | null): string {
  if (dueDays === null) return 'Due date not stated';
  if (dueDays === 0) return 'At signing';
  if (dueDays === 1) return '1 day after signing';
  return `${dueDays} days after signing`;
}

/** Sum instalments in cents. */
export function sumInstalments(instalments: ResolvedInstalment[]): number {
  return instalments.reduce((s, x) => s + x.amountCents, 0);
}

export interface DepositWindow {
  /** Deposits due at signing + within 90 days, in cents. null = cannot
   *  be computed (no dated instalments / percentage without a price /
   *  summary-only terms). */
  dueWithin90Cents: number | null;
  /** Cumulative totals per instalment, in due order, labelled so the
   *  buyer can see the running total (never double-counted). */
  cumulative: { label: string; amountCents: number; cumulativeCents: number; dueDays: number | null }[];
  /** First instalment due after day 90, or null when there is none. */
  nextAfter90: { label: string; amountCents: number; dueDays: number | null } | null;
  /** True when the source terms are summary-only (no dated instalments)
   *  so every window figure needs confirmation. */
  needsConfirmation: boolean;
  /** Which total is incomplete, for the "Needs confirmation" label. */
  incompleteTotal: string | null;
  /** True when dated instalments exist but do not sum to the stated
   *  total — the schedule is shown as a summary, not a table. */
  sumMismatch: boolean;
}

/**
 * Split a resolved deposit schedule into the buyer's windows. Only
 * instalments with a known due point (signing = day 0, or a day count)
 * enter the 90-day window; undated instalments are excluded from the
 * window math and flagged, never silently counted.
 */
export function depositWindow(
  instalments: ResolvedInstalment[],
  statedTotalCents: number | null,
): DepositWindow {
  const dated = instalments.filter((x) => x.dueDays !== null);
  const undated = instalments.filter((x) => x.dueDays === null);
  const sorted = [...dated].sort(
    (a, b) => (a.dueDays as number) - (b.dueDays as number),
  );
  const cumulative: DepositWindow['cumulative'] = [];
  let running = 0;
  for (const inst of sorted) {
    running += inst.amountCents;
    cumulative.push({
      label: inst.label,
      amountCents: inst.amountCents,
      cumulativeCents: running,
      dueDays: inst.dueDays,
    });
  }
  const within90 = sorted.filter((x) => (x.dueDays as number) <= 90);
  const after90 = sorted.filter((x) => (x.dueDays as number) > 90);
  const sum = sumInstalments(instalments);
  const sumMismatch =
    statedTotalCents !== null && instalments.length > 0 && sum !== statedTotalCents;
  const needsConfirmation =
    instalments.length === 0 || (dated.length === 0 && instalments.length > 0);
  return {
    dueWithin90Cents:
      dated.length > 0 && undated.length === 0
        ? within90.reduce((s, x) => s + x.amountCents, 0)
        : dated.length > 0
          ? within90.reduce((s, x) => s + x.amountCents, 0)
          : null,
    cumulative,
    nextAfter90:
      after90.length > 0
        ? {
            label: after90[0].label,
            amountCents: after90[0].amountCents,
            dueDays: after90[0].dueDays,
          }
        : null,
    needsConfirmation,
    incompleteTotal: needsConfirmation
      ? instalments.length === 0
        ? 'deposit schedule'
        : 'deposit due dates'
      : undated.length > 0
        ? 'deposit due dates'
        : null,
    sumMismatch,
  };
}

// ---------------------------------------------------------------------------
// Compared homes + the deterministic summary
// ---------------------------------------------------------------------------

export interface ComparedHome {
  /** Display label used in the summary: "Home A" / "Home B". */
  label: string;
  title: string;
  /** Purchase price in cents. null = not published. */
  priceCents: number | null;
  /** True when the price is a project-level "starting from" figure. */
  priceIsStartingFrom: boolean;
  /** Deposits due at signing + within 90 days, in cents. null = unknown. */
  dueWithin90Cents: number | null;
  /** First deposit after day 90, or null when none is published. */
  nextAfter90: { label: string; amountCents: number; dueDays: number | null } | null;
  /** True when the next payment date still needs confirmation (no dated
   *  instalment after day 90 and no stated next date). */
  nextNeedsConfirmation: boolean;
  /** Verification state of the figures shown. */
  verification: 'builder-confirmed' | 'buyer-entered' | 'missing' | 'conflicting';
  /** Picked verified unit, when one was picked (label + id). */
  unitLabel?: string | null;
  unitId?: string | null;
  /** Typed price basis of the picked unit's price, e.g. 'hst_included'. */
  priceBasis?: string | null;
  /** Price conflict between the headline starting price and the verified
   *  unit prices (null when they agree or there are no verified units). */
  priceConflict?: PriceConflict | null;
  /** Effective date of the verified builder sheet behind the unit figures
   *  (null when no verified sheet is on file for this project). */
  sheetDate?: string | null;
  /** True when the verified sheet is older than SHEET_STALE_AFTER_DAYS. */
  sheetStale?: boolean;
  /** Full deposit window for the figures actually used (unit schedule
   *  when a unit with deposits is picked, else the project deposit_list). */
  depositWindow?: DepositWindow;
  /** Stated deposit total in cents, when the source publishes one. */
  statedTotalCents?: number | null;
  /** True when the source terms are summary-only (no dated instalments). */
  depositSummaryOnly?: boolean;
}

// ---------------------------------------------------------------------------
// Verified unit data — wiring unit_deposit_schedules into the comparison
// ---------------------------------------------------------------------------

/** One verified (or project-level) unit as read from project_units +
 *  unit_deposit_schedules. Deposits are the stored schedule rows,
 *  converted to DepositInput by unitScheduleToInputs. */
export interface VerifiedUnitOption {
  id: string;
  unitLabel: string;
  priceCents: number | null;
  priceBasis: string | null;
  verificationState: string;
  deposits: DepositInput[];
}

/** Convert stored unit_deposit_schedules rows to deposit inputs. A row
 *  carries a fixed amount, a percent of price, or both (fixed wins —
 *  resolveInstalments prefers amountCents).
 *  Two call sites feed this function with different shapes, so both are
 *  accepted: raw DB rows (snake_case: due_days / amount_cents /
 *  percent_of_price — HelpMeChoose) and already-converted DepositInputs
 *  (camelCase: dueDays / amountCents / percentOfPrice — MyFindleClient,
 *  whose loader maps the rows first). Passing camelCase inputs through
 *  the snake_case-only reader silently dropped every amount (dueDays
 *  null, no amountCents), so no unit-backed finance plan ever showed a
 *  deposit timeline — fixed 2026-11-28. */
export function unitScheduleToInputs(
  rows: (
    | { due_days?: number | null; amount_cents?: number | null; percent_of_price?: number | string | null; label?: string | null }
    | { dueDays?: number | null; amountCents?: number | null; percentOfPrice?: number | string | null; label?: string | null }
  )[],
): DepositInput[] {
  return (rows ?? []).map((r) => {
    // NOTE (QA fix 2026-11-28): plain `tsc --noEmit` (TS 5.9.3) narrows the
    // `in` checks below, but `next build`'s type checker does not narrow
    // across all-optional union members, so the bare `r.dueDays` access
    // failed the Vercel build. Casts on each branch keep the exact same
    // runtime semantics with no `in`-narrowing dependency.
    const dueDays = 'due_days' in r ? (r as { due_days?: number | null }).due_days : (r as { dueDays?: number | null }).dueDays;
    const amountCents = 'amount_cents' in r ? (r as { amount_cents?: number | null }).amount_cents : (r as { amountCents?: number | null }).amountCents;
    const percentOfPrice = 'percent_of_price' in r ? (r as { percent_of_price?: number | string | null }).percent_of_price : (r as { percentOfPrice?: number | string | null }).percentOfPrice;
    return {
      dueDays: typeof dueDays === 'number' ? dueDays : null,
      ...(typeof amountCents === 'number' ? { amountCents } : {}),
      ...(typeof amountCents !== 'number' && percentOfPrice !== null && percentOfPrice !== undefined
        ? { percentOfPrice: Number(percentOfPrice) }
        : {}),
      label: r.label ?? undefined,
    };
  });
}

// ---------------------------------------------------------------------------
// Verified builder sheets — dates carried in the comparison code path
// ---------------------------------------------------------------------------
//
// The two verified pilot sheets are external builder PDFs (Heritage:
// paradisedevelopments.com pricelist; Parkside: moveintoparadise.com
// pricelist) — NOT files in Findle Storage. project_documents requires a
// non-null storage_path, so recording them there would mean inventing a
// path that points at nothing. The sheet dates are therefore carried
// here, keyed by bare project UUID, with the source named. Source:
// pilot-data report 03-pilot-data.md (sheets read 2026-11-27). If a
// sheet is ever stored in Findle, move its date to project_documents
// and delete the entry here.
export const VERIFIED_SHEET_INFO: Record<string, { sheetDate: string; source: string }> = {
  // Heritage Heights — Paradise Developments. Towns effective 2026-10-20.
  '60586363-57f7-4527-87b7-82217f744ea8': {
    sheetDate: '2026-10-20',
    source: 'Paradise Developments builder price sheet (Heritage Heights towns)',
  },
  // Parkside Heights — Paradise Developments. Sheet effective 2026-01-28.
  '2316ed7b-c058-431b-8866-902c5c0c0471': {
    sheetDate: '2026-01-28',
    source: 'Paradise Developments builder price sheet (Parkside Heights)',
  },
};

/** Sheet date + source for a project, or null when no verified sheet is
 *  on file. Accepts a bare UUID or a `c21-`-prefixed id. */
export function verifiedSheetInfoFor(
  projectId: string | null | undefined,
): { sheetDate: string; source: string } | null {
  if (!projectId) return null;
  const bare = projectId.trim().replace(/^c21-/i, '').toLowerCase();
  return VERIFIED_SHEET_INFO[bare] ?? null;
}

/** A builder sheet older than this many days is flagged stale — prices
 *  may have moved since it was effective. */
export const SHEET_STALE_AFTER_DAYS = 180;

/** Whole days between a sheet date (YYYY-MM-DD) and `now`. Null when
 *  the date is missing or unparseable — never a guessed age. */
export function sheetAgeDays(sheetDate: string | null | undefined, now: Date = new Date()): number | null {
  if (!sheetDate) return null;
  const d = new Date(`${sheetDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return Math.floor((now.getTime() - d.getTime()) / 86_400_000);
}

/** True when the sheet date exists and is older than the staleness
 *  threshold. */
export function isSheetStale(sheetDate: string | null | undefined, now: Date = new Date()): boolean {
  const age = sheetAgeDays(sheetDate, now);
  return age !== null && age > SHEET_STALE_AFTER_DAYS;
}

// ---------------------------------------------------------------------------
// Price conflicts — headline starting price vs verified unit prices
// ---------------------------------------------------------------------------

export interface PriceConflict {
  headlineCents: number;
  minCents: number;
  maxCents: number;
  /** Plain-English flag carrying BOTH figures, for the UI. */
  message: string;
}

/**
 * Flag when Findle's headline starting price matches NO verified unit
 * price — the disagreement is otherwise invisible to the buyer. Returns
 * null when there is nothing to compare (no headline, no verified unit
 * prices) or when the headline equals a verified unit price. The range
 * is the verified unit range only; the headline itself is never edited.
 */
export function priceConflictFor(
  headlineCents: number | null,
  unitPricesCents: (number | null | undefined)[],
): PriceConflict | null {
  if (headlineCents === null || headlineCents === undefined) return null;
  const prices = (unitPricesCents ?? []).filter(
    (p): p is number => typeof p === 'number' && Number.isFinite(p),
  );
  if (prices.length === 0) return null;
  if (prices.includes(headlineCents)) return null;
  const minCents = Math.min(...prices);
  const maxCents = Math.max(...prices);
  return {
    headlineCents,
    minCents,
    maxCents,
    message:
      `Findle lists ${fmtCents(headlineCents)} starting from, but no verified unit costs that — ` +
      `verified units run ${fmtCents(minCents)}–${fmtCents(maxCents)}. ` +
      `Ask Sales to confirm which price is current before you decide.`,
  };
}

/** Human label for a stored typed price basis (never invent a basis). */
export function priceBasisLabel(basis: string | null | undefined): string | null {
  if (!basis) return null;
  if (basis === 'hst_included') return 'HST included';
  return basis.replace(/_/g, ' ');
}

// ---------------------------------------------------------------------------
// Build one compared home from a headline price + a picked unit
// ---------------------------------------------------------------------------

export interface ComparedHomeBuildInput {
  label: string;
  title: string;
  /** Headline "starting from" price in cents (null = not published). */
  headlinePriceCents: number | null;
  /** Deposit inputs parsed from the listing's deposit_list (fallback). */
  fallbackInputs: DepositInput[];
  /** Stated deposit total from deposit_list, when one is published. */
  fallbackTotalCents: number | null;
  /** Picked unit, when the buyer picked one (null = project-level). */
  unit?: VerifiedUnitOption | null;
  /** All verified unit prices for this project (for the conflict check). */
  verifiedUnitPrices?: (number | null | undefined)[];
  /** Effective date of the verified builder sheet, when one is on file. */
  sheetDate?: string | null;
}

/**
 * One compared home. A picked unit with its own deposits REPLACES the
 * project-level deposit_list; a picked unit's price REPLACES the headline
 * starting price (priceIsStartingFrom becomes false, with the typed
 * basis shown). With no unit — or a unit with no deposits — the
 * project-level figures are used, and the existing "Needs confirmation"
 * guard stands when neither source has dated instalments.
 */
export function buildComparedHome(input: ComparedHomeBuildInput): ComparedHome {
  const unit = input.unit ?? null;
  const unitPicked = unit !== null;
  const priceCents =
    unitPicked && unit.priceCents !== null && unit.priceCents !== undefined
      ? unit.priceCents
      : input.headlinePriceCents;
  const useUnitDeposits = unitPicked && unit.deposits.length > 0;
  const sourceInputs = useUnitDeposits ? unit.deposits : input.fallbackInputs;
  const statedTotalCents = useUnitDeposits ? null : input.fallbackTotalCents;
  const { instalments, unresolvedPercent } = resolveInstalments(sourceInputs, priceCents);
  const w = depositWindow(instalments, statedTotalCents);
  const needsConfirmation = w.needsConfirmation || unresolvedPercent;
  const sheetDate = input.sheetDate ?? null;
  return {
    label: input.label,
    title: input.title,
    priceCents,
    priceIsStartingFrom: !(unitPicked && unit.priceCents !== null && unit.priceCents !== undefined),
    dueWithin90Cents: needsConfirmation && instalments.length === 0 ? null : w.dueWithin90Cents,
    nextAfter90: w.nextAfter90,
    nextNeedsConfirmation: !w.nextAfter90,
    verification: needsConfirmation
      ? 'missing'
      : unitPicked && unit.verificationState === 'verified'
        ? 'builder-confirmed'
        : unitPicked
          ? 'buyer-entered'
          : 'builder-confirmed',
    unitLabel: unit?.unitLabel ?? null,
    unitId: unit?.id ?? null,
    priceBasis: unit?.priceBasis ?? null,
    priceConflict: priceConflictFor(input.headlinePriceCents, input.verifiedUnitPrices ?? []),
    sheetDate,
    sheetStale: isSheetStale(sheetDate),
    depositWindow: { ...w, needsConfirmation },
    statedTotalCents,
    depositSummaryOnly: sourceInputs.length === 0,
  };
}

// ---------------------------------------------------------------------------
// Id normalisation + admin ownership checks (pure, unit-tested)
// ---------------------------------------------------------------------------

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Normalise a project id for a UUID column: `c21-<uuid>` → bare UUID,
 * bare UUID → itself, empty → null (no project). Anything else is an
 * error — the caller must reject it BEFORE storing a file, so a
 * prefixed or malformed id can never orphan a stored upload.
 */
export function normaliseUploadProjectId(
  raw: string | null | undefined,
): { projectId: string | null; error: string | null } {
  if (raw === null || raw === undefined || !String(raw).trim()) {
    return { projectId: null, error: null };
  }
  const bare = String(raw).trim().replace(/^c21-/i, '').toLowerCase();
  if (UUID_RE.test(bare)) return { projectId: bare, error: null };
  return {
    projectId: null,
    error: `"${String(raw).trim()}" is not a recognised project id — the sheet was not stored. Open the project from Findle and try again.`,
  };
}

/** True when a stored document row belongs to the project being acted
 *  on. Comparison is on bare UUIDs, so a `c21-` prefix cannot slip a
 *  cross-project replace past the check. */
export function documentBelongsToProject(
  docProjectId: string | null | undefined,
  projectId: string | null | undefined,
): boolean {
  if (!docProjectId || !projectId) return false;
  const a = String(docProjectId).trim().replace(/^c21-/i, '').toLowerCase();
  const b = String(projectId).trim().replace(/^c21-/i, '').toLowerCase();
  return a === b;
}

/** True when a comparison session's listing ids include the project
 *  being answered. Listing ids are stored bare; the project id may
 *  arrive `c21-`-prefixed. */
export function sessionCoversProject(
  listingIds: (string | null | undefined)[] | null | undefined,
  projectId: string | null | undefined,
): boolean {
  if (!projectId || !Array.isArray(listingIds)) return false;
  const bare = String(projectId).trim().replace(/^c21-/i, '').toLowerCase();
  return listingIds.some(
    (id) => typeof id === 'string' && id.trim().replace(/^c21-/i, '').toLowerCase() === bare,
  );
}

/** Off-catalogue Ask-Sam title (BYO offer for a project outside Findle's
 *  catalogue). Valid ONLY when the title is carried in the snapshot AND
 *  named in the buyer's question — a bare title with no question naming
 *  it cannot open the 0-listingIds path, so a linked (1–3 ids) request
 *  can never be mistaken for an off-catalogue one and an empty request
 *  cannot slip through. Returns the trimmed title, or null. */
export function offCatalogueProjectFor(
  question: string | null | undefined,
  snapshot: { offCatalogueProject?: unknown } | null | undefined,
): string | null {
  const title =
    typeof snapshot?.offCatalogueProject === 'string' ? snapshot.offCatalogueProject.trim() : '';
  if (!title || !question) return null;
  return question.toLowerCase().includes(title.toLowerCase()) ? title : null;
}

export interface HelpMeChooseSummaryInput {
  /** Cash available for deposits today, in cents. */
  cashCents: number;
  homes: ComparedHome[]; // exactly 2 for the summary
}

/**
 * Deterministic 2–3 sentence summary of the trade-off in the buyer's own
 * terms. Code-templated, never LLM-generated. No winner is declared when
 * a material fact is missing.
 *
 * ACCEPTANCE FIXTURE (fictional, test-only): buyer has $60,000; Home A
 * $799,000 requires $75,000 within 90 days; Home B $819,000 requires
 * $50,000 within 90 days. Output MUST read exactly:
 * "Home A costs $20,000 less, but its first 90 days of deposits exceed
 *  your available cash by $15,000. Home B leaves you $10,000 after those
 *  deposits. Its next payment date still needs confirmation."
 */
export function buildHelpMeChooseSummary(input: HelpMeChooseSummaryInput): string {
  const { cashCents, homes } = input;
  const [a, b] = homes;
  if (!a || !b) return 'Add two homes to compare what each one asks of you in the first 90 days.';
  const sentences: string[] = [];

  // Missing material facts: say so plainly, declare no winner.
  const missing: string[] = [];
  if (a.priceCents === null) missing.push(`${a.label}'s price`);
  if (b.priceCents === null) missing.push(`${b.label}'s price`);
  if (a.dueWithin90Cents === null) missing.push(`${a.label}'s deposits in the first 90 days`);
  if (b.dueWithin90Cents === null) missing.push(`${b.label}'s deposits in the first 90 days`);
  if (missing.length > 0) {
    return (
      `${missing.join(' and ')} still need${missing.length > 1 ? '' : 's'} confirmation, ` +
      `so this comparison cannot say which home fits your available cash of ${fmtCents(cashCents)}. ` +
      `Ask Sales to confirm the missing figures before you decide.`
    );
  }

  const priceA = a.priceCents as number;
  const priceB = b.priceCents as number;
  const dueA = a.dueWithin90Cents as number;
  const dueB = b.dueWithin90Cents as number;
  const cheaper = priceA <= priceB ? a : b;
  const dearer = priceA <= priceB ? b : a;
  const cheaperDue = priceA <= priceB ? dueA : dueB;
  const dearerDue = priceA <= priceB ? dueB : dueA;
  const priceDiff = Math.abs(priceA - priceB);

  const cheaperOver = cheaperDue - cashCents;
  const dearerLeft = cashCents - dearerDue;

  if (priceDiff === 0) {
    sentences.push(`Both homes cost ${fmtCents(priceA)}.`);
  } else {
    if (cheaperOver > 0) {
      sentences.push(
        `${cheaper.label} costs ${fmtCents(priceDiff)} less, but its first 90 days of deposits exceed your available cash by ${fmtCents(cheaperOver)}.`,
      );
    } else {
      sentences.push(
        `${cheaper.label} costs ${fmtCents(priceDiff)} less and its first 90 days of deposits leave you ${fmtCents(cashCents - cheaperDue)} of your available cash.`,
      );
    }
  }

  // Second sentence: what the other home leaves after its first-90-days deposits.
  if (dearerDue <= cashCents) {
    sentences.push(
      `${dearer.label} leaves you ${fmtCents(dearerLeft)} after those deposits.`,
    );
  } else {
    sentences.push(
      `${dearer.label}'s first 90 days of deposits exceed your available cash by ${fmtCents(dearerDue - cashCents)}.`,
    );
  }

  // Third sentence: the next payment after day 90 for the home the buyer
  // can afford in the first 90 days (the dearer one in the fixture; the
  // cheaper one when it is the affordable one).
  const affordable = cheaperOver <= 0 ? cheaper : dearerDue <= cashCents ? dearer : null;
  if (affordable) {
    if (affordable.nextNeedsConfirmation || !affordable.nextAfter90) {
      sentences.push('Its next payment date still needs confirmation.');
    } else {
      const n = affordable.nextAfter90;
      sentences.push(
        `Its next payment is ${fmtCents(n.amountCents)} ${n.dueDays !== null ? dueLabel(n.dueDays).toLowerCase() : n.label.toLowerCase()}.`,
      );
    }
  } else {
    sentences.push('Neither home fits your available cash in the first 90 days — ask Sam what deposit flexibility the builders offer.');
  }

  return sentences.join(' ');
}

/** Cash gap in cents for one home: positive = shortfall, negative = leftover. */
export function cashGapCents(cashCents: number, dueWithin90Cents: number | null): number | null {
  if (dueWithin90Cents === null) return null;
  return dueWithin90Cents - cashCents;
}

// ---------------------------------------------------------------------------
// Buyer answers — the three questions
// ---------------------------------------------------------------------------

export type MoveInTiming = 'asap' | '3-6-months' | '6-12-months' | '12-plus-months' | 'flexible';

export const MOVE_IN_LABELS: Record<MoveInTiming, string> = {
  asap: 'As soon as possible',
  '3-6-months': 'In 3–6 months',
  '6-12-months': 'In 6–12 months',
  '12-plus-months': 'In 12+ months',
  flexible: 'Flexible',
};

export interface MustHave {
  /** Free text, e.g. "close to my parents in Brampton". */
  text: string;
  /** Neighbourhood / intersection the buyer supplied when prompted. */
  placeDetail?: string | null;
  /** True when the buyer asked for proximity to family. */
  isProximity: boolean;
}

export interface BuyerAnswers {
  /** Cash available for deposits today, in cents. */
  cashCents: number | null;
  /** Cash as a TIMELINE (QR / deposit-search, 2026-11-26): dated future
   *  cash on top of cashCents at day 0. cashCents stays the day-0 figure
   *  for the existing single-number summary. */
  cashTimeline?: { availableDays: number; amountCents: number }[] | null;
  moveIn: MoveInTiming | null;
  mustHave: MustHave | null;
}

/** Cash available by a given day from a cash timeline (day-0 cash +
 *  dated future cash). Integer cents; future cash counts only once its
 *  available day has passed. */
export function cashAvailableAt(
  timeline: { availableDays: number; amountCents: number }[] | null | undefined,
  day: number,
): number {
  if (!timeline) return 0;
  return timeline
    .filter((c) => c.availableDays <= day)
    .reduce((s, c) => s + c.amountCents, 0);
}

/** "close to my parents in Brampton" (and family-proximity phrasings)
 *  must prompt for a neighbourhood or nearby intersection. */
export function needsPlaceDetail(mustHaveText: string): boolean {
  return /close to (my )?(parents|family|mom|dad|mother|father|kids|children)|near (my )?(parents|family|mom|dad)/i.test(
    mustHaveText,
  );
}

export interface ProximityCheck {
  verifiable: boolean;
  /** What the buyer can use to check it themselves. */
  checkHint: string;
  /** Google Maps directions link the buyer can open (never a computed distance). */
  checkUrl: string | null;
}

/**
 * Findle cannot verify a distance unless the project has verified
 * coordinates AND the buyer gave a checkable place. Otherwise leave it
 * open and give the buyer a way to check it.
 */
export function proximityCheck(
  mustHave: MustHave | null,
  project: { latitude?: number | null; longitude?: number | null; city?: string | null; neighborhood?: string | null },
): ProximityCheck {
  if (!mustHave || !mustHave.isProximity) {
    return { verifiable: false, checkHint: '', checkUrl: null };
  }
  const place = (mustHave.placeDetail || '').trim();
  if (!place) {
    return {
      verifiable: false,
      checkHint: 'Add a neighbourhood or nearby intersection and we can point you to the map check.',
      checkUrl: null,
    };
  }
  if (typeof project.latitude !== 'number' || typeof project.longitude !== 'number') {
    return {
      verifiable: false,
      checkHint: `Findle has not verified this project's location yet, so the distance to ${place} cannot be checked here. Open the map check below and compare the two places yourself.`,
      checkUrl: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${project.neighborhood || ''} ${project.city || 'Ontario'}`.trim())}&origin=${encodeURIComponent(place)}`,
    };
  }
  return {
    verifiable: false,
    checkHint: `Findle does not verify family-proximity distances. Check the drive from ${place} to this project on the map below before you decide.`,
    checkUrl: `https://www.google.com/maps/dir/?api=1&destination=${project.latitude},${project.longitude}&origin=${encodeURIComponent(place)}`,
  };
}

// ---------------------------------------------------------------------------
// Price sheets (buyer uploads)
// ---------------------------------------------------------------------------

export interface UnreadablePage {
  /** 1-based page number — the buyer is asked to retake exactly this page. */
  page: number;
  /** Machine reason from the extractor ('no-text-layer', 'low-resolution', …). */
  reason: string;
  /** Plain-English reason for the buyer. */
  message: string;
}

export interface SheetInfo {
  fileName: string;
  /** ISO date extracted from the file name / sheet text, or null. */
  sheetDate: string | null;
  /** 'dated' | 'undated' — an undated sheet is shown as undated, never dated by guess. */
  state: 'dated' | 'undated';
  /** 'readable' | 'unreadable' | 'unchecked' — an unreadable upload is
   *  flagged, never parsed; 'unchecked' means the check itself could
   *  not run (never claimed readable on a guess). */
  readability: 'readable' | 'unreadable' | 'unchecked';
  /** Pages that could not be read (empty when readable). */
  unreadablePages?: UnreadablePage[];
  /** Total pages checked (PDFs; 1 for a photo). */
  pageCount?: number | null;
  /** Private Storage path when uploaded; null when kept client-side only. */
  storagePath: string | null;
  /** 'builder-confirmed' | 'buyer-entered' — uploads are buyer-entered until a builder confirms them. */
  verification: 'builder-confirmed' | 'buyer-entered';
  /** Server-generated document id (for the replace chain), when stored. */
  documentId?: string | null;
  /** Purchase-price mentions extracted from the sheet's contents. */
  extractedPrices?: SheetPriceMention[];
  /** Date found in the sheet text (the file-name date takes precedence). */
  contentSheetDate?: string | null;
}

/** Plain-English reason for one unreadable page (extractor reason in,
 *  buyer wording out — never a guessed number). */
export function readabilityReasonLabel(reason: string): string {
  if (reason.startsWith('only-first-')) {
    const n = reason.replace('only-first-', '').replace('-pages-read', '');
    return `only the first ${n} pages were checked — later pages were not read`;
  }
  switch (reason) {
    case 'no-text-layer':
      return 'this page is a scanned image with no readable text';
    case 'low-resolution':
      return 'this page is too blurry or low-resolution to read';
    case 'could-not-read':
      return 'this page could not be read';
    case 'ocr-timeout':
      return 'reading this page timed out — the photo may be too large or blurry';
    case 'ocr-unavailable':
      return 'this page could not be checked';
    case 'empty-file':
      return 'this file is empty';
    case 'file-too-large':
      return 'this file is too large to check';
    case 'unsupported-type':
      return 'this file type cannot be checked';
    default:
      return 'this page could not be read';
  }
}

/**
 * Exact retake instruction for an unreadable upload: names every page
 * that could not be read and the file, so the buyer knows what to
 * re-photograph. Null when nothing is unreadable.
 */
export function unreadableRetakeMessage(fileName: string, unreadablePages: UnreadablePage[] | null | undefined): string | null {
  if (!unreadablePages || unreadablePages.length === 0) return null;
  const pages = unreadablePages.map((p) => `page ${p.page}`).join(', ');
  const first = unreadablePages[0];
  return (
    `This copy looks unreadable — retake ${pages} of ${fileName} (${first.message}) ` +
    `so the numbers can be checked. The readable pages are kept; only the pages listed need a retake.`
  );
}

const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

/** Extract a sheet date from a file name (or sheet text). Accepts
 *  YYYY-MM-DD, DD Mon YYYY, Mon YYYY, MM/YYYY. Returns null when nothing
 *  date-like is present — the sheet is then labelled undated. */
export function extractSheetDate(source: string): string | null {
  const s = source || '';
  const iso = s.match(/(20\d{2})[-/.](0[1-9]|1[0-2])[-/.](0[1-9]|[12]\d|3[01])/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  // "Nov 24, 2026" (month day, year) — the shape builder price lists
  // use in deposit text ("per Royal Pine price list, Nov 24, 2026").
  const mdyLong = s.match(/([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})/);
  if (mdyLong && MONTHS[mdyLong[1].slice(0, 3).toLowerCase()]) {
    return `${mdyLong[3]}-${MONTHS[mdyLong[1].slice(0, 3).toLowerCase()]}-${mdyLong[2].padStart(2, '0')}`;
  }
  const dmy = s.match(/(\d{1,2})\s+([A-Za-z]{3,9})\s+(20\d{2})/);
  if (dmy && MONTHS[dmy[2].slice(0, 3).toLowerCase()]) {
    return `${dmy[3]}-${MONTHS[dmy[2].slice(0, 3).toLowerCase()]}-${dmy[1].padStart(2, '0')}`;
  }
  const my = s.match(/([A-Za-z]{3,9})\s+(20\d{2})/);
  if (my && MONTHS[my[1].slice(0, 3).toLowerCase()]) {
    return `${my[2]}-${MONTHS[my[1].slice(0, 3).toLowerCase()]}-01`;
  }
  const mdy = s.match(/(0?[1-9]|1[0-2])[/-](20\d{2})/);
  if (mdy) return `${mdy[2]}-${mdy[1].padStart(2, '0')}-01`;
  return null;
}

export function sheetInfoForUpload(
  fileName: string,
  opts?: {
    readable?: boolean;
    readability?: 'readable' | 'unreadable' | 'unchecked';
    unreadablePages?: UnreadablePage[];
    pageCount?: number | null;
    storagePath?: string | null;
    /** Server-generated document id, for the replace chain. */
    documentId?: string | null;
    /** Purchase-price mentions extracted from the sheet's contents. */
    extractedPrices?: SheetPriceMention[];
    /** Date found in the sheet text (the file-name date takes precedence). */
    contentSheetDate?: string | null;
  },
): SheetInfo {
  const sheetDate = extractSheetDate(fileName);
  const readability =
    opts?.readability ?? (opts?.readable === false ? 'unreadable' : 'readable');
  return {
    fileName,
    sheetDate,
    state: sheetDate ? 'dated' : 'undated',
    readability,
    unreadablePages: opts?.unreadablePages ?? [],
    pageCount: opts?.pageCount ?? null,
    storagePath: opts?.storagePath ?? null,
    verification: 'buyer-entered',
    documentId: opts?.documentId ?? null,
    extractedPrices: opts?.extractedPrices ?? [],
    contentSheetDate: opts?.contentSheetDate ?? null,
  };
}

// ---------------------------------------------------------------------------
// Sheet price extraction + sheet-vs-sheet conflicts
// ---------------------------------------------------------------------------
//
// Two builder sheets for the SAME project can disagree on the price.
// The upload route extracts the purchase prices stated in each sheet's
// contents (never from the file name) and the comparison shows both
// values side by side with their source sheet + date — labelled as
// conflicting and needing confirmation. No price is ever picked
// silently: when the sheets disagree, neither one feeds any figure.

export interface SheetPriceMention {
  /** Purchase price in integer cents. */
  cents: number;
  /** 'Purchase price' when the line states the purchase price;
   *  'Price mentioned' for any other money figure on the sheet
   *  (a model price, a parking fee, a deposit) — those never count
   *  as the sheet's purchase price on their own. */
  label: 'Purchase price' | 'Price mentioned';
  /** 1-based page the line was read from. */
  page: number;
  /** The exact line, as read from the sheet. */
  excerpt: string;
}

export interface SheetPageText {
  page: number;
  text: string;
}

/**
 * Purchase-price mentions from extracted sheet text. Same labelling
 * pattern as lib/byo-offer.ts extractPrices: only a line that states
 * the purchase price counts as one, so a parking fee or a deposit on
 * the same sheet can never look like a second purchase price. The
 * label rule is tightened for price lists: a line counts only when it
 * says "purchase price" or starts with "Price:" — a "Parking price:"
 * line is a fee, not a purchase price. Lines carrying the
 * fictional-test banner are skipped, so test fixtures never count
 * their own banner.
 */
export function extractSheetPriceMentions(pages: SheetPageText[]): SheetPriceMention[] {
  const out: SheetPriceMention[] = [];
  for (const page of pages ?? []) {
    if (!page || typeof page.text !== 'string') continue;
    for (const rawLine of page.text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || /fictional.*data only/i.test(line)) continue;
      for (const m of line.matchAll(/\$([\d,]+(?:\.\d{2})?)/g)) {
        const dollars = Number(m[1].replace(/,/g, ''));
        if (!Number.isFinite(dollars)) continue;
        out.push({
          cents: Math.round(dollars * 100),
          label:
            /purchase price/i.test(line) || /^\s*price\s*:/i.test(line)
              ? 'Purchase price'
              : 'Price mentioned',
          page: typeof page.page === 'number' ? page.page : 1,
          excerpt: line,
        });
      }
    }
  }
  return out;
}

/** Distinct purchase-price values from a mention list, ascending. */
export function distinctSheetPurchasePrices(
  mentions: SheetPriceMention[] | null | undefined,
): number[] {
  return [
    ...new Set(
      (mentions ?? []).filter((m) => m.label === 'Purchase price').map((m) => m.cents),
    ),
  ].sort((a, b) => a - b);
}

/**
 * Match token for a picked unit label, for finding that unit's price
 * row on a sheet: "The Archdale — 21 ft Urban Town" → "archdale";
 * "Unit 412" → "412". Generic words (the/unit/suite/model/town) are
 * stripped; the first remaining token wins. Null when nothing
 * distinctive remains.
 */
export function unitMatchToken(unitLabel: string | null | undefined): string | null {
  if (!unitLabel) return null;
  const words = unitLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(Boolean);
  const stop = new Set([
    'the', 'unit', 'suite', 'model', 'town', 'townhome', 'townhouse',
    'apt', 'apartment', 'lot', 'ft', 'storey', 'story',
  ]);
  const kept = words.filter((w) => !stop.has(w));
  const token = kept[0] ?? null;
  return token && token.length >= 2 ? token : null;
}

/** Money mentions on lines that name the picked unit (token match). */
export function unitPriceMentions(
  mentions: SheetPriceMention[] | null | undefined,
  unitLabel: string | null | undefined,
): SheetPriceMention[] {
  const token = unitMatchToken(unitLabel);
  if (!token) return [];
  return (mentions ?? []).filter((m) => m.excerpt.toLowerCase().includes(token));
}

export interface SheetConflictSide {
  fileName: string;
  /** Effective date: file-name date first, sheet-text date second. */
  date: string | null;
  /** Where the date came from ('file name' | 'sheet text'), null when undated. */
  dateSource: 'file name' | 'sheet text' | null;
  /** The conflicting values, with the exact line each came from. */
  prices: SheetPriceMention[];
}

export interface SheetPriceConflict {
  /** 'purchase-price' when the sheets state different purchase prices;
   *  'unit-price' when they state different prices for the picked unit. */
  kind: 'purchase-price' | 'unit-price';
  /** Picked unit label, for unit-price conflicts. */
  unitLabel: string | null;
  a: SheetConflictSide;
  b: SheetConflictSide;
  /** Plain-English flag carrying BOTH values with their sources. */
  message: string;
  /** Draft "Ask Sales" question (editable by the buyer). */
  askSamDraft: string;
}

function sheetConflictSide(sheet: SheetInfo): SheetConflictSide {
  const date = sheet.sheetDate ?? sheet.contentSheetDate ?? null;
  return {
    fileName: sheet.fileName,
    date,
    dateSource: sheet.sheetDate ? 'file name' : sheet.contentSheetDate ? 'sheet text' : null,
    prices: [],
  };
}

function samePriceSet(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

/**
 * Compare two sheets for the SAME project. A conflict exists when,
 * for one comparison key, both sheets state a price and the prices
 * differ. Keys, in order: (1) the stated purchase price on each
 * sheet; (2) the picked unit's price row on each sheet — real price
 * lists state model prices, not a single purchase price. A price that
 * appears on only one sheet is never a conflict; a sheet with no
 * readable price cannot be compared (see sheetComparisonNote). When
 * the sheets agree, null — never a false flag. No price is ever
 * picked: the result carries BOTH values with their sources.
 */
export function sheetPriceConflictFor(
  a: SheetInfo | null | undefined,
  b: SheetInfo | null | undefined,
  opts?: { unitLabel?: string | null; projectTitle?: string | null },
): SheetPriceConflict | null {
  if (!a || !b) return null;
  const title = opts?.projectTitle?.trim() ? `For ${opts.projectTitle.trim()}, ` : '';
  const sideA = sheetConflictSide(a);
  const sideB = sheetConflictSide(b);
  const dateA = sideA.date ?? 'undated';
  const dateB = sideB.date ?? 'undated';
  const priceList = (cents: number[]) => cents.map(fmtCents).join(' and ');
  // Key 1 — the stated purchase price on each sheet.
  const pa = distinctSheetPurchasePrices(a.extractedPrices);
  const pb = distinctSheetPurchasePrices(b.extractedPrices);
  if (pa.length > 0 && pb.length > 0 && !samePriceSet(pa, pb)) {
    return {
      kind: 'purchase-price',
      unitLabel: null,
      a: { ...sideA, prices: (a.extractedPrices ?? []).filter((m) => m.label === 'Purchase price') },
      b: { ...sideB, prices: (b.extractedPrices ?? []).filter((m) => m.label === 'Purchase price') },
      message:
        `These two sheets disagree: ${a.fileName} (${dateA}) shows a purchase price of ${priceList(pa)}, ` +
        `and ${b.fileName} (${dateB}) shows ${priceList(pb)}. ` +
        `Neither price can be treated as current until Sam confirms which one applies.`,
      askSamDraft:
        `${title}which purchase price applies — ${a.fileName} shows ${priceList(pa)} and ${b.fileName} shows ${priceList(pb)}?`,
    };
  }
  // Key 2 — the picked unit's price row on each sheet.
  const unitLabel = opts?.unitLabel?.trim() || null;
  if (unitLabel) {
    const ua = unitPriceMentions(a.extractedPrices, unitLabel);
    const ub = unitPriceMentions(b.extractedPrices, unitLabel);
    const va = [...new Set(ua.map((m) => m.cents))].sort((x, y) => x - y);
    const vb = [...new Set(ub.map((m) => m.cents))].sort((x, y) => x - y);
    if (va.length > 0 && vb.length > 0 && !samePriceSet(va, vb)) {
      return {
        kind: 'unit-price',
        unitLabel,
        a: { ...sideA, prices: ua },
        b: { ...sideB, prices: ub },
        message:
          `These two sheets disagree on the price for ${unitLabel}: ${a.fileName} (${dateA}) shows ${priceList(va)}, ` +
          `and ${b.fileName} (${dateB}) shows ${priceList(vb)}. ` +
          `Neither price can be treated as current until Sam confirms which one applies.`,
        askSamDraft:
          `${title}for ${unitLabel}, which price applies — ${a.fileName} shows ${priceList(va)} and ${b.fileName} shows ${priceList(vb)}?`,
      };
    }
  }
  return null;
}

/**
 * When two sheets exist for a home but cannot be compared — one
 * states no purchase price (and, when a unit is picked, no price row
 * for that unit) — say exactly that, instead of showing nothing or
 * guessing. Null when the sheets can be compared (or already
 * conflict — the conflict panel speaks for itself).
 */
export function sheetComparisonNote(
  a: SheetInfo | null | undefined,
  b: SheetInfo | null | undefined,
  unitLabel?: string | null,
): string | null {
  if (!a || !b) return null;
  if (sheetPriceConflictFor(a, b, { unitLabel })) return null;
  const pa = distinctSheetPurchasePrices(a.extractedPrices);
  const pb = distinctSheetPurchasePrices(b.extractedPrices);
  const ua = unitLabel ? unitPriceMentions(a.extractedPrices, unitLabel) : [];
  const ub = unitLabel ? unitPriceMentions(b.extractedPrices, unitLabel) : [];
  const comparable = (pa.length > 0 && pb.length > 0) || (ua.length > 0 && ub.length > 0);
  if (comparable) return null;
  return 'These two sheets can’t be compared — one states no purchase price that could be read. Ask Sales which price is current.';
}

// ---------------------------------------------------------------------------
// Builder answers — the buyer-facing surface
// ---------------------------------------------------------------------------

export interface BuilderAnswerRow {
  id: string;
  session_id: string | null;
  project_id: string;
  unit_id: string | null;
  question: string;
  answer: string | null;
  supplied_by: string;
  supplied_by_role: string;
  category: string | null;
  answered_at: string | null;
  created_at: string;
}

export interface SessionAnswer {
  id: string;
  question: string;
  answer: string;
  /** Display name — the builder's name when the builder supplied it,
   *  "the Sales team" when an admin recorded it (an admin email address is
   *  never shown to a buyer). The full supplied_by is kept in the DB. */
  suppliedBy: string;
  suppliedByRole: string;
  category: string | null;
  projectId: string;
  projectTitle: string | null;
  unitId: string | null;
  unitLabel: string | null;
  answeredAt: string | null;
  /** True when the answer arrived AFTER the buyer shared this
   *  comparison — flagged as newer information on reopen. */
  isNew: boolean;
}

/** Display name for an answer's supplier. A builder rep is shown by the
 *  name recorded; an admin-recorded answer is shown as Sales team. */
export function answerDisplayName(suppliedBy: string | null | undefined, suppliedByRole: string | null | undefined): string {
  if (suppliedByRole === 'builder') return (suppliedBy ?? '').trim() || 'The builder';
  return "Sales team";
}

/** True when the answer arrived after the comparison was shared. */
export function answerIsNew(answeredAt: string | null | undefined, sessionCreatedAt: string | null | undefined): boolean {
  if (!answeredAt || !sessionCreatedAt) return false;
  const a = new Date(answeredAt).getTime();
  const s = new Date(sessionCreatedAt).getTime();
  return Number.isFinite(a) && Number.isFinite(s) && a > s;
}

/**
 * Scoping rule for the buyer-facing answers surface: an answer belongs
 * to a shared comparison when it is linked to that session OR when it
 * is for one of the session's projects. Answers for other projects are
 * never shown — a buyer sees only answers about the homes they compared.
 * (Builder scoping: a builder's answer is project-scoped; there is no
 * builder login, so admin records answers per project — see
 * /api/admin/help-me-choose.)
 */
export function isAnswerForSession(
  row: Pick<BuilderAnswerRow, 'session_id' | 'project_id'>,
  session: { id: string; listingIds: (string | null | undefined)[] },
): boolean {
  if (row.session_id && String(row.session_id) === String(session.id)) return true;
  const bare = (id: string | null | undefined) =>
    typeof id === 'string' ? id.trim().replace(/^c21-/i, '').toLowerCase() : '';
  const projectBare = bare(row.project_id);
  return (session.listingIds ?? []).some((id) => bare(id) === projectBare && projectBare !== '');
}

/**
 * Merge the session-linked and project-linked answer rows into the
 * buyer-facing list: answered only (an open question has no answer to
 * show), deduped by id, newest first, with the newer-information flag.
 * Earlier answers are preserved in the list with their dates — a newer
 * answer never overwrites an earlier one.
 */
export function selectSessionAnswers(
  rows: BuilderAnswerRow[],
  session: { id: string; listingIds: (string | null | undefined)[]; createdAt: string },
  projectTitles: Map<string, string>,
  unitLabels: Map<string, string>,
): SessionAnswer[] {
  const seen = new Set<string>();
  const out: SessionAnswer[] = [];
  for (const row of rows ?? []) {
    if (!row || seen.has(String(row.id))) continue;
    if (!row.answer || !String(row.answer).trim()) continue;
    if (!isAnswerForSession(row, session)) continue;
    seen.add(String(row.id));
    const answeredAt = row.answered_at ?? row.created_at ?? null;
    out.push({
      id: String(row.id),
      question: String(row.question ?? ''),
      answer: String(row.answer),
      suppliedBy: answerDisplayName(row.supplied_by, row.supplied_by_role),
      suppliedByRole: String(row.supplied_by_role ?? 'admin'),
      category: row.category ?? null,
      projectId: String(row.project_id),
      projectTitle: projectTitles.get(String(row.project_id)) ?? null,
      unitId: row.unit_id ? String(row.unit_id) : null,
      unitLabel: row.unit_id ? (unitLabels.get(String(row.unit_id)) ?? null) : null,
      answeredAt,
      isNew: answerIsNew(answeredAt, session.createdAt),
    });
  }
  out.sort((a, b) => {
    const ta = a.answeredAt ? new Date(a.answeredAt).getTime() : 0;
    const tb = b.answeredAt ? new Date(b.answeredAt).getTime() : 0;
    return tb - ta;
  });
  return out;
}

// ---------------------------------------------------------------------------
// Occupancy (regex-mined from builder text, same source as ComparisonTool)
// ---------------------------------------------------------------------------

export function findOccupancyLines(highlights: string[], incentives: string[]): string[] {
  // Days 8–30 guard: a line carrying a price amount is a wrong-field
  // value, never an occupancy fact (audit: 13 projects).
  return cleanOccupancyLines([...(highlights || []), ...(incentives || [])]);
}

// ---------------------------------------------------------------------------
// Share sessions
// ---------------------------------------------------------------------------

/** Random share token (URL-safe). No contact details or upload contents
 *  ever go into a share link — only the token. */
export function newShareToken(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = '';
  const buf = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
    for (const b of buf) out += chars[b % chars.length];
  } else {
    for (let i = 0; i < 24; i++) out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Coarse analytics events (localStorage-only, like lib/finance-events.ts):
// surface + completeness only — never prices or financial values.
// ---------------------------------------------------------------------------

export type HelpMeChooseEvent =
  | 'help_me_choose_started'
  | 'help_me_choose_compared'
  | 'help_me_choose_shared'
  | 'help_me_choose_asked_sam';

const HMC_EVENTS_KEY = 'findle_hmc_events';
const HMC_EVENTS_MAX = 200;

export function logHelpMeChooseEvent(
  event: HelpMeChooseEvent,
  meta?: { surface?: string; homes?: number; complete?: boolean },
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(HMC_EVENTS_KEY);
    const list = raw ? (JSON.parse(raw) as unknown[]) : [];
    list.unshift({ event, at: new Date().toISOString(), ...(meta ?? {}) });
    localStorage.setItem(HMC_EVENTS_KEY, JSON.stringify(list.slice(0, HMC_EVENTS_MAX)));
  } catch {
    // Analytics must never break the flow.
  }
}
