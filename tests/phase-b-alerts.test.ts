// tests/phase-b-alerts.test.ts — Findle Experts Phase B: saved searches
// + price-drop alerts.
//
// NOTE on the filename: the task brief said "create your OWN file
// tests/phase-b.test.ts", but that path already exists — it is the
// 2026-11-10 finance-rectification suite (913 lines, T05–T16). This
// file is the Phase B alerts suite instead; the old file is untouched.
//
// Covers:
//   - matchesSavedSearch: city / price band / beds / home-type filters
//   - "Pricing TBA" is never treated as zero (no price filter, no drop)
//   - price bands are not exact prices
//   - priceDropTriggered: below / equal / above / unknown
//   - normalizeFilters validation (min > max, negative, bad beds)
//   - live RLS probes: anon reads return nothing, anon writes denied
//     on all three Phase B tables.

import { describe, it, expect } from 'vitest';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });

import {
  matchesSavedSearch,
  priceDropTriggered,
  normalizeFilters,
  livePriceCents,
  livePriceBasis,
  dollarsToCents,
  formatCents,
  priceBasisLabel,
  type AlertListingRow,
} from '../lib/alerts';
import { createClient } from '@supabase/supabase-js';

const ROW: AlertListingRow = {
  id: '00000000-0000-0000-0000-000000000001',
  slug: 'maya-towns-brampton',
  title: 'Maya Towns',
  city: 'Brampton',
  price_text: 'From $799,990',
  price_basis: null,
  beds_text: '3 - 4 bedrooms',
  highlights: ['Townhouse collection', 'Near Mount Pleasant GO'],
};

describe('matchesSavedSearch', () => {
  it('matches when every active filter passes', () => {
    const r = matchesSavedSearch(ROW, {
      city: 'Brampton',
      min_price_cents: 70000000,
      max_price_cents: 85000000,
      min_beds: 3,
      home_type: 'townhouse',
    });
    expect(r.matches).toBe(true);
    expect(r.reasons).toEqual([]);
  });

  it('empty filters match any project', () => {
    expect(matchesSavedSearch(ROW, {}).matches).toBe(true);
  });

  it('city must match case-insensitively', () => {
    expect(matchesSavedSearch(ROW, { city: 'brampton' }).matches).toBe(true);
    const r = matchesSavedSearch(ROW, { city: 'Mississauga' });
    expect(r.matches).toBe(false);
    expect(r.reasons[0]).toContain('Mississauga');
  });

  it('price band bounds are inclusive', () => {
    expect(matchesSavedSearch(ROW, { max_price_cents: 79999000 }).matches).toBe(true);
    expect(matchesSavedSearch(ROW, { min_price_cents: 79999000 }).matches).toBe(true);
    expect(matchesSavedSearch(ROW, { max_price_cents: 79998900 }).matches).toBe(false);
    expect(matchesSavedSearch(ROW, { min_price_cents: 80000000 }).matches).toBe(false);
  });

  it('Pricing TBA never satisfies a price filter (never treated as zero)', () => {
    const tba: AlertListingRow = { ...ROW, price_text: 'Pricing TBA' };
    const r = matchesSavedSearch(tba, { max_price_cents: 100000000 });
    expect(r.matches).toBe(false);
    expect(r.reasons.join(' ')).toContain('Pricing TBA');
    // …and it would NOT match a $0-minimum search either: unknown stays unknown.
    expect(matchesSavedSearch(tba, { min_price_cents: 0 }).matches).toBe(false);
  });

  it('a price band ("From the $700s") is not an exact price', () => {
    const band: AlertListingRow = { ...ROW, price_text: 'From the high $700s' };
    expect(livePriceCents(band)).toBeNull();
    expect(matchesSavedSearch(band, { max_price_cents: 90000000 }).matches).toBe(false);
  });

  it('beds: unknown bedroom count never satisfies a min-beds filter', () => {
    const unknown: AlertListingRow = { ...ROW, beds_text: 'See floor plans' };
    const r = matchesSavedSearch(unknown, { min_beds: 3 });
    expect(r.matches).toBe(false);
    expect(r.reasons.join(' ')).toContain('bedroom');
    // …but the same row matches when no beds filter is set.
    expect(matchesSavedSearch(unknown, { city: 'Brampton' }).matches).toBe(true);
  });

  it('beds: the range max is what must clear the minimum', () => {
    expect(matchesSavedSearch(ROW, { min_beds: 4 }).matches).toBe(true);
    expect(matchesSavedSearch(ROW, { min_beds: 5 }).matches).toBe(false);
  });

  it('beds: bathroom counts never pose as bedrooms', () => {
    const row: AlertListingRow = { ...ROW, beds_text: '4 bedrooms, 3 bathrooms' };
    expect(matchesSavedSearch(row, { min_beds: 4 }).matches).toBe(true);
    expect(matchesSavedSearch(row, { min_beds: 5 }).matches).toBe(false);
  });

  it('home type matches title/highlights case-insensitively; empty matches all', () => {
    expect(matchesSavedSearch(ROW, { home_type: 'TOWNHOUSE' }).matches).toBe(true);
    expect(matchesSavedSearch(ROW, { home_type: 'condo' }).matches).toBe(false);
    expect(matchesSavedSearch(ROW, { home_type: '' }).matches).toBe(true);
    expect(matchesSavedSearch(ROW, { home_type: null }).matches).toBe(true);
  });
});

describe('priceDropTriggered', () => {
  it('triggers only when the live price is known and strictly below the threshold', () => {
    expect(priceDropTriggered(79999000, 80000000)).toBe(true);
    expect(priceDropTriggered(80000000, 80000000)).toBe(false); // equal is not a drop
    expect(priceDropTriggered(81000000, 80000000)).toBe(false);
  });

  it('Pricing TBA never triggers (never treated as zero)', () => {
    expect(priceDropTriggered(null, 80000000)).toBe(false);
    expect(priceDropTriggered(null, 1)).toBe(false);
  });

  it('rejects a non-positive threshold', () => {
    expect(priceDropTriggered(50000000, 0)).toBe(false);
    expect(priceDropTriggered(50000000, -100)).toBe(false);
  });
});

describe('normalizeFilters', () => {
  it('normalizes a full filter set', () => {
    const { filters, error } = normalizeFilters({
      city: '  Brampton ',
      min_price_cents: 70000000,
      max_price_cents: 85000000,
      min_beds: 3,
      home_type: ' townhouse ',
    });
    expect(error).toBeNull();
    expect(filters).toEqual({
      city: 'Brampton',
      min_price_cents: 70000000,
      max_price_cents: 85000000,
      min_beds: 3,
      home_type: 'townhouse',
    });
  });

  it('rejects min price above max price', () => {
    const { error } = normalizeFilters({ min_price_cents: 90000000, max_price_cents: 80000000 });
    expect(error).toContain('Minimum price cannot be above maximum price');
  });

  it('rejects negative and non-integer bounds', () => {
    expect(normalizeFilters({ min_price_cents: -1 }).error).toContain('whole-dollar');
    expect(normalizeFilters({ max_price_cents: 1.5 }).error).toContain('whole-dollar');
  });

  it('rejects out-of-range bedrooms', () => {
    expect(normalizeFilters({ min_beds: 21 }).error).toContain('bedrooms');
    expect(normalizeFilters({ min_beds: -1 }).error).toContain('bedrooms');
  });

  it('treats blank strings as no filter', () => {
    const { filters, error } = normalizeFilters({ city: '', home_type: '  ', min_beds: '' });
    expect(error).toBeNull();
    expect(filters.city).toBeNull();
    expect(filters.home_type).toBeNull();
    expect(filters.min_beds).toBeNull();
  });
});

describe('price helpers', () => {
  it('livePriceCents parses exact prices and refuses TBA/bands', () => {
    expect(livePriceCents({ price_text: 'From $799,990' })).toBe(79999000);
    expect(livePriceCents({ price_text: 'Pricing TBA' })).toBeNull();
    expect(livePriceCents({ price_text: 'From the $700s' })).toBeNull();
    expect(livePriceCents({ price_text: null })).toBeNull();
  });

  it('livePriceBasis prefers the typed column, else parses the text', () => {
    expect(livePriceBasis({ price_text: 'From $799,990', price_basis: 'net_of_rebate' })).toBe('net_of_rebate');
    expect(livePriceBasis({ price_text: 'From $799,990 net of HST rebate' })).toBe('net_of_rebate');
    expect(livePriceBasis({ price_text: 'Pricing TBA' })).toBe('unknown');
  });

  it('dollarsToCents / formatCents / priceBasisLabel round-trip', () => {
    expect(dollarsToCents(799990)).toBe(79999000);
    expect(dollarsToCents(0)).toBeNull();
    expect(formatCents(79999000)).toBe('$799,990');
    expect(priceBasisLabel('net_of_rebate')).toBe('Net of HST rebate');
    expect(priceBasisLabel('unknown')).toBe('Basis not stated');
  });
});

describe('Phase B tables (live RLS probes)', () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

  it('anonymous reads return nothing on all three tables', async () => {
    if (!url || !anonKey) {
      console.log('Skipping live Phase B RLS check: no Supabase env.');
      return;
    }
    const sb = createClient(url, anonKey);
    for (const table of ['saved_searches', 'price_drop_alerts', 'saved_search_alerts']) {
      const { data, error } = await sb.from(table).select('id').limit(1);
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
  });

  it('anonymous inserts are denied on all three tables', async () => {
    if (!url || !anonKey) {
      console.log('Skipping live Phase B RLS check: no Supabase env.');
      return;
    }
    const sb = createClient(url, anonKey);
    const userId = '00000000-0000-0000-0000-000000000000';
    const attempts = [
      sb.from('saved_searches').insert({ user_id: userId, name: 'probe', filters: {} }),
      sb.from('price_drop_alerts').insert({
        user_id: userId,
        listing_id: '00000000-0000-0000-0000-000000000001',
        threshold_price_cents: 80000000,
      }),
      sb.from('saved_search_alerts').insert({
        user_id: userId,
        kind: 'price_drop',
        detail: {},
      }),
    ];
    for (const p of attempts) {
      const { error } = await p;
      expect(error).not.toBeNull();
    }
  });
});
