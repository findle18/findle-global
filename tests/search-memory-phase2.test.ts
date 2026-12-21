// tests/search-memory-phase2.test.ts — Phase 2 (Days 3–4): search
// remembers the buyer's question.
//
// The homepage search now runs the SAME shared matching policy as
// /api/ask (deterministic parser + evaluateCandidate), holds explicit
// filter state across turns, and keeps the search in the URL.
//
// Fixtures copy VERIFIED live values (DB rows, checked Nov 27, 2026):
//   - Rolling Woods: "Townhomes from the $600,000s", "3 - 5 bedrooms",
//     highlight "estimated occupancy 2027–2028".
//   - Maya Urban Towns: $599,990, "2 Bedroom - 3 Bedroom".
//   - Maya Towns: $619,990, "2 Bedroom - 3 Bedroom".
//   - Heritage Heights: $799,990, "3 Bedroom  - 4 Bedroom"; verified
//     unit The Archdale, 3 bed, $619,990.
//   - Parkside Heights: $759,990, "3 Bedroom - 4 Bedroom"; verified
//     unit The Ancona, 3 bed, $799,990.
//   - HillsView Town: $849,900, beds "TBA".
//   - Honeystone Towns: $876,311, "2 Bedroom - 4 Bedroom".
// The $1.49M Toronto row is synthetic (the audit named the price and
// city, not the project) — it stands in for the follow-up that used
// to return a $1.49M Toronto project for a Brampton under-$900K ask.
//
// No live rows, no messages or leads to real clients. No pricing data
// values are changed here.

import { describe, it, expect } from 'vitest';

import {
  applySearchTurn,
  criteriaFromSearchFilters,
  criterionNotices,
  emptySearchFilters,
  evaluateCandidate,
  filtersFromSearchQuery,
  filtersToQueryText,
  formatCutoffLabel,
  parseFiltersDeterministic,
  parseOccupancyWindow,
  partitionCandidates,
  possibleMatchReasons,
  searchQueryFromFilters,
  type CandidateEvaluation,
  type MatchableRow,
  type SearchFilters,
  visibleSearchResults,
} from '../lib/project-matching';
import { parsePriceCents } from '../lib/finance';

const ROLLING_WOODS: MatchableRow = {
  id: 'rw',
  slug: 'rolling-woods-brampton',
  title: 'Rolling Woods',
  city: 'Brampton',
  price_text: 'Townhomes from the $600,000s',
  beds_text: '3 - 5 bedrooms',
  selling_status: 'Selling Now',
  occupancyLines: ['estimated occupancy 2027–2028'],
};

const MAYA_URBAN: MatchableRow = {
  id: 'mu',
  slug: 'maya-urban-towns-brampton',
  title: 'Maya Urban Towns',
  city: 'Brampton',
  price_text: '$599,990',
  beds_text: '2 Bedroom - 3 Bedroom',
  selling_status: 'Selling Now',
  occupancyLines: [],
};

const MAYA_TOWNS: MatchableRow = {
  id: 'mt',
  slug: 'maya-towns-brampton',
  title: 'Maya Towns',
  city: 'Brampton',
  price_text: '$619,990',
  beds_text: '2 Bedroom - 3 Bedroom',
  selling_status: 'Selling Now',
  occupancyLines: [],
};

const HERITAGE: MatchableRow = {
  id: 'hh',
  slug: 'heritage-heights-brampton',
  title: 'Heritage Heights',
  city: 'Brampton',
  price_text: '$799,990',
  beds_text: '3 Bedroom  - 4 Bedroom',
  selling_status: 'Selling Now',
  occupancyLines: [],
  unitLabels: ['The Archdale — 21 ft Urban Town', 'The Bakersfield — 21 ft Urban Town'],
  unitBeds: 3,
  unitPrice: 619990,
};

const PARKSIDE: MatchableRow = {
  id: 'ph',
  slug: 'parkside-heights-brampton',
  title: 'Parkside Heights',
  city: 'Brampton',
  price_text: '$759,990',
  beds_text: '3 Bedroom - 4 Bedroom',
  selling_status: 'Selling Now',
  occupancyLines: [],
  unitLabels: ['The Ancona — 20 ft Traditional Town'],
  unitBeds: 3,
  unitPrice: 799990,
};

const HILLSVIEW: MatchableRow = {
  id: 'hv',
  slug: 'hillsview-town-brampton',
  title: 'HillsView Town',
  city: 'Brampton',
  price_text: '$849,900',
  beds_text: 'TBA',
  selling_status: 'Selling Now',
  occupancyLines: [],
};

const HONEYSTONE: MatchableRow = {
  id: 'hs',
  slug: 'honeystone-towns-brampton',
  title: 'Honeystone Towns',
  city: 'Brampton',
  price_text: '$876,311',
  beds_text: '2 Bedroom - 4 Bedroom',
  selling_status: 'Selling Now',
  occupancyLines: [],
};

const TORONTO_149: MatchableRow = {
  id: 't149',
  slug: 'toronto-grand-towns',
  title: 'Toronto Grand Towns',
  city: 'Toronto',
  price_text: '$1,490,000',
  beds_text: '3 Bedroom - 4 Bedroom',
  selling_status: 'Selling Now',
  occupancyLines: [],
};

const BRAMALEA: MatchableRow = {
  id: 'br',
  slug: 'bramalea-urban-towns-brampton',
  title: 'Bramalea Urban Towns',
  city: 'Brampton',
  price_text: '$1,124,000',
  beds_text: '3 Bedroom',
  selling_status: 'Selling Now',
  occupancyLines: [],
};

const POOL = [ROLLING_WOODS, MAYA_URBAN, MAYA_TOWNS, HERITAGE, PARKSIDE, HILLSVIEW, HONEYSTONE, TORONTO_149, BRAMALEA];

const BRAMPTON_Q = 'Find me a 3-bedroom pre-construction townhome in Brampton under $900,000';
const FOLLOWUP_Q = 'Show me only the ones with occupancy before 2028';

function firstSearchFilters(): SearchFilters {
  return parseFiltersDeterministic(BRAMPTON_Q, emptySearchFilters());
}

describe('Phase 2 — the Brampton question parses the same way everywhere', () => {
  it('parses city, beds, type, price and pre-con tenure from the first question', () => {
    const f = firstSearchFilters();
    expect(f.city).toBe('Brampton');
    expect(f.minBeds).toBe(3);
    expect(f.propertyType).toBe('town');
    expect(f.maxPrice).toBe(900000);
    expect(f.tenure).toBe('pre-con');
    expect(f.occupancyBefore).toBeNull();
  });

  it('the follow-up adds ONLY the occupancy deadline and keeps the rest', () => {
    const { filters: next, fresh } = applySearchTurn(FOLLOWUP_Q, firstSearchFilters());
    expect(fresh).toBe(false);
    expect(next.city).toBe('Brampton');
    expect(next.minBeds).toBe(3);
    expect(next.propertyType).toBe('town');
    expect(next.maxPrice).toBe(900000);
    expect(next.tenure).toBe('pre-con');
    expect(next.occupancyBefore).toBe('2028-01-01');
  });

  it('"new search" resets everything; "new build" does not trip the reset', () => {
    const prior = firstSearchFilters();
    const reset = applySearchTurn('new search for condos in Mississauga', prior);
    expect(reset.fresh).toBe(true);
    expect(reset.filters.city).toBe('Mississauga');
    expect(reset.filters.propertyType).toBe('condo');
    expect(reset.filters.minBeds).toBeNull();
    expect(reset.filters.maxPrice).toBeNull();
    expect(reset.filters.occupancyBefore).toBeNull();

    const kept = applySearchTurn('show me new build towns in Brampton', prior);
    expect(kept.fresh).toBe(false);
    expect(kept.filters.city).toBe('Brampton');
    expect(kept.filters.minBeds).toBe(3);
  });

  it('occupancy phrasings: "by 2028" means end of 2028, an explicit month pins the month', () => {
    expect(parseFiltersDeterministic('towns with occupancy by 2028', emptySearchFilters()).occupancyBefore).toBe('2029-01-01');
    expect(parseFiltersDeterministic('move in before March 2028', emptySearchFilters()).occupancyBefore).toBe('2028-03-01');
    expect(parseFiltersDeterministic('possession before 2028', emptySearchFilters()).occupancyBefore).toBe('2028-01-01');
    // A bare "before 2028" with no occupancy/move-in word is NOT an occupancy ask.
    expect(parseFiltersDeterministic('towns before 2028', emptySearchFilters()).occupancyBefore).toBeNull();
  });
});

describe('Phase 2 — occupancy windows are read from published text, never invented', () => {
  it('parses year ranges, seasons and month ranges; no year means unknown', () => {
    expect(parseOccupancyWindow(['estimated occupancy 2027–2028'])).toEqual({
      earliest: { year: 2027, month: 1 },
      latest: { year: 2028, month: 12 },
      raw: 'estimated occupancy 2027–2028',
    });
    expect(parseOccupancyWindow(['estimated occupancy 2027–28'])?.earliest).toEqual({ year: 2027, month: 1 });
    expect(parseOccupancyWindow(['estimated occupancy 2027–28'])?.latest).toEqual({ year: 2028, month: 12 });
    expect(parseOccupancyWindow(['Fall 2027'])?.earliest).toEqual({ year: 2027, month: 9 });
    expect(parseOccupancyWindow(['Fall 2027'])?.latest).toEqual({ year: 2027, month: 11 });
    expect(parseOccupancyWindow(['Grand opening Sep-Oct 2026'])?.earliest).toEqual({ year: 2026, month: 9 });
    expect(parseOccupancyWindow(['Grand opening Sep-Oct 2026'])?.latest).toEqual({ year: 2026, month: 10 });
    expect(parseOccupancyWindow(['move-in ready'])).toBeNull();
    expect(parseOccupancyWindow([])).toBeNull();
    expect(parseOccupancyWindow(null)).toBeNull();
  });

  it('Rolling Woods confirms occupancy before Jan 1, 2028; a 2028-only row does not; unpublished is unknown', () => {
    const criteria = criteriaFromSearchFilters({
      ...emptySearchFilters(),
      occupancyBefore: '2028-01-01',
    });
    const rw = evaluateCandidate(ROLLING_WOODS, criteria);
    expect(rw.criteria.find((c) => c.key === 'occupancy')?.status).toBe('confirmed');

    const in2028: MatchableRow = { ...MAYA_URBAN, occupancyLines: ['estimated occupancy 2028'] };
    expect(evaluateCandidate(in2028, criteria).criteria.find((c) => c.key === 'occupancy')?.status).toBe('does-not-match');

    const unpublished = evaluateCandidate(MAYA_URBAN, criteria);
    expect(unpublished.criteria.find((c) => c.key === 'occupancy')?.status).toBe('unknown');
    expect(unpublished.criteria.find((c) => c.key === 'occupancy')?.detail).toContain('not published');
  });
});

describe('Phase 2 — the Brampton follow-up keeps every result honest', () => {
  it('first search: Heritage + Parkside confirm (verified units); the rest are possible matches; Toronto + Bramalea are excluded', () => {
    const criteria = criteriaFromSearchFilters(firstSearchFilters());
    const { confirmed, possible, excluded } = partitionCandidates(POOL, criteria);
    expect(confirmed.map((c) => c.row.title).sort()).toEqual(['Heritage Heights', 'Parkside Heights']);
    expect(possible.map((c) => c.row.title).sort()).toEqual([
      'HillsView Town',
      'Honeystone Towns',
      'Maya Towns',
      'Maya Urban Towns',
      'Rolling Woods',
    ]);
    expect(excluded.map((c) => c.row.title).sort()).toEqual(['Bramalea Urban Towns', 'Toronto Grand Towns']);
    // The audit's $1.49M Toronto project never appears for a Brampton under-$900K ask.
    expect(confirmed.concat(possible).some((c) => c.row.city === 'Toronto')).toBe(false);
    // Maya Urban Towns is a possible match, never confirmed: no single
    // unit is verified to be both a 3-bedroom AND within $900,000.
    const maya = possible.find((c) => c.row.title === 'Maya Urban Towns');
    expect(maya).toBeDefined();
    expect(possibleMatchReasons(maya!.evaluation, criteria)).toContain('3-bedroom price needs confirmation');
  });

  it('follow-up: nobody confirms (no project pairs occupancy evidence with a verified unit); Rolling Woods is the occupancy confirmer; the $1.49M Toronto row stays out', () => {
    const { filters } = applySearchTurn(FOLLOWUP_Q, firstSearchFilters());
    const criteria = criteriaFromSearchFilters(filters);
    const { confirmed, possible, excluded } = partitionCandidates(POOL, criteria);
    expect(confirmed).toHaveLength(0);
    expect(possible.map((c) => c.row.title).sort()).toEqual([
      'Heritage Heights',
      'HillsView Town',
      'Honeystone Towns',
      'Maya Towns',
      'Maya Urban Towns',
      'Parkside Heights',
      'Rolling Woods',
    ]);
    expect(excluded.map((c) => c.row.title).sort()).toEqual(['Bramalea Urban Towns', 'Toronto Grand Towns']);

    const rw = possible.find((c) => c.row.title === 'Rolling Woods')!;
    expect(rw.evaluation.criteria.find((c) => c.key === 'occupancy')?.status).toBe('confirmed');
    // Band price ("$600,000s") now makes Budget itself unknown (Dec 18
    // repair 3), so the reason names the unconfirmed price directly
    // instead of the old unit-fit wording.
    expect(possibleMatchReasons(rw.evaluation, criteria)).toEqual([
      'Pricing TBA / price needs builder confirmation — possible match only',
    ]);

    const heritage = possible.find((c) => c.row.title === 'Heritage Heights')!;
    expect(possibleMatchReasons(heritage.evaluation, criteria)).toEqual(['Occupancy date not published']);

    const hillsview = possible.find((c) => c.row.title === 'HillsView Town')!;
    expect(possibleMatchReasons(hillsview.evaluation, criteria)).toContain('Bedrooms not published');
    expect(possibleMatchReasons(hillsview.evaluation, criteria)).toContain('Occupancy date not published');
  });

  it('the "filter could not be checked" notice names the occupancy confirmer', () => {
    const { filters } = applySearchTurn(FOLLOWUP_Q, firstSearchFilters());
    const criteria = criteriaFromSearchFilters(filters);
    const { confirmed, possible } = partitionCandidates(POOL, criteria);
    const items = [...confirmed, ...possible].map((c) => ({
      title: c.row.title ?? '',
      occupancyLines: c.row.occupancyLines ?? [],
      evaluation: c.evaluation,
    }));
    const notes = criterionNotices(items, criteria);
    expect(notes[0]).toBe(
      'Occupancy before Jan 1, 2028: 1 project confirms (Rolling Woods, estimated occupancy 2027–2028). 6 don\'t publish occupancy, shown as unknown.',
    );
  });

  it('unit evidence is what confirms the beds+price pair: without it Heritage is only possible', () => {
    const criteria = criteriaFromSearchFilters(firstSearchFilters());
    const withUnit = evaluateCandidate(HERITAGE, criteria);
    expect(withUnit.verdict).toBe('confirmed-match');
    const { unitBeds: _b, unitPrice: _p, unitLabels: _l, ...noUnit } = HERITAGE;
    const withoutUnit = evaluateCandidate(noUnit, criteria);
    expect(withoutUnit.verdict).toBe('possible-match');
    expect(withoutUnit.missingLabels).toContain('Exact unit');
  });
});

describe('Phase 2 defect fix — notice counts reconcile with the rows shown', () => {
  // TBA-price + confirmed-occupancy, as Rolling Woods stands in the
  // live catalogue: a decade band ("Townhomes from the $600,000s"),
  // so parsePriceCents refuses it — the card reads "Pricing TBA" and
  // the cheapest-first sort puts it last (null → Infinity) — with
  // published occupancy "estimated occupancy 2027–2028".
  // 26 filler towns make a 27-strong possible pool, so the 24-card
  // cap bites: before the fix the notice counted the full pool
  // ("1 confirms. 26 don't publish") above 24 cards, and Rolling
  // Woods itself was cut off while the notice named it.
  const FILLER_TOWNS: MatchableRow[] = Array.from({ length: 26 }, (_, i) => ({
    id: `f${i}`,
    slug: `filler-towns-${i}-brampton`,
    title: `Filler Towns ${String(i + 1).padStart(2, '0')}`,
    city: 'Brampton',
    price_text: `$${(600000 + i * 10000).toLocaleString('en-CA')}`,
    beds_text: '3 Bedroom',
    selling_status: 'Selling Now',
    occupancyLines: [],
  }));

  const toDisplayable = (c: { row: MatchableRow; evaluation: CandidateEvaluation }) => ({
    title: c.row.title ?? '',
    occupancyLines: c.row.occupancyLines ?? [],
    // Same derivation as the homepage loader: a decade band parses to
    // null, so Rolling Woods carries no display price.
    priceCents: parsePriceCents(c.row.price_text),
    evaluation: c.evaluation,
  });

  it('the follow-up puts Rolling Woods in the possible matches, and the notice counts equal the rows shown', () => {
    const { filters } = applySearchTurn(FOLLOWUP_Q, firstSearchFilters());
    const criteria = criteriaFromSearchFilters(filters);
    const { confirmed, possible } = partitionCandidates([ROLLING_WOODS, ...FILLER_TOWNS], criteria);
    expect(confirmed).toHaveLength(0);
    expect(possible).toHaveLength(27);
    // The occupancy confirmer is a possible match (price is a band,
    // so the beds+price pair is project-level only), never excluded.
    const rw = possible.find((c) => c.row.title === 'Rolling Woods')!;
    expect(rw.evaluation.criteria.find((c) => c.key === 'occupancy')?.status).toBe('confirmed');

    const visible = visibleSearchResults(confirmed.map(toDisplayable), possible.map(toDisplayable), criteria);
    // The cap cuts the pool to 24 — but the confirmer the notice names
    // is among them, first in the list.
    expect(visible.possible).toHaveLength(24);
    expect(visible.possible[0].title).toBe('Rolling Woods');
    expect(visible.possible.map((s) => s.title)).toContain('Rolling Woods');
    // Counts reconcile with the rows on screen: 1 confirms + 23
    // unknown = 24 shown. (Before the fix the notice said 1 + 26.)
    expect(visible.notices[0]).toBe(
      'Occupancy before Jan 1, 2028: 1 project confirms (Rolling Woods, estimated occupancy 2027–2028). 23 don\'t publish occupancy, shown as unknown.',
    );
    const shownOccupancy = 1 + 23;
    expect(shownOccupancy).toBe(visible.possible.length);
  });

  it('without an occupancy deadline the price sort is unchanged: a TBA-price row still sorts last', () => {
    const criteria = criteriaFromSearchFilters(firstSearchFilters());
    const pool = [ROLLING_WOODS, ...FILLER_TOWNS.slice(0, 2)];
    const { confirmed, possible } = partitionCandidates(pool, criteria);
    expect(confirmed).toHaveLength(0);
    expect(possible).toHaveLength(3);
    const visible = visibleSearchResults(confirmed.map(toDisplayable), possible.map(toDisplayable), criteria);
    expect(visible.possible.map((s) => s.title)).toEqual([
      'Filler Towns 01',
      'Filler Towns 02',
      'Rolling Woods',
    ]);
    // Generic criterion notices now also cover Budget (not just
    // occupancy): Rolling Woods' band price can't be checked, and the
    // counts reconcile with the 3 rows shown (2 confirm + 1 unknown).
    expect(visible.notices).toEqual([
      "Budget: 2 confirm. 1 can't be checked from published data, shown as possible matches.",
    ]);
  });
});

describe('Phase 2 — empty state keeps the other filters when the price limit goes', () => {
  it('"3-bedroom townhomes in Brampton under $10,000" matches nothing; removing only the price limit restores the same city/type/beds pool', () => {
    const tight: SearchFilters = {
      ...emptySearchFilters(),
      city: 'Brampton',
      propertyType: 'town',
      minBeds: 3,
      maxPrice: 10000,
      tenure: 'pre-con',
    };
    const tightPart = partitionCandidates(POOL, criteriaFromSearchFilters(tight));
    expect(tightPart.confirmed).toHaveLength(0);
    expect(tightPart.possible).toHaveLength(0);
    expect(tightPart.excluded.length).toBe(POOL.length);

    const relaxed: SearchFilters = { ...tight, maxPrice: null };
    const relaxedPart = partitionCandidates(POOL, criteriaFromSearchFilters(relaxed));
    // With no budget, the beds+price joint gate doesn't run — every
    // Brampton town with verified 3+ bedrooms confirms; only HillsView
    // (beds "TBA") stays possible and Toronto (city) stays excluded.
    expect(relaxedPart.confirmed.map((c) => c.row.title).sort()).toEqual([
      'Bramalea Urban Towns',
      'Heritage Heights',
      'Honeystone Towns',
      'Maya Towns',
      'Maya Urban Towns',
      'Parkside Heights',
      'Rolling Woods',
    ]);
    expect(relaxedPart.possible.map((c) => c.row.title)).toEqual(['HillsView Town']);
    expect(relaxedPart.excluded.map((c) => c.row.title)).toEqual(['Toronto Grand Towns']);
    // City, type and beds survived the price removal — Toronto is still out.
    expect(relaxedPart.confirmed.concat(relaxedPart.possible).some((c) => c.row.city === 'Toronto')).toBe(false);
  });
});

describe('Phase 2 — the search lives in the page address and round-trips', () => {
  it('builds /?city=brampton&type=town&beds=3&max=900000&occ=2028-01-01 and parses it back', () => {
    const { filters } = applySearchTurn(FOLLOWUP_Q, firstSearchFilters());
    const qs = searchQueryFromFilters(filters);
    expect(qs).toBe('city=brampton&type=town&beds=3&max=900000&occ=2028-01-01&tenure=pre-con');
    const back = filtersFromSearchQuery(new URLSearchParams(qs));
    expect(back).not.toBeNull();
    expect(back!.city).toBe('Brampton');
    expect(back!.propertyType).toBe('town');
    expect(back!.minBeds).toBe(3);
    expect(back!.maxPrice).toBe(900000);
    expect(back!.occupancyBefore).toBe('2028-01-01');
    expect(back!.tenure).toBe('pre-con');
  });

  it('an address with no search params restores nothing; invalid values are dropped', () => {
    expect(filtersFromSearchQuery(new URLSearchParams(''))).toBeNull();
    expect(filtersFromSearchQuery(new URLSearchParams('foo=bar'))).toBeNull();
    const bad = filtersFromSearchQuery(new URLSearchParams('city=brampton&type=bogus&beds=abc&max=-5&occ=soon'));
    expect(bad!.city).toBe('Brampton');
    expect(bad!.propertyType).toBeNull();
    expect(bad!.minBeds).toBeNull();
    expect(bad!.maxPrice).toBeNull();
    expect(bad!.occupancyBefore).toBeNull();
  });

  it('the readable question text carries every active criterion', () => {
    const { filters } = applySearchTurn(FOLLOWUP_Q, firstSearchFilters());
    const text = filtersToQueryText(filters);
    expect(text).toContain('3-bedroom');
    expect(text).toContain('pre-construction');
    expect(text).toContain('townhomes');
    expect(text).toContain('in Brampton');
    expect(text).toContain('under $900,000');
    expect(text).toContain('with occupancy before Jan 1, 2028');
  });

  it('cutoff labels render as dates, never raw ISO', () => {
    expect(formatCutoffLabel('2028-01-01')).toBe('Jan 1, 2028');
    expect(formatCutoffLabel('2028-03-01')).toBe('Mar 1, 2028');
  });
});
