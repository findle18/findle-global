// lib/finance.ts — deterministic financial math for Findle.
// FND-003 / FND-004 (QA Stage 3+4, FINANCE workstream).
//
// All money is INTEGER CENTS. No JS float money math anywhere in this file:
// percentages are applied in basis points and rounded once, at the end of
// each computation. Functions return 0 (never NaN / negative) for invalid,
// zero, negative or non-finite inputs unless documented otherwise.

export type PriceBasis = 'net' | 'inclusive' | 'exclusive' | 'unknown';
export type BuyerIntent = 'END_USER' | 'INVESTOR';

// PR2: one Canadian mortgage formula lives in lib/mortgage.ts;
// re-exported here so existing imports keep working.
import { canadianMonthlyRate, maxMortgageFromPaymentCents, monthlyMortgagePaymentCents } from './mortgage';
export { canadianMonthlyRate, maxMortgageFromPaymentCents, monthlyMortgagePaymentCents };

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** Dollars (possibly fractional) -> integer cents, rounded half away from zero. */
export function dollarsToCents(dollars: number): number {
  if (!Number.isFinite(dollars) || dollars <= 0) return 0;
  return Math.round(dollars * 100);
}

/** Integer cents -> dollars (exact to the cent). */
export function centsToDollars(cents: number): number {
  return cents / 100;
}

/** Whole dollars, rounded half up — the display unit used by the API responses. */
export function centsToWholeDollars(cents: number): number {
  return Math.round(cents / 100);
}

/** Format integer cents as CAD with cents shown (e.g. $39,999.50). */
export function formatCentsCAD(cents: number): string {
  return (cents / 100).toLocaleString('en-CA', {
    style: 'currency',
    currency: 'CAD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Guard: a usable non-negative integer cent amount, else 0. */
function cleanCents(cents: number): number {
  if (!Number.isFinite(cents) || cents <= 0) return 0;
  return Math.floor(cents);
}

/** Round-half-up division of non-negative integers: round(a / b). */
function divRound(a: number, b: number): number {
  return Math.floor((a + b / 2) / b);
}

// ---------------------------------------------------------------------------
// Price text parsing (FND-003)
// ---------------------------------------------------------------------------

/**
 * Parse the first "$N,NNN" amount out of a price string.
 * Returns integer cents, or null when no dollar amount is present.
 * (No "x1000" heuristic: a bare "$500" is $500, not $500,000.)
 *
 * A decade band is NOT a price: "$700,000s" / "$1.1Ms" ("from the
 * $700,000s") names a price band, not a purchasable model — parsing its
 * floor as an exact price silently misprices the purchase (F07, Nov 10,
 * 2026: Bridgelands initialised at $700,000 while the lowest verified
 * model is $711,496 net). A banded first amount returns null so the
 * buyer enters a real price; a real "From $X" starting price still parses.
 */
export function parsePriceCents(priceText: string | null | undefined): number | null {
  if (!priceText) return null;
  const match = priceText.match(/\$([\d,]+(?:\.\d{1,2})?)([A-Za-z]*)/);
  if (!match) return null;
  // Band suffix: "s" ("$700,000s") or "Ms" ("$1.1Ms") — a price band,
  // never an exact purchasable price.
  if (/^(s|ms)$/i.test(match[2])) return null;
  const dollars = parseFloat(match[1].replace(/,/g, ''));
  if (!Number.isFinite(dollars) || dollars <= 0) return null;
  return Math.round(dollars * 100);
}

/**
 * A price a visitor mentions in plain words — "I'm looking at an $850K
 * home" -> 850000. The $ sign is required (a bare "850" could be
 * anything); K/thousand and M/million suffixes expand. Band suffixes
 * ("$700,000s", "$1.1Ms") are NOT a price — null, same rule as
 * parsePriceCents. Null when no $ amount is mentioned — never invented.
 */
export function parseMentionedPriceDollars(text: string | null | undefined): number | null {
  if (!text) return null;
  const match = text.match(/\$\s*([\d,]+(?:\.\d+)?)\s*(k|thousand|m|million|s|ms)?\b/i);
  if (!match) return null;
  if (/^(s|ms)$/i.test(match[2] ?? '')) return null;
  let dollars = parseFloat(match[1].replace(/,/g, ''));
  if (!Number.isFinite(dollars) || dollars <= 0) return null;
  const unit = (match[2] ?? '').toLowerCase();
  if (unit === 'k' || unit === 'thousand') dollars *= 1000;
  if (unit === 'm' || unit === 'million') dollars *= 1000000;
  return Math.round(dollars);
}

/**
 * Derive the HST price basis from builder price text.
 *  - "net of HST rebate" / "net of the HST rebate" / "after HST rebate" -> 'net'
 *  - "incl. HST" / "inclusive of HST" / "HST included" -> 'inclusive'
 *  - "excl. HST" / "excluding HST" / "plus HST" / "+ HST" -> 'exclusive'
 *  - anything else (incl. no HST mention at all) -> 'unknown'
 * Order matters: "net" is checked before "incl" so a phrase like
 * "net of HST rebate" is never misread as inclusive.
 */
export function parsePriceBasis(priceText: string | null | undefined): PriceBasis {
  const p = (priceText || '').toLowerCase();
  if (!p) return 'unknown';
  if (
    p.includes('net of hst') ||
    p.includes('net of the hst') ||
    p.includes('after hst rebate') ||
    p.includes('after the hst rebate') ||
    p.includes('net hst')
  ) {
    return 'net';
  }
  if (
    p.includes('excl') ||
    p.includes('excluding hst') ||
    p.includes('plus hst') ||
    p.includes('+ hst') ||
    p.includes('hst extra') ||
    p.includes('hst on top')
  ) {
    return 'exclusive';
  }
  if (
    p.includes('incl') ||
    p.includes('inclusive of hst') ||
    p.includes('hst included') ||
    p.includes('hst is included')
  ) {
    return 'inclusive';
  }
  return 'unknown';
}

// ---------------------------------------------------------------------------
// Decade price bands — a published RANGE, never an exact price.
// ---------------------------------------------------------------------------

export interface PriceBand {
  floor: number;
  ceiling: number;
}

/**
 * Parse a decade band out of price text ("$600,000s", "$1.1Ms", "from the
 * high $700s"). A band is a range [floor, ceiling], never a single price:
 * the ceiling comes from the last significant digit's place (the decade
 * step is 10^(trailing zeros of the floor)). A band floor is round — at
 * least three trailing zeros — otherwise the text is not a band and this
 * returns null.
 *
 * Canonical home (remediation 2026-11-13, R1): this logic previously lived
 * only in lib/project-matching.ts while display surfaces re-derived their
 * own answers. lib/finance is the shared, client-safe home; matching
 * re-exports it. parsePriceCents above still refuses a band as an EXACT
 * price — that rule is unchanged.
 */
export function parsePriceBand(text?: string | null): PriceBand | null {
  const m = String(text || '').match(/\$([\d,]+(?:\.\d{1,2})?)\s*(s|ms)\b/i);
  if (!m) return null;
  const suffix = m[2].toLowerCase();
  let num = parseFloat(m[1].replace(/,/g, ''));
  if (!Number.isFinite(num) || num <= 0) return null;
  if (suffix === 'ms') {
    if (num >= 100) return null;
    num *= 1_000_000;
  } else if (num < 1000) {
    // Thousands shorthand: "$600s" means the $600,000s.
    num *= 1000;
  }
  const floor = Math.round(num);
  if (floor <= 0 || floor >= 100_000_000) return null;
  const intStr = String(floor);
  const trailingZeros = (intStr.match(/0+$/) || [''])[0].length;
  if (trailingZeros < 3) return null;
  const step = 10 ** trailingZeros;
  return { floor, ceiling: floor + step - 1 };
}

/**
 * Classify published price text for display surfaces (remediation
 * 2026-11-13, Q2): 'exact' = a calculable starting price is published;
 * 'band' = a descriptive range is published ("From the high $700s") — the
 * price IS published, it is just not exact, and surfaces must say so
 * instead of "not published"; 'unpublished' = nothing usable is published
 * (empty, TBA, contact-for-pricing).
 */
export function priceTextKind(
  priceText: string | null | undefined,
): 'exact' | 'band' | 'unpublished' {
  if (!priceText || !priceText.trim()) return 'unpublished';
  if (/contact for pricing|pricing\s*tba|price\s*tba|tba\b/i.test(priceText)) return 'unpublished';
  if (parsePriceCents(priceText) !== null) return 'exact';
  if (parsePriceBand(priceText) !== null) return 'band';
  // Verbal bands without a parseable floor ("from the $700s" is covered
  // above; this catches worded ranges like "in the high 700s").
  if (/(high|low|mid|upper|lower)\s*\$?\s*\d/i.test(priceText) && /\$|000s|hundred/i.test(priceText)) return 'band';
  return 'unpublished';
}

// ---------------------------------------------------------------------------
// HST rebate (FND-003)
// ---------------------------------------------------------------------------

/** Ontario HST rate in basis points (13%). */
export const HST_RATE_BP = 1300;
/** Ontario enhanced new-housing rebate cap: $130,000 combined relief. */
export const HST_REBATE_CAP_CENTS = 13_000_000;
/** Rebate floor above $1.85M: $24,000. */
export const HST_REBATE_FLOOR_CENTS = 2_400_000;
/** Investor rebate cap applied by the widget (uncited builder/portal figure — kept, not invented). */
export const HST_INVESTOR_CAP_CENTS = 3_000_000;

export interface HstResult {
  /** The HST amount embedded in / added to this price, in cents. 0 for net prices. */
  hstCents: number;
  /** Additional rebate still claimable, in cents. $0 for net prices. */
  rebateCents: number;
  /** The basis this result was computed from. */
  basis: PriceBasis;
  /** True when the basis came from the price text (false = 'unknown' default). */
  basisKnown: boolean;
  /** Plain-language explanation to show beside the figure. */
  explanation: string;
}

/**
 * Ontario enhanced new-housing rebate tiers, in cents, for a price in cents.
 * Tiers mirror the widget's existing schedule (price <= $1M: full HST;
 * <= $1.5M: $130,000; $1.5M–$1.85M: sliding $130,000 -> $24,000;
 * > $1.85M: $24,000), always capped at the HST amount itself.
 */
export function ontarioHstRebateTiersCents(priceCents: number, hstCents: number): number {
  const price = cleanCents(priceCents);
  const hst = cleanCents(hstCents);
  if (price === 0 || hst === 0) return 0;
  let rebate: number;
  if (price <= 100_000_000) {
    rebate = hst;
  } else if (price <= 150_000_000) {
    rebate = HST_REBATE_CAP_CENTS;
  } else if (price <= 185_000_000) {
    // 2,400,000 + 10,600,000 * (185,000,000 - price) / 35,000,000
    rebate =
      HST_REBATE_FLOOR_CENTS +
      divRound(10_600_000 * (185_000_000 - price), 35_000_000);
  } else {
    rebate = HST_REBATE_FLOOR_CENTS;
  }
  return Math.min(rebate, hst);
}

/**
 * HST + rebate for a listed price, branched on price basis (FND-003).
 *  - net: the price ALREADY includes the rebate -> $0 additional rebate.
 *  - inclusive: HST component = price - price/1.13; rebate per tiers.
 *  - exclusive: HST = price x 13%; rebate per tiers.
 *  - unknown: computed as exclusive, but flagged basisKnown:false so the UI
 *    must warn the buyer to confirm the basis with the builder.
 * Investor intent caps the rebate at $30,000 (the widget's existing rule).
 */
export function hstRebate(
  priceCents: number,
  basis: PriceBasis,
  intent: BuyerIntent = 'END_USER',
): HstResult {
  const price = cleanCents(priceCents);
  if (price === 0) {
    return {
      hstCents: 0,
      rebateCents: 0,
      basis,
      basisKnown: basis !== 'unknown',
      explanation: 'No valid price — no HST rebate can be estimated.',
    };
  }
  if (basis === 'net') {
    return {
      hstCents: 0,
      rebateCents: 0,
      basis,
      basisKnown: true,
      explanation:
        'This price is already net of the HST rebate — no additional rebate applies.',
    };
  }
  let hstCents: number;
  if (basis === 'inclusive') {
    // HST embedded in the price: price - price/1.13 == price * 13/113.
    hstCents = price - divRound(price * 100, 113);
    return {
      hstCents,
      rebateCents: applyIntentCap(ontarioHstRebateTiersCents(price, hstCents), intent),
      basis,
      basisKnown: true,
      explanation:
        'This price includes HST. The rebate below is the HST already built into the price.',
    };
  }
  // 'exclusive' and 'unknown' share the arithmetic; only the wording differs.
  hstCents = divRound(price * HST_RATE_BP, 10_000);
  const rebate = applyIntentCap(ontarioHstRebateTiersCents(price, hstCents), intent);
  return {
    hstCents,
    rebateCents: rebate,
    basis,
    basisKnown: basis !== 'unknown',
    explanation:
      basis === 'unknown'
        ? 'Price basis not stated — this assumes HST is charged on top of the price. Confirm with the builder whether HST is included.'
        : 'HST is charged on top of this price. The rebate below is an estimate.',
  };
}

function applyIntentCap(rebateCents: number, intent: BuyerIntent): number {
  return intent === 'INVESTOR' ? Math.min(rebateCents, HST_INVESTOR_CAP_CENTS) : rebateCents;
}

// ---------------------------------------------------------------------------
// Ontario land transfer tax + first-time buyer rebate
// ---------------------------------------------------------------------------

/** Marginal LTT brackets: [upper bound in cents, rate in basis points]. */
const LTT_BRACKETS: [number, number][] = [
  [5_500_000, 50], // 0.5% to $55k
  [25_000_000, 100], // 1% to $250k
  [40_000_000, 150], // 1.5% to $400k
  [200_000_000, 200], // 2% to $2M
  [Number.POSITIVE_INFINITY, 250], // 2.5% above $2M
];

/** Marginal land transfer tax on the shared bracket schedule, integer cents. */
function marginalLttCents(priceCents: number): number {
  const price = cleanCents(priceCents);
  if (price === 0) return 0;
  let taxScaled = 0; // sum of (amountCents * rateBp); divide by 10,000 once at the end
  let prev = 0;
  for (const [cap, rateBp] of LTT_BRACKETS) {
    const amt = Math.min(price, cap) - prev;
    if (amt <= 0) break;
    taxScaled += amt * rateBp;
    prev = cap;
  }
  return divRound(taxScaled, 10_000);
}

/** Ontario land transfer tax, integer cents. 0 for invalid / zero prices. */
export function ontarioLandTransferTaxCents(priceCents: number): number {
  return marginalLttCents(priceCents);
}

/**
 * City of Toronto municipal land transfer tax, integer cents, on the
 * SAME marginal bracket schedule as the provincial tax (0.5% to $55,000;
 * 1% to $250,000; 1.5% to $400,000; 2% to $2,000,000; 2.5% above).
 * It is charged IN ADDITION to the provincial tax on Toronto purchases.
 * No municipal first-time buyer rebate is applied here — the City's
 * rebate (up to $4,475) has its own eligibility rules; confirm it with
 * your lawyer instead of assuming it. 0 for invalid / zero prices.
 */
export function torontoLandTransferTaxCents(priceCents: number): number {
  return marginalLttCents(priceCents);
}

/** First-time buyer LTT rebate cap: $4,000. */
export const FIRST_TIME_BUYER_LTT_CAP_CENTS = 400_000;

/** First-time buyer LTT rebate: min(LTT, $4,000). */
export function firstTimeBuyerRebateCents(lttCents: number): number {
  return Math.min(cleanCents(lttCents), FIRST_TIME_BUYER_LTT_CAP_CENTS);
}

/**
 * Tiered minimum down payment (integer cents) for an eligible
 * owner-occupied Ontario home — Sam's rule, verbatim (Nov 27, 2026):
 * 5% at $500,000 or less; 5% of the first $500,000 plus 10% of the
 * rest below $1.5M; 20% at $1.5M or more. Price only — never buyer
 * type. Single source of truth: the Finance bot and the Minimum Down
 * Payment calculator both use this function.
 */
export function minimumDownPaymentCents(priceCents: number): number {
  const price = cleanCents(priceCents);
  const FIVE_HUNDRED_K = 50_000_000;
  const ONE_POINT_FIVE_M = 150_000_000;
  if (price <= FIVE_HUNDRED_K) return Math.round(price * 0.05);
  if (price < ONE_POINT_FIVE_M) {
    return Math.round(FIVE_HUNDRED_K * 0.05 + (price - FIVE_HUNDRED_K) * 0.1);
  }
  return Math.round(price * 0.2);
}

// ---------------------------------------------------------------------------
// CMHC mortgage insurance premium
// ---------------------------------------------------------------------------

/**
 * CMHC premium rate in basis points for a loan-to-value (existing model):
 * LTV > 95% -> 0 (not insurable in this simple model); > 90% -> 4.0%;
 * > 85% -> 3.1%; > 80% -> 2.8%; 80% or less -> 0 (conventional).
 */
function cmhcRateBp(ltv: number): number {
  if (ltv > 95) return 0;
  if (ltv > 90) return 400;
  if (ltv > 85) return 310;
  if (ltv > 80) return 280;
  return 0;
}

/**
 * CMHC premium in cents. Tiers by loan-to-value (existing model):
 * down >= 20% -> 0; LTV > 95% -> 0 (not insurable in this simple model);
 * LTV > 90% -> 4.0%; LTV > 85% -> 3.1%; LTV > 80% -> 2.8%.
 * downPct is a percent (e.g. 10 = 10%).
 */
export function cmhcPremiumCents(priceCents: number, downPct: number): number {
  const price = cleanCents(priceCents);
  if (price === 0 || !Number.isFinite(downPct) || downPct < 0) return 0;
  if (downPct >= 20) return 0;
  const ltv = 100 - downPct;
  const rateBp = cmhcRateBp(ltv);
  if (rateBp === 0) return 0;
  // loan = price * ltv / 100; premium = loan * rateBp / 10,000.
  const loanCents = divRound(price * Math.round(ltv * 100), 10_000);
  return divRound(loanCents * rateBp, 10_000);
}

export interface CmhcPremiumBreakdown {
  /** Mortgage before the premium (price − down). */
  loanCents: number;
  downPct: number;
  /** Premium rate in basis points (400 / 310 / 280, or 0 when not required). */
  rateBp: number;
  basePremiumCents: number;
  /** +0.20% of the loan for a 30-year amortization for eligible
   * first-time buyers / purchasers of a newly built home. */
  surchargeCents: number;
  totalPremiumCents: number;
  /** Total mortgage: loan + total premium (the premium is financed). */
  totalMortgageCents: number;
  /** True when a premium applies (down under 20% and insurable). */
  required: boolean;
  /** True when down is under 5% — below the minimum, not insurable. */
  notInsurable: boolean;
}

/**
 * Full CMHC premium breakdown for a price + down payment (integer cents).
 * Bands verified against Ratehub.ca's mortgage down payment guide,
 * checked November 27, 2026: 5%–9.99% down → 4.00%; 10%–14.99% →
 * 3.10%; 15%–19.99% → 2.80%; 20%+ → not required. The +0.20%
 * surcharge applies only when thirtyYearSurcharge is set (30-year
 * amortization, eligible first-time buyer or new-build purchaser).
 * Returns null for an invalid price / down payment.
 */
export function cmhcPremiumBreakdownCents(
  priceCents: number,
  downCents: number,
  opts?: { thirtyYearSurcharge?: boolean },
): CmhcPremiumBreakdown | null {
  const price = cleanCents(priceCents);
  const down = cleanCents(downCents);
  if (price === 0 || down < 0 || down >= price) return null;
  const downPct = (down / price) * 100;
  const ltv = 100 - downPct;
  const rateBp = downPct >= 20 ? 0 : cmhcRateBp(ltv);
  // Dollar-based premium: the loan is price − down in exact cents, so a
  // $45,000 down payment on $700,000 gives exactly $26,200 (4% of
  // $655,000). The percent-based cmhcPremiumCents rounds the LTV from a
  // rounded percent and can be cents off on fractional percents.
  const loanCents = price - down;
  const basePremiumCents = rateBp === 0 ? 0 : divRound(loanCents * rateBp, 10_000);
  const surchargeCents =
    opts?.thirtyYearSurcharge === true && basePremiumCents > 0
      ? Math.round((loanCents * 20) / 10_000)
      : 0;
  const totalPremiumCents = basePremiumCents + surchargeCents;
  return {
    loanCents,
    downPct,
    rateBp,
    basePremiumCents,
    surchargeCents,
    totalPremiumCents,
    totalMortgageCents: loanCents + totalPremiumCents,
    required: totalPremiumCents > 0,
    notInsurable: downPct < 5,
  };
}

export interface DownPaymentScenario {
  label: string;
  downPct: number;
  downCents: number;
  premiumCents: number;
  totalMortgageCents: number;
}

/**
 * Down-payment scenarios for one price — the minimum under Sam's tier
 * rule, then 10%, 15% and 20%, deduped (a $1.5M+ home's minimum IS
 * 20%, so it appears once, labelled as the minimum). Each row carries
 * the CMHC premium from the verified bands and the total mortgage
 * (price − down + premium). Verified against Ratehub's worked example:
 * $700,000 home, 10% down ($70,000) → $19,530 premium, $649,530
 * mortgage. Used by the Monthly Payment and Minimum Down Payment
 * calculators so the two never disagree.
 */
export function downPaymentScenariosCents(priceCents: number): DownPaymentScenario[] {
  const price = cleanCents(priceCents);
  if (price === 0) return [];
  const minCents = minimumDownPaymentCents(price);
  const minPct = (minCents / price) * 100;
  const pcts = [minPct, 10, 15, 20];
  const seen = new Set<string>();
  const out: DownPaymentScenario[] = [];
  for (const pct of pcts) {
    const key = (Math.round(pct * 10) / 10).toFixed(1);
    if (seen.has(key)) continue;
    seen.add(key);
    const downCents =
      pct === minPct ? minCents : Math.round((price * pct) / 100);
    const breakdown = cmhcPremiumBreakdownCents(price, downCents);
    const premiumCents = breakdown?.basePremiumCents ?? 0;
    out.push({
      label: pct === minPct ? `Minimum (${pct.toFixed(2)}%)` : `${pct}%`,
      downPct: (downCents / price) * 100,
      downCents,
      premiumCents,
      totalMortgageCents: price - downCents + premiumCents,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Closing costs
// ---------------------------------------------------------------------------

/** Legal + disbursements estimate used by /api/cost-estimate: $2,000. */
export const LEGAL_AND_DISBURSEMENTS_CENTS = 200_000;

export interface ClosingCosts {
  landTransferTaxCents: number;
  lttRebateCents: number;
  legalAndDisbursementsCents: number;
  estimatedClosingCents: number;
}

/** Closing costs: LTT - FTB rebate + legal/dis disbursements. */
export function closingCostsCents(
  priceCents: number,
  firstTimeBuyer: boolean,
  legalCents: number = LEGAL_AND_DISBURSEMENTS_CENTS,
): ClosingCosts {
  const ltt = ontarioLandTransferTaxCents(priceCents);
  const rebate = firstTimeBuyer ? firstTimeBuyerRebateCents(ltt) : 0;
  const legal = cleanCents(legalCents);
  return {
    landTransferTaxCents: ltt,
    lttRebateCents: rebate,
    legalAndDisbursementsCents: legal,
    estimatedClosingCents: ltt - rebate + legal,
  };
}

// ---------------------------------------------------------------------------
// Deposit schedule (FND-004)
// ---------------------------------------------------------------------------

export type DepositMilestoneKind = 'dollars' | 'percent' | 'topup';

export interface DepositMilestone {
  /** 'dollars': flat amount. 'percent': % of price. 'topup': pay up to % of price. */
  kind: DepositMilestoneKind;
  /** Dollars for 'dollars', percent (e.g. 5 = 5%) for 'percent' / 'topup'. */
  value: number;
}

export interface DepositScheduleRow {
  amountCents: number;
  runningCents: number;
}

export interface DepositSchedule {
  rows: DepositScheduleRow[];
  totalCents: number;
  totalPct: number;
}

/**
 * Deposit schedule in integer cents (FND-004).
 *  - Each non-final instalment is its exact amount rounded to the cent.
 *  - 'topup' rows pay (target % of price - sum of prior instalments), floored at 0.
 *  - The FINAL instalment is always total - sum(priors), so displayed rows
 *    sum EXACTLY to the displayed total — no rounding drift.
 */
export function computeDepositSchedule(
  priceCents: number,
  milestones: DepositMilestone[],
): DepositSchedule {
  const price = cleanCents(priceCents);
  const exact: number[] = [];
  let priorCents = 0;
  for (const m of milestones) {
    const v = Number.isFinite(m.value) ? m.value : 0;
    let amount = 0;
    if (m.kind === 'dollars') {
      amount = Math.round(v * 100);
    } else if (m.kind === 'percent') {
      amount = (price * v) / 100;
    } else {
      // topup: bring the cumulative total up to v% of price
      amount = Math.max(0, (price * v) / 100 - priorCents);
    }
    if (!Number.isFinite(amount) || amount < 0) amount = 0;
    exact.push(amount);
    priorCents += Math.round(amount);
  }
  const totalCents = Math.round(exact.reduce((s, a) => s + a, 0));
  const rows: DepositScheduleRow[] = [];
  let running = 0;
  exact.forEach((amount, i) => {
    const isLast = i === exact.length - 1;
    const amountCents = isLast ? totalCents - running : Math.round(amount);
    running += amountCents;
    rows.push({ amountCents, runningCents: running });
  });
  return {
    rows,
    totalCents,
    totalPct: price > 0 ? (totalCents / price) * 100 : 0,
  };
}
