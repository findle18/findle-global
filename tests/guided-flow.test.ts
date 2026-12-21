import { describe, expect, it } from 'vitest';
import {
  EMPTY_GUIDED_INTENT,
  GUIDED_JOURNEY_KEY,
  evaluateGuidedRow,
  guidedCompleteness,
  guidedIntakeUrl,
  guidedShortlistUrl,
  loadGuidedJourney,
  parseGuidedIntent,
  parseGuidedJourney,
  rankGuidedRows,
  saveGuidedJourney,
  serializeGuidedJourney,
  type GuidedIntent,
  type GuidedRow,
} from '../lib/guided-flow';

const intent = (patch: Partial<GuidedIntent>): GuidedIntent => ({
  ...EMPTY_GUIDED_INTENT,
  ...patch,
});

const row = (patch: Partial<GuidedRow>): GuidedRow => ({
  id: 'c21-00000000-0000-4000-8000-000000000001',
  title: 'Test Towns',
  city: 'Brampton',
  developer: 'Builder',
  price_text: 'From $699,990',
  price_basis: 'net',
  beds_text: '3 - 4 bedrooms',
  sqft_text: '1,400 - 2,000 sqft',
  selling_status: 'Selling',
  depositPublished: true,
  occupancyLines: ['Estimated occupancy Fall 2028'],
  highlights: ['Townhomes'],
  ...patch,
});

describe('guided intent parse/serialize', () => {
  it('round-trips through the shortlist URL, omitting empties', () => {
    const full = intent({
      city: 'Brampton',
      maxPrice: 900_000,
      type: 'town',
      timeline: 'by-2028',
      purpose: 'investor',
    });
    const url = guidedShortlistUrl(full);
    expect(url).toBe(
      '/shortlist?city=Brampton&maxPrice=900000&type=town&timeline=by-2028&purpose=investor',
    );
    expect(parseGuidedIntent(new URLSearchParams(url.split('?')[1]))).toEqual(full);
    expect(guidedShortlistUrl(EMPTY_GUIDED_INTENT)).toBe('/shortlist');
    expect(guidedIntakeUrl(full)).toContain('/?guided=1&city=Brampton');
  });

  it('drops invalid values instead of guessing', () => {
    const parsed = parseGuidedIntent({
      city: 'Anywhere in Ontario',
      maxPrice: 'not-a-price',
      type: 'castle',
      timeline: 'whenever',
      purpose: 'flipper',
    });
    expect(parsed.city).toBeNull();
    expect(parsed.maxPrice).toBeNull();
    expect(parsed.type).toBeNull();
    expect(parsed.timeline).toBeNull();
    expect(parsed.purpose).toBeNull();
    expect(parseGuidedIntent({ city: 'anywhere' }).city).toBeNull();
    expect(parseGuidedIntent({ maxPrice: '10' }).maxPrice).toBeNull();
  });
});

describe('guided journey persistence', () => {
  it('serializes under the versioned key and re-validates on load', () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
    saveGuidedJourney(store, intent({ city: 'Milton', maxPrice: 750_000 }), 'shortlist');
    expect(data.has(GUIDED_JOURNEY_KEY)).toBe(true);
    const loaded = loadGuidedJourney(store);
    expect(loaded?.intent.city).toBe('Milton');
    expect(loaded?.step).toBe('shortlist');
  });

  it('rejects junk and strips invalid stored fields', () => {
    expect(parseGuidedJourney('not json')).toBeNull();
    expect(parseGuidedJourney(null)).toBeNull();
    const tampered = serializeGuidedJourney(intent({ city: 'Milton' }), 'intake').replace(
      '"Milton"',
      '"Milton"',
    );
    const parsed = parseGuidedJourney(
      JSON.stringify({
        version: 1,
        intent: { city: 'Milton', maxPrice: -5, type: 'castle' },
        step: 'bogus',
      }),
    );
    expect(parsed?.intent).toEqual(intent({ city: 'Milton' }));
    expect(parsed?.step).toBe('intake');
    expect(parseGuidedJourney(tampered)?.intent.city).toBe('Milton');
  });
});

describe('guided ranking honesty', () => {
  it('never relaxes city, budget, type or timeline', () => {
    const brief = intent({
      city: 'Brampton',
      maxPrice: 900_000,
      type: 'town',
      timeline: 'by-2028',
    });
    expect(evaluateGuidedRow(row({ city: 'Milton' }), brief).verdict).toBe('excluded');
    expect(
      evaluateGuidedRow(row({ price_text: 'From $999,990' }), brief).verdict,
    ).toBe('excluded');
    expect(
      evaluateGuidedRow(
        row({ title: 'Test Condos', highlights: ['Condos'], beds_text: '1 - 2 bedrooms' }),
        brief,
      ).verdict,
    ).toBe('excluded');
    expect(
      evaluateGuidedRow(row({ occupancyLines: ['Estimated occupancy 2030'] }), brief)
        .verdict,
    ).toBe('excluded');
  });

  it('starting price + type word does not confirm a layout in budget', () => {
    const brief = intent({ city: 'Brampton', maxPrice: 900_000, type: 'town' });
    const ranked = evaluateGuidedRow(row({}), brief);
    expect(ranked.verdict).toBe('possible');
    expect(ranked.unknowns.join(' ')).toContain('Model price needs confirmation');
    // Single-unit evidence is what confirms the pair.
    expect(evaluateGuidedRow(row({ unitPrice: 849_990 }), brief).verdict).toBe(
      'confirmed',
    );
    expect(evaluateGuidedRow(row({ unitPrice: 949_990 }), brief).verdict).toBe(
      'excluded',
    );
  });

  it('unproven type / price / occupancy are possible, never confirmed', () => {
    const brief = intent({ maxPrice: 900_000, type: 'town', timeline: 'by-2028' });
    const sparse = row({
      title: 'Mystery Project',
      highlights: [],
      beds_text: null,
      price_text: 'Pricing TBA',
      price_basis: null,
      depositPublished: false,
      occupancyLines: [],
    });
    const ranked = evaluateGuidedRow(sparse, brief);
    expect(ranked.verdict).toBe('possible');
    expect(ranked.unknowns.length).toBeGreaterThanOrEqual(3);
  });

  it('semi-detached does not confirm a detached brief', () => {
    const semi = row({
      title: 'Test Semis',
      highlights: ['Semi-detached homes'],
      beds_text: '3 bedrooms',
    });
    const ranked = evaluateGuidedRow(semi, intent({ type: 'detached' }));
    expect(ranked.verdict).toBe('possible');
  });

  it('sold-out / cancelled rows are excluded; purpose never filters', () => {
    expect(
      evaluateGuidedRow(row({ selling_status: 'Sold Out' }), EMPTY_GUIDED_INTENT)
        .verdict,
    ).toBe('excluded');
    const investor = evaluateGuidedRow(row({}), intent({ purpose: 'investor' }));
    const resident = evaluateGuidedRow(row({}), intent({ purpose: 'end-user' }));
    expect(investor.verdict).toBe(resident.verdict);
  });

  it('2029-plus timeline: straddling window is possible, earlier is excluded', () => {
    const brief = intent({ timeline: '2029-plus' });
    expect(
      evaluateGuidedRow(row({ occupancyLines: ['Occupancy 2029–2030'] }), brief).verdict,
    ).toBe('confirmed');
    expect(
      evaluateGuidedRow(row({ occupancyLines: ['Occupancy 2028–2030'] }), brief).verdict,
    ).toBe('possible');
    expect(
      evaluateGuidedRow(row({ occupancyLines: ['Occupancy Fall 2027'] }), brief).verdict,
    ).toBe('excluded');
  });

  it('complete-data rows rank first within confirmed and possible', () => {
    const brief = intent({ city: 'Brampton' });
    const sparse = row({
      id: 'sparse',
      price_text: 'Pricing TBA',
      price_basis: null,
      beds_text: null,
      depositPublished: false,
      occupancyLines: [],
      developer: null,
    });
    const complete = row({ id: 'complete' });
    const { confirmed, possible, excludedCount } = rankGuidedRows(
      [sparse, complete, row({ id: 'elsewhere', city: 'Milton' })],
      brief,
    );
    expect(excludedCount).toBe(1);
    expect(confirmed.map((r) => r.row.id)).toEqual(['complete', 'sparse']);
    expect(possible).toEqual([]);
    expect(guidedCompleteness(complete).score).toBeGreaterThan(
      guidedCompleteness(sparse).score,
    );
  });

  it('confirmed section is separated from possible', () => {
    const brief = intent({ city: 'Brampton', timeline: 'by-2028' });
    const { confirmed, possible } = rankGuidedRows(
      [row({ id: 'no-occ', occupancyLines: [] }), row({ id: 'has-occ' })],
      brief,
    );
    expect(confirmed.map((r) => r.row.id)).toEqual(['has-occ']);
    expect(possible.map((r) => r.row.id)).toEqual(['no-occ']);
  });
});
