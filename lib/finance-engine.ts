// lib/finance-engine.ts — Findle Finance deterministic calculation engine.
//
// Versioned, deterministic, integer-cents only. Every function reuses the
// verified math in lib/finance.ts (LTT, HST rebate tiers, Canadian
// semi-annual mortgage compounding, CMHC tiers, deposit schedules) and the
// DepositPlan types / parsing contract in lib/deposits.ts. This file does
// NOT parse deposit free text itself and does NOT scrape anything.
//
// ── API (for the UI agent) ────────────────────────────────────────────────
//   ENGINE_VERSION / RULES_VERSION / RULES_SOURCES — version stamps; every
//     result carries engineVersion + rulesVersion + calculatedAt.
//   buildDepositMilestones(plans, priceCents, startDate?, selectedPlanLabel?)
//     -> { milestones, warnings, totalCents, totalKnown, alternativePlans,
//          perPlanTotals, selectedPlanLabel }
//     Converts parsed DepositPlan[] into dated EngineMilestone[].
//     - Day-by-day tables: one milestone per row.
//     - "N x $X (signing to N days)" with NO per-instalment days: ONE
//       milestone for the whole plan; dueLabel states the exact days per
//       instalment were not published. Per-day dates are NEVER invented.
//     - "%-based" plans: topup milestones ("balance to X%" semantics).
//     - Ranges ("$80,000-$110,000"): milestone with amountCents null +
//       a warning. Amounts are never guessed.
//     - MULTIPLE plans are ALTERNATIVES (one per collection / home type):
//       their totals are NEVER summed. Without selectedPlanLabel the
//       milestones list is empty and totalCents is null; perPlanTotals
//       lists each alternative's own total. With a selection, only that
//       plan's schedule is applied.
//     - Zero milestones is "unknown" (totalCents null), never $0.
//   calculatePurchase(input: PurchaseInput) -> PurchaseResult
//     Core: nextMilestone, totalPurchaseCashCents, additionalDownCents,
//     additionalClosingCashCents ("cash still to pay from today", incl.
//     future scheduled deposits), closingDayCashCents ("cash due on the
//     actual closing day", after all deposits), monthlyOwnershipCents
//     (per-component, null when a component is unknown),
//     baseMortgageCents, a dated cash LEDGER with TIMING-SHORTFALL flags,
//     postClosingFundsCents. Missing inputs are null/unknown, NEVER
//     silently zero. Unknown MATERIAL costs (development charges, other
//     adjustments, an uncapped levy, an unknown price basis, an unknown
//     deposit amount, an unpicked collection) enter missing[] AND
//     incompleteCostReasons, and set incompleteTotal — so no exact total
//     can present as complete. Reserves are never counted as spendable.
//     Deposits are never double-counted against funds (see
//     PaidDeposit.deductedFromFunds). A Toronto purchase carries its
//     municipal land transfer tax only when municipalLttCents is supplied
//     (see torontoLandTransferTaxCents in lib/finance.ts); otherwise the
//     estimate names the exclusion instead of inventing the figure.
//   closingShield(purchaseInput, baseResult, options?)
//     -> { scenarios, warnings, engineVersion, rulesVersion, calculatedAt }
//     Illustrative scenarios only (rate +1pp/+2pp, appraisal -5%/-10% with
//     an EXPLICITLY ILLUSTRATIVE 80% funding cap, closing delay +3mo/+6mo
//     as a timeline shift only, extra closing allowance). Statuses are
//     planning observations only: 'information-missing' | 'timing-gap' |
//     'within-budget' | 'review-needed'. NEVER a credit/risk score, never
//     "approved" / "affordable". 'within-budget' is ONLY returned when a
//     comfortable monthly budget was entered (options
//     .comfortableMonthlyCents) AND the scenario's monthly figure is at or
//     below it AND the funds cover the scenario's closing cash. With no
//     budget entered every scenario carries budgetLabel 'Monthly budget
//     not entered' and can never be 'within-budget'.
//   snapshotHash(result) -> string
//     Stable hash of the canonical result JSON (calculatedAt excluded, so
//     the same inputs hash the same) for saved-plan staleness detection.
//   addCalendarDays(isoDate, days) / addCalendarMonths(isoDate, months)
//     -> 'YYYY-MM-DD' | null. Pure Canada/Toronto CALENDAR dates: DST
//     never shifts a date, contractual dates are never moved to business
//     days, month-end clamps (Jan 31 + 1mo -> Feb 28).
//
// ── Money ─────────────────────────────────────────────────────────────────
//   All money is INTEGER CENTS. A null amount means "unknown / not
//   published", never $0. Totals that depend on a null input are null,
//   except closing-cost arithmetic where an unprovided adjustment is
//   counted as $0 ONLY with an explicit warning + assumption (never silent).
//
// ── Rules ─────────────────────────────────────────────────────────────────
//   Never invent a price, rate, rule, date or term. Never present an
//   estimate as an offer or approval. No broker commission / co-op text
//   anywhere. No analytics. No logging of financial values.

import {
  dollarsToCents,
  formatCentsCAD,
  hstRebate,
  ontarioLandTransferTaxCents,
  firstTimeBuyerRebateCents,
  monthlyMortgagePaymentCents,
  cmhcPremiumCents,
  closingCostsCents,
  computeDepositSchedule,
} from './finance';
import type {
  PriceBasis,
  BuyerIntent,
  HstResult,
  ClosingCosts,
  DepositMilestone as FinanceDepositMilestone,
} from './finance';
import { depositWhenDueDays, type DepositPlan } from './deposits';

export const ENGINE_VERSION = '1.4.0';
export const RULES_VERSION = '2026-11-06';

export interface RuleSource {
  rule: string;
  source: string;
  verified: string;
}

export const RULES_SOURCES: RuleSource[] = [
  {
    rule: 'Ontario land transfer tax marginal brackets (0.5% to $55,000; 1% to $250,000; 1.5% to $400,000; 2% to $2,000,000; 2.5% above) and $4,000 first-time buyer rebate',
    source: 'Ontario Land Transfer Tax Act / ontario.ca',
    verified: '2026-11-06',
  },
  {
    rule: 'Enhanced Ontario new-housing HST rebate tiers to $130,000 combined cap; window April 1, 2026 – March 31, 2027',
    source: 'Ontario Budget 2026 / Bill 114; Ontario ONHAP (Ontario New Housing Rebate)',
    verified: '2026-11-06',
  },
  {
    rule: 'CMHC mortgage insurance premium tiers (4.0% / 3.1% / 2.8% by LTV; 0% at 20%+ down) — premium is ADDED to the mortgage and included in the monthly payment (engine v1.4.0, Nov 27, 2026)',
    source: 'Ratehub.ca mortgage down payment guide, checked November 27, 2026',
    verified: '2026-11-27',
  },
  {
    rule: 'Canadian semi-annual mortgage compounding: monthly rate = (1 + annual/2)^(1/6) - 1',
    source: 'Standard Canadian mortgage compounding (Bank of Canada / Interest Act convention)',
    verified: '2026-11-06',
  },
  {
    rule: 'Deposit interpretation: top-up ("balance to X%") pays up to X% of price less prior credited deposits; final instalment is the residual plug so rows sum exactly to the total',
    source: 'lib/finance.ts computeDepositSchedule (FND-004)',
    verified: '2026-11-06',
  },
  {
    rule: 'City of Toronto municipal land transfer tax uses the same marginal brackets as the provincial tax and is charged in addition to it; no municipal first-time buyer rebate is applied by the engine',
    source: 'City of Toronto — municipal land transfer tax brackets (same schedule as provincial)',
    verified: '2026-11-10',
  },
  {
    rule: 'Deposit / closing dates are calendar days from the signing date — contractual dates are never moved to business days',
    source: 'lib/finance-engine.ts addCalendarDays (Phase B, §8)',
    verified: '2026-11-10',
  },
];

// ---------------------------------------------------------------------------
// Calendar dates (Canada/Toronto, date-only — DST can never shift a date)
// ---------------------------------------------------------------------------

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoDate(iso: string | null | undefined): { y: number; m: number; d: number } | null {
  if (!iso) return null;
  const match = ISO_DATE_RE.exec(iso.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  // Reject impossible dates (e.g. 2026-02-30) by round-tripping through UTC.
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return { y, m, d };
}

function toIso(y: number, m: number, d: number): string {
  const mm = String(m).padStart(2, '0');
  const dd = String(d).padStart(2, '0');
  return `${y}-${mm}-${dd}`;
}

/**
 * Add calendar days to a YYYY-MM-DD date. Pure UTC date arithmetic, so
 * Toronto DST transitions never shift the result, and month-end / leap
 * years roll correctly (2026-01-31 + 30d = 2026-03-02; 2028-02-28 + 1d =
 * 2028-02-29). Contractual dates are never moved to business days.
 * Returns null for an invalid date or non-finite days.
 */
export function addCalendarDays(isoDate: string, days: number): string | null {
  const parsed = parseIsoDate(isoDate);
  if (!parsed || !Number.isFinite(days)) return null;
  const utc = Date.UTC(parsed.y, parsed.m - 1, parsed.d) + Math.trunc(days) * 86_400_000;
  const out = new Date(utc);
  return toIso(out.getUTCFullYear(), out.getUTCMonth() + 1, out.getUTCDate());
}

/**
 * Add calendar months, clamping to the end of the target month
 * (2026-01-31 + 1mo = 2026-02-28). Returns null for an invalid date.
 */
export function addCalendarMonths(isoDate: string, months: number): string | null {
  const parsed = parseIsoDate(isoDate);
  if (!parsed || !Number.isFinite(months)) return null;
  const totalMonths = (parsed.y * 12 + (parsed.m - 1)) + Math.trunc(months);
  const y = Math.floor(totalMonths / 12);
  const m = totalMonths - y * 12 + 1;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return toIso(y, m, Math.min(parsed.d, lastDay));
}

// ---------------------------------------------------------------------------
// Deposit milestones
// ---------------------------------------------------------------------------

export interface EngineMilestone {
  label: string;
  dueKind: 'date' | 'days' | 'event';
  /** Days after the schedule start date, when known. */
  dueDays?: number;
  /** Resolved YYYY-MM-DD due date, when a start date was supplied. */
  dueDate: string | null;
  dueLabel: string;
  /** Null = amount not published / not computable (range, "greater of"). */
  amountCents: number | null;
  kind: 'dollars' | 'percent' | 'topup';
  /** Verbatim-ish basis for the figure (source wording / derivation). */
  basisNote: string;
  /** Set by calculatePurchase: covered by paid deposits. */
  paid: boolean;
}

export interface DepositSupplement {
  label: string;
  totalCents: number | null;
  appliesTo: string | null;
  note: string;
  /** Days after the schedule start date the supplement is payable, when
   *  the builder states it (e.g. 365 for "payable at 365 days"). */
  dueDays?: number | null;
  /** "At signing" / "365 days", as stated; null when not stated. */
  dueLabel?: string | null;
  /** Resolved YYYY-MM-DD when dueDays + a start date are both known. */
  dueDate?: string | null;
}

export interface DepositMilestonesResult {
  milestones: EngineMilestone[];
  warnings: string[];
  /** Sum of known milestone amounts; null when any amount is unknown
   *  or when no single plan is applied (see alternativePlans). */
  totalCents: number | null;
  totalKnown: boolean;
  /**
   * True when the project publishes more than one deposit plan (one per
   * collection / home type). The plans are ALTERNATIVES for one purchase,
   * never parts of it — their totals are never summed. Until the buyer
   * picks one (selectedPlanLabel), milestones is empty and totalCents is
   * null; perPlanTotals lists each alternative's own total instead.
   */
  alternativePlans: boolean;
  /** One entry per plan: the plan's own total, or null when that plan's
   *  amounts are unknown / not computable. */
  perPlanTotals: { label: string; totalCents: number | null }[];
  /** The plan label the buyer picked, or null when none is applied. */
  selectedPlanLabel: string | null;
  /** Lot supplements and other extra charges parsed from the deposit
   *  text. They apply ON TOP of a base schedule for specific lots only
   *  — never peer plans, never summed into a deposit total. */
  supplements: DepositSupplement[];
}

const RANGE_RE = /\$\s*[\d,]+(?:\.\d{2})?\s*[–—-]\s*\$\s*[\d,]+(?:\.\d{2})?/;
const MULTIPLIER_RE = /(\d+)\s*[x×]\s*\$?\s*([\d,]+(?:\.\d{2})?)\s*(k)?/i;
const DAY_SPAN_RE = /(?:signing\s+to|to|within|over)\s+(\d+)\s*days?/i;
const WORD_NUMBERS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

function dayFromText(text: string): number | null {
  if (/at signing|on signing|upon signing|with offer/i.test(text)) return 0;
  const m = text.match(/(?:at|in|within|on)\s+(\d+)\s*days?/i) || text.match(/(\d+)\s*days?/i);
  return m ? Number(m[1]) : null;
}

interface SegmentDraft {
  kind: 'dollars' | 'percent' | 'topup';
  /** Dollars for 'dollars', percent for 'percent' / 'topup'. */
  value: number;
  dueDays: number | null;
  dueLabel: string;
  basisNote: string;
}

/** Parse one ";"-separated deposit segment into 1+ drafts.
 *
 * Phase A (F02): amounts may use K notation ("$10K" = $10,000 — the old
 * dollars regex read "$10K" as $10) and a segment may list several
 * instalments separated by "+" ("$10K + $15K + $15K + $20K × 3 (to 150
 * days)"). A day mentioned in a multi-instalment segment is the SPAN
 * for the whole schedule, never a per-instalment due day: the exact day
 * per instalment was not published, so those drafts carry dueDays null
 * and a label that says so, instead of all landing on the final date.
 */
function parseSegment(segment: string, isFirstAmount: boolean): SegmentDraft[] {
  const text = segment.trim();
  if (!text) return [];
  const day = dayFromText(text);
  // Preserve the builder's own day-0 wording (Dec 3, 2026 audit): a
  // schedule published as "with offer" must read "With offer" in
  // finance too — never silently relabelled "At signing". The
  // "with offer/signing" form names signing, so it stays "At signing".
  const dayZeroLabel =
    /with offer(?!\s*\/\s*signing)/i.test(text) && !/signing/i.test(text)
      ? 'With offer'
      : 'At signing';
  const dueLabel = day === 0 ? dayZeroLabel : day !== null ? `${day} days` : 'As published — day not stated';

  // "three additional 5% instalments" -> expand into N percent drafts.
  const additional = text.match(
    /(two|three|four|five|six|seven|eight|nine|ten|\d+)\s+additional\s+([\d.]+)\s*%/i,
  );
  if (additional) {
    const count = WORD_NUMBERS[additional[1].toLowerCase()] ?? Number(additional[1]);
    const pct = Number(additional[2]);
    if (Number.isFinite(count) && count > 0 && Number.isFinite(pct) && pct > 0) {
      return Array.from({ length: count }, () => ({
        kind: 'percent' as const,
        value: pct,
        dueDays: day,
        dueLabel,
        basisNote: text,
      }));
    }
  }

  const balance = text.match(/balance\s+to\s+([\d.]+)\s*%/i);
  if (balance) {
    const pct = Number(balance[1]);
    if (Number.isFinite(pct) && pct > 0) {
      return [{ kind: 'topup', value: pct, dueDays: day, dueLabel, basisNote: text }];
    }
  }

  // Multi-instalment segment: "+"-separated amounts, or a single amount
  // repeated with "× N" ("$20K × 3"). Every part must parse, or the
  // whole segment fails — an instalment is never silently dropped.
  const parts = text
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  // Only a dollar amount repeated with "× N" expands here ("$20K × 3");
  // a "% × N" shape (if one ever appears) keeps the percent path below.
  if (parts.length > 1 || /\$\s*[\d,]+(?:\.\d{2})?\s*(k)?\s*[x×]\s*\d+/i.test(text)) {
    const spanLabel =
      day !== null && day > 0
        ? `Within ${day} days of signing — exact day per instalment not published`
        : 'As published — exact days per instalment not published';
    const drafts: SegmentDraft[] = [];
    for (const part of parts) {
      const m = part.match(/\$\s*([\d,]+(?:\.\d{2})?)\s*(k)?/i);
      if (m) {
        const amount = Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1);
        if (!Number.isFinite(amount) || amount <= 0) return [];
        const mult = part.match(/[x×]\s*(\d+)/);
        const count = mult ? Number(mult[1]) : 1;
        if (!Number.isFinite(count) || count <= 0 || count > 24) return [];
        for (let i = 0; i < count; i++) {
          drafts.push({ kind: 'dollars', value: amount, dueDays: null, dueLabel: spanLabel, basisNote: part });
        }
        continue;
      }
      // A percent part inside a multi-instalment segment ("5% + 5%").
      const pct = part.match(/([\d.]+)\s*%/);
      if (pct && Number(pct[1]) > 0) {
        drafts.push({
          kind: drafts.length === 0 && isFirstAmount ? 'topup' : 'percent',
          value: Number(pct[1]),
          dueDays: null,
          dueLabel: spanLabel,
          basisNote: part,
        });
        continue;
      }
      return [];
    }
    if (drafts.length > 0) return drafts;
    return [];
  }

  const pctOnly = text.match(/([\d.]+)\s*%/);
  if (pctOnly) {
    const pct = Number(pctOnly[1]);
    if (Number.isFinite(pct) && pct > 0) {
      // A bare "% within N days" on its own is a top-up to that % of price.
      // Inside a multi-instalment schedule, later bare "%" rows are
      // additional instalments, not top-ups (a top-up after the target is
      // already met would pay $0).
      const kind = isFirstAmount ? 'topup' : 'percent';
      return [{ kind, value: pct, dueDays: day, dueLabel, basisNote: text }];
    }
  }

  // K-aware: "$10K" is $10,000, not $10.
  const dollars = text.match(/\$\s*([\d,]+(?:\.\d{2})?)\s*(k)?/i);
  if (dollars) {
    const amount = Number(dollars[1].replace(/,/g, '')) * (dollars[2] ? 1000 : 1);
    if (Number.isFinite(amount) && amount > 0) {
      return [{ kind: 'dollars', value: amount, dueDays: day, dueLabel, basisNote: text }];
    }
  }

  return [];
}

function buildMilestonesFromDrafts(
  label: string,
  drafts: SegmentDraft[],
  priceCents: number,
  startDate: string | null,
  planTotalCents: number | null,
  warnings: string[],
): EngineMilestone[] {
  const kinds: FinanceDepositMilestone[] = drafts.map((d) => ({ kind: d.kind, value: d.value }));
  const schedule = computeDepositSchedule(priceCents, kinds);
  const milestones: EngineMilestone[] = drafts.map((draft, i) => {
    const row = schedule.rows[i];
    return {
      label,
      dueKind: draft.dueDays === null ? 'event' : 'days',
      ...(draft.dueDays !== null ? { dueDays: draft.dueDays } : {}),
      dueDate:
        draft.dueDays !== null && startDate ? addCalendarDays(startDate, draft.dueDays) : null,
      dueLabel: draft.dueLabel,
      amountCents: row ? row.amountCents : null,
      kind: draft.kind,
      basisNote: draft.basisNote,
      paid: false,
    };
  });
  // Residual plug: when the builder states a total and the computed rows
  // differ, adjust the final milestone so rows sum EXACTLY to the total —
  // but ONLY for small (rounding-scale) differences. A large difference
  // means the instalments do not add up to the stated total, and
  // plugging it would invent money: the old code added $99,990 to the
  // NGT 30' final instalment this way. Large diffs are flagged and the
  // instalments are kept as listed.
  if (planTotalCents !== null && milestones.length > 0) {
    const computed = milestones.reduce((s, m) => s + (m.amountCents ?? 0), 0);
    const diff = planTotalCents - computed;
    if (diff !== 0) {
      const last = milestones[milestones.length - 1];
      if (last.amountCents !== null) {
        if (Math.abs(diff) <= 100) {
          last.amountCents += diff;
          warnings.push(
            `Deposit milestones for "${label}" adjusted by ${formatCentsShort(diff)} on the final instalment to match the builder-stated total.`,
          );
        } else {
          warnings.push(
            `Deposit milestones for "${label}" sum to ${formatCentsShort(computed)} but the builder-stated total is ${formatCentsShort(planTotalCents)} — a difference of ${formatCentsShort(diff)}. The instalments are shown as listed; the stated total is not forced. Confirm the schedule with the builder.`,
          );
        }
      }
    }
  }
  return milestones;
}

/** Short "$1,234.56" / "-$1,234.56" formatter for warning text (no logging). */
export function formatCentsShort(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return `${sign}$${(abs / 100).toLocaleString('en-CA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Convert parsed DepositPlan[] into engine milestones.
 * Never invents per-instalment dates or amounts: anything unquantifiable
 * becomes a milestone with amountCents null + a warning.
 *
 * Multiple plans are ALTERNATIVES (one per collection / home type), not
 * parts of one purchase — their totals are NEVER summed. Pass
 * selectedPlanLabel to apply exactly one plan's schedule; without it the
 * milestones list is empty, totalCents is null, and perPlanTotals carries
 * each alternative's own total for display.
 */
export function buildDepositMilestones(
  plans: DepositPlan[],
  priceCents: number,
  startDate?: string | null,
  selectedPlanLabel?: string | null,
  /** Internal: skip the per-plan-totals pass (set by the recursive
   *  single-plan calls below — without it they would recurse forever). */
  _forPerPlanTotal?: boolean,
): DepositMilestonesResult {
  const warnings: string[] = [];
  const milestones: EngineMilestone[] = [];
  const start = startDate ?? null;

  // Lot supplements are extra charges on top of a base schedule, for
  // specific lots only — never peer plans. They are reported separately
  // and never enter milestones, per-plan totals, or the alternatives
  // logic below.
  const supplements: DepositSupplement[] = plans
    .filter((p) => p.kind === 'supplement')
    .map((p) => {
      // "payable at 365 days" in the source line gives the due day;
      // dayFromText matches "at N days". No stated day → undated.
      const dueDays = dayFromText(p.summary ?? '');
      return {
        label: p.label || 'Lot supplement',
        totalCents: p.total !== null ? dollarsToCents(p.total) : null,
        appliesTo: p.appliesTo ?? null,
        note: p.note ?? 'Applies only to the stated lots, on top of the base deposit schedule.',
        dueDays,
        dueLabel:
          dueDays === null
            ? null
            : dueDays === 0
              ? /with offer(?!\s*\/\s*signing)/i.test(p.summary ?? '') &&
                !/signing/i.test(p.summary ?? '')
                ? 'With offer'
                : 'At signing'
              : `${dueDays} days`,
      };
    });
  const schedules = plans.filter((p) => p.kind !== 'supplement');

  for (const plan of schedules) {
    const label = plan.label || 'Deposit';
    const planTotalCents = plan.total !== null ? dollarsToCents(plan.total) : null;
    const sourceText = [plan.summary ?? '', plan.note ?? ''].filter(Boolean).join('; ');
    const totalText = plan.totalText ?? '';

    // Day-by-day table: one milestone per row, exact amounts.
    if (plan.instalments && plan.instalments.length > 0) {
      const drafts: SegmentDraft[] = plan.instalments.map((inst) => {
        const day = depositWhenDueDays(inst.when);
        return {
          kind: 'dollars' as const,
          value: inst.amount,
          dueDays: Number.isFinite(day) ? day : null,
          dueLabel: inst.when,
          basisNote: `${inst.when}: $${inst.amount.toLocaleString('en-CA')}`,
        };
      });
      milestones.push(...buildMilestonesFromDrafts(label, drafts, priceCents, start, planTotalCents, warnings));
      continue;
    }

    // Range total ("$80,000–$110,000"): amount unknown, never guessed.
    if (RANGE_RE.test(totalText) || RANGE_RE.test(sourceText)) {
      const range = (totalText.match(RANGE_RE) || sourceText.match(RANGE_RE) || [''])[0];
      milestones.push({
        label,
        dueKind: 'event',
        dueDate: null,
        dueLabel: range ? `As published (${range})` : 'As published (range)',
        amountCents: null,
        kind: 'dollars',
        basisNote: sourceText || range,
        paid: false,
      });
      warnings.push(
        `Deposit for "${label}" is published as a range (${range || 'amount varies'}) — amount not fixed. Confirm the exact deposit with the builder; it is not counted in cash totals.`,
      );
      continue;
    }

    // "Greater of $X or Y%" — not computable without the governing figure.
    if (/greater of/i.test(sourceText)) {
      milestones.push({
        label,
        dueKind: 'event',
        dueDate: null,
        dueLabel: 'As published — "greater of" terms',
        amountCents: null,
        kind: 'dollars',
        basisNote: sourceText,
        paid: false,
      });
      warnings.push(
        `Deposit for "${label}" uses "greater of" terms — the governing amount cannot be determined from the published text. Confirm with the builder; it is not counted in cash totals.`,
      );
      continue;
    }

    // "N x $X (signing to N days)" with NO per-instalment days: ONE
    // milestone for the whole plan. Exact per-instalment days are never
    // invented.
    const mult = sourceText.match(MULTIPLIER_RE) || totalText.match(MULTIPLIER_RE);
    if (mult && !sourceText.includes(';')) {
      const count = Number(mult[1]);
      const perAmount = Number(mult[2].replace(/,/g, '')) * (mult[3] ? 1000 : 1);
      const span = sourceText.match(DAY_SPAN_RE);
      const spanDays = span ? Number(span[1]) : null;
      const total = planTotalCents ?? dollarsToCents(count * perAmount);
      milestones.push({
        label,
        dueKind: spanDays !== null ? 'days' : 'event',
        ...(spanDays !== null ? { dueDays: spanDays } : {}),
        dueDate: spanDays !== null && start ? addCalendarDays(start, spanDays) : null,
        dueLabel:
          spanDays !== null
            ? `Signing to ${spanDays} days (exact days per instalment not published)`
            : 'Signing (exact days per instalment not published)',
        amountCents: total,
        kind: 'dollars',
        basisNote: sourceText,
        paid: false,
      });
      continue;
    }

    // Segment path: ";"-separated instalments ("% / $ at N days",
    // "balance to X% at N days").
    const segments = sourceText
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    const drafts: SegmentDraft[] = [];
    let anyAmount = false;
    for (const segment of segments) {
      const parsed = parseSegment(segment, !anyAmount);
      if (parsed.length > 0) anyAmount = true;
      drafts.push(...parsed);
    }
    if (drafts.length > 0) {
      milestones.push(...buildMilestonesFromDrafts(label, drafts, priceCents, start, planTotalCents, warnings));
      continue;
    }

    // Stated total, no instalment breakdown (Rolling Woods shape:
    // "$80,000 deposit program spread over 180 days"). The total IS
    // published, so it is represented as ONE undated milestone for the
    // full amount — never dropped to null, and never split into invented
    // instalments. No per-instalment date is claimed.
    if (planTotalCents !== null) {
      milestones.push({
        label,
        dueKind: 'event',
        dueDate: null,
        dueLabel: sourceText ? `As published — ${sourceText}` : 'As published (total only)',
        amountCents: planTotalCents,
        kind: 'dollars',
        basisNote: sourceText || 'Deposit total as published',
        paid: false,
      });
      warnings.push(
        `Deposit for "${label}" is published as a total only (${formatCentsShort(planTotalCents)}) — no instalment breakdown was published, so no per-instalment dates are shown. Confirm the schedule with the builder.`,
      );
      continue;
    }

    // Nothing computable: carry the wording, amount unknown.
    milestones.push({
      label,
      dueKind: 'event',
      dueDate: null,
      dueLabel: sourceText || 'As published',
      amountCents: null,
      kind: 'dollars',
      basisNote: sourceText || 'Deposit terms as published',
      paid: false,
    });
    warnings.push(
      `Deposit terms for "${label}" are not in a computable form — see the published wording. Confirm with the builder; nothing is counted in cash totals.`,
    );
  }

  // Per-plan totals, each computed from that plan alone (a single-plan
  // build, so no cross-plan summing can leak in). Skipped inside the
  // recursive single-plan calls themselves (_forPerPlanTotal).
  // Supplements never appear here — they are not plans.
  const perPlanTotals = _forPerPlanTotal
    ? []
    : schedules.map((p) => {
        const one = buildDepositMilestones([p], priceCents, start, undefined, true);
        return { label: p.label || 'Deposit', totalCents: one.totalCents };
      });

  // Multiple plans = alternatives for ONE purchase. Never sum them.
  if (schedules.length > 1) {
    const selected = selectedPlanLabel
      ? schedules.find((p) => (p.label || 'Deposit') === selectedPlanLabel)
      : undefined;
    if (selected) {
      const one = buildDepositMilestones([selected], priceCents, start);
      return {
        milestones: one.milestones,
        // The selected plan's own warnings only — the main loop's warnings
        // cover every alternative and would leak other plans' notes in.
        warnings: one.warnings,
        totalCents: one.totalCents,
        totalKnown: one.totalKnown,
        alternativePlans: true,
        perPlanTotals,
        selectedPlanLabel: selected.label || 'Deposit',
        supplements,
      };
    }
    warnings.push(
      'This project publishes a different deposit schedule for each collection / home type. ' +
        'Pick yours to apply its schedule — the per-collection totals below are alternatives, ' +
        'not parts of one purchase, so no combined total is shown.',
    );
    return {
      milestones: [],
      warnings,
      totalCents: null,
      totalKnown: false,
      alternativePlans: true,
      perPlanTotals,
      selectedPlanLabel: null,
      supplements,
    };
  }

  // Zero milestones (no plans at all) is "unknown", never a $0 total:
  // [].every() is true, so the length guard matters.
  const totalKnown =
    milestones.length > 0 && milestones.every((m) => m.amountCents !== null);
  const totalCents = totalKnown
    ? milestones.reduce((s, m) => s + (m.amountCents ?? 0), 0)
    : null;
  return { milestones, warnings, totalCents, totalKnown, alternativePlans: false, perPlanTotals, selectedPlanLabel: null, supplements };
}

// ---------------------------------------------------------------------------
// Purchase calculation
// ---------------------------------------------------------------------------

export interface PaidDeposit {
  amountCents: number;
  /** YYYY-MM-DD the deposit was paid, when known. */
  date: string | null;
  /**
   * True when fundsCents was measured AFTER this deposit was paid (the
   * money is already out of the stated balance — do NOT subtract again).
   * False when fundsCents was measured BEFORE it was paid.
   */
  deductedFromFunds: boolean;
  label?: string;
}

export interface MonthlyCostsInput {
  taxCents?: number | null;
  condoFeesCents?: number | null;
  utilitiesCents?: number | null;
  insuranceCents?: number | null;
  otherCents?: number | null;
}

export interface ClosingAdjustmentsInput {
  legalCents?: number | null;
  devChargesCents?: number | null;
  /**
   * True when the builder states the development charges are UNCAPPED:
   * the amount is unknown AND unbounded, so it must be named as an
   * excluded cost — never treated as $0-as-known. Only meaningful when
   * devChargesCents is null.
   */
  devChargesUncapped?: boolean;
  otherCents?: number | null;
  creditsCents?: number | null;
  /**
   * City of Toronto municipal land transfer tax, integer cents, when the
   * home is in Toronto. Use torontoLandTransferTaxCents (lib/finance.ts)
   * to compute it. Null = not supplied (and, for a Toronto purchase,
   * named in missing[] as an exclusion — never invented).
   */
  municipalLttCents?: number | null;
}

export interface Incentive {
  label: string;
  amountCents: number | null;
  status: 'confirmed' | 'expired' | 'conditional' | 'unknown';
}

export interface PurchaseInput {
  priceCents: number | null;
  priceBasis: PriceBasis;
  intent: BuyerIntent;
  /**
   * Municipality of the home (e.g. 'Toronto', 'Brampton'). Only used to
   * name the Toronto municipal land transfer tax as a missing cost when
   * it applies and was not supplied — never to invent a figure.
   */
  municipality?: string | null;
  /** Buyer-entered comfortable monthly budget, integer cents, or null
   *  when not entered. closingShield compares scenario monthly figures
   *  against it; with no budget entered no scenario is 'within-budget'. */
  comfortableMonthlyCents?: number | null;
  depositMilestones: EngineMilestone[];
  /**
   * Lot supplements parsed from the deposit text (e.g. "Additional
   * $25,000 on lots 2–21, payable at 365 days"). Extra charges on top of
   * the base schedule, for specific lots only — included in the headline
   * cash totals, never in a deposit total.
   */
  supplements?: DepositSupplement[];
  fundsCents: number | null;
  /** YYYY-MM-DD the funds balance was measured. */
  fundsDate: string | null;
  paidDeposits: PaidDeposit[];
  plannedDownCents?: number | null;
  plannedDownPct?: number | null;
  monthlyContributionCents?: number | null;
  reserveCents?: number | null;
  ratePct: number | null;
  amortYears: number | null;
  monthlyCosts: MonthlyCostsInput;
  closingAdjustments: ClosingAdjustmentsInput;
  firstTimeBuyer: boolean;
  occupancyDate?: string | null;
  finalClosingDate?: string | null;
  closingDateStatus?: 'confirmed' | 'estimated' | 'unknown';
  occupancyDateStatus?: 'confirmed' | 'estimated' | 'unknown';
  /** Signing / schedule start date (YYYY-MM-DD) for day-offset milestones. */
  startDate?: string | null;
  incentives?: Incentive[];
  /**
   * When the project publishes one deposit schedule per collection, the
   * milestones above are the SELECTED plan's only (or empty when none is
   * picked). These two fields carry the alternatives for display; they
   * are copied verbatim into the result.
   */
  depositAlternativePlans?: boolean;
  depositPerPlanTotals?: { label: string; totalCents: number | null }[];
}

export type LedgerKind = 'contribution' | 'deposit' | 'expense' | 'reserve';

export interface LedgerRow {
  dateLabel: string;
  /** YYYY-MM-DD when known; null for undated rows. */
  date: string | null;
  kind: LedgerKind;
  label: string;
  amountCents: number | null;
  runningFundsCents: number | null;
  /** Amount by which this row drove funds below $0 (timing shortfall). */
  shortfallCents: number | null;
  note?: string;
}

export interface MonthlyOwnership {
  mortgageCents: number | null;
  taxCents: number | null;
  condoFeesCents: number | null;
  utilitiesCents: number | null;
  insuranceCents: number | null;
  otherCents: number | null;
  /** Null when any component is unknown — never a partial sum passed off as complete. */
  totalCents: number | null;
  partial: boolean;
}

export interface ClosingCostsBreakdown extends ClosingCosts {
  devChargesCents: number | null;
  otherAdjustmentsCents: number | null;
  creditsCents: number;
  /** City of Toronto municipal land transfer tax when supplied, else null
   *  (named in missing[] for Toronto purchases, never invented). */
  municipalLttCents: number | null;
  /** LTT - FTB rebate + legal + dev charges + other adjustments +
   *  municipal LTT (when supplied). */
  estimatedClosingCents: number;
}

export interface TimingShortfall {
  milestoneLabel: string;
  dueLabel: string;
  dueDate: string | null;
  shortfallCents: number;
}

export type CompletenessStatus = 'complete' | 'partial' | 'incomplete';

export interface PurchaseResult {
  engineVersion: string;
  rulesVersion: string;
  calculatedAt: string;
  inputs: {
    priceCents: number | null;
    priceBasis: PriceBasis;
    intent: BuyerIntent;
    municipality: string | null;
    comfortableMonthlyCents: number | null;
    plannedDownCents: number | null;
    plannedDownPct: number | null;
    ratePct: number | null;
    amortYears: number | null;
    fundsCents: number | null;
    fundsDate: string | null;
    firstTimeBuyer: boolean;
    occupancyDate: string | null;
    finalClosingDate: string | null;
    reserveCents: number | null;
    monthlyContributionCents: number | null;
  };
  assumptions: string[];
  warnings: string[];
  completeness: { missing: string[]; status: CompletenessStatus };
  priceCents: number | null;
  priceBasis: PriceBasis;
  hst: HstResult;
  /**
   * HST payable ON TOP of the price, included in every headline cash
   * total below. $0 when the price already includes HST ('inclusive')
   * or is net of the rebate ('net'). The rebate is an estimate and is
   * never subtracted from the cash required.
   */
  hstPayableCents: number;
  plannedDownCents: number | null;
  plannedDownPct: number | null;
  downPct: number | null;
  creditedDepositsCents: number;
  depositTotalCents: number | null;
  /** True when the project publishes one deposit schedule per collection
   *  (alternatives, never summed). per-plan totals live here instead of
   *  in depositTotalCents when no single plan is applied. */
  depositAlternativePlans: boolean;
  depositPerPlanTotals: { label: string; totalCents: number | null }[];
  /** Lot supplements carried into this result (with due dates resolved
   *  from the schedule start date when stated). */
  supplements: DepositSupplement[];
  /** Sum of known supplement totals; $0 when none. Included in the
   *  headline cash totals. */
  supplementCents: number;
  milestones: EngineMilestone[];
  nextMilestone: EngineMilestone | null;
  baseMortgageCents: number | null;
  /** Base mortgage + CMHC premium (v1.4.0): the financed mortgage the
   * monthly payment is computed on. Equals baseMortgageCents when no
   * premium applies. */
  financedMortgageCents: number | null;
  cmhcCents: number | null;
  closingCosts: ClosingCostsBreakdown;
  totalPurchaseCashCents: number | null;
  additionalDownCents: number | null;
  additionalClosingCashCents: number | null;
  /**
   * Cash due ON the actual closing day: the balance of the down payment
   * still unpaid at closing (planned down − credited deposits − all
   * scheduled deposits, floored at $0 — never negative, never an implied
   * refund) + estimated closing costs − credits − confirmed incentives.
   * Null when the planned down payment is unknown or any scheduled
   * deposit amount is unknown. Unlike additionalClosingCashCents (cash
   * still to pay FROM TODAY, which includes future deposits), this is
   * the closing-day figure only.
   */
  closingDayCashCents: number | null;
  /**
   * The down-payment component OF closingDayCashCents (remediation
   * 2026-11-13, F2): planned down − credited deposits − scheduled
   * unpaid deposits, floored at $0. additionalDownCents is the
   * remaining TOTAL down payment still to pay from today (it includes
   * the future scheduled deposits); this field is only the balance
   * that lands on closing day. Surfaces must label the two distinctly —
   * showing additionalDownCents beside a "future deposits" row read as
   * a double count.
   */
  closingDayDownBalanceCents: number | null;
  /** City of Toronto municipal land transfer tax included in the closing
   *  costs above, or null when not supplied. */
  municipalLttCents: number | null;
  /**
   * True when a MATERIAL cost is unknown, so every exact total in this
   * result is an incomplete estimate: the UI must show "Incomplete
   * estimate" beside the figure and name the excluded costs (see
   * incompleteCostReasons). A missing date or a missing monthly cost
   * does NOT set this — only cost unknowns do.
   */
  incompleteTotal: boolean;
  /** The material cost unknowns behind incompleteTotal, in the same
   *  wording as completeness.missing. Empty when incompleteTotal is false. */
  incompleteCostReasons: string[];
  monthlyOwnership: MonthlyOwnership;
  monthlyMortgageCents: number | null;
  ledger: LedgerRow[];
  shortfalls: TimingShortfall[];
  postClosingFundsCents: number | null;
  countedIncentivesCents: number;
  excludedIncentives: { label: string; amountCents: number | null; status: string; reason: string }[];
}

const DEFAULT_LEGAL_CENTS = 200_000; // $2,000 — repo standard estimate, see lib/finance.ts

function isValidCents(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function calculatePurchase(input: PurchaseInput): PurchaseResult {
  const warnings: string[] = [];
  const assumptions: string[] = [];
  const missing: string[] = [];
  const calculatedAt = new Date().toISOString();

  const priceCents = isValidCents(input.priceCents) ? Math.floor(input.priceCents) : null;
  if (priceCents === null) missing.push('price');
  if (input.priceBasis === 'unknown') {
    missing.push('price basis (HST basis not stated — confirm with the builder)');
  }

  // --- Planned down payment: explicit cents wins, else percent of price. ---
  let plannedDownCents: number | null = null;
  let plannedDownPct: number | null = null;
  if (isValidCents(input.plannedDownCents)) {
    plannedDownCents = Math.floor(input.plannedDownCents);
    plannedDownPct = priceCents !== null ? (plannedDownCents / priceCents) * 100 : null;
  } else if (
    typeof input.plannedDownPct === 'number' &&
    Number.isFinite(input.plannedDownPct) &&
    input.plannedDownPct > 0 &&
    priceCents !== null
  ) {
    plannedDownPct = input.plannedDownPct;
    plannedDownCents = Math.round((priceCents * plannedDownPct) / 100);
  }
  if (plannedDownCents === null) missing.push('planned down payment');
  const downPct = plannedDownPct;

  // --- Funds / balance date. ---
  const fundsCents = isValidCents(input.fundsCents) ? Math.floor(input.fundsCents) : null;
  if (fundsCents === null) missing.push('funds balance');
  if (!input.fundsDate) missing.push('funds balance date');

  if (input.ratePct === null || input.ratePct === undefined || !Number.isFinite(input.ratePct)) {
    missing.push('mortgage rate');
  }
  if (input.amortYears === null || input.amortYears === undefined || !Number.isFinite(input.amortYears)) {
    missing.push('amortization period');
  }
  if (!input.finalClosingDate) missing.push('final closing date');
  if (!input.occupancyDate) missing.push('occupancy date');
  if (input.closingDateStatus === 'unknown' || (input.finalClosingDate && input.closingDateStatus === 'estimated')) {
    warnings.push('Final closing date is not confirmed — dates in this plan are planning dates, not contractual commitments.');
  }

  // --- HST (never double-applied; never counted as cash in hand). ---
  const hst: HstResult =
    priceCents !== null
      ? hstRebate(priceCents, input.priceBasis, input.intent)
      : {
          hstCents: 0,
          rebateCents: 0,
          basis: input.priceBasis,
          basisKnown: input.priceBasis !== 'unknown',
          explanation: 'No valid price — no HST rebate can be estimated.',
        };
  // HST payable on top of the price is part of the cash the purchase
  // needs, so it is INCLUDED in every headline cash total below
  // (v1.3.0). When the price already includes HST ('inclusive') or is
  // net of the rebate ('net'), nothing extra is payable. The rebate is
  // an estimate and is never subtracted as cash.
  const hstPayableCents =
    priceCents !== null && (input.priceBasis === 'exclusive' || input.priceBasis === 'unknown')
      ? hst.hstCents
      : 0;
  if (input.priceBasis === 'net') {
    assumptions.push('Price is net of the HST rebate — $0 additional rebate; the rebate is not applied twice.');
  }
  if (hstPayableCents > 0) {
    assumptions.push(
      `HST of ${formatCentsShort(hstPayableCents)} is payable on top of this price and is included in the cash totals below. Confirm the HST treatment with the builder.`,
    );
  }
  assumptions.push('Any HST rebate is an estimate, not cash in hand, and is never subtracted from the cash required.');

  // --- Milestones: resolve due dates, mark paid by cumulative coverage. ---
  const startDate = input.startDate ?? null;
  const milestones: EngineMilestone[] = input.depositMilestones.map((m) => {
    const dueDate =
      m.dueDate ??
      (m.dueDays !== undefined && m.dueDays !== null && startDate
        ? addCalendarDays(startDate, m.dueDays)
        : null);
    return { ...m, dueDate };
  });
  for (const m of milestones) {
    if (m.amountCents === null) missing.push(`deposit amount (${m.label} — ${m.dueLabel})`);
    if (m.amountCents !== null && m.dueDate === null) {
      missing.push(`deposit due date (${m.label} — ${m.dueLabel})`);
    }
  }
  const depositTotalCents =
    milestones.length > 0 && milestones.every((m) => m.amountCents !== null)
      ? milestones.reduce((s, m) => s + (m.amountCents ?? 0), 0)
      : null;
  // Alternative deposit schedules with no plan picked: the buyer still
  // has to choose a collection before any deposit can be counted.
  if (input.depositAlternativePlans && milestones.length === 0) {
    missing.push('deposit schedule — pick your collection to apply one');
  }

  // --- Lot supplements: extra charges on top of the base schedule
  //     (e.g. "Additional $25,000 on lots 2–21, payable at 365 days").
  //     They are part of the cash the purchase needs and are included in
  //     the headline totals; dated ones also leave the funds ledger on
  //     their due date, like deposits. An unknown amount is a missing
  //     cost, never silently $0.
  const supplements: DepositSupplement[] = (input.supplements ?? []).map((s) => ({
    ...s,
    dueDate:
      s.dueDate ??
      (s.dueDays !== undefined && s.dueDays !== null && startDate
        ? addCalendarDays(startDate, s.dueDays)
        : null),
  }));
  const supplementCents = supplements.reduce(
    (sum, s) =>
      sum +
      (typeof s.totalCents === 'number' && Number.isFinite(s.totalCents) && s.totalCents > 0
        ? Math.floor(s.totalCents)
        : 0),
    0,
  );
  if (supplements.some((s) => s.totalCents === null || s.totalCents === undefined)) {
    missing.push('lot supplement amount');
  }
  if (supplementCents > 0) {
    assumptions.push(
      `Includes lot supplement(s) totalling ${formatCentsShort(supplementCents)} on top of the deposit schedule (${supplements.map((s) => s.label).join('; ')}).`,
    );
  }

  const creditedDepositsCents = input.paidDeposits.reduce(
    (s, p) => s + (isValidCents(p.amountCents) ? Math.floor(p.amountCents) : 0),
    0,
  );
  let runningPaid = 0;
  for (const m of milestones) {
    if (m.amountCents === null) {
      m.paid = false;
      continue;
    }
    runningPaid += m.amountCents;
    m.paid = runningPaid <= creditedDepositsCents;
  }
  const nextMilestone = milestones.find((m) => !m.paid) ?? null;
  if (plannedDownCents !== null && creditedDepositsCents > plannedDownCents) {
    warnings.push(
      `Credited deposits (${formatCentsShort(creditedDepositsCents)}) exceed the planned down payment (${formatCentsShort(plannedDownCents)}). The excess is not counted toward closing costs — confirm with the builder whether it is refundable or applied elsewhere.`,
    );
  }

  // --- Base mortgage (price − planned down, BEFORE financed charges). ---
  const baseMortgageCents =
    priceCents !== null && plannedDownCents !== null
      ? Math.max(0, priceCents - plannedDownCents)
      : null;
  const cmhcCents =
    priceCents !== null && downPct !== null ? cmhcPremiumCents(priceCents, downPct) : null;
  // v1.4.0 (Nov 27, 2026): the CMHC premium is FINANCED — added to the
  // mortgage, not paid in cash at closing — so the monthly mortgage
  // payment is computed on the financed mortgage (base + premium), per
  // the verified bands. The base mortgage stays visible separately.
  const financedMortgageCents =
    baseMortgageCents !== null && cmhcCents !== null
      ? baseMortgageCents + cmhcCents
      : null;
  if (cmhcCents !== null && cmhcCents > 0) {
    assumptions.push(
      `CMHC premium ${formatCentsCAD(cmhcCents)} is added to the mortgage (financed mortgage ${financedMortgageCents !== null ? formatCentsCAD(financedMortgageCents) : 'unknown'}) and included in the monthly mortgage payment above — it is not paid in cash at closing. Premium tiers verified against Ratehub.ca, checked November 27, 2026.`,
    );
  }

  // --- Closing costs. ---
  const legalCents =
    input.closingAdjustments.legalCents !== null &&
    input.closingAdjustments.legalCents !== undefined &&
    Number.isFinite(input.closingAdjustments.legalCents)
      ? Math.floor(input.closingAdjustments.legalCents)
      : null;
  if (legalCents === null) {
    assumptions.push('Legal and disbursements not provided — using the standard $2,000 estimate. Confirm with your lawyer.');
  }
  const devChargesCents =
    input.closingAdjustments.devChargesCents !== null &&
    input.closingAdjustments.devChargesCents !== undefined &&
    Number.isFinite(input.closingAdjustments.devChargesCents)
      ? Math.floor(input.closingAdjustments.devChargesCents)
      : null;
  if (devChargesCents === null) {
    // Phase B (§7 / F03): an unknown material cost is NEVER silently $0
    // in a total that presents as complete. It is counted as $0 in the
    // arithmetic (there is no other computable value) AND recorded in
    // missing[] so the total is flagged an incomplete estimate. A known
    // $0 (e.g. a $0 cap) stays distinct — it is not missing.
    if (input.closingAdjustments.devChargesUncapped) {
      missing.push('development charges (uncapped — amount not published)');
      warnings.push('Development charges are UNCAPPED for this project and the amount is not published — counted as $0 in closing totals. Confirm the amount with the builder; the total is an incomplete estimate.');
    } else {
      missing.push('development charges');
      warnings.push('Development charges not provided — counted as $0 in closing totals. Confirm the capped amount with the builder.');
    }
  }
  const otherAdjCents =
    input.closingAdjustments.otherCents !== null &&
    input.closingAdjustments.otherCents !== undefined &&
    Number.isFinite(input.closingAdjustments.otherCents)
      ? Math.floor(input.closingAdjustments.otherCents)
      : null;
  if (otherAdjCents === null) {
    missing.push('other closing adjustments');
    warnings.push('Other closing adjustments not provided — counted as $0 in closing totals. Confirm whether any apply.');
  }
  const creditsCents =
    input.closingAdjustments.creditsCents !== null &&
    input.closingAdjustments.creditsCents !== undefined &&
    Number.isFinite(input.closingAdjustments.creditsCents)
      ? Math.floor(input.closingAdjustments.creditsCents)
      : 0;
  // City of Toronto municipal land transfer tax — charged in addition to
  // the provincial tax. Supplied only: for a Toronto purchase with no
  // figure supplied, the exclusion is named in missing[], never invented.
  const municipalLttCents =
    input.closingAdjustments.municipalLttCents !== null &&
    input.closingAdjustments.municipalLttCents !== undefined &&
    Number.isFinite(input.closingAdjustments.municipalLttCents)
      ? Math.floor(input.closingAdjustments.municipalLttCents)
      : null;
  const isToronto =
    typeof input.municipality === 'string' && input.municipality.trim().toLowerCase() === 'toronto';
  if (municipalLttCents === null && isToronto) {
    missing.push('Toronto municipal land transfer tax');
    warnings.push('This home is in Toronto: municipal land transfer tax applies on top of the provincial tax and is not included in the total — add the figure (same marginal rates as provincial LTT) before relying on this number.');
  }

  const baseClosing: ClosingCosts =
    priceCents !== null
      ? closingCostsCents(priceCents, input.firstTimeBuyer, legalCents ?? DEFAULT_LEGAL_CENTS)
      : {
          landTransferTaxCents: 0,
          lttRebateCents: 0,
          legalAndDisbursementsCents: legalCents ?? DEFAULT_LEGAL_CENTS,
          estimatedClosingCents: 0,
        };
  const estimatedClosingCents =
    baseClosing.estimatedClosingCents + (devChargesCents ?? 0) + (otherAdjCents ?? 0) + (municipalLttCents ?? 0);
  const closingCosts: ClosingCostsBreakdown = {
    ...baseClosing,
    devChargesCents,
    otherAdjustmentsCents: otherAdjCents,
    creditsCents,
    municipalLttCents,
    estimatedClosingCents,
  };

  // --- Incentives: only 'confirmed' counts as cash. Expired / conditional /
  //     unknown never count. ---
  let countedIncentivesCents = 0;
  const excludedIncentives: PurchaseResult['excludedIncentives'] = [];
  for (const inc of input.incentives ?? []) {
    if (inc.status === 'confirmed' && isValidCents(inc.amountCents)) {
      countedIncentivesCents += Math.floor(inc.amountCents);
    } else {
      const reason =
        inc.status === 'expired'
          ? 'Incentive has expired — never counted as cash.'
          : inc.status === 'conditional'
            ? 'Incentive is conditional — never counted as cash until confirmed.'
            : 'Incentive status is unknown — never counted as cash until confirmed.';
      excludedIncentives.push({
        label: inc.label,
        amountCents: inc.amountCents,
        status: inc.status,
        reason,
      });
      warnings.push(`"${inc.label}" (${formatCentsShort(inc.amountCents ?? 0)}): ${reason}`);
    }
  }

  // --- Primary cash figures. ---
  // totalPurchaseCash = planned down + closing costs + adjustments +
  // HST payable on top of the price + lot supplements, EXCLUDING
  // reserves and carrying costs. Deposits are part of the planned
  // down — never added on top of it.
  const totalPurchaseCashCents =
    plannedDownCents !== null
      ? plannedDownCents +
        estimatedClosingCents -
        creditsCents -
        countedIncentivesCents +
        hstPayableCents +
        supplementCents
      : null;
  const additionalDownCents =
    plannedDownCents !== null ? Math.max(0, plannedDownCents - creditedDepositsCents) : null;
  const additionalClosingCashCents =
    additionalDownCents !== null
      ? additionalDownCents +
        estimatedClosingCents -
        creditsCents -
        countedIncentivesCents +
        hstPayableCents +
        supplementCents
      : null;
  // Cash due ON the actual closing day (Phase B, F04 time buckets): the
  // balance of the down payment still unpaid at closing + closing costs +
  // HST payable on top of the price − credits − confirmed incentives.
  // Future scheduled deposits and lot supplements are NOT in this figure
  // — they are paid during construction, before closing day. Undated
  // unpaid deposits are assumed paid before closing (the same assumption
  // the funds-after-closing figure already states as a warning). Floored
  // at $0: deposits can never make closing-day cash negative or imply a
  // refund.
  const unpaidDepositTotalCents = milestones
    .filter((m) => !m.paid)
    .reduce((s, m) => s + (m.amountCents ?? 0), 0);
  const anyUnpaidAmountUnknown = milestones.some((m) => !m.paid && m.amountCents === null);
  const closingDayDownBalanceCents =
    plannedDownCents !== null && !anyUnpaidAmountUnknown
      ? Math.max(0, plannedDownCents - creditedDepositsCents - unpaidDepositTotalCents)
      : null;
  const closingDayCashCents =
    closingDayDownBalanceCents !== null
      ? closingDayDownBalanceCents +
        estimatedClosingCents -
        creditsCents -
        countedIncentivesCents +
        hstPayableCents
      : null;

  // --- Monthly ownership: each component shown separately; the total is
  //     null when ANY component is unknown (never a partial sum). ---
  const monthlyCosts = input.monthlyCosts ?? {};
  const costFields: { key: string; label: string; value: number | null | undefined }[] = [
    { key: 'tax', label: 'monthly property tax', value: monthlyCosts.taxCents },
    { key: 'condoFees', label: 'monthly condo fees', value: monthlyCosts.condoFeesCents },
    { key: 'utilities', label: 'monthly utilities', value: monthlyCosts.utilitiesCents },
    { key: 'insurance', label: 'monthly insurance', value: monthlyCosts.insuranceCents },
    { key: 'other', label: 'other monthly costs', value: monthlyCosts.otherCents },
  ];
  for (const f of costFields) {
    if (f.value === null || f.value === undefined) missing.push(f.label);
  }
  const monthlyMortgageCents =
    financedMortgageCents !== null &&
    typeof input.ratePct === 'number' &&
    Number.isFinite(input.ratePct) &&
    typeof input.amortYears === 'number' &&
    Number.isFinite(input.amortYears)
      ? monthlyMortgagePaymentCents(financedMortgageCents, input.ratePct, input.amortYears)
      : null;
  const monthlyValues = {
    mortgageCents: monthlyMortgageCents,
    taxCents: monthlyCosts.taxCents ?? null,
    condoFeesCents: monthlyCosts.condoFeesCents ?? null,
    utilitiesCents: monthlyCosts.utilitiesCents ?? null,
    insuranceCents: monthlyCosts.insuranceCents ?? null,
    otherCents: monthlyCosts.otherCents ?? null,
  };
  const allMonthlyKnown = Object.values(monthlyValues).every((v) => v !== null);
  const monthlyOwnership: MonthlyOwnership = {
    ...monthlyValues,
    totalCents: allMonthlyKnown
      ? (Object.values(monthlyValues) as number[]).reduce((s, v) => s + v, 0)
      : null,
    partial: !allMonthlyKnown,
  };
  if (!allMonthlyKnown) {
    warnings.push('Monthly ownership total is incomplete — one or more monthly costs are unknown and are shown as unknown, not $0.');
  }

  // Paid deposits NOT already deducted from the stated funds balance
  // (deductedFromFunds=false means the funds figure predates that payment,
  // so it still has to come out). Used only by the fallback below; the
  // ledger itself handles dated paid deposits as events.
  const notDeductedPaidCents = input.paidDeposits
    .filter((p) => !p.deductedFromFunds)
    .reduce((s, p) => s + (isValidCents(p.amountCents) ? Math.floor(p.amountCents) : 0), 0);

  // --- Post-closing funds: derived from the LEDGER's final running balance
  //     after the closing row, so scheduled monthly contributions before
  //     closing are counted and paid deposits are never double-subtracted.
  //     (funds − additional closing cash alone would ignore contributions.)
  // --- Dated cash ledger with timing-shortfall detection. ---
  const ledger = buildLedger(input, {
    fundsCents,
    milestones,
    creditedDepositsCents,
    plannedDownCents,
    estimatedClosingCents,
    creditsCents,
    countedIncentivesCents,
    hstPayableCents,
    supplements,
  });
  const closingRow = input.finalClosingDate
    ? ledger.find((row) => row.kind === 'expense' && row.date === input.finalClosingDate)
    : undefined;
  // Unpaid deposits with no resolved due date never entered the dated
  // ledger, so the closing row's running balance still holds that money.
  // Deposits are construction-phase payments: for the funds-after-
  // closing figure they are assumed paid before final closing, and the
  // assumption is stated as a warning — never silently kept in funds.
  const undatedUnpaidCents = milestones
    .filter((m) => !m.paid && m.amountCents !== null && m.dueDate === null)
    .reduce((s, m) => s + (m.amountCents ?? 0), 0);
  if (undatedUnpaidCents > 0) {
    warnings.push(
      `Deposit(s) totalling ${formatCentsShort(undatedUnpaidCents)} have no resolved due date (exact days not published, or no schedule start date) — assumed paid before final closing for the funds-after-closing figure. Confirm the due dates with the builder.`,
    );
  }
  // Undated lot supplements are assumed paid before closing too, for the
  // same reason — the funds-after-closing figure must not keep them.
  const undatedSupplementCents = supplements
    .filter((s) => s.totalCents !== null && s.totalCents !== undefined && !s.dueDate)
    .reduce((s, x) => s + Math.floor(x.totalCents as number), 0);
  if (undatedSupplementCents > 0) {
    warnings.push(
      `Lot supplement(s) totalling ${formatCentsShort(undatedSupplementCents)} have no resolved due date — assumed paid before final closing for the funds-after-closing figure. Confirm the due date with the builder.`,
    );
  }
  const postClosingFundsCents =
    closingRow !== undefined && closingRow.runningFundsCents !== null
      ? closingRow.runningFundsCents - undatedUnpaidCents - undatedSupplementCents
      : fundsCents !== null && additionalClosingCashCents !== null
        ? fundsCents - additionalClosingCashCents - notDeductedPaidCents
        : null;
  if (postClosingFundsCents !== null && postClosingFundsCents < 0) {
    warnings.push(
      `Projected funds after closing are ${formatCentsShort(postClosingFundsCents)} — a shortfall of ${formatCentsShort(-postClosingFundsCents)} against the cash still required.`,
    );
  }
  if (input.reserveCents !== null && input.reserveCents !== undefined && input.reserveCents > 0) {
    assumptions.push(
      `Reserve of ${formatCentsShort(Math.floor(input.reserveCents))} is earmarked and is NEVER counted as spendable funds.`,
    );
  }

  const shortfalls: TimingShortfall[] = ledger
    .filter((row) => row.kind === 'deposit' && row.shortfallCents !== null && row.shortfallCents > 0)
    .map((row) => ({
      milestoneLabel: row.label,
      dueLabel: row.dateLabel,
      dueDate: row.date,
      shortfallCents: row.shortfallCents as number,
    }));
  for (const s of shortfalls) {
    warnings.push(
      `TIMING SHORTFALL: "${s.milestoneLabel}" due ${s.dueLabel} exceeds funds on hand at that date by ${formatCentsShort(s.shortfallCents)}. Totals may still work out later — the early deposit is the gap.`,
    );
  }

  // --- Completeness. ---
  // Phase B (§7 / F03): a total is an INCOMPLETE ESTIMATE when a
  // material COST is unknown — price, price basis, planned down payment,
  // a deposit amount, an unpicked collection, development charges (incl.
  // uncapped), other closing adjustments, or Toronto municipal LTT.
  // Missing dates, funds dates, rates and monthly costs do NOT make the
  // cash totals incomplete (they limit other figures instead).
  const incompleteCostReasons = missing.filter((m) =>
    m === 'price' ||
    m.startsWith('price basis') ||
    m === 'planned down payment' ||
    m.startsWith('deposit amount') ||
    m.startsWith('deposit schedule') ||
    m.startsWith('lot supplement amount') ||
    m === 'development charges' ||
    m.startsWith('development charges (uncapped') ||
    m === 'other closing adjustments' ||
    m === 'Toronto municipal land transfer tax',
  );
  const incompleteTotal = incompleteCostReasons.length > 0;
  if (incompleteTotal) {
    warnings.push(
      `Incomplete estimate — the totals above exclude: ${incompleteCostReasons.join('; ')}. Confirm these with the builder or your lawyer before relying on the figures.`,
    );
  }
  const status: CompletenessStatus =
    priceCents === null || plannedDownCents === null
      ? 'incomplete'
      : missing.length > 0
        ? 'partial'
        : 'complete';

  return {
    engineVersion: ENGINE_VERSION,
    rulesVersion: RULES_VERSION,
    calculatedAt,
    inputs: {
      priceCents,
      priceBasis: input.priceBasis,
      intent: input.intent,
      municipality: input.municipality ?? null,
      comfortableMonthlyCents:
        typeof input.comfortableMonthlyCents === 'number' && Number.isFinite(input.comfortableMonthlyCents)
          ? Math.floor(input.comfortableMonthlyCents)
          : null,
      plannedDownCents,
      plannedDownPct,
      ratePct: input.ratePct ?? null,
      amortYears: input.amortYears ?? null,
      fundsCents,
      fundsDate: input.fundsDate ?? null,
      firstTimeBuyer: input.firstTimeBuyer,
      occupancyDate: input.occupancyDate ?? null,
      finalClosingDate: input.finalClosingDate ?? null,
      reserveCents: input.reserveCents ?? null,
      monthlyContributionCents: input.monthlyContributionCents ?? null,
    },
    assumptions,
    warnings,
    completeness: { missing, status },
    priceCents,
    priceBasis: input.priceBasis,
    hst,
    hstPayableCents,
    plannedDownCents,
    plannedDownPct,
    downPct,
    creditedDepositsCents,
    depositTotalCents,
    depositAlternativePlans: input.depositAlternativePlans ?? false,
    depositPerPlanTotals: input.depositPerPlanTotals ?? [],
    supplements,
    supplementCents,
    milestones,
    nextMilestone,
    baseMortgageCents,
    financedMortgageCents,
    cmhcCents,
    closingCosts,
    totalPurchaseCashCents,
    additionalDownCents,
    additionalClosingCashCents,
    closingDayCashCents,
    closingDayDownBalanceCents,
    municipalLttCents,
    incompleteTotal,
    incompleteCostReasons,
    monthlyOwnership,
    monthlyMortgageCents,
    ledger,
    shortfalls,
    postClosingFundsCents,
    countedIncentivesCents,
    excludedIncentives,
  };
}

interface LedgerContext {
  fundsCents: number | null;
  milestones: EngineMilestone[];
  creditedDepositsCents: number;
  plannedDownCents: number | null;
  estimatedClosingCents: number;
  creditsCents: number;
  countedIncentivesCents: number;
  /** HST payable on top of the price — paid at closing, so it is in the
   *  closing row. */
  hstPayableCents: number;
  supplements: DepositSupplement[];
}

function buildLedger(input: PurchaseInput, ctx: LedgerContext): LedgerRow[] {
  const rows: LedgerRow[] = [];
  const fundsDate = input.fundsDate ?? null;
  const monthlyContribution =
    typeof input.monthlyContributionCents === 'number' &&
    Number.isFinite(input.monthlyContributionCents) &&
    input.monthlyContributionCents > 0
      ? Math.floor(input.monthlyContributionCents)
      : null;
  const closingDate = input.finalClosingDate ?? null;

  // Opening funds row.
  if (ctx.fundsCents !== null) {
    rows.push({
      dateLabel: fundsDate ?? 'Funds balance date not stated',
      date: fundsDate,
      kind: 'contribution',
      label: 'Funds on hand (balance date)',
      amountCents: ctx.fundsCents,
      runningFundsCents: ctx.fundsCents,
      shortfallCents: null,
    });
  }

  // Dated events, sorted by date. On the same date, deposits are assessed
  // BEFORE that day's contribution: same-day money is not assumed available
  // when a deposit cheque clears.
  interface TimedEvent {
    date: string;
    order: number;
    row: LedgerRow;
    deltaCents: number;
  }
  const events: TimedEvent[] = [];
  const unpaidMilestones = ctx.milestones.filter((m) => !m.paid && m.amountCents !== null);
  for (const m of unpaidMilestones) {
    if (m.dueDate) {
      events.push({
        date: m.dueDate,
        order: 0,
        row: {
          dateLabel: m.dueDate,
          date: m.dueDate,
          kind: 'deposit',
          label: `Deposit — ${m.label} (${m.dueLabel})`,
          amountCents: m.amountCents,
          runningFundsCents: null,
          shortfallCents: null,
        },
        deltaCents: -(m.amountCents as number),
      });
    }
  }
  // Lot supplements with a known amount and a resolved due date leave
  // the ledger on that date, like deposits. Undated ones are listed
  // below with the undated deposits.
  for (const s of ctx.supplements) {
    if (s.totalCents === null || s.totalCents === undefined || !s.dueDate) continue;
    events.push({
      date: s.dueDate,
      order: 0,
      row: {
        dateLabel: s.dueDate,
        date: s.dueDate,
        kind: 'deposit',
        label: `Lot supplement — ${s.label}${s.dueLabel ? ` (${s.dueLabel})` : ''}`,
        amountCents: Math.floor(s.totalCents),
        runningFundsCents: null,
        shortfallCents: null,
      },
      deltaCents: -Math.floor(s.totalCents),
    });
  }
  // Undated unpaid deposits: listed, but excluded from the running balance
  // (they cannot be placed on the timeline).
  const undatedRows: LedgerRow[] = [];
  for (const m of ctx.milestones.filter((m) => !m.paid)) {
    if (m.amountCents !== null && !m.dueDate) {
      undatedRows.push({
        dateLabel: m.dueLabel,
        date: null,
        kind: 'deposit',
        label: `Deposit — ${m.label} (${m.dueLabel})`,
        amountCents: m.amountCents,
        runningFundsCents: null,
        shortfallCents: null,
        note: 'Undated — cannot be placed on the timeline; excluded from the running balance. Confirm the due date.',
      });
    }
  }
  for (const s of ctx.supplements) {
    if (s.totalCents !== null && s.totalCents !== undefined && !s.dueDate) {
      undatedRows.push({
        dateLabel: s.dueLabel ?? 'Due date not published',
        date: null,
        kind: 'deposit',
        label: `Lot supplement — ${s.label}`,
        amountCents: Math.floor(s.totalCents),
        runningFundsCents: null,
        shortfallCents: null,
        note: 'Undated — cannot be placed on the timeline; excluded from the running balance. Confirm the due date.',
      });
    }
  }
  // Paid deposits NOT already deducted from funds, dated on/after the funds
  // date: they still have to come out of the stated balance.
  for (const p of input.paidDeposits.filter((p) => !p.deductedFromFunds)) {
    if (p.date && fundsDate && p.date >= fundsDate) {
      events.push({
        date: p.date,
        order: 0,
        row: {
          dateLabel: p.date,
          date: p.date,
          kind: 'deposit',
          label: `Deposit already paid — ${p.label ?? 'deposit'} (not deducted from stated funds)`,
          amountCents: Math.floor(p.amountCents),
          runningFundsCents: null,
          shortfallCents: null,
        },
        deltaCents: -Math.floor(p.amountCents),
      });
    }
  }
  // Monthly contributions on each anniversary of the funds date, up to the
  // final closing date (or the last dated deposit, when no closing date).
  const horizon = closingDate ?? unpaidMilestones.map((m) => m.dueDate as string).sort().pop() ?? null;
  if (monthlyContribution !== null && fundsDate && horizon) {
    for (let i = 1; i <= 120; i++) {
      const contributionDate = addCalendarMonths(fundsDate, i);
      if (!contributionDate || contributionDate > horizon) break;
      events.push({
        date: contributionDate,
        order: 1,
        row: {
          dateLabel: contributionDate,
          date: contributionDate,
          kind: 'contribution',
          label: 'Monthly contribution',
          amountCents: monthlyContribution,
          runningFundsCents: null,
          shortfallCents: null,
        },
        deltaCents: monthlyContribution,
      });
    }
  }
  // Closing row: balance of down still unpaid at closing + closing costs +
  // HST payable on top of the price − credits − confirmed incentives.
  // (Unpaid deposits and lot supplements are NOT in this row: they
  // already left the ledger on their due dates.)
  if (closingDate && ctx.plannedDownCents !== null) {
    const unpaidDepositCents = unpaidMilestones.reduce((s, m) => s + (m.amountCents ?? 0), 0);
    const balanceAtClosingCents = Math.max(
      0,
      ctx.plannedDownCents - ctx.creditedDepositsCents - unpaidDepositCents,
    );
    const closingAmount =
      balanceAtClosingCents + ctx.estimatedClosingCents - ctx.creditsCents - ctx.countedIncentivesCents + ctx.hstPayableCents;
    events.push({
      date: closingDate,
      order: 2,
      row: {
        dateLabel: closingDate,
        date: closingDate,
        kind: 'expense',
        label: 'Closing — balance of down payment + closing costs + HST payable − credits',
        amountCents: closingAmount,
        runningFundsCents: null,
        shortfallCents: null,
      },
      deltaCents: -closingAmount,
    });
  }
  events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order));

  // Walk the timeline from the opening balance.
  let running = ctx.fundsCents;
  for (const event of events) {
    if (running === null) {
      rows.push({ ...event.row, runningFundsCents: null });
      continue;
    }
    // Events before the funds balance date cannot be assessed against it.
    if (fundsDate && event.date < fundsDate) {
      rows.push({
        ...event.row,
        runningFundsCents: running,
        note: 'Dated before the funds balance date — not assessed against the stated balance.',
      });
      continue;
    }
    running += event.deltaCents;
    const row: LedgerRow = { ...event.row, runningFundsCents: running };
    if (event.row.kind === 'deposit' && running < 0) {
      row.shortfallCents = -running;
    }
    rows.push(row);
  }
  rows.push(...undatedRows);

  // Reserve: earmarked, shown, never subtracted from spendable funds.
  if (
    input.reserveCents !== null &&
    input.reserveCents !== undefined &&
    input.reserveCents > 0
  ) {
    rows.push({
      dateLabel: closingDate ?? fundsDate ?? 'Reserve',
      date: closingDate ?? fundsDate,
      kind: 'reserve',
      label: 'Reserve (earmarked — not spendable, not a cost)',
      amountCents: Math.floor(input.reserveCents),
      runningFundsCents: running,
      shortfallCents: null,
      note: 'Reserve is set aside after closing; it does not reduce spendable funds in this ledger.',
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Closing shield — illustrative scenarios only
// ---------------------------------------------------------------------------

export type PlanningStatus = 'information-missing' | 'timing-gap' | 'within-budget' | 'review-needed';

export interface ShieldScenario {
  id: string;
  label: string;
  illustrative: true;
  monthlyOwnershipCents: number | null;
  additionalClosingCashCents: number | null;
  fundingGapCents?: number | null;
  status: PlanningStatus;
  /**
   * Phase B (§11 / F04): what the scenario's monthly figure means
   * against the buyer's own comfortable monthly budget — 'Monthly
   * budget not entered' when none was entered (no 'within-budget' call
   * is ever made then), 'Within your monthly budget' / 'Above your
   * monthly budget' otherwise. Null only when the scenario's monthly
   * figure itself is unknown.
   */
  budgetLabel: string | null;
  note: string;
}

export interface ShieldOptions {
  /** Buyer-entered extra closing allowance, integer cents. */
  extraClosingAllowanceCents?: number | null;
  /**
   * Buyer-entered comfortable monthly budget, integer cents, or null
   * when not entered. 'within-budget' requires a budget to compare
   * against — without one, no scenario is ever 'within-budget'.
   * Callers that already carry the budget on the input (PurchaseInput
   * .comfortableMonthlyCents) should pass it here too; when omitted it
   * falls back to input.comfortableMonthlyCents.
   */
  comfortableMonthlyCents?: number | null;
}

export interface ShieldResult {
  engineVersion: string;
  rulesVersion: string;
  calculatedAt: string;
  scenarios: ShieldScenario[];
  warnings: string[];
}

/** Illustrative 80% funding cap used ONLY inside appraisal scenarios. */
export const APPRAISAL_FUNDING_CAP_PCT = 80;

export function closingShield(
  input: PurchaseInput,
  base: PurchaseResult,
  options?: ShieldOptions,
): ShieldResult {
  const warnings: string[] = [
    'All scenarios below are ILLUSTRATIVE planning observations, not offers, approvals, or affordability assessments.',
  ];
  const scenarios: ShieldScenario[] = [];
  const baseIncomplete = base.completeness.status === 'incomplete';
  const hasTimingGap = base.shortfalls.length > 0;
  const fundsKnown = base.postClosingFundsCents !== null;
  // The monthly-budget criterion (Phase B, F04): the buyer's comfortable
  // monthly budget, from the shield options or the purchase input. Null
  // means "not entered" — never treated as $0 and never as "within
  // budget". A zero/negative budget is not a usable criterion either.
  const rawBudget = options?.comfortableMonthlyCents ?? input.comfortableMonthlyCents ?? null;
  const budgetCents =
    typeof rawBudget === 'number' && Number.isFinite(rawBudget) && rawBudget > 0
      ? Math.floor(rawBudget)
      : null;

  /** The budget verdict for one scenario's monthly figure. */
  const budgetLabelFor = (monthlyCents: number | null): string | null => {
    if (monthlyCents === null) return null;
    if (budgetCents === null) return 'Monthly budget not entered';
    return monthlyCents <= budgetCents ? 'Within your monthly budget' : 'Above your monthly budget';
  };

  const statusFor = (
    scenarioAdditional: number | null,
    fundingGap: number | null,
    scenarioMonthly: number | null,
  ): PlanningStatus => {
    if (baseIncomplete || !fundsKnown || scenarioAdditional === null) return 'information-missing';
    if (hasTimingGap) return 'timing-gap';
    const scenarioPostClosing =
      (base.postClosingFundsCents as number) - (scenarioAdditional - (base.additionalClosingCashCents as number));
    if ((fundingGap ?? 0) > 0 || scenarioPostClosing < 0) return 'review-needed';
    // No monthly budget entered → no 'within-budget' call, ever. A
    // funds-sufficiency check is not a comparison against the buyer's
    // stated monthly budget (F04).
    if (budgetCents === null) return 'information-missing';
    if (scenarioMonthly === null) return 'information-missing';
    return scenarioMonthly <= budgetCents ? 'within-budget' : 'review-needed';
  };

  const monthlyWithMortgage = (mortgageCents: number | null): number | null => {
    const parts = [
      mortgageCents,
      base.monthlyOwnership.taxCents,
      base.monthlyOwnership.condoFeesCents,
      base.monthlyOwnership.utilitiesCents,
      base.monthlyOwnership.insuranceCents,
      base.monthlyOwnership.otherCents,
    ];
    if (parts.some((p) => p === null)) return null;
    return (parts as number[]).reduce((s, v) => s + v, 0);
  };

  // Rate +1pp / +2pp: recompute the monthly mortgage on the financed
  // mortgage (base + CMHC premium, v1.4.0) — the same amount the base
  // monthly payment is computed on.
  for (const bump of [1, 2]) {
    const newRate =
      typeof input.ratePct === 'number' && Number.isFinite(input.ratePct) ? input.ratePct + bump : null;
    const mortgage =
      base.financedMortgageCents !== null &&
      newRate !== null &&
      typeof input.amortYears === 'number' &&
      Number.isFinite(input.amortYears)
        ? monthlyMortgagePaymentCents(base.financedMortgageCents, newRate, input.amortYears)
        : null;
    scenarios.push({
      id: `rate-plus-${bump}pp`,
      label: `Illustrative — rate +${bump}pp (${newRate !== null ? `${newRate}%` : 'rate unknown'})`,
      illustrative: true,
      monthlyOwnershipCents: monthlyWithMortgage(mortgage),
      additionalClosingCashCents: base.additionalClosingCashCents,
      status:
        newRate === null || baseIncomplete
          ? 'information-missing'
          : statusFor(base.additionalClosingCashCents, null, monthlyWithMortgage(mortgage)),
      budgetLabel: budgetLabelFor(monthlyWithMortgage(mortgage)),
      note: 'Monthly mortgage recomputed at the higher rate on the same financed mortgage (base mortgage + CMHC premium). Additional closing cash unchanged.',
    });
  }

  // Appraisal -5% / -10% with the EXPLICITLY ILLUSTRATIVE 80% funding cap.
  for (const dropPct of [5, 10]) {
    const appraisalCents =
      base.priceCents !== null ? Math.round((base.priceCents * (100 - dropPct)) / 100) : null;
    const scenarioFunding =
      base.baseMortgageCents !== null && appraisalCents !== null
        ? Math.min(base.baseMortgageCents, Math.round((appraisalCents * APPRAISAL_FUNDING_CAP_PCT) / 100))
        : null;
    const fundingGap =
      base.baseMortgageCents !== null && scenarioFunding !== null
        ? Math.max(0, base.baseMortgageCents - scenarioFunding)
        : null;
    const scenarioAdditional =
      base.additionalClosingCashCents !== null && fundingGap !== null
        ? base.additionalClosingCashCents + fundingGap
        : null;
    const mortgage =
      scenarioFunding !== null &&
      typeof input.ratePct === 'number' &&
      Number.isFinite(input.ratePct) &&
      typeof input.amortYears === 'number' &&
      Number.isFinite(input.amortYears)
        ? monthlyMortgagePaymentCents(scenarioFunding, input.ratePct, input.amortYears)
        : null;
    scenarios.push({
      id: `appraisal-minus-${dropPct}pct`,
      label: `Illustrative — appraisal −${dropPct}% (funding capped at 80% of appraised value)`,
      illustrative: true,
      monthlyOwnershipCents: monthlyWithMortgage(mortgage),
      additionalClosingCashCents: scenarioAdditional,
      fundingGapCents: fundingGap,
      status:
        appraisalCents === null || baseIncomplete
          ? 'information-missing'
          : statusFor(scenarioAdditional, fundingGap, monthlyWithMortgage(mortgage)),
      budgetLabel: budgetLabelFor(monthlyWithMortgage(mortgage)),
      note: `ILLUSTRATIVE 80% funding cap: scenario funding = min(base mortgage, appraised value × 80%). The gap is cash the buyer would need to cover at closing. This is not a lender commitment.`,
    });
  }

  // Closing delay +3mo / +6mo: timeline shift ONLY.
  for (const delayMonths of [3, 6]) {
    const shifted =
      base.inputs.finalClosingDate !== null
        ? addCalendarMonths(base.inputs.finalClosingDate, delayMonths)
        : null;
    scenarios.push({
      id: `closing-delay-plus-${delayMonths}mo`,
      label: `Illustrative — closing delayed +${delayMonths} months`,
      illustrative: true,
      monthlyOwnershipCents: base.monthlyOwnership.totalCents,
      additionalClosingCashCents: base.additionalClosingCashCents,
      status: baseIncomplete || shifted === null ? 'information-missing' : statusFor(base.additionalClosingCashCents, null, base.monthlyOwnership.totalCents),
      budgetLabel: budgetLabelFor(base.monthlyOwnership.totalCents),
      note: `Timeline shift only — closing moves to ${shifted ?? 'unknown date'}. No contractual extension is implied; deposit due dates are unchanged unless the builder agrees in writing. Carrying costs during the delay are not estimated here.`,
    });
  }

  // Extra closing allowance (buyer-entered).
  const allowance =
    options?.extraClosingAllowanceCents !== null &&
    options?.extraClosingAllowanceCents !== undefined &&
    Number.isFinite(options.extraClosingAllowanceCents) &&
    (options.extraClosingAllowanceCents as number) > 0
      ? Math.floor(options.extraClosingAllowanceCents as number)
      : null;
  scenarios.push({
    id: 'extra-closing-allowance',
    label: 'Illustrative — extra closing allowance',
    illustrative: true,
    monthlyOwnershipCents: base.monthlyOwnership.totalCents,
    additionalClosingCashCents:
      allowance !== null && base.additionalClosingCashCents !== null
        ? base.additionalClosingCashCents + allowance
        : null,
    status:
      allowance === null || baseIncomplete
        ? 'information-missing'
        : statusFor(
            base.additionalClosingCashCents !== null ? base.additionalClosingCashCents + allowance : null,
            null,
            base.monthlyOwnership.totalCents,
          ),
    budgetLabel: budgetLabelFor(base.monthlyOwnership.totalCents),
    note:
      allowance !== null
        ? `Buyer-entered extra allowance of ${formatCentsShort(allowance)} added to the additional closing cash.`
        : 'No extra closing allowance was entered — enter one to see its effect.',
  });

  return {
    engineVersion: ENGINE_VERSION,
    rulesVersion: RULES_VERSION,
    calculatedAt: new Date().toISOString(),
    scenarios,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Snapshot hash — stable hash of the canonical result JSON
// ---------------------------------------------------------------------------

function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`)
    .join(',')}}`;
}

/** cyrb53 — small deterministic 53-bit hash, rendered as 16 hex chars. */
function cyrb53(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

/**
 * Stable hash of a purchase result for saved-plan staleness detection.
 * `calculatedAt` is excluded: the same inputs hash the same no matter when
 * the calculation ran. Any change to inputs, assumptions, warnings or
 * figures changes the hash.
 */
export function snapshotHash(result: PurchaseResult): string {
  const { calculatedAt: _omitted, ...rest } = result as PurchaseResult & { calculatedAt: string };
  void _omitted;
  return `fe-${cyrb53(canonical(rest))}`;
}
