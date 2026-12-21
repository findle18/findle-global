import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MARKET_PULSE_DISCLAIMER, marketPulse } from '../lib/market-pulse';
import type { CityPageData } from '../lib/city-page';

const AS_OF = new Date('2026-12-13T12:00:00Z');
const LABEL = 'December 13, 2026';

function city(over: Partial<CityPageData> = {}): CityPageData {
  return {
    cityName: 'Brampton',
    storedCity: 'Brampton',
    slug: 'brampton',
    province: 'Ontario',
    listings: [
      { id: '1', title: 'A', price_text: 'From $711,000', beds_text: '', sqft_text: '', image_url: '', city: 'Brampton', developer: 'Royal Pine', selling_status: 'Selling Now', created_at: '2026-12-10T00:00:00Z' },
      { id: '2', title: 'B', price_text: 'Pricing TBA', beds_text: '', sqft_text: '', image_url: '', city: 'Brampton', developer: 'Paradise', selling_status: 'Coming Soon', created_at: '2026-08-01T00:00:00Z' },
    ] as CityPageData['listings'],
    total: 54,
    statusCounts: { COMING_SOON: 6, REGISTRATION: 2, SELLING: 42, SOLD_OUT: 3, ON_HOLD: 1, CANCELLED: 0, RESALE: 0 },
    pricedCount: 40,
    unpricedCount: 14,
    tbaCount: 10,
    rangeCount: 4,
    lowestPrice: 614150,
    lowestPriceTitle: 'Example Towns',
    medianPrice: 881400,
    trackerPricedCount: 44,
    minPrice: 614150,
    maxPrice: 1409999,
    depositInfoCount: 5,
    depositStatedTotalCount: 4,
    builders: [
      { name: 'Royal Pine Homes', count: 5 },
      { name: 'Paradise Developments', count: 5 },
    ],
    homeTypes: [
      { type: 'town', label: 'Townhomes', labelSingular: 'Townhome', count: 12 },
      { type: 'condo', label: 'Condos', labelSingular: 'Condo', count: 4 },
      { type: 'detached', label: 'Detached homes', labelSingular: 'Detached home', count: 1 },
    ],
    ...over,
  };
}

describe('marketPulse', () => {
  it('headline and summary are city-leading, dated, live-count based', () => {
    const p = marketPulse(city(), AS_OF, LABEL);
    expect(p.headline).toBe('Brampton Market Pulse');
    expect(p.summary).toContain('Brampton Market Pulse, December 13, 2026');
    expect(p.summary).toContain('54 pre-construction projects');
    expect(p.summary).toContain('42 selling now (78%)');
    expect(p.summary).toContain('8 coming soon or in registration');
    expect(p.summary).toContain('44 of 54 publish a starting price');
    expect(p.summary).toContain('median published starting price is $881,400');
    expect(p.summary).toContain('from $614,150 (Example Towns)');
  });

  it('is deterministic for the same rows and date', () => {
    expect(marketPulse(city(), AS_OF, LABEL)).toEqual(marketPulse(city(), AS_OF, LABEL));
  });

  it('metrics carry coverage with denominators, never bare percentages', () => {
    const p = marketPulse(city(), AS_OF, LABEL);
    const byLabel = Object.fromEntries(p.metrics.map((m) => [m.label, m]));
    expect(byLabel['Selling now'].value).toBe('42 of 54');
    expect(byLabel['Publish a starting price'].detail).toContain('10 Pricing TBA');
    expect(byLabel['Publish a starting price'].detail).toContain('4 price range only');
    expect(byLabel['Median starting price'].detail).toContain('priced rows only');
    expect(byLabel['Publish deposit info'].value).toBe('5 of 54');
    expect(byLabel['Builders listing here'].detail).toContain('Royal Pine Homes (5 projects)');
  });

  it('recent additions count Findle listing dates within 30 days only', () => {
    const p = marketPulse(city(), AS_OF, LABEL);
    const recent = p.metrics.find((m) => m.label.startsWith('Added to Findle'));
    expect(recent?.value).toBe('1');
    expect(recent?.detail).toContain('not a launch date');
    expect(p.signals.join(' ')).toContain('not the same as a new launch');
  });

  it('unknowns are named: TBA, range, deposits, unnamed types, HST basis', () => {
    const text = marketPulse(city(), AS_OF, LABEL).unknowns.join(' ');
    expect(text).toContain('10 projects are listed as Pricing TBA');
    expect(text).toContain('4 projects publish a price range');
    expect(text).toContain('49 of 54 projects publish no deposit information');
    expect(text).toContain('37 listings name no home type');
    expect(text).toContain('HST');
    expect(text).toContain('not confirmed availability');
  });

  it('no trend, forecast, return, commission or SensAI language anywhere', () => {
    const p = marketPulse(city(), AS_OF, LABEL);
    const all = JSON.stringify(p).toLowerCase();
    for (const banned of [
      'commission', 'co-op', 'sensai', 'appreciat', 'will rise', 'will fall',
      'hot market', 'cooling', 'guaranteed', 'roi', 'return on',
    ]) {
      expect(all).not.toContain(banned);
    }
    expect(p.disclaimer).toBe(MARKET_PULSE_DISCLAIMER);
    expect(p.disclaimer).toContain('not a price trend, a forecast');
  });

  it('sparse city: no median invented, low coverage stated plainly', () => {
    const p = marketPulse(
      city({
        cityName: 'Halton Hills', slug: 'halton-hills', total: 3,
        statusCounts: { COMING_SOON: 0, REGISTRATION: 0, SELLING: 3, SOLD_OUT: 0, ON_HOLD: 0, CANCELLED: 0, RESALE: 0 },
        pricedCount: 0, unpricedCount: 3, tbaCount: 3, rangeCount: 0,
        lowestPrice: null, lowestPriceTitle: null, medianPrice: null,
        trackerPricedCount: 0, minPrice: null, maxPrice: null,
        depositInfoCount: 0, depositStatedTotalCount: 0,
        builders: [], homeTypes: [], listings: [],
      }),
      AS_OF, LABEL,
    );
    expect(p.summary).not.toContain('median');
    expect(p.metrics.some((m) => m.label === 'Median starting price')).toBe(false);
    expect(p.metrics.some((m) => m.label.startsWith('Added to Findle'))).toBe(false);
    expect(p.signals.join(' ')).toContain('Price coverage is low');
    expect(p.unknowns.join(' ')).toContain('3 of 3 projects publish no deposit');
  });

  it('Alberta city never gets Ontario/HST framing', () => {
    const p = marketPulse(
      city({ cityName: 'Calgary', slug: 'calgary', province: 'Alberta' }),
      AS_OF, LABEL,
    );
    expect(p.unknowns.join(' ')).not.toContain('HST');
    expect(p.unknowns.join(' ')).toContain('confirm with the builder');
  });

  it('selling-share wording follows thresholds without market judgement', () => {
    const half = marketPulse(
      city({ statusCounts: { COMING_SOON: 10, REGISTRATION: 0, SELLING: 27, SOLD_OUT: 17, ON_HOLD: 0, CANCELLED: 0, RESALE: 0 } }),
      AS_OF, LABEL,
    );
    expect(half.signals[0]).toContain('About half');
    const few = marketPulse(
      city({ statusCounts: { COMING_SOON: 20, REGISTRATION: 0, SELLING: 10, SOLD_OUT: 24, ON_HOLD: 0, CANCELLED: 0, RESALE: 0 } }),
      AS_OF, LABEL,
    );
    expect(few.signals[0]).toContain('Fewer than half');
  });

  it('SEO wiring: city page renders the card, sitemap floors city lastmod', () => {
    const cityPage = readFileSync('app/futuristic-city/FuturisticCity.tsx', 'utf8');
    expect(cityPage).toContain('MarketPulseCard');
    expect(cityPage).toContain('marketPulse(data, new Date(), today)');
    const card = readFileSync('app/components/MarketPulseCard.tsx', 'utf8');
    expect(card).toContain('id="market-pulse"');
    expect(card).toContain('?status=selling');
    expect(card).toContain('/alerts');
    const sitemap = readFileSync('app/sitemap.ts', 'utf8');
    expect(sitemap).toContain('"2026-12-13"');
  });
});
