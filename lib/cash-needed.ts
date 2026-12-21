// lib/cash-needed.ts — the pre-construction cash-needed calculation.
//
// Phase B (§6 F01): the cash-needed tool's ONE calculation. It wraps the
// shared engine (lib/finance-engine.ts) — it never re-derives LTT, HST,
// mortgage or closing math. Deposits are part of the down payment and are
// credited against it exactly once — never added on top of it.
//
// The ten outputs (shown separately in the tool, never collapsed into one
// number):
//   plannedDownCents — total down payment the buyer plans
//   paidDepositsCents — deposits already paid / credited
//   futureDepositsCents — deposits still to pay during construction
//   remainingDownAtClosingCents — down-payment balance still unpaid on
//     closing day (planned down − paid − future, floored at $0)
//   closingCostsCents — estimated closing costs (LTT net of FTB rebate +
//     legal + development charges + interim occupancy + Toronto municipal
//     LTT when supplied). HST payable on top of the price is NOT in this
//     figure — it is added by the engine into the headline totals below.
//   totalPurchaseCashCents — planned down + closing costs + HST payable
//     on top of the price + lot supplements − credits (EXCLUDES the
//     reserve)
//   remainingPurchaseCashCents — cash still to pay from today
//     (remaining down + future deposits + closing costs + HST payable +
//     lot supplements)
//   closingDayCashCents — cash due on the actual closing day
//     (remaining down at closing + closing costs + HST payable)
//   reserveCents — the buyer's earmarked buffer (never spendable)
//   cashToPlanForCents — total purchase cash + reserve
//
// Reserve definition (identical wording in the tool, the wizard results,
// the saved plan and the plan report): the reserve is money set aside
// and NOT spent at closing. It is INCLUDED in "cash to plan for" and
// EXCLUDED from "total planned purchase cash", and it is never counted
// as spendable funds.
//
// Contradictory inputs (deposits greater than the planned down payment)
// are reported as a conflict — closing-day cash is floored at $0, never
// negative, and the excess is never presented as a refund.

import { calculatePurchase, type PurchaseResult } from './finance-engine';
import { torontoLandTransferTaxCents } from './finance';

export const RESERVE_DEFINITION =
  'Reserve: money you set aside and do not spend at closing. It is included in "cash to plan for" and excluded from "total planned purchase cash", and it is never counted as spendable funds.';

export interface CashNeededInput {
  priceCents: number | null;
  priceBasis: 'net' | 'inclusive' | 'exclusive' | 'unknown';
  /** Total down payment the buyer plans, integer cents, or null. */
  plannedDownCents: number | null;
  /** Deposits already paid / credited, integer cents. */
  paidDepositsCents: number;
  /** Deposits still to pay during construction, integer cents. */
  futureDepositsCents: number;
  firstTimeBuyer: boolean;
  legalCents: number | null;
  /** Development charges, integer cents; null = not published. */
  devChargesCents: number | null;
  /** True when the builder states the charges are uncapped (amount
   *  unknown AND unbounded) — named as an excluded cost, never $0. */
  devChargesUncapped?: boolean;
  /**
   * Interim-occupancy total, integer cents. null = applicable but amount
   * unknown; 0 with occupancyApplicable false = not applicable (freehold).
   */
  occupancyCents: number | null;
  occupancyApplicable: boolean;
  /** Earmarked reserve, integer cents. */
  reserveCents: number;
  /** True when the home is in Toronto — municipal LTT is computed from
   *  the price with the shared Toronto function and added to closing
   *  costs. False = not a Toronto purchase; the exclusion is stated
   *  beside the estimate instead. */
  toronto: boolean;
}

export interface CashNeededResult {
  /** The engine result this was derived from (warnings, completeness,
   *  HST, LTT breakdown, ledger). */
  engine: PurchaseResult;
  plannedDownCents: number | null;
  paidDepositsCents: number;
  futureDepositsCents: number;
  totalDepositsCents: number;
  remainingDownAtClosingCents: number | null;
  closingCostsCents: number;
  totalPurchaseCashCents: number | null;
  remainingPurchaseCashCents: number | null;
  closingDayCashCents: number | null;
  reserveCents: number;
  cashToPlanForCents: number | null;
  /** True when deposits (paid + future) exceed the planned down payment. */
  depositConflict: boolean;
  /** Excess of deposits over the planned down payment, cents, or 0. */
  depositExcessCents: number;
  /** Material cost unknowns behind the incomplete estimate, if any. */
  incompleteCostReasons: string[];
  incompleteTotal: boolean;
}

export function calculateCashNeeded(input: CashNeededInput): CashNeededResult {
  const paid = Math.max(0, Math.floor(input.paidDepositsCents) || 0);
  const future = Math.max(0, Math.floor(input.futureDepositsCents) || 0);
  const totalDeposits = paid + future;
  const plannedDown =
    typeof input.plannedDownCents === 'number' &&
    Number.isFinite(input.plannedDownCents) &&
    input.plannedDownCents > 0
      ? Math.floor(input.plannedDownCents)
      : null;
  const reserve = Math.max(0, Math.floor(input.reserveCents) || 0);
  const municipalLttCents = input.toronto
    ? input.priceCents !== null
      ? torontoLandTransferTaxCents(input.priceCents)
      : null
    : null;

  const engine = calculatePurchase({
    priceCents: input.priceCents,
    priceBasis: input.priceBasis,
    intent: 'END_USER',
    municipality: input.toronto ? 'Toronto' : null,
    depositMilestones:
      future > 0
        ? [
            {
              label: 'Future deposits',
              dueKind: 'event',
              dueDate: null,
              dueLabel: 'During construction — exact dates not entered',
              amountCents: future,
              kind: 'dollars',
              basisNote: 'Builder deposits still to pay, as entered.',
              paid: false,
            },
          ]
        : [],
    fundsCents: null,
    fundsDate: null,
    paidDeposits:
      paid > 0
        ? [{ amountCents: paid, date: null, deductedFromFunds: true, label: 'Deposits paid' }]
        : [],
    plannedDownCents: plannedDown,
    monthlyContributionCents: null,
    reserveCents: reserve,
    ratePct: null,
    amortYears: 25,
    monthlyCosts: {},
    closingAdjustments: {
      legalCents: input.legalCents,
      devChargesCents: input.devChargesCents,
      devChargesUncapped: input.devChargesUncapped ?? false,
      otherCents: input.occupancyApplicable ? input.occupancyCents : 0,
      municipalLttCents,
    },
    firstTimeBuyer: input.firstTimeBuyer,
  });

  const depositConflict = plannedDown !== null && totalDeposits > plannedDown;
  const depositExcessCents = depositConflict ? totalDeposits - (plannedDown as number) : 0;

  // Interim occupancy is carried as the engine's "other" adjustment, so
  // an applicable-but-unknown occupancy fee surfaces as an unknown cost
  // under its own name here, not as a generic "other adjustment".
  const incompleteCostReasons = engine.incompleteCostReasons.filter(
    (r) => !(input.occupancyApplicable && r === 'other closing adjustments'),
  );
  if (input.occupancyApplicable && input.occupancyCents === null) {
    incompleteCostReasons.push('interim occupancy fees (amount not entered)');
  }
  const incompleteTotal = incompleteCostReasons.length > 0;

  return {
    engine,
    plannedDownCents: plannedDown,
    paidDepositsCents: paid,
    futureDepositsCents: future,
    totalDepositsCents: totalDeposits,
    remainingDownAtClosingCents: engine.closingDayCashCents !== null ? Math.max(0, (plannedDown ?? 0) - paid - future) : null,
    closingCostsCents: engine.closingCosts.estimatedClosingCents,
    totalPurchaseCashCents: engine.totalPurchaseCashCents,
    remainingPurchaseCashCents: engine.additionalClosingCashCents,
    closingDayCashCents: engine.closingDayCashCents,
    reserveCents: reserve,
    cashToPlanForCents:
      engine.totalPurchaseCashCents !== null ? engine.totalPurchaseCashCents + reserve : null,
    depositConflict,
    depositExcessCents,
    incompleteCostReasons,
    incompleteTotal,
  };
}
