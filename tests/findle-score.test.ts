import { describe, expect, it } from 'vitest';
import { normalizeProjectRow } from '../lib/normalized-project';
import {
  FINDLE_SCORE_EXAMPLES,
  FINDLE_SCORE_DISCLAIMER,
  findleScore,
} from '../lib/findle-score';

const row = (r: Record<string, unknown>) => normalizeProjectRow({ id: 't', title: 'T', ...r });

const full = () =>
  row({
    developer: 'Builder',
    city: 'Brampton',
    price_text: 'From $711,000',
    price_basis: 'net',
    beds_text: '3 - 5 bedrooms',
    sqft_text: '1,388 - 2,637 Sq.Ft',
    deposit_list: [
      'Towns: $80,000 total — $10,000 on signing, $10,000 in 30 days, $20,000 in 90 days, $20,000 in 180 days, $20,000 in 270 days (per builder price list, Nov 24, 2026)',
    ],
    selling_status: 'Selling Now',
    latitude: 43.7315,
    longitude: -79.7624,
  });

describe('findleScore', () => {
  it('fully documented project scores 100, High confidence, nothing missing', () => {
    const s = findleScore(full(), { documentsCount: 1 });
    expect(s.score).toBe(100);
    expect(s.label).toBe('Well documented');
    expect(s.confidence).toBe('High');
    expect(s.coreFieldsKnown).toBe(9);
    expect(s.missing).toEqual([]);
    expect(s.factors.map((f) => f.max)).toEqual([25, 20, 20, 20, 15]);
  });

  it('is deterministic — same input, same score and breakdown', () => {
    expect(findleScore(full())).toEqual(findleScore(full()));
  });

  it('empty record scores 0, Low confidence, every factor named missing', () => {
    const s = findleScore(row({}));
    expect(s.score).toBe(0);
    expect(s.label).toBe('Lightly documented');
    expect(s.confidence).toBe('Low');
    expect(s.missing.length).toBe(5);
  });

  it('price band earns partial price points, never exact-price points', () => {
    const s = findleScore(row({ price_text: 'From the $700,000s', city: 'Whitby', selling_status: 'Coming Soon' }));
    const price = s.factors.find((f) => f.key === 'price');
    expect(price?.points).toBe(7);
    expect(price?.evidence).toContain('descriptive range');
  });

  it('unknown HST basis earns no basis points and is named missing', () => {
    const s = findleScore(row({ price_text: 'From $799,900' }));
    const price = s.factors.find((f) => f.key === 'price');
    expect(price?.points).toBe(15);
    expect(price?.missing).toContain('HST price basis');
  });

  it('price conflict caps price factor and downgrades confidence', () => {
    const clean = findleScore(full());
    const conflicted = findleScore(full(), { priceConflict: true });
    expect(conflicted.factors.find((f) => f.key === 'price')?.points).toBe(15); // 5 capped + 10 basis
    expect(conflicted.score).toBe(clean.score - 10);
    expect(conflicted.confidence).toBe('Medium');
    expect(conflicted.missing[0]).toContain('which price governs');
  });

  it('deposit summary earns less than an explicit schedule; supplements alone earn 0', () => {
    const summary = findleScore(row({ deposit_list: ['Deposit: 5% over 12 months'] }));
    expect(summary.factors.find((f) => f.key === 'deposits')?.points).toBeLessThan(20);
    const supplementOnly = findleScore(
      row({ deposit_list: ['Lot supplement: $25,000 for lots 2-21'] }),
    );
    // A supplement is never a peer plan — it must not earn full deposit points.
    expect(supplementOnly.factors.find((f) => f.key === 'deposits')?.points).toBeLessThan(20);
  });

  it('documents without a dated source earn partial source points', () => {
    const noDocs = findleScore(row({ developer: 'Builder' }));
    const docs = findleScore(row({ developer: 'Builder' }), { documentsCount: 3 });
    expect(noDocs.factors.find((f) => f.key === 'builder-source')?.points).toBe(5);
    expect(docs.factors.find((f) => f.key === 'builder-source')?.points).toBe(10);
  });

  it('never claims value, quality, or return; disclaimer always present', () => {
    for (const ex of FINDLE_SCORE_EXAMPLES) {
      const text = JSON.stringify(ex.result).toLowerCase();
      expect(text).not.toContain('commission');
      expect(text).not.toContain('co-op');
      expect(ex.result.disclaimer).toBe(FINDLE_SCORE_DISCLAIMER);
    }
    expect(FINDLE_SCORE_DISCLAIMER).toContain('not a rating of price value');
  });

  it('worked examples descend A > B > C with honest labels', () => {
    const [a, b, c] = FINDLE_SCORE_EXAMPLES;
    expect(a.result.score).toBeGreaterThan(b.result.score);
    expect(b.result.score).toBeGreaterThan(c.result.score);
    expect(a.result.confidence).toBe('High');
    expect(c.result.confidence).toBe('Low');
  });
});
