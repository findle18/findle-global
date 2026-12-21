// tests/phase1-1-5-confirmed-match-gating.test.ts — Phase 1, item 1.5
// (Ask Findle confirmed-match gating + demo resale opt-in).
//
// Regression fixtures for the Brampton 3-bed-under-$900K starter:
//   - Maya Urban Towns (DB row, verified 2026-11-25) must NOT be a
//     confirmed-match for it: project starting price + bedroom range
//     can confirm each criterion on its own, but no single unit is
//     verified to be both a 3-bedroom AND within $900,000, so the
//     combination is a possible-match with the unit-price note.
//   - No demo resale row may appear for that plain pre-con query:
//     demo resale is opt-in only (explicit resale tenure, or an
//     explicit demo request); an unset tenure never opts in.
//   - An explicit resale query MAY include demos, clearly labelled.
//
// Synthetic data only — no live rows, no messages or leads to real
// clients. No pricing data values are changed here; the fixtures copy
// the verified DB values ($599,990 / "2 Bedroom - 3 Bedroom").

import { describe, it, expect } from 'vitest';

import {
  evaluateCandidate,
  partitionCandidates,
  shouldIncludeDemoResale,
  parseFiltersDeterministic,
  criteriaFromSearchFilters,
  emptySearchFilters,
  matchSummary,
  unitLevelEvidence,
  UNIT_PRICE_NOTE,
  type MatchableRow,
} from '../lib/project-matching';
import { searchDemoResale, RESALE_DEMO_NOTICE, DEMO_RESALE } from '../lib/demo-listings';

// Maya Urban Towns — verified DB row (verification-2026-11-25 §H3):
// title "Maya Urban Towns", price_text "$599,990", beds_text
// "2 Bedroom - 3 Bedroom", city "Brampton", developer
// "LIV Communities", selling_status "Selling Now".
const MAYA_URBAN_TOWNS: MatchableRow = {
  id: 'maya-urban-towns-brampton',
  slug: 'maya-urban-towns-brampton',
  title: 'Maya Urban Towns',
  city: 'Brampton',
  developer: 'LIV Communities',
  price_text: '$599,990',
  beds_text: '2 Bedroom - 3 Bedroom',
  sqft_text: '1,198 - 1,709 Sq.Ft',
  selling_status: 'Selling Now',
};

// demo-1 — first hardcoded demo resale row (lib/demo-listings.ts):
// "42 Larkspur Rd", Brampton, 4 bed, $899,900, MLS DEMO-W1000001.
const DEMO_1: MatchableRow = {
  id: 'demo-1',
  slug: null,
  title: '42 Larkspur Rd',
  city: 'Brampton',
  developer: 'Demo',
  price_text: '$899,900',
  beds_text: '4 Bedroom',
  sqft_text: '1,800–2,000',
  selling_status: 'For Sale',
  is_demo: true,
};

const STARTER_PROMPT = '3-bedroom homes under $900,000 in Brampton';

describe('1.5 — Maya Urban Towns is NOT a confirmed-match for the Brampton starter', () => {
  it('parses the starter as Brampton, 3+ beds, under $900K, with NO tenure set', () => {
    const f = parseFiltersDeterministic(STARTER_PROMPT, emptySearchFilters());
    expect(f).toMatchObject({ city: 'Brampton', maxPrice: 900000, minBeds: 3 });
    expect(f.tenure).toBeNull();
    expect(f.demoRequested).toBe(false);
  });

  it('each criterion confirms on its own, but the combination is only a possible-match', () => {
    const ev = evaluateCandidate(MAYA_URBAN_TOWNS, { city: 'Brampton', maxPrice: 900000, minBeds: 3 });
    expect(ev.verdict).toBe('possible-match');
    expect(ev.criteria.find((c) => c.key === 'city')?.status).toBe('confirmed');
    expect(ev.criteria.find((c) => c.key === 'price')?.status).toBe('confirmed');
    expect(ev.criteria.find((c) => c.key === 'price')?.detail).toMatch(/\$599,990 is within \$900,000/);
    expect(ev.criteria.find((c) => c.key === 'beds')?.status).toBe('confirmed');
    // The joint evidence is what is missing — named, not silent.
    expect(ev.missingLabels).toContain('Exact unit');
    expect(ev.criteria.find((c) => c.key === 'unit-fit')?.status).toBe('unknown');
    expect(ev.criteria.find((c) => c.key === 'unit-fit')?.detail).toMatch(/no single unit is verified/);
    expect(matchSummary(ev)).toContain('Not verified: Exact unit');
  });

  it('the unit-price note is attached, verbatim, for the card and the answer text', () => {
    const ev = evaluateCandidate(MAYA_URBAN_TOWNS, { city: 'Brampton', maxPrice: 900000, minBeds: 3 });
    expect(ev.priceIsProjectLevel).toBe(true);
    expect(ev.unitPriceNote).toBe(UNIT_PRICE_NOTE);
    expect(ev.unitPriceNote).toBe('Model price needs confirmation.');
  });

  it('partition keeps Maya out of the confirmed set for the starter', () => {
    const f = parseFiltersDeterministic(STARTER_PROMPT, emptySearchFilters());
    const { confirmed, possible } = partitionCandidates(
      [MAYA_URBAN_TOWNS],
      criteriaFromSearchFilters(f),
    );
    expect(confirmed).toEqual([]);
    expect(possible.map((p) => p.row.title)).toEqual(['Maya Urban Towns']);
  });

  it('a price-only search still confirms on the starting price alone', () => {
    const ev = evaluateCandidate(MAYA_URBAN_TOWNS, { city: 'Brampton', maxPrice: 900000 });
    expect(ev.verdict).toBe('confirmed-match');
    expect(ev.unitPriceNote).toBeNull();
  });

  it('a beds-only search still confirms on the bedroom range alone', () => {
    const ev = evaluateCandidate(MAYA_URBAN_TOWNS, { city: 'Brampton', minBeds: 3 });
    expect(ev.verdict).toBe('confirmed-match');
    expect(ev.unitPriceNote).toBeNull();
  });

  it('an over-budget starting price still excludes outright, not merely possible', () => {
    const ev = evaluateCandidate(MAYA_URBAN_TOWNS, { city: 'Brampton', maxPrice: 500000, minBeds: 3 });
    expect(ev.verdict).toBe('does-not-match');
    expect(ev.criteria.find((c) => c.key === 'price')?.status).toBe('does-not-match');
  });

  it('a price floor + beds together is also joint-gated (the 3-bed could be the cheaper model)', () => {
    const ev = evaluateCandidate(MAYA_URBAN_TOWNS, { city: 'Brampton', minPrice: 500000, minBeds: 3 });
    expect(ev.verdict).toBe('possible-match');
    expect(ev.missingLabels).toContain('Exact unit');
  });
});

describe('1.5 — a single unit record CAN confirm bedrooms + price together', () => {
  it('unitBeds + unitPrice on the same record confirm the combination', () => {
    const unitRow: MatchableRow = { ...MAYA_URBAN_TOWNS, unitBeds: 3, unitPrice: 599990 };
    expect(unitLevelEvidence(unitRow)).toEqual({ beds: 3, price: 599990 });
    const ev = evaluateCandidate(unitRow, { city: 'Brampton', maxPrice: 900000, minBeds: 3 });
    expect(ev.verdict).toBe('confirmed-match');
    expect(ev.criteria.find((c) => c.key === 'unit-fit')?.status).toBe('confirmed');
    expect(ev.missingLabels).toEqual([]);
  });

  it('a unit record whose own price is over budget fails the combination outright', () => {
    const priceyUnit: MatchableRow = { ...MAYA_URBAN_TOWNS, unitBeds: 3, unitPrice: 950000 };
    const ev = evaluateCandidate(priceyUnit, { city: 'Brampton', maxPrice: 900000, minBeds: 3 });
    expect(ev.verdict).toBe('does-not-match');
    expect(ev.criteria.find((c) => c.key === 'unit-fit')?.status).toBe('does-not-match');
  });

  it('project rows carry no unit evidence, so the gate applies to them', () => {
    expect(unitLevelEvidence(MAYA_URBAN_TOWNS)).toBeNull();
  });
});

describe('1.5 — demo resale is opt-in only', () => {
  it('a plain pre-con query (tenure unset) never includes demo resale', () => {
    expect(shouldIncludeDemoResale({})).toBe(false);
    expect(shouldIncludeDemoResale({ tenure: null })).toBe(false);
    expect(shouldIncludeDemoResale({ tenure: undefined })).toBe(false);
  });

  it('an explicit pre-con request never includes demo resale', () => {
    expect(shouldIncludeDemoResale({ tenure: 'pre-con' })).toBe(false);
    expect(shouldIncludeDemoResale({ tenure: 'pre-con', excludeDemo: true })).toBe(false);
  });

  it('an explicit resale tenure opts in, unless demos are excluded', () => {
    expect(shouldIncludeDemoResale({ tenure: 'resale' })).toBe(true);
    expect(shouldIncludeDemoResale({ tenure: 'resale', excludeDemo: true })).toBe(false);
  });

  it('an explicit demo request opts in, unless demos are excluded', () => {
    expect(shouldIncludeDemoResale({ tenure: null, demoRequested: true })).toBe(true);
    expect(shouldIncludeDemoResale({ tenure: 'pre-con', demoRequested: true })).toBe(true);
    expect(shouldIncludeDemoResale({ tenure: null, demoRequested: true, excludeDemo: true })).toBe(false);
  });

  it('the Brampton starter does not opt in to demos', () => {
    const f = parseFiltersDeterministic(STARTER_PROMPT, emptySearchFilters());
    expect(shouldIncludeDemoResale(criteriaFromSearchFilters(f))).toBe(false);
  });

  it('no demo resale row may appear for the plain pre-con starter, even though demo-1 passes its filters', () => {
    // PR1 (Dec 19, 2026): demo hidden behind flag OFF (lib/flags.ts)
    // — searchDemoResale returns nothing for any query.
    expect(searchDemoResale({ city: 'Brampton', maxPrice: 900000, minBeds: 3 })).toEqual([]);
    const f = parseFiltersDeterministic(STARTER_PROMPT, emptySearchFilters());
    expect(shouldIncludeDemoResale(criteriaFromSearchFilters(f))).toBe(false);
    // And a demo row is excluded from a pre-con partition regardless.
    const { excluded } = partitionCandidates(
      [DEMO_1],
      criteriaFromSearchFilters({ ...f, tenure: 'pre-con' }),
    );
    expect(excluded.map((e) => e.row.title)).toEqual(['42 Larkspur Rd']);
  });
});

describe('1.5 — an explicit resale query MAY include demos, clearly labelled', () => {
  const RESALE_PROMPT = 'Show me resale homes in Brampton under $900,000 with 3 bedrooms';

  it('parses as explicit resale tenure', () => {
    const f = parseFiltersDeterministic(RESALE_PROMPT, emptySearchFilters());
    expect(f).toMatchObject({ city: 'Brampton', maxPrice: 900000, minBeds: 3, tenure: 'resale' });
    expect(shouldIncludeDemoResale(criteriaFromSearchFilters(f))).toBe(true);
  });

  it('demo-1 matches that resale query and is a single-home (unit-level) confirmed match', () => {
    const f = parseFiltersDeterministic(RESALE_PROMPT, emptySearchFilters());
    // PR1: flag OFF — no demo rows surface even for explicit resale.
    expect(searchDemoResale({
      city: f.city, maxPrice: f.maxPrice, minBeds: f.minBeds,
    })).toEqual([]);
    expect(unitLevelEvidence(DEMO_1)).toEqual({ beds: 4, price: 899900 });
    const ev = evaluateCandidate(DEMO_1, criteriaFromSearchFilters(f));
    expect(ev.verdict).toBe('confirmed-match');
    expect(ev.criteria.find((c) => c.key === 'unit-fit')?.status).toBe('confirmed');
  });

  it('demo rows stay labelled as samples wherever they appear', () => {
    expect(RESALE_DEMO_NOTICE).toMatch(/Demo resale data — sample listings/);
    expect(DEMO_RESALE.every((d) => d.mls.startsWith('DEMO-'))).toBe(true);
    expect(DEMO_1.is_demo).toBe(true);
  });
});

describe('1.5 — an explicit demo request opts in without the word resale', () => {
  it('parses "show me demo listings" as a demo request, with tenure unset', () => {
    const f = parseFiltersDeterministic(
      'Show me demo listings in Brampton under $900,000, 3 bedrooms',
      emptySearchFilters(),
    );
    expect(f.demoRequested).toBe(true);
    expect(f.tenure).toBeNull();
    expect(shouldIncludeDemoResale(criteriaFromSearchFilters(f))).toBe(true);
  });

  it('"exclude demo listings" never trips the demo-request opt-in', () => {
    const f = parseFiltersDeterministic(
      'Only pre-construction townhomes in Brampton under $700,000 with at least 3 bedrooms. Exclude demo listings.',
      emptySearchFilters(),
    );
    expect(f.excludeDemo).toBe(true);
    expect(f.demoRequested).toBe(false);
    expect(shouldIncludeDemoResale(criteriaFromSearchFilters(f))).toBe(false);
  });
});
