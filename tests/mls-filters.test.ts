import { describe, expect, it } from 'vitest';
import {
  KEYWORDS, MLS_MAX_SHOWN, MLS_PAGE_SIZE, activeKeywords, checkedAgo,
  coverageText, domOrClause, loadMoreHref, nextShown, normalizeLotFt,
  parseShown, sqftOrClause,
} from '../lib/mls-filters';

describe('MLS Load More pagination', () => {
  it('defaults to first 18 and snaps/caps shown', () => {
    expect(parseShown(undefined)).toBe(18);
    expect(parseShown('abc')).toBe(18);
    expect(parseShown('36')).toBe(36);
    expect(parseShown('20')).toBe(36);
    expect(parseShown('9999')).toBe(MLS_MAX_SHOWN);
    expect(nextShown(18)).toBe(36);
    expect(nextShown(MLS_MAX_SHOWN)).toBe(MLS_MAX_SHOWN);
    expect(MLS_PAGE_SIZE).toBe(18);
  });
  it('preserves filters, search, sort, view and map bbox', () => {
    const href = loadMoreHref('/mls',
      { city: 'Brampton', q: 'Main St', max: '900000', beds: '3', sort: 'price-asc', view: 'map', bbox: '-79.8,43.6,-79.6,43.8', kw_ravine: '1', drop: '1', dom: '30' }, 18);
    const u = new URL(href, 'https://findle.global');
    expect(u.pathname).toBe('/mls');
    expect(u.hash).toBe('#load-more');
    expect(Object.fromEntries(u.searchParams)).toMatchObject({
      city: 'Brampton', q: 'Main St', max: '900000', beds: '3',
      sort: 'price-asc', view: 'map', bbox: '-79.8,43.6,-79.6,43.8',
      kw_ravine: '1', drop: '1', dom: '30', shown: '36',
    });
  });
});

describe('lot filter (acres vs feet fix)', () => {
  it('treats new values as lot width feet', () => {
    expect(normalizeLotFt(30)).toBe(30);
    expect(normalizeLotFt(40)).toBe(40);
    expect(normalizeLotFt(50)).toBe(50);
  });
  it('maps legacy acre values instead of matching everything', () => {
    expect(normalizeLotFt(0.1)).toBe(30);
    expect(normalizeLotFt(0.25)).toBe(40);
    expect(normalizeLotFt(0.5)).toBe(50);
    expect(normalizeLotFt(undefined)).toBeUndefined();
    expect(normalizeLotFt(0)).toBeUndefined();
  });
});

describe('sqft filter keeps unknown-size condos', () => {
  it('excludes known-too-small, keeps null area', () => {
    expect(sqftOrClause(1200)).toBe('building_area_total.gte.1200,building_area_total.is.null');
  });
});

describe('DOM + keyword filters use only provided fields', () => {
  it('DOM falls back to original entry timestamp', () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    expect(domOrClause(30, now)).toBe(
      'days_on_market.lte.30,and(days_on_market.is.null,original_entry_ts.gte."2026-11-16T12:00:00.000Z")');
  });
  it('keyword clauses target remarks/structured fields, no commission', () => {
    for (const k of Object.values(KEYWORDS)) {
      expect(k.orClause.toLowerCase()).not.toContain('commission');
      expect(k.orClause).toMatch(/public_remarks|basement|covered_spaces/);
    }
    expect(KEYWORDS.walkout.orClause).toContain('basement.ilike');
    expect(KEYWORDS.car3.orClause).toContain('covered_spaces.gte.3');
    expect(KEYWORDS.neargo.orClause).toContain('%go station%');
  });
  it('reads only whitelisted keyword params set to 1', () => {
    const sp: Record<string, string> = { kw_walkout: '1', kw_ravine: '0', kw_bogus: '1', kw_neargo: '1' };
    expect(activeKeywords((k) => sp[k])).toEqual(['walkout', 'neargo']);
  });
});

describe('honest coverage counter', () => {
  const now = new Date('2026-12-16T12:00:00.000Z');
  it('formats checked-ago from sync time', () => {
    expect(checkedAgo('2026-12-16T11:59:30.000Z', now)).toBe('just now');
    expect(checkedAgo('2026-12-16T11:30:00.000Z', now)).toBe('30 min ago');
    expect(checkedAgo('2026-12-16T09:00:00.000Z', now)).toBe('3 h ago');
    expect(checkedAgo(undefined, now)).toBeUndefined();
    expect(checkedAgo('not-a-date', now)).toBeUndefined();
  });
  it('counter includes freshness only when data exists', () => {
    // >75 min stale (R3): called out, never dressed up as fresh.
    expect(coverageText(1234, 'active homes', '2026-12-16T09:00:00.000Z', now))
      .toBe('1,234 active homes on Findle · checked 3 h ago · refresh delayed');
    // 50 min = normal delta lock-skip during the 6h full run: not delayed.
    expect(coverageText(1234, 'active homes', '2026-12-16T11:10:00.000Z', now, { refreshMins: 15 }))
      .toBe('1,234 active homes on Findle · checked 50 min ago · updates every 15 min');
    // 80 min = pause/failure territory: delayed, cadence claim dropped.
    expect(coverageText(1234, 'active homes', '2026-12-16T10:40:00.000Z', now, { refreshMins: 15 }))
      .toBe('1,234 active homes on Findle · checked 1 h ago · refresh delayed');
    expect(coverageText(5, 'active rentals', undefined, now)).toBe('5 active rentals on Findle');
  });
  it('counter claims a refresh cadence only when told it is live', () => {
    expect(coverageText(19535, 'active homes', '2026-12-16T11:55:00.000Z', now))
      .toBe('19,535 active homes on Findle · checked 5 min ago');
    expect(coverageText(19535, 'active homes', '2026-12-16T11:55:00.000Z', now, { refreshMins: 15 }))
      .toBe('19,535 active homes on Findle · checked 5 min ago · updates every 15 min');
    // Stale beats cadence: a delayed refresh must not advertise 15 min.
    expect(coverageText(19535, 'active homes', '2026-12-16T08:00:00.000Z', now, { refreshMins: 15 }))
      .toBe('19,535 active homes on Findle · checked 4 h ago · refresh delayed');
  });
});
