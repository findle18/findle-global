import { describe, expect, it } from 'vitest';
import { fuzzyTextSearch, editDistance } from '../lib/directory-search';
import { searchByTitle } from '../lib/title-search';

const rows = [
  { title: 'Orchard Park', developer: 'Example', city: 'Brampton' },
  { title: 'Marquis Ravine Freehold Townhomes by Landmark', developer: 'Landmark', city: 'Edmonton' },
  { title: 'Five Oaks', developer: 'Example', city: 'Oakville' },
];
const textOf = (r: (typeof rows)[number]) => `${r.title} ${r.developer} ${r.city}`;

describe('fuzzy directory search (Sam Dec 17)', () => {
  it('Orchid park finds Orchard Park with did-you-mean', () => {
    const out = fuzzyTextSearch(rows, 'Orchid park', textOf, (r) => r.title);
    expect(out.rows.map((r) => r.title)).toEqual(['Orchard Park']);
    expect(out.didYouMean).toBe('Orchard Park');
  });
  it('exact search unchanged, no suggestion', () => {
    const out = fuzzyTextSearch(rows, 'Orchard Park', textOf, (r) => r.title);
    expect(out.rows).toHaveLength(1);
    expect(out.didYouMean).toBeNull();
  });
  it('nonsense finds nothing', () => {
    expect(fuzzyTextSearch(rows, 'zzzzqq', textOf, (r) => r.title).rows).toEqual([]);
  });
  it('edit distance orchid/orchard = 2', () => {
    expect(editDistance('orchid', 'orchard')).toBe(2);
  });
});

describe('FindleGPT title search generic phrase (Sam Dec 17)', () => {
  it('freehold townhome in Brampton does not hijack to Edmonton title', async () => {
    let orArg = '';
    const supabase = {
      from: () => ({
        select: () => ({
          or: (arg: string) => {
            orArg = arg;
            return { limit: async () => ({ data: [] }) };
          },
        }),
      }),
    };
    const out = await searchByTitle(supabase as never, 'Show me 3-bed freehold townhome in Brampton under $900k');
    expect(out).toEqual([]);
    expect(orArg).not.toContain('freehold');
    expect(orArg).not.toContain('brampton');
  });
  it('named project phrase still searches', async () => {
    let orArg = '';
    const supabase = {
      from: () => ({
        select: () => ({
          or: (arg: string) => {
            orArg = arg;
            return { limit: async () => ({ data: [{ id: '1', slug: 'five-oaks', title: 'Five Oaks', city: 'Oakville' }] }) };
          },
        }),
      }),
    };
    const out = await searchByTitle(supabase as never, 'What is the price of Five Oaks?');
    expect(orArg).toContain('five oaks');
    expect(out[0].matchScore).toBeGreaterThanOrEqual(60);
  });
});
