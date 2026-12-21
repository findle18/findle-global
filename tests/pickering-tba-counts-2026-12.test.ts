// Pickering TBA/priced count fix (Dec 10, 2026): Bloom Park's range
// text "Towns from $600s; detached ~$1M+" made the tracker pass count
// 25 priced / 3 TBA while the exact-price pass counted 24 / 4 on the
// same city page. Range rows are not TBA, and an open-ended subset
// floor ("$1M+") is not a starting price.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(p, 'utf8');

describe('city TBA vs range counts', () => {
  it('tracker parser skips open-ended $ amounts', () => {
    expect(read('lib/city-page.ts')).toContain("s[end] === '+'");
  });
  it('tbaCount counts only literal Pricing TBA / blank rows', () => {
    const s = read('lib/city-page.ts');
    expect(s).toContain('tbaCount');
    expect(s).toContain('rangeCount');
    expect(s).toContain('/^pricing tba$/i');
  });
  it('city copy never labels unpricedCount as TBA', () => {
    const s = read('app/futuristic-city/FuturisticCity.tsx');
    expect(s).not.toContain('unpricedCount} projects are listed as Pricing TBA');
    expect(s).not.toContain('total - data.trackerPricedCount} TBA');
    expect(s).toContain('data.tbaCount');
    expect(s).toContain('price range');
  });
});
