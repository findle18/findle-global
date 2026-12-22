import { describe, expect, it } from 'vitest';
import {
  compareCompleteness, completenessCsv, toCompletenessRow, validateFactEdits,
} from '../lib/seo-completeness';

const row = (over: Record<string, unknown>) => toCompletenessRow({
  id: 1, slug: 'x', title: 'X', city: 'Toronto', developer: 'Builder',
  selling_status: 'Selling', price_text: 'From $500,000', created_at: '2026-12-01',
  ...over,
} as never, 3);

describe('completeness priority', () => {
  it('Signup Phase 3: priority projects, then fewest facts (impressions not uploaded)', () => {
    const a = row({ title: 'A', city: 'Toronto', developer: null }); // top, selling, fewer
    const b = row({ title: 'B', city: 'Toronto' });
    const c = row({ title: 'C', city: 'Calgary', developer: null });
    const d = row({ title: 'D', city: 'Vaughan', selling_status: 'Coming Soon', developer: null });
    expect([b, c, d, a].sort(compareCompleteness).map((r) => r.title)).toEqual(['A', 'D', 'B', 'C']);
  });
  it('reports X/7, missing, price, floor plans', () => {
    const r = row({});
    expect(r.factsOnFile).toBeGreaterThanOrEqual(1);
    expect(r.missingFacts).toContain('Deposit structure');
    expect(r.hasPrice).toBe(true);
    expect(r.floorPlans).toBe(3);
    expect(completenessCsv([r])).toContain('/7');
  });
});

describe('fact edit validation', () => {
  it('requires source and source date per fact', () => {
    expect(validateFactEdits([{ key: 'occupancy', value: 'Occupancy 2028', source: '', sourceDate: '2026-12-01' }]))
      .toHaveProperty('error');
    expect(validateFactEdits([{ key: 'occupancy', value: 'Occupancy 2028', source: 'Builder sheet', sourceDate: '' }]))
      .toHaveProperty('error');
    expect(validateFactEdits([{ key: 'hst', value: 'maybe', source: 'Sheet', sourceDate: '2026-12-01' }]))
      .toHaveProperty('error');
    const ok = validateFactEdits([{ key: 'occupancy', value: 'Occupancy 2028', source: 'Builder sheet', sourceDate: '2026-12-01' }]);
    expect(ok).toHaveProperty('edits');
  });
});
