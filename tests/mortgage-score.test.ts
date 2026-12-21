// tests/mortgage-score.test.ts — Mortgage CRM score engine (Phase 1).
// All money in integer cents. Run with:
//   npx vitest run tests/mortgage-score.test.ts
//
// Rules verified 2026-11-27 (see lib/mortgage-score.ts header):
//   Down-payment tiers — Sam's rule, verbatim (Ratehub.ca guide).
//   CMHC bands 4.00% / 3.10% / 2.80% + 0.20% 30-year surcharge.
//   Stress test — OSFI Guideline B-20 MQR: max(contract + 2%, 5.25%).
//   GDS 39% / TDS 44% — CMHC limits.
import { describe, it, expect } from 'vitest';
import {
  minDownPaymentCents,
  cmhcPremiumRate,
  monthlyPaymentCents,
  stressTestRateBps,
  gdsRatioPct,
  tdsRatioPct,
  maxMortgageCents,
  qualifyScore,
} from '../lib/mortgage-score';
import { monthlyMortgagePaymentCents } from '../lib/finance';

const D = (dollars: number) => dollars * 100;

describe('minDownPaymentCents — Sam\'s tier rule, verbatim', () => {
  it('$500,000 -> 5% = $25,000', () => {
    expect(minDownPaymentCents(D(500000))).toBe(D(25000));
  });
  it('$700,000 -> 5% of first $500,000 + 10% of $200,000 = $45,000', () => {
    expect(minDownPaymentCents(D(700000))).toBe(D(45000));
  });
  it('$1,500,000 -> 20% = $300,000', () => {
    expect(minDownPaymentCents(D(1500000))).toBe(D(300000));
  });
  it('$2,000,000 -> 20% = $400,000', () => {
    expect(minDownPaymentCents(D(2000000))).toBe(D(400000));
  });
  it('tier edges: $500,001 and $1,499,999', () => {
    expect(minDownPaymentCents(D(500001))).toBe(2_500_010);
    expect(minDownPaymentCents(D(1499999))).toBe(12_499_990);
  });
});

describe('cmhcPremiumRate — verified bands (basis points)', () => {
  it('5% and 9.99% down -> 400bp (4.00%)', () => {
    expect(cmhcPremiumRate(5, 25, false)).toBe(400);
    expect(cmhcPremiumRate(9.99, 25, false)).toBe(400);
  });
  it('10% and 14.99% down -> 310bp (3.10%)', () => {
    expect(cmhcPremiumRate(10, 25, false)).toBe(310);
    expect(cmhcPremiumRate(14.99, 25, false)).toBe(310);
  });
  it('15% and 19.99% down -> 280bp (2.80%)', () => {
    expect(cmhcPremiumRate(15, 25, false)).toBe(280);
    expect(cmhcPremiumRate(19.99, 25, false)).toBe(280);
  });
  it('20%+ down -> 0 (not required); under 5% -> 0 (not insurable)', () => {
    expect(cmhcPremiumRate(20, 25, false)).toBe(0);
    expect(cmhcPremiumRate(25, 25, false)).toBe(0);
    expect(cmhcPremiumRate(4.99, 25, false)).toBe(0);
  });
  it('+0.20% for an eligible 30-year amortization: 10% down -> 330bp', () => {
    expect(cmhcPremiumRate(10, 30, true)).toBe(330);
    expect(cmhcPremiumRate(10, 30, false)).toBe(310);
    expect(cmhcPremiumRate(10, 25, true)).toBe(310);
    // No surcharge when no premium applies at all.
    expect(cmhcPremiumRate(20, 30, true)).toBe(0);
  });
});

describe('$700,000 worked example — matches the /finance canonical figures', () => {
  // Ratehub / lib/finance canonical: $700,000, minimum down $45,000
  // (6.43%), CMHC premium $26,200 (4.00% of $655,000), total mortgage
  // $681,200. See tests/finance-cmhc.test.ts.
  it('qualifyScore: premium $26,200, financed mortgage $681,200', () => {
    const score = qualifyScore({
      priceCents: D(700000),
      downPaymentCents: D(45000),
      contractRateBps: 479,
      amortizationYears: 25,
      annualIncomeCents: D(200000),
      monthlyDebtsCents: 0,
      propertyTaxMonthlyCents: D(400),
      heatMonthlyCents: D(150),
    });
    expect(score.minDownPaymentCents).toBe(D(45000));
    expect(score.cmhcPremiumCents).toBe(D(26200));
    expect(score.stressRateBps).toBe(679);
    // Monthly payment at the contract rate on the FINANCED mortgage
    // ($681,200 at 4.79% / 25yr, Canadian compounding) = $3,880.85.
    expect(score.monthlyPaymentCents).toBe(388085);
    expect(score.monthlyPaymentCents).toBe(
      monthlyPaymentCents(D(681200), 479, 25),
    );
  });
  it('monthlyPaymentCents agrees with lib/finance on the financed mortgage', () => {
    expect(monthlyPaymentCents(D(681200), 479, 25)).toBe(
      monthlyMortgagePaymentCents(D(681200), 4.79, 25),
    );
    expect(monthlyPaymentCents(D(681200), 479, 25)).toBe(388085);
  });
});

describe('stressTestRateBps — OSFI MQR: max(contract + 2%, 5.25%)', () => {
  it('4.79% contract -> 6.79% qualifying rate', () => {
    expect(stressTestRateBps(479)).toBe(679);
  });
  it('3.00% contract -> floor wins at 5.25%', () => {
    expect(stressTestRateBps(300)).toBe(525);
  });
  it('floor boundary: 3.25% -> 5.25%; 3.26% -> 5.26%', () => {
    expect(stressTestRateBps(325)).toBe(525);
    expect(stressTestRateBps(326)).toBe(526);
  });
});

describe('gdsRatioPct / tdsRatioPct — CMHC 39% / 44% limits', () => {
  // Hand-computed: $120,000/yr income = $10,000/mo. Payment $3,500 +
  // tax $400 + heat $150 = $4,050 -> GDS 40.5%. Debts $500 -> TDS 45.5%.
  const input = {
    monthlyMortgagePaymentCents: D(3500),
    propertyTaxMonthlyCents: D(400),
    heatMonthlyCents: D(150),
    grossAnnualIncomeCents: D(120000),
    monthlyDebtsCents: D(500),
  };
  it('GDS 40.5% and TDS 45.5% on the known input', () => {
    expect(gdsRatioPct(input)).toBeCloseTo(40.5, 5);
    expect(tdsRatioPct(input)).toBeCloseTo(45.5, 5);
  });
  it('unknown heating cost -> null, never a figure built on an invented number', () => {
    expect(gdsRatioPct({ ...input, heatMonthlyCents: null })).toBeNull();
    expect(tdsRatioPct({ ...input, heatMonthlyCents: null })).toBeNull();
  });
  it('zero income -> null', () => {
    expect(gdsRatioPct({ ...input, grossAnnualIncomeCents: 0 })).toBeNull();
  });
});

describe('maxMortgageCents — TDS at or under 44% at the stress rate', () => {
  // Hand-computed: $10,000/mo income, 44% = $4,400 budget; debts $500
  // + tax $400 + heat $150 leaves a $3,350/mo stress payment, which at
  // 6.79% / 25yr supports $487,273.52.
  const input = {
    grossAnnualIncomeCents: D(120000),
    monthlyDebtsCents: D(500),
    propertyTaxMonthlyCents: D(400),
    heatMonthlyCents: D(150),
    stressRateBps: 679,
    amortizationYears: 25,
  };
  it('largest principal for a $3,350/mo stress payment', () => {
    expect(maxMortgageCents(input)).toBe(48727352);
  });
  it('round-trips: the payment on that principal at the stress rate is $3,350', () => {
    const max = maxMortgageCents(input);
    expect(monthlyPaymentCents(max, 679, 25)).toBe(D(3350));
    const tds = tdsRatioPct({
      monthlyMortgagePaymentCents: monthlyPaymentCents(max, 679, 25),
      propertyTaxMonthlyCents: D(400),
      heatMonthlyCents: D(150),
      grossAnnualIncomeCents: D(120000),
      monthlyDebtsCents: D(500),
    });
    expect(tds).not.toBeNull();
    expect(tds as number).toBeLessThanOrEqual(44);
  });
  it('debts that already eat the whole TDS budget -> $0', () => {
    expect(maxMortgageCents({ ...input, monthlyDebtsCents: D(5000) })).toBe(0);
  });
  it('unknown heating cost -> $0, never a ceiling built on a guess', () => {
    expect(maxMortgageCents({ ...input, heatMonthlyCents: null })).toBe(0);
  });
});

describe('qualifyScore — verdicts and estimate-only labelling', () => {
  const strong = {
    priceCents: D(700000),
    downPaymentCents: D(140000),
    contractRateBps: 479,
    amortizationYears: 25,
    annualIncomeCents: D(200000),
    monthlyDebtsCents: 0,
    propertyTaxMonthlyCents: D(400),
    heatMonthlyCents: D(150),
  };
  it('strong file: 20% down, high income -> strong, no premium', () => {
    const score = qualifyScore(strong);
    expect(score.verdict).toBe('strong');
    expect(score.cmhcPremiumCents).toBe(0);
    expect(score.gds).not.toBeNull();
    expect(score.gds as number).toBeLessThanOrEqual(39);
    expect(score.tds as number).toBeLessThanOrEqual(44);
  });
  it('needs-work: income too low for the ratios', () => {
    const score = qualifyScore({ ...strong, annualIncomeCents: D(60000) });
    expect(score.verdict).toBe('needs-work');
    expect(score.tds as number).toBeGreaterThan(44);
  });
  it('needs-work: down payment below the minimum', () => {
    const score = qualifyScore({ ...strong, downPaymentCents: D(20000) });
    expect(score.verdict).toBe('needs-work');
  });
  it('borderline: heating cost unknown -> ratios unavailable, never strong', () => {
    const score = qualifyScore({ ...strong, heatMonthlyCents: null });
    expect(score.gds).toBeNull();
    expect(score.tds).toBeNull();
    expect(score.verdict).toBe('borderline');
  });
  it('every note is labelled an estimate and none promises an approval', () => {
    const score = qualifyScore(strong);
    expect(score.notes.length).toBeGreaterThan(0);
    for (const note of score.notes) {
      expect(note.startsWith('Estimate only')).toBe(true);
    }
    expect(JSON.stringify(score.notes)).not.toMatch(
      /you are approved|guaranteed approval|pre-approved/i,
    );
  });
});
