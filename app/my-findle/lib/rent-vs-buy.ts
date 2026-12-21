// Rent-vs-buy planning math for /my-findle (2026-11-26).
//
// Pure functions, integer cents where money is computed. The BUY side is
// the existing engine (lib/finance-engine.ts calculatePurchase) — this
// file only adds the RENT side and the rent-while-waiting line.
//
// Guardrails (findle_release_checks): no appreciation is ever assumed,
// no "rent is throwing money away" framing, planning estimates only.
// Occupancy is carried as text + status (confirmed|estimated|unknown);
// rent-while-waiting uses the MONTHS THE BUYER ENTERS — never a date
// parsed out of an occupancy text line like "Late 2027".

import { maxMortgageFromPaymentCents } from '../../../lib/finance';

export interface RentSideInput {
  /** Monthly rent in cents. */
  monthlyRentCents: number;
  /** Tenant insurance, monthly, cents (buyer-entered, 0 when unknown). */
  tenantInsuranceCents?: number;
  /** Utilities the tenant pays on top of rent, monthly, cents. */
  utilitiesCents?: number;
  /** Parking the tenant pays on top of rent, monthly, cents. */
  parkingCents?: number;
}

export interface RentSideResult {
  monthlyRentCents: number;
  monthlyTenantExtrasCents: number;
  /** Rent + extras: the monthly cost of renting. */
  monthlyTotalCents: number;
  /** First + last month's rent (Ontario: no further security deposit). */
  firstLastCents: number;
}

/** Monthly cost of renting, from the actual rent carried over from the
 *  rental the buyer is viewing. */
export function calculateRentSide(input: RentSideInput): RentSideResult {
  const extras =
    (input.tenantInsuranceCents ?? 0) +
    (input.utilitiesCents ?? 0) +
    (input.parkingCents ?? 0);
  return {
    monthlyRentCents: input.monthlyRentCents,
    monthlyTenantExtrasCents: extras,
    monthlyTotalCents: input.monthlyRentCents + extras,
    firstLastCents: input.monthlyRentCents * 2,
  };
}

/** Rent paid while waiting for a pre-con occupancy/closing.
 *  `months` is entered by the buyer. When occupancy is estimated or
 *  unknown there is no date to derive months from — the buyer enters
 *  their own planning horizon and it is labelled as such. */
export function rentWhileWaiting(monthlyRentCents: number, months: number): {
  months: number;
  totalCents: number;
} {
  const m = Math.max(0, Math.floor(months));
  return { months: m, totalCents: monthlyRentCents * m };
}

/**
 * Format integer cents as whole dollars ("$119,998").
 *
 * ROOT-CAUSE FIX (Phase 1, Nov 27, 2026): this used to print the raw
 * cent value as dollars — `fmtCents(13_047_280)` rendered "$13,047,280"
 * — because it never divided by 100. The engine computes in integer
 * cents (13,047,280 cents = $130,472.80 for Maya Urban Towns at 20%
 * down), and both cash entry points (homepage "What cash do I need?"
 * and comparison "Cash needed for Plan A") render through this function,
 * so the one missing `/ 100` inflated EVERY cash figure on My Findle
 * by exactly 100×. All call sites pass integer cents (engine results,
 * rent-side figures, invoice totals) — nothing passes dollars.
 */
export function fmtCents(cents: number | null): string {
  if (cents === null || !Number.isFinite(cents)) return '—';
  return '$' + Math.round(cents / 100).toLocaleString('en-CA');
}

export function fmtMonthly(cents: number | null): string {
  if (cents === null || !Number.isFinite(cents)) return '—';
  return '$' + Math.round(cents / 100).toLocaleString('en-CA') + '/mo';
}

// ---------------------------------------------------------------------------
// "Could I buy instead?" — monthly rent budget -> purchase price ceiling
// (customer journey §3, 2026-11-28). Pure; the inverse of the shared
// payment formula (lib/finance.ts maxMortgageFromPaymentCents), so a
// price computed here feeds back into the monthly payment calculator
// at exactly the visitor's monthly budget.
//
// HONESTY LIMITS — the ceiling is an upper bound for BROWSING, never an
// affordability verdict:
// - The whole monthly budget is treated as the mortgage payment.
//   Property tax, condo fees, utilities and insurance are EXTRA, so a
//   home at the ceiling costs more per month than the budget.
// - The rate is the site's labelled example rate (4.79%), NOT a live
//   market rate and NOT a quote — the caller must show it.
// - At the 20% down default no mortgage default insurance applies. A
//   smaller down payment needs a CMHC premium (added to the mortgage),
//   which this ceiling does NOT include — `excludesCmhcPremium` says so.
// - Deposits, land transfer tax and legal costs are not in the ceiling.
// ---------------------------------------------------------------------------

/** Site example rate / term / down payment for the buy-instead ceiling.
 *  The rate is the same example the Finance hub shows (4.79%) — a
 *  planning input, never a live rate. */
export const BUY_INSTEAD_DEFAULTS = {
  ratePct: 4.79,
  amortYears: 25,
  downPaymentPct: 20,
} as const;

export interface BuyInsteadEstimate {
  /** Largest purchase price whose mortgage payment fits the monthly
   *  budget at the stated assumptions, integer cents. */
  maxPriceCents: number;
  /** Mortgage the monthly budget supports, integer cents. */
  mortgageCents: number;
  /** Down payment at the stated down-payment percentage, cents. */
  downCents: number;
  /** The monthly budget itself, cents — the mortgage payment it supports. */
  monthlyPaymentCents: number;
  ratePct: number;
  amortYears: number;
  downPaymentPct: number;
  /** True when the ceiling excludes the CMHC premium (down < 20%). */
  excludesCmhcPremium: boolean;
}

/**
 * Largest purchase price whose monthly mortgage payment equals the
 * visitor's monthly rent budget, at the stated (or default) assumptions.
 * Returns null for a missing / non-positive budget or invalid
 * assumptions — the caller shows "Confirm with builder" / no ceiling,
 * never a guessed number.
 */
export function buyInsteadEstimate(
  monthlyBudgetCents: number | null | undefined,
  opts?: { ratePct?: number; amortYears?: number; downPaymentPct?: number },
): BuyInsteadEstimate | null {
  if (monthlyBudgetCents === null || monthlyBudgetCents === undefined) return null;
  const budget = Math.round(monthlyBudgetCents);
  if (!Number.isFinite(budget) || budget <= 0) return null;
  const ratePct = opts?.ratePct ?? BUY_INSTEAD_DEFAULTS.ratePct;
  const amortYears = opts?.amortYears ?? BUY_INSTEAD_DEFAULTS.amortYears;
  const downPaymentPct = opts?.downPaymentPct ?? BUY_INSTEAD_DEFAULTS.downPaymentPct;
  if (
    !Number.isFinite(ratePct) || ratePct <= 0 || ratePct > 25 ||
    !Number.isFinite(amortYears) || amortYears <= 0 || amortYears > 40 ||
    !Number.isFinite(downPaymentPct) || downPaymentPct < 0 || downPaymentPct >= 100
  ) {
    return null;
  }
  const mortgageCents = maxMortgageFromPaymentCents(budget, ratePct, amortYears);
  if (mortgageCents <= 0) return null;
  const downCents = Math.round((mortgageCents * downPaymentPct) / (100 - downPaymentPct));
  return {
    maxPriceCents: mortgageCents + downCents,
    mortgageCents,
    downCents,
    monthlyPaymentCents: budget,
    ratePct,
    amortYears,
    downPaymentPct,
    excludesCmhcPremium: downPaymentPct < 20,
  };
}
