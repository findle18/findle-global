import { describe, expect, it } from 'vitest';
import {
  classifySubtype,
  homeReportEstimate,
  parseHomeReportFacts,
  selectHomeReportComps,
  type HomeReportCompRow,
  type HomeReportFacts,
} from '../lib/home-report';

const facts: HomeReportFacts = {
  address: '123 Example Street',
  city: 'Brampton',
  type: 'Detached',
  beds: 4,
  baths: 3,
  sqft: 2000,
  postalCode: 'L6Y 6H4',
};

const row = (i: number, over: Partial<HomeReportCompRow> = {}): HomeReportCompRow => ({
  listing_key: `K${i}`,
  listing_id: `MLS${i}`,
  address: `${200 + i} Comparable Avenue`,
  city: 'Brampton',
  list_price: 900000 + i * 10000,
  beds: 4,
  baths: 3,
  building_area_total: 2000,
  property_sub_type: 'Detached',
  list_office_name: 'Example Brokerage',
  postal_code: 'L6Y 6H4',
  city_region: 'Bram West',
  ...over,
});

describe('home report facts', () => {
  it('parses confirmed facts with unit', () => {
    const f = parseHomeReportFacts({ ...facts, unit: '1204' });
    expect(f?.unit).toBe('1204');
    expect(f?.type).toBe('Detached');
  });
  it('rejects missing/invalid facts (no number path)', () => {
    expect(parseHomeReportFacts({ ...facts, city: '' })).toBeNull();
    expect(parseHomeReportFacts({ ...facts, type: 'Castle' })).toBeNull();
    expect(parseHomeReportFacts({ ...facts, beds: 0 })).toBeNull();
    expect(parseHomeReportFacts(null)).toBeNull();
  });
});

describe('home report comps', () => {
  it('classifies semi before detached', () => {
    expect(classifySubtype('Semi-Detached')).toBe('Semi-Detached');
    expect(classifySubtype('Detached')).toBe('Detached');
    expect(classifySubtype('Condo Townhouse')).toBe('Townhouse');
    expect(classifySubtype(null)).toBeNull();
  });
  it('excludes wrong type, low price and the subject itself', () => {
    const rows = [
      row(1),
      row(2, { property_sub_type: 'Semi-Detached' }),
      row(3, { list_price: 1000 }),
      row(4, { address: '123 Example Street, Brampton' }),
    ];
    expect(selectHomeReportComps(facts, rows).map((c) => c.key)).toEqual(['K1']);
  });
  it('withholds any number under 8 comps', () => {
    const r = homeReportEstimate(facts, Array.from({ length: 7 }, (_, i) => row(i)));
    expect(r.estimate).toBeNull();
    expect(r.compsFound).toBe(7);
    expect(r.reason).toContain('Not enough verified data');
    expect(r.comps).toEqual([]);
  });
  it('shows an asking-basis range only at 8+ comps, no verdict/likely', () => {
    const r = homeReportEstimate(facts, Array.from({ length: 12 }, (_, i) => row(i)));
    expect(r.estimate).not.toBeNull();
    expect(r.estimate?.basis).toBe('asking');
    expect(r.estimate?.compsUsed).toBeGreaterThanOrEqual(8);
    expect(r.estimate!.low).toBeLessThan(r.estimate!.high);
    expect(r.reason).toContain('asking prices');
    expect(r.reason).toContain('not closed sale prices');
    expect(JSON.stringify(r)).not.toContain('verdict');
    expect(JSON.stringify(r)).not.toContain('likely');
    expect(r.comps[0].brokerage).toBe('Example Brokerage');
    expect(r.comps[0].askingPrice).toBeGreaterThan(50000);
  });
});
