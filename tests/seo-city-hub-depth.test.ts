import { describe, expect, it } from 'vitest';
import {
  TOP10_CITY_SLUGS,
  depositTotalPercent,
  nearestCities,
  occupancyTimeline,
  specialsForCity,
  type CityPoint,
} from '../lib/city-hub-depth';

describe('SEO round 4 Phase 5 city hub depth', () => {
  it('gates to exactly the top 10 cities', () => {
    expect([...TOP10_CITY_SLUGS].sort()).toEqual([
      'brampton', 'caledon', 'hamilton', 'markham', 'milton',
      'mississauga', 'oakville', 'ottawa', 'toronto', 'vaughan',
    ]);
  });

  it('reads only a stated total deposit percentage', () => {
    expect(depositTotalPercent(['5% on signing', '15% total over 365 days'])).toBe('15%');
    expect(depositTotalPercent(['Total deposit: 10%'])).toBe('10%');
    expect(depositTotalPercent(['5% on signing', '$20,000 in 30 days'])).toBeNull();
    expect(depositTotalPercent([])).toBeNull();
    expect(depositTotalPercent(null)).toBeNull();
  });

  it('counts occupancy years only from published occupancy lines', () => {
    const t = occupancyTimeline([
      { highlights: ['Estimated occupancy Spring 2027'] },
      { highlights: ['Tentative closing Fall 2027'] },
      { highlights: ['Occupancy 2028'] },
      { highlights: ['Occupancy TBA'] },
      { highlights: [] },
    ]);
    expect(t.byYear).toEqual([
      { year: 2027, count: 2 },
      { year: 2028, count: 1 },
    ]);
    expect(t.published).toBe(3);
    expect(t.notPublished).toBe(2);
  });

  it('matches specials by named place, including community (City)', () => {
    const specials = [
      { city: 'Brampton' },
      { city: 'Stittsville (Ottawa)' },
      { city: 'Guelph / Elora' },
    ];
    expect(specialsForCity(specials, 'ottawa')).toHaveLength(1);
    expect(specialsForCity(specials, 'brampton')).toHaveLength(1);
    expect(specialsForCity(specials, 'vaughan')).toHaveLength(0);
  });

  it('nearest cities stay in-province and exclude self', () => {
    const points: CityPoint[] = [
      { slug: 'vaughan', name: 'Vaughan', province: 'Ontario', lat: 43.84, lng: -79.51 },
      { slug: 'toronto', name: 'Toronto', province: 'Ontario', lat: 43.7, lng: -79.42 },
      { slug: 'markham', name: 'Markham', province: 'Ontario', lat: 43.86, lng: -79.34 },
      { slug: 'calgary', name: 'Calgary', province: 'Alberta', lat: 51.05, lng: -114.07 },
    ];
    const near = nearestCities(points, 'vaughan', 4);
    expect(near.map((p) => p.slug)).toEqual(['markham', 'toronto']);
    expect(nearestCities(points, 'nowhere')).toEqual([]);
  });
});
