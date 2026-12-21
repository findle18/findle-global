import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { normalizeCityInput, cleanMlsSearchParams, mlsSearchHref } from '../lib/mls-filters';
import { classifyPriceEvidence } from '../lib/project-conflicts';
import { evaluateCandidate } from '../lib/project-matching';
import { SPECIALS, validateSpecial, isSpecialActive } from '../lib/specials';
import { fuzzyTextSearch, editDistance } from '../lib/directory-search';
import { runSearchBrain } from '../lib/search-brain';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

describe('rental city normalization + clean URL', () => {
  it('normalizes Brampton variants', () => {
    for (const v of ['brampton', 'BRAMPTON', ' Brampton ', 'Brampton, ON', 'Brampton Ontario', 'Bramptn'])
      expect(normalizeCityInput(v)).toBe('Brampton');
  });
  it('drops empties/defaults and q repeating city', () => {
    expect(cleanMlsSearchParams({ q: 'brampton', city: 'Brampton', max: '', beds: '', sort: 'new', view: 'list', shown: '18' }))
      .toEqual({ city: 'Brampton' });
    expect(mlsSearchHref('/rentals', { q: 'Brampton' })).toBe('/rentals?city=Brampton');
    expect(mlsSearchHref('/rentals', {})).toBe('/rentals');
  });
  it('rental page distinguishes error from zero', () => {
    const src = read('../app/rentals/page.tsx');
    expect(src).toContain('temporarily unavailable — this is not a zero result');
    expect(src).toContain('!res.error&&res.listings.length===0');
    expect(read('../app/mls/search.tsx')).toContain('AbortController');
    expect(read('../app/mls/search.tsx')).toContain('seq.current !== mySeq');
  });
});

describe('OpenFreeMap map (Dec 18: no Google)', () => {
  const src = read('../app/mls/map.tsx');
  it('Liberty primary, no Google script/key, retry, loop bounds, Sale/Lease/Sold tabs', () => {
    expect(src).toContain('tiles.openfreemap.org/styles/liberty');
    expect(src).toContain('hasGoogleKey = false');
    expect(src).not.toContain('maps.googleapis.com');
    expect(src).not.toContain('NEXT_PUBLIC_GOOGLE_MAPS_API_KEY');
    expect(src).not.toContain('NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN');
    expect(src).toContain('Retry map');
    expect(src).toContain("'Sale','/mls'");
    expect(src).toContain("'Lease','/rentals'");
    expect(src).toContain("'Sold','/mls/sold'");
    expect(src).not.toContain('De-Listed');
    expect(src).not.toContain('Math.min(...lngs)');
    expect(src).not.toMatch(/AIza[0-9A-Za-z_-]{10,}/);
  });
});

describe('search stack-overflow caps', () => {
  it('mega queries are capped, fuzzy still works', () => {
    expect(editDistance('a'.repeat(500), 'b'.repeat(500))).toBe(99);
    const rows = [{ title: 'Orchard Park' }, { title: 'Other' }];
    const out = fuzzyTextSearch(rows, 'orchid park ' + 'x'.repeat(5000), (r) => r.title, (r) => r.title);
    expect(Array.isArray(out.rows)).toBe(true);
    expect(runSearchBrain('townhomes in Brampton ' + 'y'.repeat(5000)).correctedQuery.length).toBeLessThanOrEqual(500);
  });
});

describe('specials validation + Honeyfield/Granite links', () => {
  it('all live seed specials validate (except expired demo date logic)', () => {
    for (const s of SPECIALS.filter((x) => x.id !== 'expired-demo-never-shown'))
      expect(validateSpecial(s, new Date('2026-12-18T12:00:00Z')), s.id).toEqual([]);
    expect(isSpecialActive(SPECIALS.find((s) => s.id === 'expired-demo-never-shown')!, new Date('2026-12-18T12:00:00Z'))).toBe(false);
  });
  it('Granite explores communities, Honeyfield requires city match', () => {
    const g = SPECIALS.find((s) => s.id === 'granite-hst-savings')!;
    expect(g.matchMode).toBe('directory');
    expect(g.ctaLabel).toContain('Explore communities');
    const h = SPECIALS.find((s) => s.id === 'honeyfield-townes-hst')!;
    expect(h.requireCityMatch).toBe(true);
    expect(h.directoryQuery).toBe('Honeyfield Townes II');
  });
  it('invalid promo never active', () => {
    const bad = { ...SPECIALS[0], badge: 'Up to $999K OFF' };
    expect(validateSpecial(bad).length).toBeGreaterThan(0);
    expect(isSpecialActive(bad, new Date('2026-12-18T12:00:00Z'))).toBe(false);
  });
});

describe('price classification single source', () => {
  it('TBA is possible-only, conflict is confirm-required', () => {
    expect(classifyPriceEvidence('Pricing TBA')).toMatchObject({ kind: 'tba', confirmRequired: true, exactDollars: null });
    expect(classifyPriceEvidence('From $800,000', ['Homes from $700,000'])).toMatchObject({ kind: 'conflict', confirmRequired: true });
    expect(classifyPriceEvidence('From $800,000')).toMatchObject({ kind: 'exact', exactDollars: 800000 });
  });
  it('Rolling Woods TBA shape never confirms budget; Cornerstone conflict shape possible only', () => {
    const criteria = { city: 'Brampton', maxPrice: 900000, minBeds: 3, propertyType: 'town' as const, statusStage: 'ALL' };
    const rw = evaluateCandidate({ title: 'Rolling Woods', city: 'Brampton', price_text: 'Pricing TBA', beds_text: '3 Bed', highlights: ['Townhomes'] }, criteria);
    expect(rw.verdict).toBe('possible-match');
    expect(rw.criteria.find((c) => c.key === 'price')?.status).toBe('unknown');
    const cs = evaluateCandidate({ title: 'Cornerstone', city: 'Brampton', price_text: 'From $800,000', beds_text: '3 Bed', highlights: ['Townhomes from $700,000'] }, criteria);
    expect(cs.verdict).toBe('possible-match');
    expect(cs.criteria.find((c) => c.key === 'price')?.detail).toContain('confirm');
  });
});

describe('foreclosures cache/perf', () => {
  it('shared cache + in-flight dedupe + 600s revalidate', () => {
    const src = read('../lib/foreclosures.ts');
    expect(src).toContain('inFlight');
    expect(src).toContain('serveCached');
    expect(read('../app/foreclosures/page.tsx')).toContain('revalidate = 600');
  });
});
