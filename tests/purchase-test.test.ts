import { describe, expect, it } from 'vitest';
import { estimateFromComps, isNeighbourhoodComp, financeTest, purchaseVerdict, type CompHome } from '../lib/purchase-test';

const comp = (i: number, price: number): CompHome => ({
  key: `c${i}`, price, beds: 3, baths: 2, sqft: 1500,
  lat: 43.73 + i * 0.001, lng: -79.76, address: `${i} Comp St`, brokerage: 'Test Brokerage', mls: `W${i}`,
});
const subject = { key: 's', price: 800000, beds: 3, baths: 2, sqft: 1500, lat: 43.73, lng: -79.76, city: 'Brampton' };

describe('estimateFromComps', () => {
  it('withholds estimate under 8 comps', () => {
    const e = estimateFromComps(subject, [comp(1, 790000), comp(2, 810000)]);
    expect(e.ok).toBe(false); expect(e.likely).toBeUndefined();
  });
  it('range + likely from 12 comps, verdict in-line', () => {
    const comps = Array.from({ length: 12 }, (_, i) => comp(i, 760000 + i * 8000));
    const e = estimateFromComps(subject, comps);
    expect(e.ok).toBe(true);
    expect(e.low!).toBeLessThan(e.likely!); expect(e.high!).toBeGreaterThan(e.likely!);
    expect(e.likely!).toBeGreaterThan(760000); expect(e.likely!).toBeLessThan(860000);
  });
  it('neighbourhood only: far/other-area comps excluded', () => {
    const far={...comp(99,500000),lat:43.9,lng:-79.9,neighbourhood:'Other'};
    expect(isNeighbourhoodComp({...subject,neighbourhood:'Lionhead'},far)).toBe(false);
    const comps=[...Array.from({length:10},(_,i)=>({...comp(i,1100000+i*5000),neighbourhood:'Lionhead'})),far];
    const e=estimateFromComps({...subject,price:1199900,neighbourhood:'Lionhead'},comps);
    expect(e.ok).toBe(true); expect(e.likely!).toBeGreaterThan(1000000); expect(e.scope).toContain('Neighbourhood only');
  });
  it('withholds when only citywide comps', () => {
    const comps=Array.from({length:12},(_,i)=>({...comp(i,700000),lat:43.9+i*0.01,lng:-79.9}));
    expect(estimateFromComps(subject,comps).ok).toBe(false);
  });
  it('flags asking above range', () => {
    const comps = Array.from({ length: 10 }, (_, i) => comp(i, 600000 + i * 5000));
    expect(estimateFromComps(subject, comps).verdict).toBe('above');
  });
});

describe('financeTest math (independent spot-checks)', () => {
  const base = { price: 700000, down: 70000, ratePct: 5, amortYears: 25, firstTimeBuyer: false,
    toronto: false, legal: 2000, incomeAnnual: 160000, otherDebtsMonthly: 0,
    taxAnnual: 5600, heatMonthly: 150, condoFeeMonthly: 0, cashAvailable: 120000,
    rentMonthly: 2700, vacancyPct: 5, expensesMonthly: 150 };
  it('CMHC 10% down on $700k = $19,530 (Ratehub worked example)', () => {
    expect(financeTest(base).cmhcPremium).toBe(19530);
    expect(financeTest(base).mortgage).toBe(649530);
  });
  it('payment Canadian semi-annual: $649,530 at 5%/25y ≈ $3,778', () => {
    expect(Math.abs(financeTest(base).payment - 3778)).toBeLessThan(3);
  });
  it('Ontario LTT on $700k = $10,475; Toronto doubles', () => {
    expect(financeTest(base).ontarioLtt).toBe(10475);
    expect(financeTest({ ...base, toronto: true }).torontoLtt).toBe(10475);
  });
  it('first-time rebate caps at $4,000', () => {
    expect(financeTest({ ...base, firstTimeBuyer: true }).lttRebate).toBe(4000);
  });
  it('minimum down $700k = $45,000; $1.6M = $320,000', () => {
    expect(financeTest(base).minDown).toBe(45000);
    expect(financeTest({ ...base, price: 1600000 }).minDown).toBe(320000);
  });
  it('qualifying rate = contract+2 with 5.25 floor', () => {
    expect(financeTest(base).qualifyingRate).toBe(7);
    expect(financeTest({ ...base, ratePct: 3 }).qualifyingRate).toBe(5.25);
  });
  it('cash to close = down + LTT + legal', () => {
    expect(financeTest(base).cashToClose).toBe(70000 + 10475 + 2000);
  });
});

describe('purchaseVerdict', () => {
  it('below-range + comfortable ratios + reserve = Buy', () => {
    const comps = Array.from({ length: 12 }, (_, i) => comp(i, 880000 + i * 6000));
    const est = estimateFromComps(subject, comps);
    const f = financeTest({ price: 800000, down: 160000, ratePct: 4.79, amortYears: 25,
      firstTimeBuyer: false, toronto: false, legal: 2000, incomeAnnual: 220000,
      otherDebtsMonthly: 0, taxAnnual: 6400, heatMonthly: 150, condoFeeMonthly: 0,
      cashAvailable: 260000, rentMonthly: 0, vacancyPct: 5, expensesMonthly: 150 });
    expect(purchaseVerdict(est, f).label).toBe('Buy');
  });
});
