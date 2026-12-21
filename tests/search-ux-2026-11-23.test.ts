// Search-UX pass (Nov 23, 2026): home-type awareness end-to-end,
// superlative ranking for AI answers, and the directory sort / price-
// range contract. Fixtures are shaped like live c21_portal_listings
// rows (the Ajax set mirrors the live catalogue on 2026-11-23, where
// "cheapest in Ajax" used to lead with a Pricing-TBA project).
import { describe, it, expect } from 'vitest';
import {
  parseFiltersDeterministic,
  emptySearchFilters,
  inferHomeType,
  normalizeHomeTypeValue,
  evaluateCandidate,
  sortRowsByIntent,
  startingPriceOf,
  maxSqftOf,
  parseDirectoryFilters,
  directoryFilterQuery,
  mergeDirectoryParams,
  type MatchableRow,
} from '../lib/project-matching';
import {
  detectSuperlativeIntent,
  composeSearchAnswer,
} from '../lib/answer-compose';

const det = (q: string) => parseFiltersDeterministic(q, emptySearchFilters());

describe('parse-search type extraction (deterministic ground truth)', () => {
  it('"condos in Mississauga under 600k" parses city, budget AND condo type', () => {
    const f = det('condos in Mississauga under 600k');
    expect(f.city).toBe('Mississauga');
    expect(f.maxPrice).toBe(600000);
    expect(f.propertyType).toBe('condo');
  });

  it('townhomes / detached parse to their families', () => {
    expect(det('townhomes in Brampton').propertyType).toBe('town');
    expect(det('detached homes in Oakville').propertyType).toBe('detached');
  });

  it('"semi-detached" parses as semi, never widened to detached', () => {
    expect(det('semi-detached in Brampton').propertyType).toBe('semi');
    expect(det('semis in Milton').propertyType).toBe('semi');
  });

  it('"stacked towns" parses as stacked, never widened to town', () => {
    expect(det('stacked towns in Toronto').propertyType).toBe('stacked');
  });

  it('normalizeHomeTypeValue maps synonyms and drops unknowns', () => {
    expect(normalizeHomeTypeValue('Townhouses')).toBe('town');
    expect(normalizeHomeTypeValue('semi-detached')).toBe('semi');
    expect(normalizeHomeTypeValue('castle')).toBeNull();
    expect(normalizeHomeTypeValue(null)).toBeNull();
  });
});

describe('inferHomeType — the shared inference every surface reads', () => {
  it('reads the type from the title', () => {
    expect(inferHomeType({ title: 'Maya Towns', beds_text: '2 - 3 bedrooms', price_text: 'From $619,990' })).toBe('town');
    expect(inferHomeType({ title: 'The Well Condos', beds_text: '1 - 3 bedrooms', price_text: 'From $500,000' })).toBe('condo');
  });

  it('reads the type from the price line when the title never names it (Rolling Woods shape)', () => {
    const rollingWoods: MatchableRow = {
      title: 'Rolling Woods',
      beds_text: '3 - 5 bedrooms',
      price_text: 'Townhomes from the $600,000s',
    };
    expect(inferHomeType(rollingWoods)).toBe('town');
  });

  it('narrow forms win over the broad families they contain', () => {
    expect(inferHomeType({ title: 'Stacked Towns at Crosstown', beds_text: 'Stacked towns' })).toBe('stacked');
    expect(inferHomeType({ title: 'Semi Collection', beds_text: 'Semi-detached', price_text: 'From $900,000' })).toBe('semi');
  });

  it('returns null when the listing names no type — never a default', () => {
    expect(inferHomeType({ title: 'Sunrise Meadows', beds_text: '3 bedrooms', price_text: 'From $700,000' })).toBeNull();
  });
});

describe('evaluateCandidate — semi / stacked criteria and price ranges', () => {
  const semiRow: MatchableRow = { title: 'Haven Semis', beds_text: 'Semi-detached', price_text: 'From $899,900', city: 'Brampton' };
  const townRow: MatchableRow = { title: 'Plain Towns', beds_text: '2 - 3 bedrooms', price_text: 'Towns from $650,000', city: 'Brampton' };
  const untypedRow: MatchableRow = { title: 'Mystery Project', beds_text: '3 bedrooms', price_text: 'From $700,000', city: 'Brampton' };

  it('a semi ask confirms a semi, excludes a plain town, and leaves an untyped row possible', () => {
    expect(evaluateCandidate(semiRow, { propertyType: 'semi' }).verdict).toBe('confirmed-match');
    expect(evaluateCandidate(townRow, { propertyType: 'semi' }).verdict).toBe('does-not-match');
    const unknown = evaluateCandidate(untypedRow, { propertyType: 'semi' });
    expect(unknown.verdict).toBe('possible-match');
    expect(unknown.missingLabels).toContain('Home type');
  });

  it('a price range excludes below-range and over-range, confirms inside', () => {
    const range = { minPrice: 500000, maxPrice: 750000 };
    expect(evaluateCandidate({ title: 'A', price_text: 'From $450,000' }, range).verdict).toBe('does-not-match');
    expect(evaluateCandidate({ title: 'B', price_text: 'From $600,000' }, range).verdict).toBe('confirmed-match');
    expect(evaluateCandidate({ title: 'C', price_text: 'From $800,000' }, range).verdict).toBe('does-not-match');
    expect(evaluateCandidate({ title: 'D', price_text: 'Pricing TBA' }, range).verdict).toBe('possible-match');
  });

  it('a min-price-only range keeps the $1M+ chip honest', () => {
    expect(evaluateCandidate({ title: 'E', price_text: 'From $1,200,000' }, { minPrice: 1000000 }).verdict).toBe('confirmed-match');
    expect(evaluateCandidate({ title: 'F', price_text: 'From $900,000' }, { minPrice: 1000000 }).verdict).toBe('does-not-match');
  });
});

// The live Ajax catalogue on 2026-11-23, newest first (pool order).
const AJAX: MatchableRow[] = [
  { title: 'Jax Condos', price_text: 'Pricing TBA', sqft_text: null, city: 'Ajax' },
  { title: 'North Gate Trails', price_text: 'From $559,990', sqft_text: '1,393 - 3,008 sqft', city: 'Ajax' },
  { title: 'Lake Pointe Condos', price_text: '$598,900', sqft_text: '480 - 1233 Sq.Ft', city: 'Ajax' },
  { title: 'Time in Ajax', price_text: '$619,990', sqft_text: '821 - 1089 Sq.Ft', city: 'Ajax' },
];

describe('sortRowsByIntent — superlative ranking with TBA deprioritized', () => {
  it('cheapest: priced ascending, the Pricing-TBA project last — never ranked as $0', () => {
    const sorted = sortRowsByIntent(AJAX, 'cheapest');
    expect(sorted.map((r) => r.title)).toEqual([
      'North Gate Trails',
      'Lake Pointe Condos',
      'Time in Ajax',
      'Jax Condos',
    ]);
    expect(startingPriceOf(sorted[0])).toBe(559990);
    expect(startingPriceOf(sorted[3])).toBeNull();
  });

  it('priciest: priced descending, TBA still last', () => {
    const sorted = sortRowsByIntent(AJAX, 'priciest');
    expect(sorted.map((r) => r.title)).toEqual([
      'Time in Ajax',
      'Lake Pointe Condos',
      'North Gate Trails',
      'Jax Condos',
    ]);
  });

  it('default browse (null intent): priced projects before Pricing-TBA, stable otherwise', () => {
    const sorted = sortRowsByIntent(AJAX, null);
    expect(sorted[0].title).toBe('North Gate Trails');
    expect(sorted[sorted.length - 1].title).toBe('Jax Condos');
  });

  it('largest: by the biggest published floor plan, unpublished size last', () => {
    const sorted = sortRowsByIntent(AJAX, 'largest');
    expect(sorted[0].title).toBe('North Gate Trails');
    expect(maxSqftOf(sorted[0])).toBe(3008);
    expect(sorted[sorted.length - 1].title).toBe('Jax Condos');
  });

  it('newest: pool order unchanged', () => {
    expect(sortRowsByIntent(AJAX, 'newest').map((r) => r.title)).toEqual(AJAX.map((r) => r.title));
  });

  it('a decade band ranks by its floor, not as unpriced', () => {
    expect(startingPriceOf({ title: 'X', price_text: 'Townhomes from the $600,000s' })).toBe(600000);
  });
});

describe('detectSuperlativeIntent + composeSearchAnswer lead line', () => {
  it('detects the ranking questions and ignores plain browsing', () => {
    expect(detectSuperlativeIntent('Which is the cheapest project in Ajax?')).toBe('cheapest');
    expect(detectSuperlativeIntent('What is the most affordable townhome in Brampton?')).toBe('cheapest');
    expect(detectSuperlativeIntent('Show me the newest launches in Vaughan')).toBe('newest');
    expect(detectSuperlativeIntent('Largest homes in Oakville')).toBe('largest');
    expect(detectSuperlativeIntent('Towns in Ajax under $700K')).toBeNull();
  });

  it('the lead line replaces the generic opener and names the winner first', () => {
    const answer = composeSearchAnswer({
      filters: { ...emptySearchFilters(), city: 'Ajax' },
      shown: [],
      confirmedCount: 3,
      possibleCount: 1,
      possiblePriceUnknownCount: 1,
      unitPriceNoteApplies: false,
      freeholdAsked: false,
      leadLine: 'Cheapest in Ajax: North Gate Trails — From $559,990.',
    });
    expect(answer.split('\n')[0]).toBe('Cheapest in Ajax: North Gate Trails — From $559,990.');
  });

  it('without a lead line the opener is unchanged', () => {
    const answer = composeSearchAnswer({
      filters: { ...emptySearchFilters(), city: 'Ajax' },
      shown: [],
      confirmedCount: 2,
      possibleCount: 0,
      possiblePriceUnknownCount: 0,
      unitPriceNoteApplies: false,
      freeholdAsked: false,
    });
    expect(answer.split('\n')[0]).toContain("Here's what I found");
  });
});

describe('directory filter contract — sort + price range round-trip', () => {
  it('parses sort, minPrice and the narrow types; bogus sort falls back to newest', () => {
    const parsed = parseDirectoryFilters({ sort: 'price-asc', minPrice: '500000', maxPrice: '750000', type: 'semi' });
    expect(parsed).toMatchObject({ sort: 'price-asc', minPrice: 500000, maxPrice: 750000, type: 'semi' });
    expect(parseDirectoryFilters({ sort: 'bogus' }).sort).toBe('complete');
    expect(parseDirectoryFilters({ type: 'stacked' }).type).toBe('stacked');
    expect(parseDirectoryFilters({}).sort).toBe('complete');
  });

  it('the canonical query string round-trips sort and range', () => {
    const parsed = parseDirectoryFilters({ city: 'ajax', sort: 'price-desc', minPrice: '500000', maxPrice: '750000' });
    const qs = directoryFilterQuery(parsed);
    const reparsed = parseDirectoryFilters(Object.fromEntries(new URLSearchParams(qs).entries()));
    expect(reparsed).toMatchObject({ city: 'AJAX', sort: 'price-desc', minPrice: 500000, maxPrice: 750000 });
    // Default sort is the canonical no-param form.
    expect(directoryFilterQuery(parseDirectoryFilters({ city: 'ajax' }))).toBe('city=ajax');
  });

  it('changing sort or a price bound resets pagination; a page-only change keeps them', () => {
    const sorted = mergeDirectoryParams({ city: 'ajax', page: '3' }, { sort: 'price-asc' });
    expect(new URLSearchParams(sorted).get('page')).toBeNull();
    expect(new URLSearchParams(sorted).get('sort')).toBe('price-asc');
    const ranged = mergeDirectoryParams({ city: 'ajax', page: '2' }, { minPrice: '500000' });
    expect(new URLSearchParams(ranged).get('page')).toBeNull();
    const paged = mergeDirectoryParams({ city: 'ajax', sort: 'price-asc' }, { page: '2' });
    expect(new URLSearchParams(paged).get('sort')).toBe('price-asc');
    expect(new URLSearchParams(paged).get('page')).toBe('2');
  });
});
