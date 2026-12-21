// F01 + F02 (deep audit Dec 3, 2026): directory intent search with
// plan-verified / confirmed / possible labels, and the ONE compare
// selection store with legacy migration.
import { describe, expect, it } from 'vitest';
import {
  resolveDirectoryCriteria,
  selectDirectoryMatches,
  type DirectoryUnitRow,
} from '../lib/directory-search';
import type { MatchableRow } from '../lib/project-matching';
import {
  COMPARE_LEGACY_KEY,
  COMPARE_STORE_KEY,
  addCompareEntryFront,
  loadCompareEntries,
  parseCompareEntries,
  toggleCompareEntry,
  writeCompareEntries,
  type CompareStorage,
} from '../lib/compare-store';

const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';
const UUID_C = '33333333-3333-4333-8333-333333333333';
const UUID_D = '44444444-4444-4444-8444-444444444444';

function row(partial: Partial<MatchableRow>): MatchableRow {
  return {
    id: UUID_A,
    slug: 'project-a',
    title: 'Project A',
    city: 'Brampton',
    developer: 'Builder',
    price_text: 'From $800,000',
    beds_text: '2 - 4 Bedrooms',
    sqft_text: null,
    selling_status: 'Selling Now',
    property_type: null,
    price_basis: null,
    highlights: [],
    ...partial,
  };
}

function unit(partial: Partial<DirectoryUnitRow>): DirectoryUnitRow {
  return {
    project_id: UUID_A,
    unit_label: 'Unit 62 — The Poppy',
    floor_plan_name: null,
    beds: 3,
    price_cents: 85_000_000,
    price_basis: 'net',
    last_verified_at: '2026-10-01T00:00:00Z',
    verification_state: 'verified',
    status: 'available',
    ...partial,
  };
}

const STRUCTURED_NONE = {
  city: null,
  maxPrice: null,
  minPrice: null,
  beds: null,
  type: null,
  statusStage: 'ALL',
};

describe('F01 directory intent parsing', () => {
  it('parses the homepage suggested query into city/type/beds/budget', () => {
    const r = resolveDirectoryCriteria({
      ...STRUCTURED_NONE,
      q: '3-bedroom townhomes in Brampton under $900K',
    });
    expect(r.intentMode).toBe(true);
    expect(r.criteria.city).toBe('Brampton');
    expect(r.criteria.propertyType).toBe('town');
    expect(r.criteria.minBeds).toBe(3);
    expect(r.criteria.maxPrice).toBe(900_000);
    expect(r.surfacePossible).toBe(true);
    expect(r.intentSummary).toContain('Brampton');
  });

  it('keeps project/builder names literal (type word or city alone is not intent)', () => {
    expect(resolveDirectoryCriteria({ ...STRUCTURED_NONE, q: 'Maya Urban Towns' }).intentMode).toBe(false);
    expect(resolveDirectoryCriteria({ ...STRUCTURED_NONE, q: 'Brampton' }).intentMode).toBe(false);
    expect(resolveDirectoryCriteria({ ...STRUCTURED_NONE, q: 'Mattamy' }).intentMode).toBe(false);
    expect(resolveDirectoryCriteria({ ...STRUCTURED_NONE, q: 'condo' }).intentMode).toBe(false);
  });

  it('structured filters win over parsed intent per field', () => {
    const r = resolveDirectoryCriteria({
      ...STRUCTURED_NONE,
      q: '3-bedroom townhomes in Brampton under $900K',
      city: 'MISSISSAUGA',
      maxPrice: 700_000,
    });
    expect(r.criteria.city).toBe('MISSISSAUGA');
    expect(r.criteria.maxPrice).toBe(700_000);
    expect(r.criteria.minBeds).toBe(3);
  });

  it('single-filter views do not surface possible matches', () => {
    const r = resolveDirectoryCriteria({ ...STRUCTURED_NONE, q: '', city: 'BRAMPTON' });
    expect(r.surfacePossible).toBe(false);
  });
});

describe('F01 labelled match groups', () => {
  const criteria = resolveDirectoryCriteria({
    ...STRUCTURED_NONE,
    q: '3-bedroom townhomes in Brampton under $900K',
  });

  it('plan-verified: same unit carries beds+price, type from project listing', () => {
    // Project title names townhomes; the unit label is silent on type
    // (the Maya Urban Towns pattern from the local-SEO landing).
    const project = row({ title: 'Maya Urban Towns' });
    const matches = selectDirectoryMatches(
      [project],
      [unit({}), unit({ unit_label: 'Unit 63', price_cents: 87_000_000 })],
      criteria.criteria,
      criteria.surfacePossible,
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].label?.kind).toBe('plan-verified');
    expect(matches[0].planUnitCount).toBe(2);
    expect(matches[0].label?.detail).toContain('Unit 62 — The Poppy');
    expect(matches[0].label?.detail).toContain('not confirmed availability');
  });

  it('structured form of the same brief also surfaces the plan-verified project', () => {
    const structured = resolveDirectoryCriteria({
      q: '',
      city: 'BRAMPTON',
      maxPrice: 900_000,
      minPrice: null,
      beds: 3,
      type: 'town',
      statusStage: 'ALL',
    });
    const matches = selectDirectoryMatches(
      [row({ title: 'Maya Urban Towns' })],
      [unit({})],
      structured.criteria,
      structured.surfacePossible,
    );
    expect(matches.map((m) => m.label?.kind)).toEqual(['plan-verified']);
  });

  it('project-level data only is possible, never exact', () => {
    const project = row({ id: UUID_B, title: 'Rolling Townhomes' });
    const matches = selectDirectoryMatches(
      [project],
      [],
      criteria.criteria,
      criteria.surfacePossible,
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].label?.kind).toBe('possible');
    expect(matches[0].label?.heading).toBe('Possible match');
    expect(matches[0].label?.detail).toContain('3-bedroom price needs confirmation');
  });

  it('unverified or over-budget units never plan-verify', () => {
    const project = row({ title: 'Maya Urban Towns' });
    for (const u of [
      unit({ verification_state: 'unverified' }),
      unit({ status: 'sold' }),
      unit({ price_cents: 95_000_000 }),
      unit({ beds: 2 }),
      unit({ unit_label: 'Condo Suite 1' }),
    ]) {
      const matches = selectDirectoryMatches(
        [project],
        [u],
        criteria.criteria,
        criteria.surfacePossible,
      );
      expect(matches[0]?.label?.kind).not.toBe('plan-verified');
    }
  });

  it('contradicting rows are excluded, groups ordered plan > possible', () => {
    const plan = row({ title: 'Maya Urban Towns' });
    const possible = row({ id: UUID_B, title: 'Other Townhomes' });
    const wrongCity = row({ id: UUID_C, title: 'Toronto Townhomes', city: 'Toronto' });
    const overBudget = row({
      id: UUID_D,
      title: 'Pricey Townhomes',
      price_text: 'From $1,400,000',
    });
    const matches = selectDirectoryMatches(
      [possible, wrongCity, overBudget, plan],
      [unit({})],
      criteria.criteria,
      criteria.surfacePossible,
    );
    expect(matches.map((m) => m.row.id)).toEqual([UUID_A, UUID_B]);
    expect(matches.map((m) => m.label?.kind)).toEqual(['plan-verified', 'possible']);
  });
});

function fakeStorage(seed: Record<string, string> = {}): CompareStorage & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(seed));
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe('F02 one compare store', () => {
  it('parses every historical form and canonicalizes ids', () => {
    expect(parseCompareEntries([UUID_A])).toEqual([{ id: `c21-${UUID_A}`, title: null }]);
    expect(parseCompareEntries([{ id: UUID_A, title: 'A' }])).toEqual([
      { id: `c21-${UUID_A}`, title: 'A' },
    ]);
    expect(parseCompareEntries([`c21-${UUID_A}`, UUID_A])).toHaveLength(1);
    expect(parseCompareEntries(['demo-1', 'not an id!!', 42, null])).toEqual([]);
    expect(parseCompareEntries('nope')).toEqual([]);
  });

  it('migrates legacy fw-np-compare into the canonical key and removes it', () => {
    const store = fakeStorage({
      [COMPARE_LEGACY_KEY]: JSON.stringify([{ id: UUID_A, title: 'Maya Urban Towns' }]),
    });
    const entries = loadCompareEntries(store);
    expect(entries).toEqual([{ id: `c21-${UUID_A}`, title: 'Maya Urban Towns' }]);
    expect(store.data.has(COMPARE_LEGACY_KEY)).toBe(false);
    expect(JSON.parse(store.data.get(COMPARE_STORE_KEY)!)).toEqual(entries);
  });

  it('merges canonical + legacy, canonical first, deduped, capped at 3', () => {
    const store = fakeStorage({
      [COMPARE_STORE_KEY]: JSON.stringify([`c21-${UUID_A}`, `c21-${UUID_B}`]),
      [COMPARE_LEGACY_KEY]: JSON.stringify([
        { id: UUID_B, title: 'B' },
        { id: UUID_C, title: 'C' },
        { id: UUID_D, title: 'D' },
      ]),
    });
    const entries = loadCompareEntries(store);
    expect(entries.map((e) => e.id)).toEqual([`c21-${UUID_A}`, `c21-${UUID_B}`, `c21-${UUID_C}`]);
    expect(entries[1].title).toBe('B');
  });

  it('rewrites legacy string-array canonical values as entries', () => {
    const store = fakeStorage({ [COMPARE_STORE_KEY]: JSON.stringify([UUID_A]) });
    loadCompareEntries(store);
    expect(JSON.parse(store.data.get(COMPARE_STORE_KEY)!)).toEqual([
      { id: `c21-${UUID_A}`, title: null },
    ]);
  });

  it('toggle and add-front respect identity across id forms and the cap', () => {
    let entries = toggleCompareEntry([], { id: UUID_A, title: 'A' });
    entries = toggleCompareEntry(entries, { id: `c21-${UUID_A}` });
    expect(entries).toEqual([]);
    entries = [
      { id: `c21-${UUID_A}`, title: 'A' },
      { id: `c21-${UUID_B}`, title: 'B' },
      { id: `c21-${UUID_C}`, title: 'C' },
    ];
    expect(toggleCompareEntry(entries, { id: UUID_D })).toHaveLength(3);
    const added = addCompareEntryFront(entries, { id: UUID_B, title: 'B' });
    expect(added.duplicate).toBe(true);
    expect(added.entries[0].id).toBe(`c21-${UUID_B}`);
    expect(added.entries).toHaveLength(3);
  });

  it('write then load round-trips through the one key', () => {
    const store = fakeStorage();
    writeCompareEntries([{ id: UUID_A, title: 'A' }], store);
    expect(loadCompareEntries(store)).toEqual([{ id: `c21-${UUID_A}`, title: 'A' }]);
    writeCompareEntries([], store);
    expect(store.data.has(COMPARE_STORE_KEY)).toBe(false);
  });
});
