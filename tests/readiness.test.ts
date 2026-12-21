import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ANSWERS,
  pricingPoints,
  rankedImprovements,
  readinessBreakdown,
  readinessSummary,
} from '../lib/readiness';

describe('sale-readiness score /100 (approved preview model)', () => {
  it('weights pricing 30 / condition 25 / presentation 25 / timing 20', () => {
    const b = readinessBreakdown(
      { condition: 'updated', presentation: 'photo-ready', timeline: 'now' },
      25,
    );
    expect(b).toMatchObject({ pricing: 30, condition: 25, presentation: 25, timing: 20, total: 100, partial: false });
  });

  it('under 8 comps: insufficient evidence, partial, capped at 70', () => {
    expect(pricingPoints(7)).toBeNull();
    expect(pricingPoints(8)).toBe(22);
    const b = readinessBreakdown(
      { condition: 'updated', presentation: 'photo-ready', timeline: 'now' },
      3,
    );
    expect(b.pricing).toBeNull();
    expect(b.partial).toBe(true);
    expect(b.total).toBe(70);
  });

  it('defaults score from answers + evidence', () => {
    // 22 pricing (8-11 comps) + 15 + 15 + 16
    expect(readinessBreakdown(DEFAULT_ANSWERS, 10).total).toBe(68);
  });

  it('ticking improvements done updates the score, capped per component', () => {
    const before = readinessBreakdown(DEFAULT_ANSWERS, 10);
    const after = readinessBreakdown(DEFAULT_ANSWERS, 10, new Set(['declutter', 'paint']));
    expect(after.total).toBe(before.total + 14);
    const maxed = readinessBreakdown(
      DEFAULT_ANSWERS, 25,
      new Set(rankedImprovements(DEFAULT_ANSWERS).map((i) => i.id)),
    );
    expect(maxed.condition).toBeLessThanOrEqual(25);
    expect(maxed.presentation).toBeLessThanOrEqual(25);
    expect(maxed.total).toBeLessThanOrEqual(100);
  });

  it('improvements are rule-based with effort/relative cost/impact, no dollar amounts', () => {
    const items = rankedImprovements({ condition: 'needs-work', presentation: 'needs-declutter', timeline: 'now' });
    expect(items[0].id).toBe('repairs');
    for (const i of items) {
      expect(['Low', 'Medium']).toContain(i.effort);
      expect(['$', '$$']).toContain(i.cost);
      expect(['High', 'Medium']).toContain(i.impact);
      expect(i.why).not.toMatch(/\$\d|worth more|sell faster/i);
    }
    const ready = rankedImprovements({ condition: 'updated', presentation: 'photo-ready', timeline: 'exploring' });
    expect(ready.map((i) => i.id)).toEqual(['curb']);
  });

  it('summary labels partial and carries no dollar claims', () => {
    const s = readinessSummary(DEFAULT_ANSWERS, 2);
    expect(s).toContain('partial');
    expect(s).not.toMatch(/\$\d/);
  });
});
