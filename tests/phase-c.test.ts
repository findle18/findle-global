// tests/phase-c.test.ts — Findle rectification Phase C (buyer journey).
//
// Covers the task's acceptance tests:
//   T17  sequential + rapid filter changes; Back/Forward (URL round-trip)
//   T18  featured cards under a constrained search
//   T19  AI candidate missing bedrooms/type → unknown, not confirmed
//   T20  explicit pre-construction / no-demo request → no demo resale
//   T21  save in directory → open in My Move → remove (shared saved homes)
//   T22  legacy finance route + repaired developer route → correct
//        intentional destination, no loops or unrelated redirects
//
// Baseline: the 7 known failures (6 db-integrity + 1 stale finance
// assertion) are untouched by this file. Synthetic data only — no live
// rows, no messages or leads to real clients.

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

import {
  evaluateCandidate,
  partitionCandidates,
  filterFeatured,
  shouldIncludeDemoResale,
  parseFiltersDeterministic,
  criteriaFromSearchFilters,
  cityAliasTarget,
  canonicalCityName,
  cityPoolTerm,
  emptySearchFilters,
  parseDirectoryFilters,
  directoryFilterQuery,
  mergeDirectoryParams,
  clampPage,
  matchSummary,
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
  readSavedRecords,
  readFavoriteIds,
  type SavedHomeRecord,
  type MinimalStorage,
} from '../lib/saved-homes';
import { vipTalkUrl, parseEnquiryIntent } from '../lib/enquiry-intent';

// --- Fixtures (synthetic rows shaped like c21_portal_listings) ---

// REVA (audit S02): detail page has no home-type/size value; the
// portal row carries "See documents" for beds and sqft.
const REVA = {
  id: 'baba9e37-a6a2-4509-a201-4e463898bacf',
  slug: 'reva-brampton',
  title: 'REVA',
  city: 'Brampton',
  developer: 'Test Builder',
  price_text: '$665,000',
  beds_text: 'See documents',
  sqft_text: 'See Documents',
  selling_status: 'Selling',
};
const MAYA_TOWNS = {
  id: '68c785cc-0000-4000-8000-000000000001',
  slug: 'maya-towns-brampton',
  title: 'Maya Towns',
  city: 'Brampton',
  developer: 'LIV Communities',
  price_text: '$619,990',
  beds_text: '2 Bedroom - 3 Bedroom',
  sqft_text: '1198 - 1709 Sq.Ft',
  selling_status: 'Selling',
};
const NAVERA = {
  id: 'aaaaaaaa-0000-4000-8000-000000000002',
  slug: 'navera-brampton',
  title: 'Navera at Mayfield Village',
  city: 'Brampton',
  developer: 'Test Builder',
  price_text: 'From $999,999',
  beds_text: '3 Bedroom - 4 Bedroom',
  sqft_text: '1500 - 2000 Sq.Ft',
  selling_status: 'Selling',
};
const OSSINGTON = {
  id: 'bbbbbbbb-0000-4000-8000-000000000003',
  slug: 'the-ossington-toronto',
  title: 'The Ossington',
  city: 'Toronto',
  developer: 'Test Builder',
  price_text: 'From $1,450,000',
  beds_text: '2 Bedroom - 3 Bedroom',
  sqft_text: '1000 - 1500 Sq.Ft',
  selling_status: 'Selling',
};
const DEMO_RESALE = {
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

const CONSTRAINED = { city: 'Brampton', maxPrice: 700000, minBeds: 3, propertyType: 'town' as const };

function memoryStorage(): MinimalStorage & { dump: () => Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    dump: () => Object.fromEntries(map),
  };
}

// ---------------------------------------------------------------------------
// T17 — sequential + rapid filter changes; Back/Forward
// ---------------------------------------------------------------------------
describe('T17 directory filter URL contract', () => {
  it('sequential changes preserve every active filter', () => {
    let qs = mergeDirectoryParams({}, { city: 'brampton' });
    qs = mergeDirectoryParams(Object.fromEntries(new URLSearchParams(qs).entries()), { maxPrice: '700000' });
    qs = mergeDirectoryParams(Object.fromEntries(new URLSearchParams(qs).entries()), { beds: '3' });
    const params = new URLSearchParams(qs);
    expect(params.get('city')).toBe('brampton');
    expect(params.get('maxPrice')).toBe('700000');
    expect(params.get('beds')).toBe('3');
  });

  it('rapid changes from the same stale snapshot do not drop a filter when chained (the race fix)', () => {
    // The bug: two onChange events read the SAME searchParams snapshot.
    // Each merge alone is correct — but the second one, built from the
    // stale base, drops the first change. That is the verified cause.
    const staleBase = { city: 'brampton' };
    const first = mergeDirectoryParams(staleBase, { maxPrice: '700000' });
    const secondFromStale = mergeDirectoryParams(staleBase, { beds: '3' });
    expect(new URLSearchParams(secondFromStale).get('maxPrice')).toBeNull();

    // The fix: chain the second change off the first change's INTENDED
    // params (the pending queue in DirectoryInteractive), not the
    // stale snapshot — nothing is dropped.
    const chained = mergeDirectoryParams(
      Object.fromEntries(new URLSearchParams(first).entries()),
      { beds: '3' },
    );
    const params = new URLSearchParams(chained);
    expect(params.get('city')).toBe('brampton');
    expect(params.get('maxPrice')).toBe('700000');
    expect(params.get('beds')).toBe('3');
  });

  it('a filter change resets pagination; a page-only change keeps filters', () => {
    const changed = mergeDirectoryParams({ city: 'brampton', page: '3' }, { maxPrice: '700000' });
    expect(new URLSearchParams(changed).get('page')).toBeNull();
    const paged = mergeDirectoryParams({ city: 'brampton', maxPrice: '700000' }, { page: '2' });
    const params = new URLSearchParams(paged);
    expect(params.get('page')).toBe('2');
    expect(params.get('city')).toBe('brampton');
  });

  it('Back/Forward and shared URLs reproduce the selected filter state', () => {
    // Regression fixture: /directory?beds=3&city=brampton&maxPrice=700000
    const parsed = parseDirectoryFilters({ beds: '3', city: 'brampton', maxPrice: '700000' });
    expect(parsed).toMatchObject({ city: 'BRAMPTON', maxPrice: 700000, beds: 3 });
    const qs = directoryFilterQuery(parsed);
    const reparsed = parseDirectoryFilters(Object.fromEntries(new URLSearchParams(qs).entries()));
    expect(reparsed).toMatchObject({ city: 'BRAMPTON', maxPrice: 700000, beds: 3 });
    // Unknown/unsupported type values are ignored, never guessed.
    expect(parseDirectoryFilters({ type: 'castle' }).type).toBeNull();
    expect(parseDirectoryFilters({ type: 'town' }).type).toBe('town');
  });

  it('clamps pagination after filters change', () => {
    expect(clampPage(5, 3)).toBe(3);
    expect(clampPage(0, 3)).toBe(1);
    expect(clampPage(2, 3)).toBe(2);
    expect(clampPage(1, 1)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// T18 — featured cards under a constrained search
// ---------------------------------------------------------------------------
describe('T18 featured strip respects the active brief', () => {
  it('drops featured cards that fail the brief, keeps the one that confirms it', () => {
    // Phase 1 item 1.5: a project-level row (starting price + bedroom
    // range) can no longer confirm a beds+price brief — only a unit
    // record can. Maya Towns as published is possible, not confirmed.
    const featured = filterFeatured([NAVERA, OSSINGTON, MAYA_TOWNS], CONSTRAINED);
    expect(featured).toEqual([]);
    const withUnit = { ...MAYA_TOWNS, unitBeds: 3, unitPrice: 619990 };
    expect(filterFeatured([NAVERA, OSSINGTON, withUnit], CONSTRAINED).map((r) => r.title)).toEqual([
      'Maya Towns',
    ]);
  });

  it('shows no featured strip when no featured card matches', () => {
    expect(filterFeatured([NAVERA, OSSINGTON], CONSTRAINED)).toEqual([]);
  });

  it('is unchanged with no active filters', () => {
    const rows = [NAVERA, OSSINGTON];
    expect(filterFeatured(rows, {})).toEqual(rows);
  });
});

// ---------------------------------------------------------------------------
// T19 — AI candidate missing bedrooms/type → unknown, not confirmed
// ---------------------------------------------------------------------------
describe('T19 unknown criteria are never a verified match', () => {
  it('REVA is a possible match, not a confirmed match, for the fixture brief', () => {
    const ev = evaluateCandidate(REVA, CONSTRAINED);
    expect(ev.verdict).toBe('possible-match');
    expect(ev.criteria.find((c) => c.key === 'beds')?.status).toBe('unknown');
    expect(ev.criteria.find((c) => c.key === 'type')?.status).toBe('unknown');
    expect(ev.criteria.find((c) => c.key === 'price')?.status).toBe('confirmed');
    expect(ev.criteria.find((c) => c.key === 'city')?.status).toBe('confirmed');
    expect(ev.missingLabels).toEqual(expect.arrayContaining(['Bedrooms', 'Home type']));
    expect(matchSummary(ev)).toContain('Not verified');
  });

  it('blank bedrooms and placeholder text are unknown, never confirmed', () => {
    for (const beds of ['', 'See documents', 'See floor plans', 'TBA']) {
      const ev = evaluateCandidate({ ...MAYA_TOWNS, beds_text: beds }, { minBeds: 3 });
      expect(ev.criteria.find((c) => c.key === 'beds')?.status).toBe('unknown');
      expect(ev.verdict).toBe('possible-match');
    }
  });

  it('a known bedroom count below the minimum is does-not-match, not unknown', () => {
    const ev = evaluateCandidate({ ...MAYA_TOWNS, beds_text: '2 Bedroom' }, { minBeds: 3 });
    expect(ev.criteria.find((c) => c.key === 'beds')?.status).toBe('does-not-match');
    expect(ev.verdict).toBe('does-not-match');
  });

  it('a project-level candidate is only a possible match until a unit record confirms beds + price together', () => {
    // Phase 1 item 1.5: the starting price and bedroom range each
    // confirm on their own, but no single unit is verified to satisfy
    // both — so the combination is possible, with 'Exact unit' named.
    const ev = evaluateCandidate(MAYA_TOWNS, CONSTRAINED);
    expect(ev.verdict).toBe('possible-match');
    expect(ev.priceIsProjectLevel).toBe(true);
    // Current short caveat (lib/project-matching UNIT_PRICE_NOTE): the
    // exact-model price is unconfirmed — same honesty, shorter copy.
    expect(ev.unitPriceNote).toBe('Model price needs confirmation.');
    expect(ev.criteria.find((c) => c.key === 'unit-fit')?.status).toBe('unknown');
    expect(ev.missingLabels).toContain('Exact unit');
    const withUnit = { ...MAYA_TOWNS, unitBeds: 3, unitPrice: 619990 };
    expect(evaluateCandidate(withUnit, CONSTRAINED).verdict).toBe('confirmed-match');
  });

  it('partition keeps possible matches out of the confirmed result set', () => {
    const { confirmed, possible, excluded } = partitionCandidates(
      [REVA, MAYA_TOWNS, NAVERA, OSSINGTON],
      CONSTRAINED,
    );
    // Phase 1 item 1.5: Maya Towns is possible, not confirmed, under a
    // beds+price brief — no unit record verifies the combination.
    expect(confirmed.map((c) => c.row.title)).toEqual([]);
    expect(possible.map((c) => c.row.title)).toEqual(['REVA', 'Maya Towns']);
    expect(excluded.map((c) => c.row.title).sort()).toEqual(['Navera at Mayfield Village', 'The Ossington']);
  });
});

// ---------------------------------------------------------------------------
// T20 — explicit pre-construction / no-demo request → no demo resale
// ---------------------------------------------------------------------------
describe('T20 demo scope for a pre-construction request', () => {
  const PROMPT =
    'Only pre-construction townhomes in Brampton under $700,000 with at least 3 bedrooms. Exclude demo listings.';

  it('parses the fixture prompt as pre-con, town, Brampton, $700K, 3+ beds, demo excluded', () => {
    const f = parseFiltersDeterministic(PROMPT, emptySearchFilters());
    expect(f).toMatchObject({
      tenure: 'pre-con',
      propertyType: 'town',
      city: 'Brampton',
      maxPrice: 700000,
      minBeds: 3,
      excludeDemo: true,
    });
  });

  it('never includes demo resale for a pre-con request, with or without an explicit exclusion, or when tenure is unset', () => {
    expect(shouldIncludeDemoResale({ tenure: 'pre-con' })).toBe(false);
    expect(shouldIncludeDemoResale({ tenure: 'pre-con', excludeDemo: true })).toBe(false);
    expect(shouldIncludeDemoResale({ tenure: 'resale', excludeDemo: true })).toBe(false);
    expect(shouldIncludeDemoResale({ tenure: 'resale' })).toBe(true);
    // Phase 1 item 1.5: demo resale is opt-in only — an unset tenure no
    // longer includes demos (was true before the opt-in change).
    expect(shouldIncludeDemoResale({})).toBe(false);
  });

  it('a demo resale row is excluded from a pre-con partition, and REVA is still only possible', () => {
    const f = parseFiltersDeterministic(PROMPT, emptySearchFilters());
    const { confirmed, possible, excluded } = partitionCandidates(
      [REVA, MAYA_TOWNS, DEMO_RESALE],
      criteriaFromSearchFilters(f),
    );
    // Phase 1 item 1.5: Maya Towns is possible, not confirmed, under a
    // beds+price brief — no unit record verifies the combination.
    expect(confirmed.map((c) => c.row.title)).toEqual([]);
    expect(possible.map((c) => c.row.title)).toEqual(['REVA', 'Maya Towns']);
    expect(excluded.map((c) => c.row.title)).toEqual(['42 Larkspur Rd']);
    expect(evaluateCandidate(DEMO_RESALE, criteriaFromSearchFilters(f)).verdict).toBe('does-not-match');
  });
});

// ---------------------------------------------------------------------------
// T21 — save in directory → open in My Move → remove
// ---------------------------------------------------------------------------
describe('T21 one shared saved-home representation', () => {
  const UUID = '14d2e8b9-fd9c-4c3f-8524-b07aa8635481';
  const directorySave: SavedHomeRecord = {
    id: 'fav-1', listing_id: `c21-${UUID}`, listing_title: 'Maya Towns',
    source: 'directory', created_at: '2026-11-10T00:00:00Z',
  };
  const aiSave: SavedHomeRecord = {
    id: 'local-1', listing_id: UUID, listing_title: 'Maya Towns',
    source: 'Findle · builder data', created_at: '2026-11-10T00:00:00Z',
  };

  it('a c21- save and a bare-UUID save of the same project are one home', () => {
    expect(canonicalSavedKey(`c21-${UUID}`)).toBe(canonicalSavedKey(UUID));
    expect(dedupeSavedHomes([directorySave, aiSave])).toHaveLength(1);
  });

  it('saving in the directory shows the same named project in My Move, and removing clears both stores', () => {
    const store = memoryStorage();
    addSavedAcrossStores(store, directorySave);
    // My Move reads both stores: the directory save is there, named.
    expect(readSavedRecords(store)).toHaveLength(1);
    expect(readSavedRecords(store)[0].listing_title).toBe('Maya Towns');
    expect(readFavoriteIds(store)).toEqual([`c21-${UUID}`]);
    expect(readSavedIds(store).has(canonicalSavedKey(UUID))).toBe(true);

    // The same project saved from AI does not duplicate it.
    addSavedAcrossStores(store, aiSave);
    expect(readSavedRecords(store)).toHaveLength(1);

    // Removing by either id form clears both stores and the save state.
    removeSavedAcrossStores(store, UUID);
    expect(readSavedRecords(store)).toEqual([]);
    expect(readFavoriteIds(store)).toEqual([]);
    expect(readSavedIds(store).size).toBe(0);
  });

  it('guest sign-in merge keeps the guest save once, with its title', () => {
    const server: SavedHomeRecord[] = [{
      id: 'srv-1', listing_id: UUID, listing_title: null,
      source: 'Findle · builder data', created_at: '2026-11-10T00:00:00Z',
    }];
    const merged = mergeSavedHomes(server, [directorySave]);
    expect(merged).toHaveLength(1);
    expect(merged[0].listing_title).toBe('Maya Towns');
  });

  it('removing by canonical identity works across id forms', () => {
    expect(removeSavedHome([directorySave], UUID)).toEqual([]);
    expect(removeSavedHome([aiSave], `c21-${UUID}`)).toEqual([]);
  });

  it('a saved home never shows a raw id as its title; a gone project is an honest unavailable state', () => {
    const gone: SavedHomeRecord = {
      id: 'fav-2', listing_id: `c21-${UUID}`, listing_title: null,
      source: 'directory', created_at: '', unavailable: true,
    };
    const display = savedHomeDisplay(gone);
    expect(display.title).toBe('Saved home no longer listed');
    expect(display.unavailable).toBe(true);
    expect(display.title).not.toContain('c21-');
    expect(savedHomeDisplay(directorySave).title).toBe('Maya Towns');
  });

  it('every saved item has a working detail link, or none for a demo sample', () => {
    expect(savedHomeDetailUrl({ ...directorySave, slug: 'maya-towns-brampton' })).toBe('/projects/maya-towns-brampton');
    expect(savedHomeDetailUrl(aiSave)).toBe(`/directory/c21-${UUID}`);
    expect(savedHomeDetailUrl({
      id: 'd1', listing_id: 'demo-1', listing_title: '42 Larkspur Rd',
      source: 'demo', created_at: '', is_demo: true,
    })).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// T22 — legacy finance route + repaired developer route
// ---------------------------------------------------------------------------
describe('T22 route continuity: finance legacy route and developer repair', () => {
  const nextConfig = fs.readFileSync(new URL('../next.config.ts', import.meta.url), 'utf8');

  it('/FindleFinance 301s to the canonical /finance/mortgages (Dec SEO)', () => {
    // Intentional consolidation (Phase B, Nov 30): the legacy mixed-case
    // route is retired as a page and permanently redirects, one hop, to
    // the mortgage-introduction service. Both case variants land there.
    expect(nextConfig).toContain(
      "{ source: '/FindleFinance', destination: '/finance/mortgages', statusCode: 301 }",
    );
    expect(nextConfig).toContain(
      "{ source: '/findlefinance', destination: '/finance/mortgages', statusCode: 301 }",
    );
    expect(fs.existsSync(new URL('../app/FindleFinance/page.tsx', import.meta.url))).toBe(false);
    const page = fs.readFileSync(new URL('../app/finance/mortgages/page.tsx', import.meta.url), 'utf8');
    expect(page).toContain('introduction service');
  });

  it('the repaired Tridel slug redirects permanently to the real profile', () => {
    expect(nextConfig).toContain("source: '/developers/tridel-homes'");
    expect(nextConfig).toContain("destination: '/developers/tridel'");
    expect(nextConfig).toMatch(/source:\s*'\/developers\/tridel-homes',\s*destination:\s*'\/developers\/tridel',\s*permanent:\s*true/);
  });

  it('no redirect loops: no destination is another rule’s source', () => {
    const pairs = [...nextConfig.matchAll(/source:\s*'([^']+)'[\s\S]{0,200}?destination:\s*'([^']+)'/g)]
      .map((m) => ({ source: m[1], destination: m[2] }));
    expect(pairs.length).toBeGreaterThan(0);
    const sources = new Set(pairs.map((p) => p.source));
    for (const p of pairs) {
      // Absolute destinations (host canonicalisation) are not routes.
      if (p.destination.startsWith('/')) {
        expect(sources.has(p.destination)).toBe(false);
      }
    }
  });

  it('/crm is the unified CRM; the old admin CRM redirects into it (Dec 17, 2026)', () => {
    // CRM v2 replaced the old Release 2 admin CRM: /crm itself serves the
    // unified (Style 1 + Phase 2 conversation-first) CRM and is not a
    // redirect source; legacy /admin/crm URLs land on it.
    expect(nextConfig).not.toContain("source: '/crm'");
    expect(nextConfig).toContain('CRM v2 (2026-12-17');
    expect(nextConfig).toContain("{ source: '/admin/crm', destination: '/crm', permanent: true }");
    const page = fs.readFileSync(new URL('../app/crm/page.tsx', import.meta.url), 'utf8');
    expect(page).toContain('Phase 2 conversation-first');
  });

  it('Market Insights 301s to the canonical Home Report at /home-evaluation', () => {
    // Renamed twice since this test was written: /marketInsights ->
    // /home-valuation (Nov 30), then Dec 19 /home-evaluation (Home
    // Report) became the one canonical sell/valuation page and
    // /home-valuation consolidates into it — so the legacy route now
    // 301s straight to /home-evaluation, one hop.
    expect(nextConfig).toContain(
      "{ source: '/marketInsights', destination: '/home-evaluation', statusCode: 301 }",
    );
    expect(nextConfig).toContain(
      "{ source: '/home-valuation', destination: '/home-evaluation', statusCode: 301 }",
    );
    expect(fs.existsSync(new URL('../app/marketInsights/layout.tsx', import.meta.url))).toBe(false);
    const page = fs.readFileSync(new URL('../app/home-evaluation/page.tsx', import.meta.url), 'utf8');
    expect(page).toContain("canonical: 'https://www.findle.global/home-evaluation'");
    expect(page).toContain('Home Report');
    const footer = fs.readFileSync(new URL('../app/components/Footer.tsx', import.meta.url), 'utf8');
    expect(footer).toContain('Home Report');
    expect(footer).toContain('/home-evaluation');
    expect(footer).not.toContain('Market Insights');
    expect(footer).not.toContain('/marketInsights');
  });

  it('VIP intent travels in the URL with project + model, and parses back — no sensitive data', () => {
    const url = vipTalkUrl({ projectTitle: 'UpTown Woodbridge', model: 'Collection A' });
    expect(url.startsWith('/talk-to-sam?')).toBe(true);
    const intent = parseEnquiryIntent(url.split('?')[1]);
    // Dec 3, 2026: parse also returns city + projectSlug (null when the
    // URL does not carry them) to disambiguate duplicate project titles.
    expect(intent).toEqual({
      type: 'vip', project: 'UpTown Woodbridge', model: 'Collection A',
      city: null, projectSlug: null,
    });
    expect(vipTalkUrl()).toBe('/talk-to-sam?type=vip');
    expect(url).not.toMatch(/email|phone|budget|password/i);
    expect(parseEnquiryIntent('type=evil').type).toBeNull();
    expect(parseEnquiryIntent('type=valuation').type).toBe('valuation');
  });
});

// ---------------------------------------------------------------------------
// T23 — region cleanup aliases: a community/district search resolves to
// its canonical municipality (Nov 11, 2026). Listings are filed under the
// municipality; the community name survives in `neighborhood`.
// ---------------------------------------------------------------------------
describe('T23 region cleanup city aliases', () => {
  const scarboroughRow = {
    id: 't23-1', slug: 't23-scarborough', title: 'T23 Scarborough Project',
    city: 'Toronto', neighborhood: 'Scarborough - Woodside Square',
    developer: 'Test Builder', price_text: 'Pricing TBA', beds_text: '2 Bedroom',
  };
  const torontoRowNoDistrict = { ...scarboroughRow, id: 't23-2', slug: 't23-downtown', neighborhood: null };
  const vaughanRow = { ...scarboroughRow, id: 't23-3', slug: 't23-vaughan', city: 'Vaughan', neighborhood: 'Woodbridge' };

  it('canonical names resolve; non-aliases pass through', () => {
    expect(canonicalCityName('Scarborough')).toBe('Toronto');
    expect(canonicalCityName('keswick')).toBe('Georgina');
    expect(canonicalCityName('Toronto')).toBe('Toronto');
    expect(cityAliasTarget(' Atlantis ')).toBeNull();
    expect(cityAliasTarget(null)).toBeNull();
  });

  it('pool term pools the canonical municipality unless the term is a substring of it', () => {
    expect(cityPoolTerm('Scarborough')).toBe('Toronto');
    expect(cityPoolTerm('Bradford')).toBe('Bradford');
    expect(cityPoolTerm('Wasaga')).toBe('Wasaga');
    expect(cityPoolTerm('Vaughan')).toBe('Vaughan');
  });

  it('a district search confirms rows whose neighborhood names the district', () => {
    const ev = evaluateCandidate(scarboroughRow, { city: 'Scarborough' });
    expect(ev.criteria.find((c) => c.key === 'city')?.status).toBe('confirmed');
    expect(ev.verdict).toBe('confirmed-match');
  });

  it('a district search keeps other projects in the municipality as possible, never excluded', () => {
    const ev = evaluateCandidate(torontoRowNoDistrict, { city: 'Scarborough' });
    expect(ev.criteria.find((c) => c.key === 'city')?.status).toBe('unknown');
    expect(ev.verdict).toBe('possible-match');
  });

  it('a district search still excludes other municipalities', () => {
    const ev = evaluateCandidate(vaughanRow, { city: 'Scarborough' });
    expect(ev.criteria.find((c) => c.key === 'city')?.status).toBe('does-not-match');
    expect(ev.verdict).toBe('does-not-match');
  });

  it('a canonical search is an exact match, unchanged', () => {
    const ev = evaluateCandidate(scarboroughRow, { city: 'Toronto' });
    expect(ev.criteria.find((c) => c.key === 'city')?.status).toBe('confirmed');
    expect(ev.verdict).toBe('confirmed-match');
  });

  it('bradford: leftover community rows confirm exactly, canonical rows confirm via neighborhood', () => {
    const leftover = { ...scarboroughRow, id: 't23-4', city: 'Bradford', neighborhood: null };
    expect(evaluateCandidate(leftover, { city: 'Bradford' }).verdict).toBe('confirmed-match');
    const canonicalNb = { ...scarboroughRow, id: 't23-5', city: 'Bradford West Gwillimbury', neighborhood: 'Bradford' };
    expect(evaluateCandidate(canonicalNb, { city: 'Bradford' }).verdict).toBe('confirmed-match');
    const canonicalNoNb = { ...canonicalNb, id: 't23-6', neighborhood: null };
    expect(evaluateCandidate(canonicalNoNb, { city: 'Bradford' }).verdict).toBe('possible-match');
  });

  it('partitionCandidates splits a district search into confirmed / possible / excluded', () => {
    const { confirmed, possible, excluded } = partitionCandidates(
      [scarboroughRow, torontoRowNoDistrict, vaughanRow],
      { city: 'Scarborough' },
    );
    expect(confirmed.map((c) => c.row.id)).toEqual(['t23-1']);
    expect(possible.map((c) => c.row.id)).toEqual(['t23-2']);
    expect(excluded.map((c) => c.row.id)).toEqual(['t23-3']);
  });
});
