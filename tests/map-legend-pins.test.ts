import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('map legend/pins fix (Dec 14, 2026 preview)', () => {
  it('mls/rentals map: legend names sale/rent/precon/sold + approx, info box, draw, near me', () => {
    const map = read('app/mls/map.tsx');
    for (const t of ['Sale', 'Lease', 'Pre-con', 'Sold · sign in', 'homes mapped', 'Draw area', 'Near me', 'View home', 'text-allow-overlap\': false', 'MAP_STYLE_FALLBACKS'])
      expect(map).toContain(t);
    expect(read('app/mls/ui.tsx')).toContain("kind={sold?'sold':rental?'rental':'sale'}");
  });
  it('homepage map: same legend language, no label overlap, info box', () => {
    const home = read('app/cinematic/HomeMap.tsx');
    for (const t of ['Sale', 'Lease', 'Pre-construction', 'Sold · sign in', 'approximate city-level pin', 'hm-info', "'text-allow-overlap':false"])
      expect(home).toContain(t);
  });
  it('homepage map API labels city-level pins with ~, never exact-looking', () => {
    const route = read('app/api/mls/map/route.ts');
    expect(route).toContain('pinLabel(l.ListPrice,{rental,approximate:approx'); // ~ via pinLabel, R2 tiers
    expect(route).toContain('sqft:l.LivingArea');
    expect(route).toContain('resolvePin');
  });
});
