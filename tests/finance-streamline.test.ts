// tests/finance-streamline.test.ts — Findle Finance streamline + fix round
// (2026-11-06). Pure-function tests: down-payment slider math, the headline
// verdict against REAL engine figures (never hardcoded totals), the
// Commercial → Purchase property-type reset, and the rate default (no
// invented benchmark — the field stays user-entered).
//
// The NGT acceptance case is the same input as
// tests/finance-engine.test.ts ("NGT acceptance flow"): funds $150,000,
// rate 4.79%, 25yr, 20% down, 30' Detached — total purchase cash
// $121,672.80, mortgage $2,552.25/mo, next milestone $100,000 due
// 2027-04-05, funds after closing $28,327.20. The engine itself is
// untouched (v1.0.0); this suite proves the new UI layer reads it right.
import { describe, it, expect } from 'vitest';
import { buildDepositMilestones, calculatePurchase } from '../lib/finance-engine';
import { parseDepositLines } from '../lib/deposits';
import { resolvePropertyTypeOnServiceChange } from '../lib/finance-provider';

// finance-ui.ts pulls in lib/supabase.ts, which creates a client at
// import time and throws without credentials — so the (dummy) env must
// be set BEFORE the dynamic import below. These are never real creds.
process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test-anon-key';
const {
  emptyDraft,
  downPaymentCentsFromPct,
  downPaymentPctFromCents,
  formatWholeDollars,
  buildVerdict,
} = await import('../app/components/finance/finance-ui');

const D = (dollars: number) => dollars * 100; // dollars -> cents shorthand

function ngtAcceptanceResult() {
  const plans = parseDepositLines([
    'Back-to-Back Towns: $70,000 total — 7 × $10,000 (signing to 180 days)',
    'Dual Frontage & Street Towns: $80,000 total — 5 × $10,000 + 2 × $15,000 (to 180 days)',
    "30' Detached: $100,000 total — $10K + $15K + $15K + $20K × 3 (to 150 days)",
    "37' Detached: $120,000 total — $10K + $20K × 3 + $25K × 2 (to 150 days)",
  ]).plans;
  const built = buildDepositMilestones(plans, D(559990), '2026-11-06', "30' Detached");
  return calculatePurchase({
    priceCents: D(559990),
    priceBasis: 'unknown',
    intent: 'END_USER',
    depositMilestones: built.milestones,
    depositAlternativePlans: built.alternativePlans,
    depositPerPlanTotals: built.perPlanTotals,
    fundsCents: D(150000),
    fundsDate: '2026-11-06',
    paidDeposits: [],
    plannedDownPct: 20,
    monthlyContributionCents: null,
    reserveCents: null,
    ratePct: 4.79,
    amortYears: 25,
    monthlyCosts: { taxCents: D(450), condoFeesCents: D(0), utilitiesCents: D(200), insuranceCents: D(150), otherCents: D(0) },
    closingAdjustments: {},
    firstTimeBuyer: false,
    occupancyDate: '2027-11-01',
    finalClosingDate: '2027-12-01',
    closingDateStatus: 'estimated',
    occupancyDateStatus: 'estimated',
    startDate: '2026-11-06',
    incentives: [],
  });
}

describe('down-payment slider math', () => {
  it('20% of $559,990 is $111,998.00 (the NGT acceptance down payment)', () => {
    expect(downPaymentCentsFromPct(D(559990), 20)).toBe(D(111998));
  });

  it('converts dollars back to a percentage (1 decimal)', () => {
    expect(downPaymentPctFromCents(D(559990), D(111998))).toBe(20);
    expect(downPaymentPctFromCents(D(559990), D(55999))).toBe(10);
  });

  it('clamps the percentage to 0–100 and returns null without a price', () => {
    expect(downPaymentCentsFromPct(D(559990), 150)).toBe(D(559990));
    expect(downPaymentCentsFromPct(D(559990), -5)).toBe(0);
    expect(downPaymentCentsFromPct(null, 20)).toBeNull();
    expect(downPaymentPctFromCents(null, D(1000))).toBeNull();
  });

  it('slider round-trip: pct → cents → pct stays 20', () => {
    const cents = downPaymentCentsFromPct(D(559990), 20);
    expect(downPaymentPctFromCents(D(559990), cents)).toBe(20);
  });
});

describe('headline verdict (answer first, engine figures only)', () => {
  it('NGT acceptance: cash $194,472 + all-in monthly $3,352', () => {
    const result = ngtAcceptanceResult();
    // Engine figures first — the verdict must read THESE, never literals.
    // v1.3.0: the cash figure includes $72,798.70 HST payable on top of
    // the $559,990 price (basis unknown → assumed exclusive), so the
    // $150,000 funds now fall $44,471.50 short after closing.
    expect(result.totalPurchaseCashCents).toBe(19447150);
    expect(result.monthlyOwnership.totalCents).toBe(335225);
    expect(result.monthlyOwnership.mortgageCents).toBe(255225);
    // Phase A (F02): the 30' schedule is six instalments — the next
    // milestone is the $10,000 first instalment, with no published day.
    expect(result.nextMilestone?.amountCents).toBe(D(10000));
    expect(result.nextMilestone?.dueDate).toBeNull();
    expect(result.postClosingFundsCents).toBe(-4447150);

    const verdict = buildVerdict(result);
    expect(verdict.headline).toBe('You need $194,472 in cash and about $3,352 a month.');
    expect(verdict.subline).toMatch(/mortgage plus the tax/);
  });

  it('monthly total unknown: headline uses the mortgage figure and points at Nidhi', () => {
    // Same purchase, but no monthly costs entered — total is unknown.
    const noMonthly = calculatePurchase({
      priceCents: D(559990),
      priceBasis: 'unknown',
      intent: 'END_USER',
      depositMilestones: [],
      fundsCents: D(150000),
      fundsDate: '2026-11-06',
      paidDeposits: [],
      plannedDownPct: 20,
      monthlyContributionCents: null,
      reserveCents: null,
      ratePct: 4.79,
      amortYears: 25,
      monthlyCosts: { taxCents: null, condoFeesCents: null, utilitiesCents: null, insuranceCents: null, otherCents: null },
      closingAdjustments: {},
      firstTimeBuyer: false,
      occupancyDate: null,
      finalClosingDate: null,
      startDate: null,
      incentives: [],
    });
    expect(noMonthly.monthlyOwnership.totalCents).toBeNull();
    expect(noMonthly.monthlyOwnership.mortgageCents).toBe(255225);
    const verdict = buildVerdict(noMonthly);
    expect(verdict.headline).toBe('You need $194,472 in cash and about $2,552 a month for the mortgage.');
    expect(verdict.subline).toMatch(/Ask Nidhi/);
  });

  it('no down payment: headline asks for it instead of showing Unknowns', () => {
    const result = ngtAcceptanceResult();
    const noDown = { ...result, totalPurchaseCashCents: null };
    const verdict = buildVerdict(noDown);
    expect(verdict.headline).toMatch(/Add your down payment/);
  });

  it('whole-dollar formatting rounds to the nearest dollar', () => {
    expect(formatWholeDollars(12167280)).toBe('$121,673');
    expect(formatWholeDollars(255225)).toBe('$2,552');
    expect(formatWholeDollars(null)).toBeNull();
  });
});

describe('Commercial → Purchase property-type reset (fix round)', () => {
  it('Commercial sets commercial; Purchase resets to residential', () => {
    expect(resolvePropertyTypeOnServiceChange('Commercial', 'residential')).toBe('commercial');
    expect(resolvePropertyTypeOnServiceChange('Purchase', 'commercial')).toBe('residential');
  });

  it('Commercial → Purchase → Commercial round-trips', () => {
    let t = resolvePropertyTypeOnServiceChange('Commercial', 'residential');
    t = resolvePropertyTypeOnServiceChange('Purchase', t);
    expect(t).toBe('residential');
    t = resolvePropertyTypeOnServiceChange('Commercial', t);
    expect(t).toBe('commercial');
  });

  it('every other residential service also resets commercial to residential', () => {
    for (const s of ['Purchase', 'Renewal', 'Refinance', 'Debt Consolidation', 'Self-Employed', 'New to Canada', 'Home Renovation', 'Investment']) {
      expect(resolvePropertyTypeOnServiceChange(s, 'commercial')).toBe('residential');
    }
  });

  it('a deliberately picked commercial type survives only until the service changes', () => {
    expect(resolvePropertyTypeOnServiceChange('Renewal', 'residential')).toBe('residential');
    expect(resolvePropertyTypeOnServiceChange('Commercial', 'commercial')).toBe('commercial');
  });
});

describe('rate default (no invented benchmark)', () => {
  it('a fresh draft has NO rate prefilled; amortization stays the standard 25', () => {
    const draft = emptyDraft();
    expect(draft.ratePct).toBeNull();
    expect(draft.amortYears).toBe(25);
  });
});
