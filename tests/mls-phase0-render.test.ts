import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// Map + supabase client are not under test here (and mapbox-gl is not
// installed in every worktree); stub them so the list UI can SSR.
vi.mock('../app/mls/map', () => ({ MlsMap: () => null }));
vi.mock('../lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: {} }) }, from: () => ({}) } }));

import { SearchPanel } from '../app/mls/filters';
import { ListingGrid, LoadMore } from '../app/mls/ui';
import type { MlsListing } from '../lib/proptx';

const html = (el: React.ReactElement) => renderToStaticMarkup(el);

describe('Phase 0 MLS list UI render', () => {
  it('filter panel shows lot width feet, DOM, keywords, price reduced + chips', () => {
    const out = html(React.createElement(SearchPanel, {
      kind: 'sale',
      sp: { city: 'Brampton', lot: '40', dom: '30', drop: '1', kw_ravine: '1', kw_neargo: '1', sqft: '1200', shown: '36' },
    }));
    expect(out).toContain('Lot width');
    expect(out).toContain('40+ ft wide');
    expect(out).not.toContain('acres');
    expect(out).toContain('Days on market');
    for (const label of ['Walkout basement', 'Legal basement / suite', 'Ravine lot', 'No sidewalk', '3-car garage', 'Near GO station', 'Price reduced']) {
      expect(out).toContain(label);
    }
    expect(out).toContain('40+ ft lot width');
    expect(out).toContain('1,200+ sq ft or size not listed');
    // Removing a chip resets Load More depth.
    expect(out).not.toContain('shown=36');
  });

  it('sold panel does not offer IDX-only filters', () => {
    const out = html(React.createElement(SearchPanel, { kind: 'sold', sp: {} }));
    expect(out).not.toContain('Lot width');
    expect(out).not.toContain('Price reduced');
    expect(out).not.toContain('Ravine lot');
  });

  it('Load More preserves filters and reports showing X of Y', () => {
    const out = html(React.createElement(LoadMore, {
      path: '/mls', sp: { city: 'Brampton', kw_ravine: '1', view: 'map' },
      shown: 18, count: 1234, returned: 18,
    }));
    expect(out).toContain('Showing 18 of 1,234 homes');
    expect(out).toContain('Load more homes');
    expect(out).toContain('shown=36');
    expect(out).toContain('city=Brampton');
    expect(out).toContain('kw_ravine=1');
    expect(out).toContain('view=map');
  });

  it('cards label unknown size + reduced price, keep brokerage + MLS®', () => {
    const rows: MlsListing[] = [{
      ListingKey: 'W1', ListingId: 'W123', ListPrice: 899000, OriginalListPrice: 949000,
      UnparsedAddress: '1 Main St', City: 'Brampton', BedroomsTotal: 4,
      BathroomsTotalInteger: 3, PropertySubType: 'Condo', DaysOnMarket: 21,
      ListOfficeName: 'ABC Realty, Brokerage', Media: [{ MediaURL: 'https://x/1.jpg' }],
    }];
    const out = html(React.createElement(ListingGrid, { rows }));
    expect(out).toContain('Size not listed');
    expect(out).toContain('Reduced from $949,000');
    expect(out).toContain('Listed by ABC Realty, Brokerage');
    expect(out).toContain('MLS® W123');
    expect(out.toLowerCase()).not.toContain('commission');
  });

  it('/mls watch copy never promises sold prices by email (VOW)', () => {
    const src = readFileSync('app/mls/page.tsx', 'utf8');
    expect(src).not.toContain('sold prices and price changes');
    expect(src).toContain('Sold prices are members-only and never emailed');
    // Saved-search email alerts are ON (Dec 2026) — new matches and price
    // drops only, consent-gated, never sold prices.
    expect(src).toContain('Email alerts are on');
    expect(src).toContain('email new matches and price drops, only with your consent');
    expect(src).toContain('Unsubscribe anytime');
  });
});
