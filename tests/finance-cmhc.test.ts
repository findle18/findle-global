// tests/finance-cmhc.test.ts — CMHC premium bands + down-payment
// scenarios (Defects 6–7, Nov 27, 2026). Bands verified against
// Ratehub.ca's mortgage down payment guide, checked November 27, 2026:
// 5%–9.99% down -> 4.00%; 10%–14.99% -> 3.10%; 15%–19.99% -> 2.80%;
// 20%+ -> not required. All money in integer cents.
import { describe, it, expect } from 'vitest';
import {
  cmhcPremiumCents,
  cmhcPremiumBreakdownCents,
  downPaymentScenariosCents,
  minimumDownPaymentCents,
} from '../lib/finance';

const D = (dollars: number) => dollars * 100;

describe('cmhcPremiumCents — verified bands', () => {
  it('$700,000 at 5% down -> 4.00% of $665,000 = $26,600', () => {
    expect(cmhcPremiumCents(D(700000), 5)).toBe(D(26600));
  });
  it('$700,000 at 6.43% down -> 4.00% of $655,000 = $26,200 (Ratehub example, dollar-based)', () => {
    // $45,000 down on $700,000: the premium is computed from the exact
    // dollars, not the rounded 6.43% — see cmhcPremiumBreakdownCents.
    expect(cmhcPremiumBreakdownCents(D(700000), D(45000))?.basePremiumCents).toBe(D(26200));
  });
  it('$700,000 at 10% down -> 3.10% of $630,000 = $19,530 (Ratehub example)', () => {
    expect(cmhcPremiumCents(D(700000), 10)).toBe(D(19530));
  });
  it('$700,000 at 15% down -> 2.80% of $595,000 = $16,660 (Ratehub example)', () => {
    expect(cmhcPremiumCents(D(700000), 15)).toBe(D(16660));
  });
  it('$700,000 at 20% down -> not required ($0)', () => {
    expect(cmhcPremiumCents(D(700000), 20)).toBe(0);
  });
  it('band edges: 9.99% -> 4.00% ($36,004), 10% -> 3.10% ($27,900), 14.99% -> 3.10% ($26,353.10), 15% -> 2.80% ($23,800)', () => {
    expect(cmhcPremiumCents(D(1000000), 9.99)).toBe(3_600_400);
    expect(cmhcPremiumCents(D(1000000), 10)).toBe(D(27900));
    expect(cmhcPremiumCents(D(1000000), 14.99)).toBe(2_635_310);
    expect(cmhcPremiumCents(D(1000000), 15)).toBe(D(23800));
  });
});

describe('cmhcPremiumBreakdownCents — full breakdown + 30-year surcharge', () => {
  it('$700,000 / 10% down -> $19,530 premium, $649,530 total mortgage', () => {
    const b = cmhcPremiumBreakdownCents(D(700000), D(70000));
    expect(b).not.toBeNull();
    expect(b?.loanCents).toBe(D(630000));
    expect(b?.rateBp).toBe(310);
    expect(b?.basePremiumCents).toBe(D(19530));
    expect(b?.surchargeCents).toBe(0);
    expect(b?.totalPremiumCents).toBe(D(19530));
    expect(b?.totalMortgageCents).toBe(D(649530));
    expect(b?.required).toBe(true);
    expect(b?.notInsurable).toBe(false);
  });
  it('30-year surcharge adds 0.20% of the loan: $700,000 / 10% -> +$1,260, total $20,790', () => {
    const b = cmhcPremiumBreakdownCents(D(700000), D(70000), { thirtyYearSurcharge: true });
    expect(b?.surchargeCents).toBe(D(1260));
    expect(b?.totalPremiumCents).toBe(D(20790));
    expect(b?.totalMortgageCents).toBe(D(650790));
  });
  it('30-year surcharge does not apply at 20% down (no premium at all)', () => {
    const b = cmhcPremiumBreakdownCents(D(700000), D(140000), { thirtyYearSurcharge: true });
    expect(b?.required).toBe(false);
    expect(b?.totalPremiumCents).toBe(0);
    expect(b?.totalMortgageCents).toBe(D(560000));
  });
  it('down under 5% is flagged not insurable', () => {
    const b = cmhcPremiumBreakdownCents(D(700000), D(21000));
    expect(b?.notInsurable).toBe(true);
    expect(b?.required).toBe(false);
  });
  it('invalid inputs return null', () => {
    expect(cmhcPremiumBreakdownCents(0, D(10000))).toBeNull();
    expect(cmhcPremiumBreakdownCents(D(700000), D(700000))).toBeNull();
  });
});

describe('downPaymentScenariosCents — Ratehub worked example, $700,000', () => {
  it('matches Ratehub\'s four rows exactly', () => {
    const rows = downPaymentScenariosCents(D(700000));
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual({
      label: 'Minimum (6.43%)',
      downPct: expect.closeTo(6.428571, 5),
      downCents: D(45000),
      premiumCents: D(26200),
      totalMortgageCents: D(681200),
    });
    expect(rows[1].downCents).toBe(D(70000));
    expect(rows[1].premiumCents).toBe(D(19530));
    expect(rows[1].totalMortgageCents).toBe(D(649530));
    expect(rows[2].downCents).toBe(D(105000));
    expect(rows[2].premiumCents).toBe(D(16660));
    expect(rows[2].totalMortgageCents).toBe(D(611660));
    expect(rows[3].downCents).toBe(D(140000));
    expect(rows[3].premiumCents).toBe(0);
    expect(rows[3].totalMortgageCents).toBe(D(560000));
  });
  it('$1,500,000: the minimum IS 20%, so it appears once, labelled minimum', () => {
    const rows = downPaymentScenariosCents(D(1500000));
    expect(rows).toHaveLength(3);
    expect(rows[0].label).toMatch(/^Minimum/);
    expect(rows[0].downCents).toBe(D(300000));
    expect(rows[0].premiumCents).toBe(0);
  });
  it('$500,000: minimum is 5%, four distinct rows', () => {
    const rows = downPaymentScenariosCents(D(500000));
    expect(rows).toHaveLength(4);
    expect(rows[0].downCents).toBe(D(25000));
    expect(rows[0].premiumCents).toBe(D(19000));
  });
  it('minimumDownPaymentCents edges', () => {
    expect(minimumDownPaymentCents(D(500000))).toBe(D(25000));
    expect(minimumDownPaymentCents(D(500001))).toBe(2_500_010);
    expect(minimumDownPaymentCents(D(1499999))).toBe(12_499_990);
    expect(minimumDownPaymentCents(D(1500000))).toBe(D(300000));
  });
});
