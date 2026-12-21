// tests/finance.test.ts — FND-003 (HST) + FND-004 (deposit schedule) + mortgage/LTT/CMHC.
// All money in integer cents. Run with: npm test  (vitest run)
import { describe, it, expect } from 'vitest';
import {
  parsePriceBasis,
  parsePriceCents,
  hstRebate,
  ontarioHstRebateTiersCents,
  monthlyMortgagePaymentCents,
  ontarioLandTransferTaxCents,
  firstTimeBuyerRebateCents,
  cmhcPremiumCents,
  closingCostsCents,
  computeDepositSchedule,
  dollarsToCents,
} from '../lib/finance';

const D = (dollars: number) => dollars * 100; // dollars -> cents shorthand

describe('parsePriceBasis — FND-003', () => {
  it.each([
    ['From $794,990 (net of HST rebate)', 'net'],
    ['From $799,106 (net of HST rebate)', 'net'],
    ['Towns from $969,018; detached from $1,237,990 (after HST rebate)', 'net'],
    ['From $369,153 (net of the HST rebate)', 'net'],
    ['From $789,900 (incl. HST rebate)', 'inclusive'],
    ['From $1,499,990 (incl. HST)', 'inclusive'],
    ['From $594,990 (inclusive of HST)', 'inclusive'],
    ['Price includes HST', 'inclusive'],
    ['From $759,990 (excl. HST)', 'exclusive'],
    ['From $800,000 plus HST', 'exclusive'],
    ['From $800,000', 'unknown'],
    ['', 'unknown'],
    [null, 'unknown'],
    [undefined, 'unknown'],
  ])('"%s" -> %s', (text, expected) => {
    expect(parsePriceBasis(text as string)).toBe(expected);
  });

  it('classifies all 11 live HST rows from c21_portal_listings', () => {
    const rows: [string, string][] = [
      ['Abacot Hill', 'From $1,499,990 (incl. HST)'],
      ['Derry Lane', 'From $794,990 (net of HST rebate)'],
      ['Five Oaks', 'From $799,106 (net of HST rebate)'],
      ['Founders Walk', 'From $759,990 (excl. HST)'],
      ['Meadowvale Brooks', 'From $1,219,990 (net of HST rebate)'],
      ['North Hill', 'From $789,900 (incl. HST rebate)'],
      ['Poet & Perth Towns', 'From $369,153 (net of HST rebate)'],
      ['Preserve North', 'Towns from $969,018; detached from $1,237,990 (after HST rebate)'],
      ['St Davids Collection', 'From $879,637 (net of HST rebate)'],
      ['TIDRA', 'From $594,990 (incl. HST)'],
      ['Vallybrooke Townhomes', 'From $888,990 (net of HST rebate)'],
    ];
    const got = rows.map(([title, text]) => [title, parsePriceBasis(text)]);
    expect(got.filter(([, b]) => b === 'net')).toHaveLength(7); // 6x "net of" + Preserve North "after"
    expect(got.filter(([, b]) => b === 'inclusive')).toHaveLength(3);
    expect(got.filter(([, b]) => b === 'exclusive')).toHaveLength(1);
    expect(got.filter(([, b]) => b === 'unknown')).toHaveLength(0);
  });
});

describe('parsePriceCents', () => {
  it('parses the first dollar amount', () => {
    expect(parsePriceCents('From $794,990 (net of HST rebate)')).toBe(D(794990));
    expect(parsePriceCents('Towns from $969,018; detached from $1,237,990')).toBe(D(969018));
    expect(parsePriceCents('$1,499,990')).toBe(D(1499990));
  });
  it('returns null for non-prices', () => {
    expect(parsePriceCents('Coming soon')).toBeNull();
    expect(parsePriceCents('TBA')).toBeNull();
    expect(parsePriceCents('')).toBeNull();
    expect(parsePriceCents(null)).toBeNull();
    expect(parsePriceCents('$0')).toBeNull();
  });
});

describe('hstRebate — FND-003', () => {
  it('Derry Lane $794,990 net -> $0 additional rebate (both intents)', () => {
    for (const intent of ['END_USER', 'INVESTOR'] as const) {
      const r = hstRebate(D(794990), 'net', intent);
      expect(r.rebateCents).toBe(0);
      expect(r.hstCents).toBe(0);
      expect(r.explanation).toMatch(/already net of the HST rebate/);
    }
  });

  it('Five Oaks $799,106 net -> $0 additional rebate', () => {
    expect(hstRebate(D(799106), 'net').rebateCents).toBe(0);
  });

  it('inclusive $794,990 -> $91,459 HST component (= price - price/1.13)', () => {
    const r = hstRebate(D(794990), 'inclusive');
    expect(r.hstCents).toBe(9145903); // $91,459.03
    expect(r.rebateCents).toBe(9145903);
    expect(r.basisKnown).toBe(true);
  });

  it('exclusive $794,990 -> $103,349 HST (price x 13%) and full rebate', () => {
    const r = hstRebate(D(794990), 'exclusive');
    expect(r.hstCents).toBe(10334870); // $103,348.70
    expect(r.rebateCents).toBe(10334870);
  });

  it('investor intent caps the rebate at $30,000', () => {
    expect(hstRebate(D(794990), 'exclusive', 'INVESTOR').rebateCents).toBe(D(30000));
    expect(hstRebate(D(794990), 'net', 'INVESTOR').rebateCents).toBe(0);
  });

  it('rebate tiers: $1.2M exclusive -> $130,000 cap', () => {
    expect(hstRebate(D(1200000), 'exclusive').rebateCents).toBe(D(130000));
  });

  it('rebate tiers: $1.6M exclusive -> sliding $99,714.29', () => {
    expect(hstRebate(D(1600000), 'exclusive').rebateCents).toBe(9971429);
  });

  it('rebate tiers: $2M exclusive -> $24,000 floor', () => {
    expect(hstRebate(D(2000000), 'exclusive').rebateCents).toBe(D(24000));
  });

  it('rebate tiers: $1M boundary is full HST; $1,000,001 is capped', () => {
    expect(ontarioHstRebateTiersCents(D(1000000), D(130000))).toBe(D(130000));
    expect(ontarioHstRebateTiersCents(D(1000001), D(130000.13))).toBe(D(130000));
  });

  it('unknown basis computes as exclusive but flags basisKnown false', () => {
    const r = hstRebate(D(794990), 'unknown');
    expect(r.rebateCents).toBe(10334870);
    expect(r.basisKnown).toBe(false);
    expect(r.explanation).toMatch(/not stated/);
  });

  it('zero / negative / malformed prices -> $0, never NaN', () => {
    expect(hstRebate(0, 'exclusive').rebateCents).toBe(0);
    expect(hstRebate(-500, 'exclusive').rebateCents).toBe(0);
    expect(hstRebate(NaN, 'exclusive').rebateCents).toBe(0);
    expect(hstRebate(Infinity, 'exclusive').rebateCents).toBe(0);
  });
});

describe('computeDepositSchedule — FND-004', () => {
  // The builder's own defaults: $5,000 signing + top-up to 5% + 3 x 5%.
  const DEFAULTS = [
    { kind: 'dollars' as const, value: 5000 },
    { kind: 'topup' as const, value: 5 },
    { kind: 'percent' as const, value: 5 },
    { kind: 'percent' as const, value: 5 },
    { kind: 'percent' as const, value: 5 },
  ];

  it('at $799,990 rows sum EXACTLY to the total ($159,998.00 = 20.0%)', () => {
    const s = computeDepositSchedule(D(799990), DEFAULTS);
    expect(s.totalCents).toBe(15999800);
    expect(s.rows.reduce((sum, r) => sum + r.amountCents, 0)).toBe(s.totalCents);
    expect(s.totalPct).toBeCloseTo(20, 10);
    expect(s.rows.map((r) => r.amountCents)).toEqual([
      500000, 3499950, 3999950, 3999950, 3999950,
    ]);
  });

  it('row 2 "Balance to 5%" is the true top-up: $34,999.50, not a full 5%', () => {
    const s = computeDepositSchedule(D(799990), DEFAULTS);
    expect(s.rows[1].amountCents).toBe(3499950); // $34,999.50
    // Running totals are exact too (no $84,999 vs $85,000 drift).
    expect(s.rows.map((r) => r.runningCents)).toEqual([
      500000, 3999950, 7999900, 11999850, 15999800,
    ]);
  });

  it('final instalment is the residual plug: rows always sum to total', () => {
    // $1,000.01 split 50/50: exact halves are 50,000.5c each; naive rounding
    // would give [50,001, 50,001] = 100,002c, one cent over the total.
    const s = computeDepositSchedule(D(1000.01), [
      { kind: 'percent', value: 50 },
      { kind: 'percent', value: 50 },
    ]);
    expect(s.totalCents).toBe(100001);
    expect(s.rows.map((r) => r.amountCents)).toEqual([50001, 50000]);
    expect(s.rows.reduce((sum, r) => sum + r.amountCents, 0)).toBe(s.totalCents);
  });

  it('top-up floors at $0 when prior payments already exceed the target', () => {
    const s = computeDepositSchedule(D(100000), [
      { kind: 'dollars', value: 6000 },
      { kind: 'topup', value: 5 },
      { kind: 'percent', value: 5 },
    ]);
    expect(s.rows[1].amountCents).toBe(0);
    expect(s.totalCents).toBe(1100000);
  });

  it('zero / negative / malformed price -> percent rows $0; flat dollars row still pays', () => {
    for (const price of [0, -100, NaN, Infinity]) {
      const s = computeDepositSchedule(price, DEFAULTS);
      // The $5,000 signing row is a flat dollars amount, independent of price.
      expect(s.rows[0].amountCents).toBe(500000);
      expect(s.rows.slice(1).every((r) => r.amountCents === 0)).toBe(true);
      expect(s.totalCents).toBe(500000);
      expect(s.totalPct).toBe(0);
    }
  });

  it('huge price stays exact in integer cents', () => {
    const s = computeDepositSchedule(D(25000000), DEFAULTS);
    expect(s.totalCents).toBe(500000000);
    expect(s.rows.reduce((sum, r) => sum + r.amountCents, 0)).toBe(s.totalCents);
  });
});

describe('monthlyMortgagePaymentCents — Canadian semi-annual compounding', () => {
  it('$500,000 at 5%, 25yr -> $2,908.02/mo', () => {
    expect(monthlyMortgagePaymentCents(D(500000), 5, 25)).toBe(290802);
  });

  it('$640,000 at 4.79%, 25yr -> $3,646.13/mo (semi-annual, not monthly-compounded $3,663.49)', () => {
    expect(monthlyMortgagePaymentCents(D(640000), 4.79, 25)).toBe(364613);
  });

  it('zero rate -> principal / n', () => {
    expect(monthlyMortgagePaymentCents(D(600000), 0, 25)).toBe(200000);
  });

  it('zero / negative / malformed inputs -> 0', () => {
    expect(monthlyMortgagePaymentCents(0, 5, 25)).toBe(0);
    expect(monthlyMortgagePaymentCents(-100, 5, 25)).toBe(0);
    expect(monthlyMortgagePaymentCents(D(500000), 5, 0)).toBe(0);
    expect(monthlyMortgagePaymentCents(D(500000), NaN, 25)).toBe(166667); // NaN rate -> 0% path: $500,000 / 300
    expect(monthlyMortgagePaymentCents(NaN, 5, 25)).toBe(0);
  });
});

describe('ontarioLandTransferTaxCents', () => {
  it.each([
    [0, 0],
    [55000, 27500], // $275.00
    [400000, 447500], // $4,475.00
    [1000000, 1647500], // $16,475.00
    [2500000, 4897500], // $48,975.00
    [100000000, 248647500], // $2,486,475.00
  ])('$%s -> %s cents', (price, expected) => {
    expect(ontarioLandTransferTaxCents(D(price))).toBe(expected);
  });

  it('negative / NaN price -> 0', () => {
    expect(ontarioLandTransferTaxCents(-1)).toBe(0);
    expect(ontarioLandTransferTaxCents(NaN)).toBe(0);
  });

  it('first-time buyer rebate caps at $4,000', () => {
    expect(firstTimeBuyerRebateCents(ontarioLandTransferTaxCents(D(794990)))).toBe(D(4000));
    expect(firstTimeBuyerRebateCents(D(275))).toBe(D(275)); // below cap: full LTT
    expect(firstTimeBuyerRebateCents(0)).toBe(0);
  });
});

describe('cmhcPremiumCents', () => {
  it('$600K, 10% down -> 3.1% of $540,000 = $16,740', () => {
    expect(cmhcPremiumCents(D(600000), 10)).toBe(1674000);
  });

  it('20%+ down -> $0', () => {
    expect(cmhcPremiumCents(D(600000), 20)).toBe(0);
    expect(cmhcPremiumCents(D(600000), 50)).toBe(0);
  });

  it('5% down (LTV 95) -> 4.0% of $570,000 = $22,800', () => {
    expect(cmhcPremiumCents(D(600000), 5)).toBe(2280000);
  });

  it('15% down (LTV 85) -> 2.8% of $510,000 = $14,280', () => {
    expect(cmhcPremiumCents(D(600000), 15)).toBe(1428000);
  });

  it('invalid inputs -> 0', () => {
    expect(cmhcPremiumCents(0, 10)).toBe(0);
    expect(cmhcPremiumCents(D(600000), -5)).toBe(0);
    expect(cmhcPremiumCents(D(600000), NaN)).toBe(0);
  });
});

describe('closingCostsCents', () => {
  it('$794,990 first-time buyer: LTT $12,374.80 - $4,000 + $2,000 = $10,374.80', () => {
    const c = closingCostsCents(D(794990), true);
    expect(c.landTransferTaxCents).toBe(1237480);
    expect(c.lttRebateCents).toBe(D(4000));
    expect(c.legalAndDisbursementsCents).toBe(D(2000));
    expect(c.estimatedClosingCents).toBe(1037480);
  });

  it('non-first-time buyer gets no rebate', () => {
    const c = closingCostsCents(D(794990), false);
    expect(c.lttRebateCents).toBe(0);
    expect(c.estimatedClosingCents).toBe(1437480);
  });
});

describe('dollarsToCents', () => {
  it('rounds half cents and rejects bad input', () => {
    expect(dollarsToCents(10.5)).toBe(1050);
    expect(dollarsToCents(0.07)).toBe(7);
    expect(dollarsToCents(0)).toBe(0);
    expect(dollarsToCents(-5)).toBe(0);
    expect(dollarsToCents(NaN)).toBe(0);
  });
});
