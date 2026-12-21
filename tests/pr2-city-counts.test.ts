import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import { CITY_CONTENT } from '../lib/city-content';
import { cleanCuratedParagraphs, hasStaleCount, liveLocalContext } from '../lib/city-stats-copy';
import type { CityPageData } from '../lib/city-page';

describe('PR2 city counts: one query, one as-of', () => {
  it('no curated paragraph that renders carries a hardcoded count (all cities)', () => {
    for (const [key, c] of Object.entries(CITY_CONTENT)) {
      for (const para of [...cleanCuratedParagraphs(c.intro), ...cleanCuratedParagraphs(c.localContext)]) {
        expect(hasStaleCount(para), `${key}: ${para.slice(0, 80)}`).toBe(false);
      }
      if (c.sellingNote && !hasStaleCount(c.sellingNote)) expect(c.sellingNote).toBeTruthy();
      if (c.thirdFaq && !hasStaleCount(c.thirdFaq.a)) expect(c.thirdFaq.a).toBeTruthy();
    }
  });

  it('Brampton Dec 1 local-context (52 projects) is filtered out', () => {
    const paras = cleanCuratedParagraphs(CITY_CONTENT.BRAMPTON.localContext);
    expect(paras.join(' ')).not.toContain('52 projects');
  });

  it('generated local context uses the live total + one as-of date', () => {
    const data = {
      cityName: 'Brampton', total: 64,
      statusCounts: { SELLING: 40, COMING_SOON: 10, REGISTRATION: 0, SOLD_OUT: 0, ON_HOLD: 0, CANCELLED: 0, RESALE: 0 },
      homeTypes: [{ type: 'town', label: 'Townhomes', labelSingular: 'Townhome', count: 11 }],
      medianPrice: 881400, trackerPricedCount: 50, tbaCount: 14,
      depositInfoCount: 7, builders: [{ name: 'Royal Pine Homes', count: 5 }],
    } as unknown as CityPageData;
    const text = liveLocalContext(data, 'December 19, 2026');
    expect(text).toContain('64 pre-construction projects');
    expect(text).toContain('December 19, 2026');
    expect(text).not.toContain('52');
  });

  it('city template renders no Dec 1 as-of / stale Ontario typical', () => {
    const src = fs.readFileSync('app/futuristic-city/FuturisticCity.tsx', 'utf8');
    const rendered = src.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    expect(rendered).not.toContain('December 1, 2026');
    expect(rendered).not.toContain('51 projects');
    expect(rendered).not.toContain('curated.depositFaq');
  });
});
