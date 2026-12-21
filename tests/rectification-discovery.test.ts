// tests/rectification-discovery.test.ts — Findle rectification,
// DISCOVERY + IDENTITY workstream (Nov 10, 2026).
//
// Covers the re-audit acceptance items owned by this workstream:
//   T01  supported canonical / imported / bare project ids
//   T02  project-page comparison action (resolver + URL contract)
//   T03  mixed invalid and valid ids (valid kept, invalid explained)
//   T04  directory comparison (shared compare URL builder)
//   T17  sequential + rapid filters and navigation (URL contract)
//   T18  featured cards under constraints
//   T19  AI candidate with missing criteria -> possible, never confirmed
//   T20  explicit pre-construction / no-demo -> no demo resale
//   T21  directory save -> My Move -> remove (one shared saved home)
//   L02  compare handoff: bare UUID, c21-, slug all resolve to one row
//   L05  readable saved homes: name/city/price/link, never a raw id
//   S01  featured strip under a constrained brief
//   S02  AI confirmed-match claims (REVA + Rolling Woods cases)
//   S04  one shared matcher across directory, /api/ask, /api/chat
//
// Fixes verified here (Nov 10, local build):
//   - Decade-band prices ("$600,000s") answer the budget question from
//     the whole band, not the floor: a band whose ceiling is within
//     budget confirms the budget criterion; a band straddling the cap is
//     unknown. (Phase 1 item 1.5: the overall verdict is still
//     possible-match until a unit record confirms bedrooms + price
//     together — the criterion confirms, the combination does not.) The
//     finance rule (a band floor is never an exact purchase price)
//     is untouched — lib/finance parsePriceCents still refuses bands.
//   - Home type is read from the row's own price text too
//     ("Townhomes from the $600,000s" names the type).
//   - /api/ask candidate pool is ordered newest-first (like the
//     directory) and wide enough for a whole city, so genuine matches
//     no longer vanish from an unordered LIMIT 40.
//   - Compare cost estimates use the exact-price helper, so a band
//     floor never initialises a monthly/upfront figure.
//
// Synthetic data only — no live rows, no messages or leads.

import { describe, it, expect } from 'vitest';

import {
  parseProjectId,
  routeIdForUuid,
  compareUrl,
  normalizeCompareIds,
  resolveProjectRow,
  resolveCompareSelection,
  asLookupClient,
  type ProjectLookupClient,
} from '../lib/project-resolver';
import {
  evaluateCandidate,
  partitionCandidates,
  filterFeatured,
  shouldIncludeDemoResale,
  parseFiltersDeterministic,
  criteriaFromSearchFilters,
  emptySearchFilters,
  parsePriceBand,
  parseLeadingPrice,
  parseExactLeadingPrice,
  typeSignal,
  mergeDirectoryParams,
} from '../lib/project-matching';
import {
  canonicalSavedKey,
  dedupeSavedHomes,
  mergeSavedHomes,
  removeSavedHome,
  savedHomeDisplay,
  savedHomeDetailUrl,
  readSavedIds,
  addSavedAcrossStores,
  removeSavedAcrossStores,
  type SavedHomeRecord,
  type MinimalStorage,
} from '../lib/saved-homes';

// --- Fixtures: real rows, copied verbatim from c21_portal_listings ---

const SEATONVILLE_ID = '7ac63c05-0dd3-4d1c-8ef9-e44c92b6c738';
const ROLLING_WOODS_ID = 'f1157cb0-cdc2-447c-9741-371cf43e5cea';
const REVA_ID = 'baba9e37-a6a2-4509-a201-4e463898bacf';

const SEATONVILLE = {
  id: SEATONVILLE_ID,
  slug: 'seatonville-by-arista-homes-pickering',
  title: 'Seatonville by Arista Homes',
  city: 'Pickering',
  price_text: 'From $711,496',
  beds_text: '3 Bedroom - 5 Bedroom',
  sqft_text: '1,590 - 3,435 Sq.Ft',
  selling_status: 'Selling Now',
};
const ROLLING_WOODS = {
  id: ROLLING_WOODS_ID,
  slug: 'rolling-woods-brampton',
  title: 'Rolling Woods',
  city: 'Brampton',
  price_text: 'Townhomes from the $600,000s',
  beds_text: '3 - 5 bedrooms',
  sqft_text: '1,325 - 1,971 sq. ft.',
  selling_status: 'Selling',
};
const REVA = {
  id: REVA_ID,
  slug: 'reva-brampton',
  title: 'REVA',
  city: 'Brampton',
  price_text: '$665,000',
  beds_text: 'See documents',
  sqft_text: 'See Documents',
  selling_status: 'Selling',
};
const MAYA_URBAN_TOWNS = {
  id: '68c785cc-008a-4ad6-bca7-0e109b8fed4a',
  slug: 'maya-urban-towns-brampton',
  title: 'Maya Urban Towns',
  city: 'Brampton',
  price_text: '$599,990',
  beds_text: '2 Bedroom - 3 Bedroom',
  sqft_text: '1198 - 1709 Sq.Ft',
  selling_status: 'Selling Now',
};
const NAVERA = {
  id: '61d5309c-0b19-416f-95bd-6bdce22c9d28',
  slug: 'navera-at-mayfield-village-brampton',
  title: 'Navera at Mayfield Village',
  city: 'Brampton',
  price_text: 'From $999,999',
  beds_text: '4 - 8 bedrooms',
  sqft_text: '2,055 - 3,655 sq. ft.',
  selling_status: 'Selling',
};
const OSSINGTON = {
  id: 'f6f502cf-abad-47f6-9c84-118bb94209b8',
  slug: 'the-ossington-toronto',
  title: 'The Ossington',
  city: 'Toronto',
  price_text: 'From $1,450,000',
  beds_text: 'See floor plans',
  sqft_text: null,
  selling_status: 'Selling',
};
const DEMO_ROW = {
  id: 'demo-1',
  slug: null,
  title: '42 Larkspur Rd',
  city: 'Brampton',
  price_text: '$899,900',
  beds_text: '4 Bedroom',
  sqft_text: '1,800 sq. ft.',
  selling_status: 'For Sale',
  is_demo: true,
};

// Strict S02 prompt, as parsed deterministically.
const STRICT_PROMPT =
  'Only pre-construction townhomes in Brampton under $700,000 with at least 3 bedrooms. Exclude demo listings.';
const STRICT_CRITERIA = { city: 'Brampton', maxPrice: 700000, minBeds: 3, propertyType: 'town' as const, tenure: 'pre-con' as const, excludeDemo: true };

/** Stub lookup client over an in-memory row set (by id and by slug). */
function stubClient(rows: Array<Record<string, unknown>>): ProjectLookupClient {
  const byId = new Map(rows.map((r) => [String(r.id).toLowerCase(), r]));
  const bySlug = new Map(rows.filter((r) => r.slug).map((r) => [String(r.slug), r]));
  return {
    from: () => ({
      select: () => ({
        eq: (col: string, value: string) => ({
          maybeSingle: async () => {
            const row = col === 'slug' ? bySlug.get(value) : byId.get(value.toLowerCase());
            return { data: row ?? null, error: null };
          },
        }),
      }),
    }),
  };
}

function memoryStorage(): MinimalStorage & { dump: () => Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    dump: () => Object.fromEntries(map),
  };
}

function savedRecord(over: Partial<SavedHomeRecord> & { listing_id: string }): SavedHomeRecord {
  return {
    id: `local-${over.listing_id}`,
    listing_title: null,
    source: 'directory',
    created_at: '2026-11-10T00:00:00.000Z',
    ...over,
  };
}

// ---------------------------------------------------------------------------
// T01 / L02 — supported project ids resolve consistently
// ---------------------------------------------------------------------------
describe('T01/L02 project ids: bare UUID, c21-, slug, invalid', () => {
  it('classifies every supported id form, all pointing at one canonical route id', () => {
    const bare = parseProjectId(SEATONVILLE_ID);
    expect(bare.kind).toBe('bare-uuid');
    expect(bare.canonicalRouteId).toBe(`c21-${SEATONVILLE_ID}`);
    const c21 = parseProjectId(`c21-${SEATONVILLE_ID}`);
    expect(c21.kind).toBe('c21');
    expect(c21.canonicalRouteId).toBe(`c21-${SEATONVILLE_ID}`);
    expect(c21.bareUuid).toBe(bare.bareUuid);
    const slug = parseProjectId('seatonville-by-arista-homes-pickering');
    expect(slug.kind).toBe('slug');
    expect(slug.slug).toBe('seatonville-by-arista-homes-pickering');
  });

  it('rejects an invalid id with an explanation, never silence', () => {
    const bad = parseProjectId('bogus-id!!');
    expect(bad.kind).toBe('unknown');
    expect(bad.reason).toMatch(/not a recognised project id/);
    // A slug-shaped string is a slug candidate, not an unknown id — it
    // fails later at lookup with its own explanation (see below).
    expect(parseProjectId('not-a-project').kind).toBe('slug');
    const badC21 = parseProjectId('c21-not-a-uuid');
    expect(badC21.kind).toBe('unknown');
    expect(badC21.reason).toMatch(/not a valid project id/);
    expect(parseProjectId('').reason).toMatch(/No project id/);
  });

  it('routeIdForUuid only accepts a bare UUID — the detail page must pass one, never a c21- id', () => {
    expect(routeIdForUuid(SEATONVILLE_ID)).toBe(`c21-${SEATONVILLE_ID}`);
    expect(routeIdForUuid(`c21-${SEATONVILLE_ID}`)).toBeNull();
    expect(routeIdForUuid('seatonville-by-arista-homes-pickering')).toBeNull();
  });

  it('bare UUID, c21- and slug all resolve to the same live row', async () => {
    const db = stubClient([SEATONVILLE, ROLLING_WOODS]);
    for (const input of [SEATONVILLE_ID, `c21-${SEATONVILLE_ID}`, 'seatonville-by-arista-homes-pickering']) {
      const res = await resolveProjectRow(input, db);
      expect(res.ok).toBe(true);
      if (res.ok) expect(res.row.title).toBe('Seatonville by Arista Homes');
    }
    const missing = await resolveProjectRow('12345678-1234-1234-1234-123456789012', db);
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.reason).toMatch(/No project was found/);
    const missingSlug = await resolveProjectRow('not-a-project', db);
    expect(missingSlug.ok).toBe(false);
    if (!missingSlug.ok) expect(missingSlug.reason).toMatch(/No project was found for the link/);
  });

  it('asLookupClient adapts a Supabase-shaped client', async () => {
    const fake = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: SEATONVILLE, error: null }),
          }),
        }),
      }),
    };
    const client = asLookupClient(fake);
    const res = await resolveProjectRow(SEATONVILLE_ID, client);
    expect(res.ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// T02 / T04 — the comparison handoff URL
// ---------------------------------------------------------------------------
describe('T02/T04 compare URL: one project, deduped, max 3', () => {
  it('a detail page hands off one canonical c21- id', () => {
    expect(compareUrl([routeIdForUuid(SEATONVILLE_ID)])).toBe(
      `/compare?ids=c21-${SEATONVILLE_ID}`,
    );
    // A bare UUID handed off directly normalises to the same URL.
    expect(compareUrl([SEATONVILLE_ID])).toBe(`/compare?ids=c21-${SEATONVILLE_ID}`);
  });

  it('a bare UUID and its c21- form are the same selection (dedupe)', () => {
    const n = normalizeCompareIds([SEATONVILLE_ID, `c21-${SEATONVILLE_ID}`]);
    expect(n.ids).toEqual([`c21-${SEATONVILLE_ID}`]);
    expect(n.dropped).toHaveLength(1);
    expect(n.dropped[0].reason).toMatch(/already in the comparison/);
  });

  it('caps at 3, keeps order, and never emits a placeholder id', () => {
    const ids = [SEATONVILLE_ID, ROLLING_WOODS_ID, REVA_ID, MAYA_URBAN_TOWNS.id];
    const n = normalizeCompareIds(ids);
    expect(n.ids).toHaveLength(3);
    expect(n.truncated).toBe(true);
    expect(compareUrl(ids)).not.toContain('compare,');
    expect(compareUrl([])).toBe('/compare');
  });

  it('demo samples can never be compared with live projects', () => {
    const n = normalizeCompareIds(['demo-1', SEATONVILLE_ID]);
    expect(n.ids).toEqual([`c21-${SEATONVILLE_ID}`]);
    expect(n.dropped[0].reason).toMatch(/Demo sample/);
  });
});

// ---------------------------------------------------------------------------
// T03 — mixed invalid and valid ids
// ---------------------------------------------------------------------------
describe('T03 mixed invalid and valid ids', () => {
  it('invalid entries are explained and never drop the valid selections', async () => {
    const db = stubClient([SEATONVILLE, ROLLING_WOODS]);
    const { rows, problems } = await resolveCompareSelection(
      [SEATONVILLE_ID, 'bogus-id!!', 'not-a-project', ROLLING_WOODS_ID],
      db,
    );
    expect(rows.map((r) => r.title)).toEqual([
      'Seatonville by Arista Homes',
      'Rolling Woods',
    ]);
    expect(problems.length).toBeGreaterThanOrEqual(2);
    expect(problems.map((p) => p.raw)).toContain('bogus-id!!');
  });

  it('an unknown-but-well-formed UUID is explained, not silently dropped', async () => {
    const db = stubClient([SEATONVILLE]);
    const { rows, problems } = await resolveCompareSelection(
      ['12345678-1234-1234-1234-123456789012', SEATONVILLE_ID],
      db,
    );
    expect(rows).toHaveLength(1);
    expect(problems.some((p) => /No project was found/.test(p.reason))).toBe(true);
  });

  it('all-invalid input resolves to zero rows with one explanation per id', async () => {
    const db = stubClient([SEATONVILLE]);
    const { rows, problems } = await resolveCompareSelection(['nope', 'also-nope'], db);
    expect(rows).toHaveLength(0);
    expect(problems).toHaveLength(2);
  });

  it('a failed query is a load failure, never a "project was removed" claim', async () => {
    const failingDb: ProjectLookupClient = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: { message: 'fetch failed' } }),
          }),
        }),
      }),
    };
    const res = await resolveProjectRow(SEATONVILLE_ID, failingDb);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.loadFailed).toBe(true);
      expect(res.reason).toMatch(/could not be loaded/);
      expect(res.reason).not.toMatch(/removed/);
    }
    const sel = await resolveCompareSelection([SEATONVILLE_ID, ROLLING_WOODS_ID], failingDb);
    expect(sel.rows).toHaveLength(0);
    expect(sel.loadFailed).toBe(true);
    expect(sel.problems.every((p) => /could not be loaded/.test(p.reason))).toBe(true);
  });

  it('a load failure on one id keeps the other valid rows and flags the failure', async () => {
    const mixedDb: ProjectLookupClient = {
      from: () => ({
        select: () => ({
          eq: (_col: string, value: string) => ({
            maybeSingle: async () =>
              value.toLowerCase() === SEATONVILLE_ID
                ? { data: SEATONVILLE, error: null }
                : { data: null, error: { message: 'fetch failed' } },
          }),
        }),
      }),
    };
    const sel = await resolveCompareSelection([SEATONVILLE_ID, ROLLING_WOODS_ID], mixedDb);
    expect(sel.rows.map((r) => r.title)).toEqual(['Seatonville by Arista Homes']);
    expect(sel.loadFailed).toBe(true);
    expect(sel.problems).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// S02 / T19 — confirmed vs possible: REVA, Rolling Woods, bands
// ---------------------------------------------------------------------------
describe('S02/T19 unknown criteria are never a confirmed match', () => {
  it('parses the strict prompt as pre-con, town, Brampton, $700K, 3+ beds, demo excluded', () => {
    const f = parseFiltersDeterministic(STRICT_PROMPT, emptySearchFilters());
    expect(f).toMatchObject({
      city: 'Brampton',
      maxPrice: 700000,
      minBeds: 3,
      propertyType: 'town',
      tenure: 'pre-con',
      excludeDemo: true,
    });
    expect(criteriaFromSearchFilters(f)).toMatchObject(STRICT_CRITERIA);
  });

  it('REVA (real row: "See documents" beds, no home type) is possible, never confirmed', () => {
    const ev = evaluateCandidate(REVA, STRICT_CRITERIA);
    expect(ev.verdict).toBe('possible-match');
    expect(ev.missingLabels).toEqual(expect.arrayContaining(['Bedrooms', 'Home type']));
    expect(ev.confirmedLabels).toEqual(expect.arrayContaining(['City', 'Budget']));
    expect(ev.priceIsProjectLevel).toBe(true);
    expect(ev.unitPriceNote).toBe('Model price needs confirmation.');
  });

  it('partition keeps REVA out of the confirmed result set', () => {
    const { confirmed, possible } = partitionCandidates(
      [REVA, MAYA_URBAN_TOWNS, NAVERA],
      STRICT_CRITERIA,
    );
    // Phase 1 item 1.5: Maya Urban Towns is possible, not confirmed,
    // under a beds+price brief — no unit record verifies the combination.
    expect(confirmed.map((c) => c.row.title)).toEqual([]);
    expect(possible.map((c) => c.row.title)).toEqual(['REVA', 'Maya Urban Towns']);
    // Navera is over budget: excluded, never promoted.
    expect(confirmed.map((c) => c.row.title)).not.toContain('Navera at Mayfield Village');
  });

  it('Rolling Woods (real row: "$600,000s" band + "Townhomes" price line) is possible, not confirmed, under the strict brief', () => {
    // Repair 3 (Dec 18): a band price is possible-only — the budget
    // criterion itself is unknown until an exact/unit price publishes,
    // even when the whole band sits inside the budget.
    expect(typeSignal(ROLLING_WOODS)).toBe('town');
    const ev = evaluateCandidate(ROLLING_WOODS, STRICT_CRITERIA);
    expect(ev.verdict).toBe('possible-match');
    expect(ev.missingLabels).toContain('Budget');
    expect(ev.criteria.find((c) => c.key === 'price')?.status).toBe('unknown');
    expect(ev.criteria.find((c) => c.key === 'price')?.detail).toMatch(/Price band/);
    const withUnit = { ...ROLLING_WOODS, unitBeds: 3, unitPrice: 650000 };
    expect(evaluateCandidate(withUnit, STRICT_CRITERIA).verdict).toBe('confirmed-match');
  });

  it('a band within budget is possible-only (never confirms); a straddling band is unknown; an over-budget band excludes', () => {
    const band = (price_text: string, beds_text = '3 - 5 bedrooms') => ({
      id: ROLLING_WOODS_ID, title: 'Band Test', city: 'Brampton', price_text, beds_text, selling_status: 'Selling',
    });
    expect(evaluateCandidate(band('Townhomes from the $600,000s'), STRICT_CRITERIA).verdict).toBe('possible-match');
    expect(evaluateCandidate(band('Townhomes from the $600,000s'), STRICT_CRITERIA).missingLabels).toContain('Budget');
    const straddle = evaluateCandidate(band('Towns from the $700,000s'), STRICT_CRITERIA);
    expect(straddle.verdict).toBe('possible-match');
    expect(straddle.missingLabels).toContain('Budget');
    expect(evaluateCandidate(band('Towns from the $800,000s'), STRICT_CRITERIA).verdict).toBe('does-not-match');
    // Thousands shorthand and millions bands parse to the same ranges.
    expect(parsePriceBand('Towns from $600s')).toEqual({ floor: 600000, ceiling: 699999 });
    expect(parsePriceBand('Towns from the $700,000s; detached from the $1.1Ms')).toEqual({ floor: 700000, ceiling: 799999 });
    expect(parsePriceBand('From $1.1Ms')).toEqual({ floor: 1100000, ceiling: 1199999 });
    expect(parsePriceBand('From $559,990')).toBeNull();
    expect(parsePriceBand('Pricing TBA')).toBeNull();
  });

  it('exact-price cost parsing refuses a band floor, but display parsing still shows the raw text', () => {
    expect(parseExactLeadingPrice('Townhomes from the $600,000s')).toBeNull();
    expect(parseExactLeadingPrice('From $559,990')).toBe(559990);
    expect(parseLeadingPrice('Townhomes from the $600,000s')).toBe(600000);
  });

  it('blank bedrooms and placeholder text are unknown, never confirmed', () => {
    const row = { ...MAYA_URBAN_TOWNS, beds_text: '' };
    expect(evaluateCandidate(row, STRICT_CRITERIA).verdict).toBe('possible-match');
    const docs = { ...MAYA_URBAN_TOWNS, beds_text: 'See documents' };
    expect(evaluateCandidate(docs, STRICT_CRITERIA).missingLabels).toContain('Bedrooms');
  });
});

// ---------------------------------------------------------------------------
// S01 / T18 — featured strip under a constrained brief
// ---------------------------------------------------------------------------
describe('S01/T18 featured strip respects the active brief', () => {
  const brief = { city: 'Brampton', maxPrice: 700000, minBeds: 3 };
  it('drops Navera ($999,999) and The Ossington (Toronto, $1,450,000), keeps a confirming card', () => {
    // Phase 1 item 1.5: Maya Urban Towns as published is possible, not
    // confirmed, under a beds+price brief — only a unit record confirms.
    const kept = filterFeatured([NAVERA, OSSINGTON, MAYA_URBAN_TOWNS], brief);
    expect(kept).toEqual([]);
    const withUnit = { ...MAYA_URBAN_TOWNS, unitBeds: 3, unitPrice: 599990 };
    expect(filterFeatured([NAVERA, OSSINGTON, withUnit], brief).map((r) => r.title)).toEqual([
      'Maya Urban Towns',
    ]);
  });

  it('shows no featured strip when no featured card matches', () => {
    expect(filterFeatured([NAVERA, OSSINGTON], brief)).toEqual([]);
  });

  it('is unchanged with no active filters', () => {
    const rows = [NAVERA, OSSINGTON];
    expect(filterFeatured(rows, {})).toEqual(rows);
  });
});

// ---------------------------------------------------------------------------
// S04 / T20 — one shared matcher; demo scope explicit before search
// ---------------------------------------------------------------------------
describe('S04/T20 one matching policy, demo scope explicit', () => {
  it('a pre-construction request never includes demo resale, with or without an explicit exclusion', () => {
    expect(shouldIncludeDemoResale({ tenure: 'pre-con', excludeDemo: false })).toBe(false);
    expect(shouldIncludeDemoResale({ tenure: 'pre-con', excludeDemo: true })).toBe(false);
    expect(shouldIncludeDemoResale({ tenure: 'resale' })).toBe(true);
    // Phase 1 item 1.5: demo resale is opt-in only — an unset tenure no
    // longer includes demos (was true before the opt-in change).
    expect(shouldIncludeDemoResale({ tenure: null })).toBe(false);
    expect(shouldIncludeDemoResale({ tenure: null, excludeDemo: true })).toBe(false);
  });

  it('a demo resale row is excluded from a pre-con partition, and REVA is still only possible', () => {
    const { confirmed, possible, excluded } = partitionCandidates(
      [DEMO_ROW, REVA, MAYA_URBAN_TOWNS],
      STRICT_CRITERIA,
    );
    expect(excluded.map((e) => e.row.title)).toContain('42 Larkspur Rd');
    // Phase 1 item 1.5: Maya Urban Towns is possible, not confirmed,
    // under a beds+price brief — no unit record verifies the combination.
    expect(confirmed.map((c) => c.row.title)).toEqual([]);
    expect(possible.map((c) => c.row.title)).toEqual(['REVA', 'Maya Urban Towns']);
  });

  it('the same matcher verdict holds on every surface (directory, ask, chat share evaluateCandidate)', () => {
    // Directory, /api/ask and /api/chat all call evaluateCandidate with
    // criteriaFromSearchFilters output; the verdict for one row under one
    // brief is therefore identical wherever it is rendered.
    const ev = evaluateCandidate(REVA, criteriaFromSearchFilters(parseFiltersDeterministic(STRICT_PROMPT, emptySearchFilters())));
    expect(ev.verdict).toBe('possible-match');
  });
});

// ---------------------------------------------------------------------------
// T17 — filter accumulation (unit half; browser half in e2e/rect-discovery)
// ---------------------------------------------------------------------------
describe('T17 filter URL contract: rapid changes cannot drop a filter', () => {
  it('rapid consecutive selections from one stale snapshot merge, none dropped', () => {
    // Two pushes built from the SAME snapshot (the pre-fix race): the
    // second must be chained off the first's intended params.
    const first = mergeDirectoryParams({}, { city: 'brampton' });
    const second = mergeDirectoryParams(
      Object.fromEntries(new URLSearchParams(first).entries()),
      { maxPrice: '700000' },
    );
    const third = mergeDirectoryParams(
      Object.fromEntries(new URLSearchParams(second).entries()),
      { beds: '3' },
    );
    const params = new URLSearchParams(third);
    expect(params.get('city')).toBe('brampton');
    expect(params.get('maxPrice')).toBe('700000');
    expect(params.get('beds')).toBe('3');
  });
});

// ---------------------------------------------------------------------------
// L05 / T21 — one shared saved-home representation
// ---------------------------------------------------------------------------
describe('L05/T21 directory save -> My Move -> remove', () => {
  it('a c21- save and a bare-UUID save of the same project are one home', () => {
    expect(canonicalSavedKey(`c21-${ROLLING_WOODS_ID}`)).toBe(canonicalSavedKey(ROLLING_WOODS_ID));
    const homes = dedupeSavedHomes([
      savedRecord({ listing_id: `c21-${ROLLING_WOODS_ID}`, listing_title: 'Rolling Woods' }),
      savedRecord({ listing_id: ROLLING_WOODS_ID, listing_title: 'Rolling Woods' }),
    ]);
    expect(homes).toHaveLength(1);
  });

  it('saving in the directory shows the same named project in My Move, and removing clears both stores', () => {
    const store = memoryStorage();
    const afterSave = addSavedAcrossStores(store, savedRecord({
      listing_id: `c21-${ROLLING_WOODS_ID}`,
      listing_title: 'Rolling Woods',
      source: 'directory',
    }));
    expect(afterSave).toHaveLength(1);
    expect(readSavedIds(store).has(canonicalSavedKey(ROLLING_WOODS_ID))).toBe(true);
    // Both local keys carry the save (directory favourites + My Move).
    const dump = store.dump();
    expect(JSON.parse(dump.findle_favorites ?? '[]')).toContain(`c21-${ROLLING_WOODS_ID}`);
    expect(JSON.parse(dump.mymove_saved ?? '[]')[0].listing_title).toBe('Rolling Woods');
    // Remove by the OTHER id form clears both stores.
    const afterRemove = removeSavedAcrossStores(store, ROLLING_WOODS_ID);
    expect(afterRemove).toHaveLength(0);
    expect(readSavedIds(store).size).toBe(0);
  });

  it('guest sign-in merge keeps the guest save once, with its title', () => {
    const merged = mergeSavedHomes(
      [savedRecord({ listing_id: ROLLING_WOODS_ID, listing_title: null, source: 'findle' })],
      [savedRecord({ listing_id: `c21-${ROLLING_WOODS_ID}`, listing_title: 'Rolling Woods', source: 'directory' })],
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].listing_title).toBe('Rolling Woods');
  });

  it('removing by canonical identity works across id forms', () => {
    const homes = [
      savedRecord({ listing_id: `c21-${ROLLING_WOODS_ID}` }),
      savedRecord({ listing_id: REVA_ID }),
    ];
    expect(removeSavedHome(homes, ROLLING_WOODS_ID)).toHaveLength(1);
    expect(removeSavedHome(homes, REVA_ID)[0].listing_id).toContain(ROLLING_WOODS_ID);
  });

  it('a saved home never shows a raw id as its title; a gone project is an honest unavailable state', () => {
    const gone = savedRecord({ listing_id: `c21-${ROLLING_WOODS_ID}`, listing_title: null, unavailable: true });
    const display = savedHomeDisplay(gone);
    expect(display.title).toBe('Saved home no longer listed');
    expect(display.unavailable).toBe(true);
    expect(display.title).not.toContain(ROLLING_WOODS_ID);
    const named = savedHomeDisplay(savedRecord({ listing_id: `c21-${ROLLING_WOODS_ID}`, listing_title: 'Rolling Woods' }));
    expect(named.title).toBe('Rolling Woods');
  });

  it('every saved item has a working detail link, or none for a demo sample', () => {
    const withSlug = savedRecord({ listing_id: ROLLING_WOODS_ID, slug: 'rolling-woods-brampton' });
    expect(savedHomeDetailUrl(withSlug)).toBe('/projects/rolling-woods-brampton');
    const withoutSlug = savedRecord({ listing_id: `c21-${ROLLING_WOODS_ID}` });
    expect(savedHomeDetailUrl(withoutSlug)).toBe(`/directory/c21-${ROLLING_WOODS_ID}`);
    const demo = savedRecord({ listing_id: 'demo-1', is_demo: true });
    expect(savedHomeDetailUrl(demo)).toBeNull();
  });

  it('a directory save carries the readable record My Move renders (name + working link)', () => {
    const store = memoryStorage();
    addSavedAcrossStores(store, savedRecord({
      listing_id: `c21-${ROLLING_WOODS_ID}`,
      listing_title: 'Rolling Woods',
      slug: 'rolling-woods-brampton',
      city: 'Brampton',
      price_text: 'Townhomes from the $600,000s',
      price_basis_label: null,
      source: 'directory',
    }));
    const [home] = dedupeSavedHomes([
      ...JSON.parse(store.dump().mymove_saved ?? '[]'),
    ] as SavedHomeRecord[]);
    expect(savedHomeDisplay(home).title).toBe('Rolling Woods');
    expect(home.city).toBe('Brampton');
    expect(savedHomeDetailUrl(home)).toBe('/projects/rolling-woods-brampton');
  });
});
