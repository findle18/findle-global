import { describe, expect, it } from 'vitest';
import { monthlyMortgagePaymentCents, maxMortgageFromPaymentCents } from '../lib/mortgage';
import { monthlyMortgagePaymentCents as viaFinance } from '../lib/finance';
import { monthlyBreakdown } from '../lib/phase2-bayut';

describe('PR2 one Canadian mortgage formula', () => {
  it('spec test case: P=568,800 rate=4.79% n=300 -> $3,240.50', () => {
    expect(monthlyMortgagePaymentCents(56_880_000, 4.79, 25)).toBe(324_050);
  });
  it('finance re-export is the same function result', () => {
    expect(viaFinance(56_880_000, 4.79, 25)).toBe(324_050);
  });
  it('card breakdown (Arbor Grove $711,000, 20% down) matches project page $3,241/mo rounded', () => {
    const b = monthlyBreakdown(711_000)!;
    expect(b.mortgage).toBe(568_800);
    expect(b.payment).toBe(3241); // was 3256 with US rate/12
  });
  it('inverse round-trips', () => {
    const pay = monthlyMortgagePaymentCents(56_880_000, 4.79, 25);
    expect(Math.abs(maxMortgageFromPaymentCents(pay, 4.79, 25) - 56_880_000)).toBeLessThan(200);
  });
  it('invalid inputs return 0', () => {
    expect(monthlyMortgagePaymentCents(0, 4.79, 25)).toBe(0);
    expect(monthlyMortgagePaymentCents(100_000, Number.NaN, 0)).toBe(0);
  });
});
