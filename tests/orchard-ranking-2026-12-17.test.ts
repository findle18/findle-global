import { describe, expect, it } from 'vitest';
import { fuzzyTextSearch } from '../lib/directory-search';
import { regionRank } from '../lib/province';

const rows = [
  { title: 'Water Street by the Park', developer: 'Orchard Park Properties', city: 'Kelowna' },
  { title: 'Orchard Park', developer: 'Caivan', city: 'Caledon' },
  { title: 'Orchard South', developer: 'Treasure Hill', city: 'Clarington' },
];
const textOf = (r: (typeof rows)[number]) => `${r.title} ${r.developer} ${r.city}`;
const rankOf = (r: (typeof rows)[number]) => regionRank(r.city);

describe('Orchard ranking (Sam Dec 17)', () => {
  it.each(['Orchard', 'Orchard Park'])('%s shows Orchard Park Caledon first', (q) => {
    const out = fuzzyTextSearch(rows, q, textOf, (r) => r.title, rankOf);
    expect(out.rows[0].title).toBe('Orchard Park');
    expect(out.rows[0].city).toBe('Caledon');
  });
  it('Orchid / Orchid park fuzzy shows Caledon first, Kelowna developer match after', () => {
    for (const q of ['Orchid', 'Orchid park']) {
      const out = fuzzyTextSearch(rows, q, textOf, (r) => r.title, rankOf);
      expect(out.rows[0].city).toBe('Caledon');
      expect(out.didYouMean).toBe('Orchard Park');
    }
  });
  it('region order GTA+surrounding < Ontario < other provinces', () => {
    expect(regionRank('Caledon')).toBeLessThan(regionRank('Ottawa'));
    expect(regionRank('Ottawa')).toBeLessThan(regionRank('Kelowna'));
    expect(regionRank('Toronto')).toBe(0);
  });
});
