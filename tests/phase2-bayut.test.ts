import { describe, expect, it } from 'vitest';
import { parsePriceDollars, monthlyBreakdown, goodDealLabel } from '../lib/phase2-bayut';

describe('phase2-bayut', () => {
  it('parses prices honestly', () => {
    expect(parsePriceDollars('$899,000')).toBe(899000);
    expect(parsePriceDollars('~$899k')).toBe(899000);
    expect(parsePriceDollars('Contact for pricing')).toBeNull();
    expect(parsePriceDollars(null)).toBeNull();
  });
  it('monthly breakdown uses example assumptions', () => {
    const b = monthlyBreakdown(800000, { condoFee: 400, taxAnnual: 4800 })!;
    expect(b.down).toBe(160000);
    expect(b.payment).toBeGreaterThan(3000);
    expect(b.total).toBe(b.payment + 400 + 400);
    expect(monthlyBreakdown(0)).toBeNull();
  });
  it('good deal withheld under 8 comps or not below', () => {
    expect(goodDealLabel({ ok: false, compsUsed: 3, verdict: 'below' })).toBeNull();
    expect(goodDealLabel({ ok: true, compsUsed: 7, verdict: 'below' })).toBeNull();
    expect(goodDealLabel({ ok: true, compsUsed: 12, verdict: 'in-line' })).toBeNull();
    expect(goodDealLabel({ ok: true, compsUsed: 12, verdict: 'below', gapPct: -6 })).toContain('Good deal');
  });
});
