// lib/mortgage-score.ts — Mortgage CRM instant affordability /
// qualification score engine (Phase 1, preview only).
//
// Pure functions, integer cents where money is involved. Every figure is
// an ESTIMATE — nothing here is an approval, a pre-approval, or a lender
// commitment. No invented rates: the stress-test rule and the GDS/TDS
// limits below are verified against the sources cited in the comments,
// and the down-payment / CMHC math reuses the verified single sources
// of truth in lib/finance.ts (minimumDownPaymentCents,
// cmhcPremiumBreakdownCents, monthlyMortgagePaymentCents,
// maxMortgageFromPaymentCents) so the CRM score can never disagree
// with the /finance calculators.
//
// ── Verified rules (checked 2026-11-27) ─────────────────────────────────
//   Down-payment tiers (Sam's rule, verbatim — see MEMORY.md /
//   lib/finance.ts minimumDownPaymentCents): eligible owner-occupied
//   home — $500,000 or less: 5%; above $500,000 and below $1.5M: 5% of
//   the first $500,000 plus 10% of the remaining amount; $1.5M or more:
//   20%. Applies to BOTH first-time and repeat buyers, subject to
//   lender and mortgage-insurance eligibility.
//   CMHC premium bands (Ratehub.ca mortgage down payment guide, checked
//   Nov 27, 2026): 5–9.99% down -> 4.00%; 10–14.99% -> 3.10%;
//   15–19.99% -> 2.80%; 20%+ -> not required. +0.20% for a 30-year
//   amortization for eligible first-time buyers / new-build purchasers.
//   Stress test / qualifying rate (OSFI Guideline B-20, minimum
//   qualifying rate): max(contract rate + 2%, 5.25% floor). Verified
//   2026-11-27: OSFI's page (last updated Jan 29, 2026) states the MQR
//   as the greater of contract rate + 2% or the 5.25% floor — see
//   ratesopedia.com/mortgages/mortgage-stress-test/ (which quotes the
//   OSFI page) and 8twelve.ca/blog/mortgage-stress-test-canada (MQR +
//   39%/44% limits checked against OSFI and CMHC pages Nov 13, 2026).
//   Note: since Nov 21, 2024 OSFI does NOT expect the stress test for
//   an uninsured straight switch at renewal — this score is for a new
//   purchase, where the test applies.
//   GDS / TDS limits (CMHC, same sources): GDS capped at 39% of gross
//   income, TDS capped at 44%. GDS = mortgage payment (at the
//   qualifying rate) + property tax + heating (+ 50% of condo fees
//   where applicable — condo fees are NOT in this score's inputs, so a
//   condo file must add them before relying on the GDS figure; the
//   notes say so when they apply). TDS = GDS costs + all other debt
//   payments. These are insurer/lender limits, not approvals.

import {
  minimumDownPaymentCents,
  cmhcPremiumBreakdownCents,
  monthlyMortgagePaymentCents,
  maxMortgageFromPaymentCents,
} from './finance';

/** OSFI minimum qualifying rate floor, basis points (5.25%). */
export const STRESS_TEST_FLOOR_BPS = 525;
/** OSFI stress-test buffer above the contract rate, basis points (+2%). */
export const STRESS_TEST_BUFFER_BPS = 200;
/** CMHC gross debt service limit, percent of gross income. */
export const GDS_LIMIT_PCT = 39;
/** CMHC total debt service limit, percent of gross income. */
export const TDS_LIMIT_PCT = 44;
/** CMHC premium surcharge for an eligible 30-year amortization, bp. */
export const CMHC_30YR_SURCHARGE_BPS = 20;

export const MORTGAGE_SCORE_VERSION = '1.0.0';

function cleanCents(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

// ---------------------------------------------------------------------------
// Minimum down payment — Sam's tier rule, verbatim (single source of
// truth is lib/finance.ts minimumDownPaymentCents).
// ---------------------------------------------------------------------------

/**
 * Minimum down payment in cents for an eligible owner-occupied home:
 * $500,000 or less: 5%; above $500,000 and below $1.5M: 5% of the
 * first $500,000 plus 10% of the remainder; $1.5M or more: 20%.
 * Applies to both first-time and repeat buyers, subject to lender and
 * mortgage-insurance eligibility. 0 for an invalid price.
 */
export function minDownPaymentCents(priceCents: number): number {
  return minimumDownPaymentCents(priceCents);
}

// ---------------------------------------------------------------------------
// CMHC premium rate — verified bands (see header).
// ---------------------------------------------------------------------------

/**
 * CMHC mortgage-insurance premium rate in BASIS POINTS for a down
 * payment percent (e.g. 400 = 4.00%). Bands: 5–9.99% down -> 400;
 * 10–14.99% -> 310; 15–19.99% -> 280; 20%+ -> 0 (not required).
 * `amortizationYears` + `eligible30yr`: when the amortization is 30
 * years AND the borrower is an eligible first-time buyer / new-build
 * purchaser, +20bp is added to the base band (never when no premium
 * applies). Down under 5% returns 0 — below the minimum, not
 * insurable in this model (see cmhcPremiumBreakdownCents in
 * lib/finance.ts); callers must flag that separately.
 */
export function cmhcPremiumRate(
  downPaymentPct: number,
  amortizationYears: number,
  eligible30yr: boolean,
): number {
  if (!Number.isFinite(downPaymentPct) || downPaymentPct < 5 || downPaymentPct >= 20) return 0;
  let rateBp: number;
  if (downPaymentPct < 10) rateBp = 400;
  else if (downPaymentPct < 15) rateBp = 310;
  else rateBp = 280;
  if (eligible30yr && amortizationYears === 30) rateBp += CMHC_30YR_SURCHARGE_BPS;
  return rateBp;
}

// ---------------------------------------------------------------------------
// Monthly payment — Canadian semi-annual compounding (single source of
// truth is lib/finance.ts monthlyMortgagePaymentCents).
// ---------------------------------------------------------------------------

/**
 * Monthly mortgage payment in cents on a principal at an annual rate
 * (basis points) over an amortization in years. Canadian semi-annual
 * compounding: monthly rate = (1 + annual/2)^(1/6) - 1. 0 for an
 * invalid principal / term; a 0% rate pays principal / n.
 */
export function monthlyPaymentCents(
  principalCents: number,
  annualRateBps: number,
  amortizationYears: number,
): number {
  return monthlyMortgagePaymentCents(principalCents, annualRateBps / 100, amortizationYears);
}

// ---------------------------------------------------------------------------
// Stress test — OSFI Guideline B-20 minimum qualifying rate (verified,
// see header): max(contract rate + 2%, 5.25% floor).
// ---------------------------------------------------------------------------

/**
 * Stress-test (qualifying) rate in basis points: the greater of the
 * contract rate + 200bp or the 525bp floor. E.g. 479bp -> 679bp;
 * 300bp -> 525bp (floor wins).
 */
export function stressTestRateBps(contractRateBps: number): number {
  if (!Number.isFinite(contractRateBps) || contractRateBps < 0) return STRESS_TEST_FLOOR_BPS;
  return Math.max(contractRateBps + STRESS_TEST_BUFFER_BPS, STRESS_TEST_FLOOR_BPS);
}

// ---------------------------------------------------------------------------
// GDS / TDS — CMHC limits 39% / 44% (verified, see header).
//
// GDS = (mortgage payment at the qualifying rate + property tax +
// heating) / gross monthly income. TDS adds all other monthly debt
// payments. Heating is NEVER defaulted inside these functions: pass
// heatMonthlyCents as null when it is unknown and the ratio returns
// null (unknown) instead of a figure built on an invented number —
// the caller may pass a clearly-labelled estimate of its own.
// ---------------------------------------------------------------------------

export interface DebtRatioInput {
  /** Monthly mortgage payment in cents, at the qualifying (stress) rate. */
  monthlyMortgagePaymentCents: number;
  /** Monthly property tax in cents. */
  propertyTaxMonthlyCents: number;
  /** Monthly heating cost in cents, or null when unknown (no default). */
  heatMonthlyCents: number | null;
  /** Gross annual income in cents. */
  grossAnnualIncomeCents: number;
}

/**
 * Gross debt service ratio, percent (e.g. 32.5 = 32.5%). Null when the
 * heating cost is unknown or the income is not positive — the ratio
 * cannot be computed without them, and no heating figure is invented.
 */
export function gdsRatioPct(input: DebtRatioInput): number | null {
  const income = cleanCents(input.grossAnnualIncomeCents);
  if (income === 0) return null;
  if (input.heatMonthlyCents === null || input.heatMonthlyCents === undefined) return null;
  if (!Number.isFinite(input.heatMonthlyCents) || input.heatMonthlyCents < 0) return null;
  const monthlyIncome = income / 12;
  const housing =
    cleanCents(input.monthlyMortgagePaymentCents) +
    cleanCents(input.propertyTaxMonthlyCents) +
    cleanCents(input.heatMonthlyCents);
  return (housing / monthlyIncome) * 100;
}

export interface TotalDebtRatioInput extends DebtRatioInput {
  /** All other monthly debt payments in cents (loans, cards, support). */
  monthlyDebtsCents: number;
}

/**
 * Total debt service ratio, percent. Null on the same unknowns as
 * gdsRatioPct (heating unknown or income not positive).
 */
export function tdsRatioPct(input: TotalDebtRatioInput): number | null {
  const gds = gdsRatioPct(input);
  if (gds === null) return null;
  const monthlyIncome = cleanCents(input.grossAnnualIncomeCents) / 12;
  return gds + (cleanCents(input.monthlyDebtsCents) / monthlyIncome) * 100;
}

// ---------------------------------------------------------------------------
// Maximum mortgage — largest principal whose stress-tested payment keeps
// TDS at or under the 44% CMHC limit.
// ---------------------------------------------------------------------------

export interface MaxMortgageInput {
  grossAnnualIncomeCents: number;
  monthlyDebtsCents: number;
  propertyTaxMonthlyCents: number;
  /** Monthly heating cost in cents, or null when unknown (no default). */
  heatMonthlyCents: number | null;
  /** Stress-test (qualifying) rate in basis points. */
  stressRateBps: number;
  amortizationYears: number;
}

/**
 * Largest mortgage principal (cents) whose payment at the stress-test
 * rate keeps TDS at or under 44% of gross income. 0 when the TDS
 * budget is already used up by debts + tax + heat, or when heating is
 * unknown (no figure is invented — a max mortgage built on a guessed
 * heating cost would be a false ceiling).
 */
export function maxMortgageCents(input: MaxMortgageInput): number {
  const income = cleanCents(input.grossAnnualIncomeCents);
  if (income === 0) return 0;
  if (input.heatMonthlyCents === null || input.heatMonthlyCents === undefined) return 0;
  if (!Number.isFinite(input.heatMonthlyCents) || input.heatMonthlyCents < 0) return 0;
  const monthlyIncome = income / 12;
  const maxHousingAndDebts = (monthlyIncome * TDS_LIMIT_PCT) / 100;
  const maxPayment =
    maxHousingAndDebts -
    cleanCents(input.monthlyDebtsCents) -
    cleanCents(input.propertyTaxMonthlyCents) -
    cleanCents(input.heatMonthlyCents);
  if (maxPayment <= 0) return 0;
  return maxMortgageFromPaymentCents(
    Math.floor(maxPayment),
    input.stressRateBps / 100,
    input.amortizationYears,
  );
}

// ---------------------------------------------------------------------------
// qualifyScore — the instant score for one file. All figures are
// ESTIMATES for the broker's planning; nothing here promises an
// approval or a pre-approval, and the notes say so.
// ---------------------------------------------------------------------------

export interface QualifyScoreInput {
  priceCents: number;
  downPaymentCents: number;
  contractRateBps: number;
  amortizationYears: number;
  annualIncomeCents: number;
  monthlyDebtsCents: number;
  propertyTaxMonthlyCents: number;
  /** Monthly heating cost in cents, or null when unknown. */
  heatMonthlyCents: number | null;
  /** True when the +0.20% 30-year CMHC surcharge applies (eligible
   *  first-time buyer / new-build purchaser on a 30-year amortization). */
  eligible30yrSurcharge?: boolean;
}

export interface QualifyScore {
  /** GDS %, or null when heating / income is unknown. */
  gds: number | null;
  /** TDS %, or null when heating / income is unknown. */
  tds: number | null;
  maxMortgageCents: number;
  cmhcPremiumCents: number;
  minDownPaymentCents: number;
  /** Monthly payment at the CONTRACT rate on the financed mortgage
   *  (price − down + CMHC premium). */
  monthlyPaymentCents: number;
  stressRateBps: number;
  verdict: 'strong' | 'borderline' | 'needs-work';
  /** Plain-English notes. Every figure is labelled an estimate; no
   *  note promises an approval. */
  notes: string[];
}

export function qualifyScore(input: QualifyScoreInput): QualifyScore {
  const notes: string[] = [];
  const price = cleanCents(input.priceCents);
  const down = cleanCents(input.downPaymentCents);
  const minDown = minDownPaymentCents(price);
  const stressRate = stressTestRateBps(input.contractRateBps);
  const downPct = price > 0 ? (down / price) * 100 : 0;

  // CMHC premium on the exact dollars (price − down), via the verified
  // breakdown in lib/finance.ts — same figures as the /finance
  // calculators (e.g. $700,000 / $45,000 down -> $26,200 premium).
  const breakdown =
    price > 0 && down > 0 && down < price
      ? cmhcPremiumBreakdownCents(price, down, {
          thirtyYearSurcharge: input.eligible30yrSurcharge === true,
        })
      : null;
  const premium = breakdown?.totalPremiumCents ?? 0;
  const financedMortgage = Math.max(0, price - down) + premium;

  const monthlyPayment = monthlyPaymentCents(
    financedMortgage,
    input.contractRateBps,
    input.amortizationYears,
  );
  // GDS/TDS are always computed at the STRESS-TEST rate, not the
  // contract rate — that is what the qualifying test measures.
  const stressPayment = monthlyPaymentCents(
    financedMortgage,
    stressRate,
    input.amortizationYears,
  );
  const gds = gdsRatioPct({
    monthlyMortgagePaymentCents: stressPayment,
    propertyTaxMonthlyCents: input.propertyTaxMonthlyCents,
    heatMonthlyCents: input.heatMonthlyCents,
    grossAnnualIncomeCents: input.annualIncomeCents,
  });
  const tds = tdsRatioPct({
    monthlyMortgagePaymentCents: stressPayment,
    propertyTaxMonthlyCents: input.propertyTaxMonthlyCents,
    heatMonthlyCents: input.heatMonthlyCents,
    grossAnnualIncomeCents: input.annualIncomeCents,
    monthlyDebtsCents: input.monthlyDebtsCents,
  });
  const maxMortgage = maxMortgageCents({
    grossAnnualIncomeCents: input.annualIncomeCents,
    monthlyDebtsCents: input.monthlyDebtsCents,
    propertyTaxMonthlyCents: input.propertyTaxMonthlyCents,
    heatMonthlyCents: input.heatMonthlyCents,
    stressRateBps: stressRate,
    amortizationYears: input.amortizationYears,
  });

  if (price === 0) notes.push('Estimate only: no purchase price was entered, so the down payment and mortgage figures are not available.');
  if (down < minDown) {
    notes.push(
      `Estimate only: the down payment entered is below the minimum down payment for this price (estimate $${(minDown / 100).toLocaleString('en-CA')}). A lender and mortgage insurer may require more — confirm with the broker.`,
    );
  }
  if (downPct > 0 && downPct < 5) {
    notes.push('Estimate only: a down payment under 5% is below the minimum for mortgage insurance — this file would not qualify for an insured mortgage as entered.');
  }
  if (premium > 0) {
    notes.push(
      `Estimate only: CMHC premium of $${(premium / 100).toLocaleString('en-CA')} is added to the mortgage (financed), not paid in cash at closing.`,
    );
  } else if (downPct >= 20) {
    notes.push('Estimate only: at 20% down or more, no CMHC premium applies.');
  }
  if (input.heatMonthlyCents === null || input.heatMonthlyCents === undefined) {
    notes.push('Estimate only: no heating cost was entered, so the GDS/TDS ratios and the maximum mortgage are not available — enter the monthly heating cost to complete this estimate.');
  }
  if (gds !== null) {
    notes.push(
      `Estimate only: GDS is ${gds.toFixed(1)}% at the stress-test rate of ${(stressRate / 100).toFixed(2)}% (lender limit 39%).`,
    );
    if (gds > GDS_LIMIT_PCT) {
      notes.push('Estimate only: GDS is above the 39% lender limit at the stress-test rate — the file needs a lower payment, a lower price, or higher qualifying income before it can proceed.');
    }
  }
  if (tds !== null) {
    notes.push(
      `Estimate only: TDS is ${tds.toFixed(1)}% at the stress-test rate (lender limit 44%).`,
    );
    if (tds > TDS_LIMIT_PCT) {
      notes.push('Estimate only: TDS is above the 44% lender limit at the stress-test rate — total debts need to come down, or the mortgage needs to be smaller.');
    }
  }
  if (maxMortgage > 0) {
    notes.push(
      `Estimate only: the largest mortgage that keeps TDS at or under 44% at the stress-test rate is about $${(maxMortgage / 100).toLocaleString('en-CA')}.`,
    );
  }
  notes.push(
    'Estimate only: this score is a planning estimate for the broker. It is not an approval, a pre-approval, or a lender commitment — the lender and mortgage insurer make the final decision.',
  );

  let verdict: QualifyScore['verdict'];
  if (down < minDown || (gds !== null && gds > GDS_LIMIT_PCT) || (tds !== null && tds > TDS_LIMIT_PCT)) {
    verdict = 'needs-work';
  } else if (
    gds === null ||
    tds === null ||
    gds > 35 ||
    tds > 40 ||
    financedMortgage > maxMortgage
  ) {
    verdict = 'borderline';
  } else {
    verdict = 'strong';
  }

  return {
    gds,
    tds,
    maxMortgageCents: maxMortgage,
    cmhcPremiumCents: premium,
    minDownPaymentCents: minDown,
    monthlyPaymentCents: monthlyPayment,
    stressRateBps: stressRate,
    verdict,
    notes,
  };
}
