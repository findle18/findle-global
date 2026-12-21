// Matching/search (Dec 9, 2026): type/ownership evidence normalization,
// result group + detail labels, sorting, shared preference chips.
// Root cause pinned here: Arbor Grove states "Freehold townhomes" only
// in its highlights, which the old typeSignal never read — its type
// showed unverified.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  criteriaFromSearchFilters,
  detailStatusLabel,
  emptySearchFilters,
  evaluateCandidate,
  matchGroupFor,
  MATCH_GROUP_LABELS,
  normalizeTypeEvidence,
  parseFiltersDeterministic,
  searchQueryFromFilters,
  filtersFromSearchQuery,
  type MatchableRow,
} from '../lib/project-matching';
import {
  EMPTY_GUIDED_INTENT,
  evaluateGuidedRow,
  guidedPreferenceChips,
  guidedShortlistUrl,
  parseGuidedIntent,
  rankGuidedRows,
  sortGuidedRanked,
  type GuidedIntent,
  type GuidedRow,
} from '../lib/guided-flow';

const ARBOR: MatchableRow = {
  id: 'arbor',
  title: 'Arbor Grove',
  city: 'Brampton',
  developer: 'Royal Pine Homes',
  price_text: 'From $711,000',
  beds_text: '3–4 Bedrooms',
  selling_status: 'Selling Now',
  highlights: [
    'Freehold townhomes from $711,000 net (Royal Pine Homes)',
    '1,600–2,150 sq ft, 3-storey towns, 3–4 bedrooms',
    'Near Gore Meadows Community Centre; no condo fees',
  ],
};

const brief = criteriaFromSearchFilters(
  parseFiltersDeterministic(
    '3-bedroom freehold townhomes in Brampton under $900,000',
    emptySearchFilters(),
  ),
);

describe('Arbor Grove type evidence', () => {
  it('highlight-only "Freehold townhomes" confirms type + tenure', () => {
    const ev = evaluateCandidate(ARBOR, brief);
    expect(ev.criteria.find((c) => c.key === 'type')?.status).toBe('confirmed');
    expect(ev.criteria.find((c) => c.key === 'legalTenure')?.status).toBe('confirmed');
    expect(ev.missingLabels).not.toContain('Home type');
    expect(ev.missingLabels).not.toContain('Tenure');
    // Only the exact-unit joint gate remains — project-level data.
    expect(ev.verdict).toBe('possible-match');
    expect(ev.missingLabels).toEqual(['Exact unit']);
    expect(matchGroupFor(ev)).toBe('possible');
    expect(detailStatusLabel(ev)).toBe('Some details pending');
  });

  it('with a verified unit it is a confirmed unit match, details verified', () => {
    const ev = evaluateCandidate({ ...ARBOR, unitBeds: 3, unitPrice: 711_000 }, brief);
    expect(ev.verdict).toBe('confirmed-match');
    expect(matchGroupFor(ev)).toBe('confirmed-unit');
    expect(MATCH_GROUP_LABELS[matchGroupFor(ev)]).toBe('Confirmed unit matches');
    expect(detailStatusLabel(ev)).toBe('Details verified');
  });

  it('guided row: type/tenure/beds never dropped, group labelled', () => {
    const intent: GuidedIntent = {
      ...EMPTY_GUIDED_INTENT,
      city: 'Brampton',
      maxPrice: 900_000,
      type: 'town',
      minBeds: 3,
      legalTenure: 'freehold',
    };
    const ranked = evaluateGuidedRow({ ...ARBOR, id: 'arbor' } as GuidedRow, intent);
    expect(ranked.criteria.find((c) => c.key === 'type')?.status).toBe('confirmed');
    expect(ranked.criteria.find((c) => c.key === 'legalTenure')?.status).toBe('confirmed');
    expect(ranked.criteria.find((c) => c.key === 'beds')?.status).toBe('confirmed');
    expect(ranked.groupLabel).toBe('Possible matches');
    expect(ranked.detailLabel).toBe('Some details pending');
  });
});

describe('type/ownership normalization', () => {
  it('structured fields win per dimension; description fills the rest', () => {
    const ev = normalizeTypeEvidence({
      title: 'X',
      property_type: 'Townhouse',
      description: 'Condo townhomes with a fitness centre.',
    });
    expect(ev.types).toEqual(['town']);
    expect(ev.ownerships).toEqual(['condo']);
    expect(ev.sources).toContain('structured');
  });

  it('description-only evidence: detached, semi, condo, stacked, back-to-back', () => {
    expect(normalizeTypeEvidence({ description: 'Detached homes on 40 ft lots.' }).types).toContain('detached');
    expect(normalizeTypeEvidence({ description: 'Semi-detached homes.' }).types).toEqual(['semi']);
    expect(normalizeTypeEvidence({ description: 'Condo suites above retail.' }).types).toContain('condo');
    const stacked = normalizeTypeEvidence({ description: 'Stacked townhomes.' });
    expect(stacked.types).toContain('stacked');
    expect(stacked.forms).toContain('stacked');
    const b2b = normalizeTypeEvidence({ facts_list: ['Back-to-back townhomes'] });
    expect(b2b.types).toContain('town');
    expect(b2b.forms).toContain('back-to-back');
  });

  it('"no condo fees" is not condo tenure; mixed types all kept', () => {
    const ev = normalizeTypeEvidence({
      highlights: ['Freehold detached and townhomes; no condo fees'],
    });
    expect(ev.ownerships).toEqual(['freehold']);
    expect(ev.types).toEqual(expect.arrayContaining(['detached', 'town']));
  });

  it('condo townhome fails a freehold brief; stacked/back-to-back too', () => {
    const base = { city: 'Brampton', price_text: 'From $700,000', beds_text: '3 bedrooms' };
    for (const highlights of [['Condo townhomes'], ['Stacked townhomes'], ['Back-to-back townhomes']]) {
      const ev = evaluateCandidate({ ...base, title: 'X', highlights }, brief);
      expect(ev.verdict).toBe('does-not-match');
    }
  });

  it('semi vs detached brief is possible, never confirmed or excluded', () => {
    const ev = evaluateCandidate(
      { title: 'Semis', highlights: ['Semi-detached homes'] },
      { propertyType: 'detached' },
    );
    expect(ev.criteria[0].status).toBe('unknown');
  });
});

describe('Brampton freehold townhome < $900k, 3-bed: nothing silently dropped', () => {
  it('guided URL + chips round-trip every requirement', () => {
    const intent: GuidedIntent = {
      ...EMPTY_GUIDED_INTENT,
      city: 'Brampton',
      maxPrice: 900_000,
      type: 'town',
      minBeds: 3,
      legalTenure: 'freehold',
    };
    const url = guidedShortlistUrl(intent);
    expect(url).toContain('beds=3');
    expect(url).toContain('legal=freehold');
    expect(parseGuidedIntent(new URLSearchParams(url.split('?')[1]))).toEqual(intent);
    const chips = guidedPreferenceChips(intent);
    expect(chips.map((c) => c.label)).toEqual([
      'Brampton',
      'Under $900,000',
      'Townhome',
      '3+ bedrooms',
      'Freehold',
    ]);
    // Removing one chip keeps every other requirement.
    const withoutFreehold = chips.find((c) => c.key === 'legalTenure')!.without;
    expect(withoutFreehold).toMatchObject({ city: 'Brampton', minBeds: 3, type: 'town' });
  });

  it('ask search URL round-trips legal tenure', () => {
    const f = parseFiltersDeterministic(
      '3-bedroom freehold townhomes in Brampton under $900,000',
      emptySearchFilters(),
    );
    const back = filtersFromSearchQuery(new URLSearchParams(searchQueryFromFilters(f)));
    expect(back).toMatchObject({
      city: 'Brampton',
      maxPrice: 900_000,
      minBeds: 3,
      propertyType: 'town',
      legalTenure: 'freehold',
    });
  });

  it('matching-project label for project-level confirmation', () => {
    const ev = evaluateCandidate(ARBOR, { city: 'Brampton', propertyType: 'town', legalTenure: 'freehold' });
    expect(ev.verdict).toBe('confirmed-match');
    expect(matchGroupFor(ev)).toBe('matching-project');
    expect(MATCH_GROUP_LABELS['matching-project']).toBe('Matching projects');
    expect(detailStatusLabel(ev)).toBe('Project-level information');
    expect(MATCH_GROUP_LABELS.alternative).toBe('Alternatives');
    expect(detailStatusLabel(ev, { alternative: true })).toBe('Availability needs confirmation');
  });
});

describe('sorting + alternatives', () => {
  const row = (patch: Partial<GuidedRow>): GuidedRow => ({
    id: 'x',
    title: 'Towns',
    city: 'Brampton',
    price_text: 'From $800,000',
    beds_text: '3 bedrooms',
    selling_status: 'Selling',
    highlights: ['Freehold townhomes'],
    occupancyLines: ['Estimated occupancy 2028'],
    ...patch,
  });
  const intent: GuidedIntent = { ...EMPTY_GUIDED_INTENT, city: 'Brampton', type: 'town' };

  it('sorts by price/deposit/occupancy/verified, unpublished last', () => {
    const { confirmed } = rankGuidedRows(
      [
        row({ id: 'a', price_text: 'From $850,000', depositTotal: 50_000, occupancyLines: ['Occupancy 2029'], verifiedAt: '2026-01-01' }),
        row({ id: 'b', price_text: 'From $750,000', depositTotal: null, occupancyLines: ['Occupancy 2027'], verifiedAt: '2026-12-01' }),
        row({ id: 'c', price_text: 'Pricing TBA', depositTotal: 30_000, occupancyLines: [], verifiedAt: null }),
      ],
      intent,
    );
    const ids = (mode: Parameters<typeof sortGuidedRanked>[1]) =>
      sortGuidedRanked(confirmed, mode).map((r) => r.row.id);
    expect(ids('lowest-price')).toEqual(['b', 'a', 'c']);
    expect(ids('lowest-deposit')).toEqual(['c', 'a', 'b']);
    expect(ids('earliest-occupancy')).toEqual(['b', 'a', 'c']);
    expect(ids('recently-verified')).toEqual(['b', 'a', 'c']);
  });

  it('alternatives name their misses and exclude sold-out rows', () => {
    const { confirmed, alternatives } = rankGuidedRows(
      [
        row({ id: 'milton', city: 'Milton' }),
        row({ id: 'sold', selling_status: 'Sold Out' }),
      ],
      intent,
    );
    expect(confirmed).toEqual([]);
    expect(alternatives.map((r) => r.row.id)).toEqual(['milton']);
    expect(alternatives[0].group).toBe('alternative');
    expect(alternatives[0].misses.join(' ')).toContain('Milton');
    expect(alternatives[0].detailLabel).toBe('Availability needs confirmation');
  });
});

describe('shortlist UI vocabulary', () => {
  const client = readFileSync('app/shortlist/ShortlistClient.tsx', 'utf8');
  it('group headings, sort control, top 3 + view all, no confidence %', () => {
    for (const label of [
      'Confirmed unit matches',
      'Matching projects',
      'Possible matches',
      'Alternatives',
      'View all',
      'Sort results',
    ]) {
      expect(client).toContain(label);
    }
    expect(client).not.toContain('Data confidence');
    expect(client).not.toContain('% published');
    expect(client).toContain('detailLabel');
  });
});
