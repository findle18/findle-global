// tests/phase-d.test.ts — Findle rectification Phase D (data and content,
// master prompt §§16, 17, 19).
//
// Covers:
//   D01  cooling-off copy: condo/freehold split + January 1, 2028 date
//        (HCRA + O. Reg. 290/26), no stale January 1, 2027 date
//   D02  geo data-quality queue buckets (lib/geo.ts geoQueueBucket)
//   D03  per-field source + freshness labels (lib/normalized-project.ts
//        fieldFreshness + geocode provenance on verified pins)
//   D04  /compare metadata: parameterised comparison view is noindex with
//        a canonical to the bare route
//   D05  privacy alignment markers (copy lives in app/privacy/page.tsx;
//        this test pins the facts the copy must state, so a future edit
//        that reverts them fails loudly)
//
// Baseline: the 7 known failures (6 db-integrity + 1 stale finance
// assertion) are untouched by this file.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  COOLING_OFF_CONDO,
  COOLING_OFF_FREEHOLD_TODAY,
  COOLING_OFF_FREEHOLD_FROM_2028,
  COOLING_OFF_SHORT_ANSWER,
  COOLING_OFF_SOURCES,
  COOLING_OFF_CHECKED_DATE,
} from '../lib/cooling-off';
import { geoQueueBucket } from '../lib/geo';
import {
  normalizeProjectRow,
  fieldFreshness,
  known,
  unknown,
} from '../lib/normalized-project';
import { metadata as compareMetadata } from '../app/compare/layout';

describe('D01 — cooling-off copy (audit §17, P1)', () => {
  it('condo right cites the Condominium Act, 1998, s. 73 with the document trigger', () => {
    expect(COOLING_OFF_CONDO).toContain('Condominium Act, 1998, s. 73');
    expect(COOLING_OFF_CONDO).toContain('10-day rescission');
    expect(COOLING_OFF_CONDO).toContain('disclosure statement');
    expect(COOLING_OFF_CONDO).toContain("Condominium Buyer\u2019s Guide");
    expect(COOLING_OFF_CONDO).toContain('written notice');
  });

  it('freehold today: no statutory period — the APS governs', () => {
    expect(COOLING_OFF_FREEHOLD_TODAY).toContain(
      'no statutory cooling-off period for a new freehold home',
    );
    expect(COOLING_OFF_FREEHOLD_TODAY).toContain('today');
  });

  it('freehold from 2028: January 1, 2028, O. Reg. 290/26, not yet in force, HCRA', () => {
    expect(COOLING_OFF_FREEHOLD_FROM_2028).toContain('January 1, 2028');
    expect(COOLING_OFF_FREEHOLD_FROM_2028).toContain('O. Reg. 290/26');
    expect(COOLING_OFF_FREEHOLD_FROM_2028).toContain('not yet in force');
    expect(COOLING_OFF_FREEHOLD_FROM_2028).toContain('HCRA');
    expect(COOLING_OFF_FREEHOLD_FROM_2028).toContain('November 2026');
    // Applies to agreements entered into on or after that date.
    expect(COOLING_OFF_FREEHOLD_FROM_2028).toContain('on or after that date');
    // Exclusions from O. Reg. 290/26 s. 2(1).
    expect(COOLING_OFF_FREEHOLD_FROM_2028).toContain('vacant-land condominium');
    expect(COOLING_OFF_FREEHOLD_FROM_2028).toContain('POTL');
  });

  it('the stale January 1, 2027 start date appears nowhere in the copy', () => {
    for (const text of [
      COOLING_OFF_CONDO,
      COOLING_OFF_FREEHOLD_TODAY,
      COOLING_OFF_FREEHOLD_FROM_2028,
      COOLING_OFF_SHORT_ANSWER,
    ]) {
      expect(text).not.toContain('January 1, 2027');
      expect(text).not.toContain('Jan 1, 2027');
    }
  });

  it('the short answer (guide + FAQ) carries the full condo/freehold split', () => {
    expect(COOLING_OFF_SHORT_ANSWER).toContain(COOLING_OFF_CONDO);
    expect(COOLING_OFF_SHORT_ANSWER).toContain(COOLING_OFF_FREEHOLD_TODAY);
    expect(COOLING_OFF_SHORT_ANSWER).toContain(COOLING_OFF_FREEHOLD_FROM_2028);
  });

  it('sources are the verified primary URLs, checked November 10, 2026', () => {
    expect(COOLING_OFF_CHECKED_DATE).toBe('November 10, 2026');
    expect(COOLING_OFF_SOURCES.condoAct).toBe(
      'https://www.ontario.ca/laws/statute/98c19',
    );
    expect(COOLING_OFF_SOURCES.hcraDirectives).toBe(
      'https://www.hcraontario.ca/conduct-requirements/hcra-directives-advisories/',
    );
    expect(COOLING_OFF_SOURCES.oReg290).toBe(
      'https://www.ontario.ca/laws/regulation/260290',
    );
  });
});

describe('D02 — geo data-quality queue buckets (audit §16)', () => {
  it('verified + coordinates → verified', () => {
    expect(
      geoQueueBucket({
        geo_status: 'verified',
        latitude: 43.67,
        longitude: -79.39,
        address_text: '10 Prince Arthur Ave, Toronto, Ontario, Canada',
      }),
    ).toBe('verified');
  });

  it('verified without coordinates is never shown as verified → unverified', () => {
    expect(
      geoQueueBucket({
        geo_status: 'verified',
        latitude: null,
        longitude: null,
        address_text: '10 Prince Arthur Ave, Toronto, Ontario, Canada',
      }),
    ).toBe('unverified');
  });

  it('failed stays failed even with an address on file (not a fresh candidate)', () => {
    expect(
      geoQueueBucket({
        geo_status: 'failed',
        latitude: null,
        longitude: null,
        address_text: '14 Thomas Wakeling Way, Markham, Ontario, Canada',
      }),
    ).toBe('failed');
  });

  it('address on file, no coords, no failed attempt → address-only (geocode candidates)', () => {
    expect(
      geoQueueBucket({
        geo_status: 'missing',
        latitude: null,
        longitude: null,
        address_text: '101 Spadina Ave, Toronto, Ontario, Canada',
      }),
    ).toBe('address-only');
  });

  it('unverified with no address → unverified', () => {
    expect(
      geoQueueBucket({
        geo_status: 'unverified',
        latitude: null,
        longitude: null,
        address_text: null,
      }),
    ).toBe('unverified');
  });

  it('no address at all → missing (needs builder/portal research)', () => {
    expect(
      geoQueueBucket({
        geo_status: 'missing',
        latitude: null,
        longitude: null,
        address_text: null,
      }),
    ).toBe('missing');
    expect(
      geoQueueBucket({
        geo_status: null,
        latitude: null,
        longitude: null,
        address_text: '   ',
      }),
    ).toBe('missing');
  });

  it('live-DB shape, Nov 10, 2026: 18 verified / 30 unverified / 708 missing / 2 failed bucket cleanly', () => {
    // The inventory counts come from the live DB (see
    // audit-2026-11-10/geo_inventory_2026-11-10.txt); this pins the
    // classifier against the exact shapes those rows carry.
    const verified = geoQueueBucket({
      geo_status: 'verified',
      latitude: 43.6700851,
      longitude: -79.395813,
      address_text: '10 Prince Arthur Ave, Toronto, Ontario, Canada',
    });
    const failed = geoQueueBucket({
      geo_status: 'failed',
      latitude: null,
      longitude: null,
      address_text: '9810 Bathurst St, Vaughan, Ontario, Canada',
    });
    expect(verified).toBe('verified');
    expect(failed).toBe('failed');
  });
});

describe('D03 — per-field source + freshness labels (audit §5/§17)', () => {
  it('known field with a source date shows the source date', () => {
    const f = fieldFreshness(
      known(79999000, {
        sourceRef: 'c21_portal_listings.price_text',
        sourceDate: '2026-10-23',
        checkedAt: '2026-11-05',
        method: 'builder price list',
      }),
    );
    expect(f.state).toBe('known');
    // Phase 1 item 1.4: the buyer-facing source line never carries the
    // internal table/column name — the date folds into the source line.
    expect(f.sourceLabel).toBe('Source: builder price list · verified Oct 23, 2026');
    expect(f.dateLabel).toBe('');
  });

  it('known field without a source date labels the record update honestly — never a verification date', () => {
    const f = fieldFreshness(
      known(79999000, {
        sourceRef: 'c21_portal_listings.price_text',
        sourceDate: null,
        checkedAt: '2026-11-05T07:27:09.406+00:00',
        method: 'builder price list',
      }),
    );
    expect(f.dateLabel).toContain('Last updated in our records Nov 5, 2026');
    expect(f.dateLabel).toContain('source date not on file');
    expect(f.dateLabel).not.toMatch(/verified on/i);
  });

  it('known field with no dates at all says the verification date is not on file', () => {
    const f = fieldFreshness(
      known('x', {
        sourceRef: 'c21_portal_listings.title',
        sourceDate: null,
        checkedAt: null,
        method: 'portal import',
      }),
    );
    expect(f.dateLabel).toBe(
      'Verification date not on file — pending verification',
    );
  });

  it('unknown field is pending verification with no source', () => {
    const f = fieldFreshness(unknown<number>(null));
    expect(f.state).toBe('unknown');
    expect(f.sourceLabel).toBe('No source on file');
    expect(f.dateLabel).toBe('Pending verification');
  });

  it('verified pin carries nominatim geocode provenance, not generic portal import', () => {
    const row = normalizeProjectRow({
      id: '00000000-0000-0000-0000-000000000001',
      title: '10 Prince Arthur Condos',
      city: 'Toronto',
      price_text: 'From $1,000,000',
      latitude: 43.6700851,
      longitude: -79.395813,
      geo_status: 'verified',
      geocode_source: 'nominatim',
      geocode_verified_at: '2026-11-05T07:27:09.406+00:00',
      created_at: '2026-11-01T00:00:00+00:00',
      updated_at: '2026-11-05T07:27:09.406+00:00',
    });
    expect(row.geo.state).toBe('known');
    expect(row.geo.provenance?.method).toBe('nominatim geocode');
    expect(row.geo.provenance?.checkedAt).toBe('2026-11-05T07:27:09.406+00:00');
    expect(row.geo.provenance?.sourceDate).toBeNull();
    const f = fieldFreshness(row.geo);
    expect(f.dateLabel).toContain('Last updated in our records Nov 5, 2026');
  });

  it('row without coordinates has unknown geo — never a guessed pin', () => {
    const row = normalizeProjectRow({
      id: '00000000-0000-0000-0000-000000000002',
      title: 'Seatonville by Arista Homes',
      city: 'Pickering',
      price_text: 'From $711,496',
      latitude: null,
      longitude: null,
      geo_status: 'unverified',
      created_at: '2026-11-07T00:00:00+00:00',
    });
    expect(row.geo.state).toBe('unknown');
    expect(fieldFreshness(row.geo).dateLabel).toBe('Pending verification');
  });
});

describe('D04 — /compare metadata (audit §19)', () => {
  it('parameterised comparison view is noindex with a canonical to the bare route', () => {
    expect(compareMetadata.robots).toEqual({ index: false, follow: true });
    expect(compareMetadata.alternates?.canonical).toBe(
      'https://www.findle.global/compare',
    );
    expect(compareMetadata.title).toContain('Compare');
  });
});

describe('D05 — privacy alignment facts (audit §17)', () => {
  it('privacy page states the verified behaviours and drops the inaccurate lines', () => {
    const privacy = readFileSync(
      new URL('../app/privacy/page.tsx', import.meta.url),
      'utf8',
    );
    // Dec 20, 2026 privacy version (Phase 5, live): AI processing, auth,
    // guest-browser vs signed-in-account saving, chat lead capture only on
    // in-chat agreement, consent/suppression, mortgage-intro sharing.
    expect(privacy).toContain('Groq');
    expect(privacy).toContain('Supabase');
    expect(privacy).toContain(
      'in your browser as a guest; in your account when signed in',
    );
    expect(privacy).toContain('We do not save chat history on our servers');
    expect(privacy).toContain(
      'stored as a lead only if you agree in chat to be contacted',
    );
    expect(privacy).toContain('Consent records');
    expect(privacy).toContain('one-click unsubscribe');
    expect(privacy).toContain('Nidhi Sharma');
    expect(privacy).toContain('Mortgage Alliance Company of Canada Inc.');
    expect(privacy).toContain('#10530');
    expect(privacy).toContain('contact details + service/property type');
    expect(privacy).toContain('Never your financial details');
    // Published contact, not the unpublished info@ address.
    expect(privacy).toContain('connect@findle.global');
    expect(privacy).not.toContain('info@findle.global');
    // The old inaccurate lines are gone: sign-in uses session cookies,
    // and no analytics library or tracking pixel is in the codebase.
    expect(privacy).not.toContain('We do not currently use cookies');
    expect(privacy).toContain('essential cookies keep you signed in');
    // Analytics is consent-gated: declining means it never loads.
    expect(privacy).toContain(
      'Google Analytics loads only if you click Accept',
    );
    expect(privacy).toContain('declining means it never loads');
    expect(privacy).toContain('Last Updated: December 20, 2026');
    // Scope (Dec 17 Canada-wide pre-con; resale/rent Ontario MLS only) —
    // not "across Canada and internationally" for everything.
    expect(privacy).toContain('Canada-wide pre-construction');
    expect(privacy).toContain('Ontario resale MLS® listings and rentals');
    expect(privacy).not.toContain('across Canada and internationally');
  });
});

describe('D06 — copy wiring: shared constants, not duplicated prose', () => {
  const read = (rel: string) =>
    readFileSync(new URL(rel, import.meta.url), 'utf8');

  it('guide + FAQ carry the cooling-off split (condensed copy from lib/cooling-off.ts)', () => {
    // Phase C rewrote guide/FAQ as condensed copy written from
    // lib/cooling-off.ts (see the header comments in both files), so the
    // COOLING_OFF_SHORT_ANSWER import is intentionally gone there. Pin the
    // substantive split instead: condo s. 73 right today, no freehold
    // statutory period today, freehold right from January 1, 2028.
    const guide = read('../app/guide/page.tsx');
    expect(guide).toContain('no statutory cooling-off period today');
    expect(guide).toContain('January 1, 2028');
    expect(guide).toContain('Condominium Act, 1998');
    expect(guide).toContain('O. Reg. 290/26');
    const faq = read('../app/faq/page.tsx');
    expect(faq).toContain('condo vs a freehold home');
    expect(faq).toContain('Condominium Act, 1998, s. 73');
    expect(faq).toContain('no statutory cooling-off period today');
    expect(faq).toContain('starts January 1, 2028');
    expect(faq).toContain('O. Reg. 290/26');
  });

  it('every learn page + the comparison tool use the shared 2028 sentence', () => {
    for (const rel of [
      '../app/learn/pre-construction-buying-process-ontario/page.tsx',
      '../app/learn/freehold-vs-condo-townhouse/page.tsx',
      '../app/learn/pre-construction-deposit-schedules/page.tsx',
      '../app/learn/interim-occupancy-vs-final-closing/page.tsx',
      '../app/tools/pre-construction-comparison/page.tsx',
    ]) {
      expect(read(rel)).toContain('COOLING_OFF_FREEHOLD_FROM_2028');
    }
  });

  it('no cooling-off surface still states the stale January 1, 2027 date', () => {
    // The guide's single January 1, 2027 mention is the Tarion freehold
    // registration coverage-consequence deferral — not cooling-off (the
    // cooling-off copy there says January 1, 2028). Pin that distinction
    // so a stale cooling-off date still fails loudly.
    const guide = read('../app/guide/page.tsx');
    expect(guide.match(/January 1, 2027/g)).toHaveLength(1);
    expect(guide).toContain(
      'Tarion defers the coverage consequences to January 1, 2027',
    );
    for (const rel of [
            '../app/faq/page.tsx',
      '../app/learn/pre-construction-buying-process-ontario/page.tsx',
      '../app/learn/freehold-vs-condo-townhouse/page.tsx',
      '../app/learn/pre-construction-deposit-schedules/page.tsx',
      '../app/learn/interim-occupancy-vs-final-closing/page.tsx',
      '../app/learn/builder-due-diligence/page.tsx',
      '../app/tools/pre-construction-comparison/page.tsx',
      '../lib/cooling-off.ts',
    ]) {
      expect(read(rel)).not.toContain('January 1, 2027');
    }
  });

  it('public map fallback is buyer language — no admin terminology in the client flow', () => {
    for (const rel of [
      '../app/projects/[slug]/DetailClient.tsx',
      '../app/components/explore/ExploreNeighbourhood.tsx',
    ]) {
      const src = read(rel);
      expect(src).toContain('confirming this project');
      expect(src).not.toContain('flagged for admin review');
    }
  });
});
