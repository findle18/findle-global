import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolvePin, normalizeAddressForGeocode, buildingKey, tierLabel } from '../lib/mls-map-pins';
import { inBBox } from '../lib/map-bbox';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('map pin tiers (Dec 16, 2026 preview)', () => {
  it('exact only for address geocode; postal/city never exact', () => {
    expect(resolvePin({ ListingKey: 'A', Latitude: 43.7, Longitude: -79.7, GeoSource: 'address', City: 'Toronto' })?.tier).toBe('exact');
    const postal = resolvePin({ ListingKey: 'B', Latitude: 43.7, Longitude: -79.7, GeoSource: 'postal', City: 'Toronto', PostalCode: 'M5V 3W9' });
    expect(postal?.tier).toBe('postal'); expect(postal?.precision).toBe('approximate'); expect(postal?.basis).toContain('M5V');
    expect(resolvePin({ ListingKey: 'C', Latitude: 43.7, Longitude: -79.7, GeoSource: 'city', City: 'Toronto' })?.tier).toBe('city');
  });
  it('ungeocoded fallback is city-area and says so (not postal)', () => {
    const p = resolvePin({ ListingKey: 'D', City: 'Brampton', PostalCode: 'L6P 1A1' });
    expect(p?.tier).toBe('city'); expect(p?.basis).toBe('Brampton area');
    expect(tierLabel('city')).toContain('City-area');
    expect(tierLabel('postal')).toContain('Postal-area');
  });
  it('normalizes unit-embedded MLS addresses to building address', () => {
    expect(normalizeAddressForGeocode('10 Edgecliff Golfway 206, Toronto, ON M3C 3A3', { unit: '206', city: 'Toronto', postalCode: 'M3C 3A3' }))
      .toBe('10 Edgecliff Golfway, Toronto, ON M3C 3A3');
    expect(normalizeAddressForGeocode('55 Mercer Street 4102, Toronto, ON M5V 0W4', { unit: '4102', city: 'Toronto', postalCode: 'M5V 0W4' }))
      .toBe('55 Mercer Street, Toronto, ON M5V 0W4');
    expect(normalizeAddressForGeocode('55A Avenue Road 406, Toronto, ON M5R 2G3', { unit: '406', city: 'Toronto', postalCode: 'M5R 2G3' }))
      .toBe('55A Avenue Road, Toronto, ON M5R 2G3');
    expect(normalizeAddressForGeocode('214 Gerrard Street E, Toronto, ON M5A 2E6', { city: 'Toronto', postalCode: 'M5A 2E6' }))
      .toBe('214 Gerrard Street E, Toronto, ON M5A 2E6');
    expect(normalizeAddressForGeocode('Toronto, ON', {})).toBeNull();
    // Same building, different units -> one cache key / one geocode.
    expect(buildingKey('10 Edgecliff Golfway 206, Toronto, ON M3C 3A3', { unit: '206', city: 'Toronto', postalCode: 'M3C 3A3' }))
      .toBe(buildingKey('10 Edgecliff Golfway 815, Toronto, ON M3C 3A3', { unit: '815', city: 'Toronto', postalCode: 'M3C 3A3' }));
  });
  it('bbox includes approximate tiers in pins API + list; sold stays exact-only', () => {
    const pins = read('app/api/mls/pins/route.ts');
    expect(pins).toContain('inBBox(bbox, p.lat, p.lng)');
    expect(pins).not.toContain("geo_source.eq.address");
    expect(pins).toContain('tiers');
    const proptx = read('lib/proptx.ts');
    expect(proptx).toContain("o.bbox && kind === 'vow'"); // sold exact-only
    expect(proptx).toContain('tiers[pin.tier]');
    // City-area pin inside a GTA bbox counts as in-area (labelled, not hidden).
    const p = resolvePin({ ListingKey: 'E', City: 'Brampton', PostalCode: 'L6P 1A1' })!;
    expect(inBBox({ minLng: -80, minLat: 43.5, maxLng: -79.5, maxLat: 43.9 }, p.lat, p.lng)).toBe(true);
  });
  it('legend/draw/info label tiers; detail page has a tier-labelled map', () => {
    const map = read('app/mls/map.tsx');
    for (const t of ['~postal-area', '~city-area', 'Postal-area pin', 'City-area pin', 'setLineDash']) expect(map).toContain(t);
    const detail = read('app/mls/[key]/page.tsx');
    expect(detail).toContain('MlsMap'); expect(detail).toContain('tierLabel(pin.tier)');
    expect(detail).toContain('Listed by');
  });
  it('geocode script is dry-run by default, bounded, hard-stops on 429/403', () => {
    const s = read('scripts/mls-geocode.mjs');
    expect(s).toContain('DRY-RUN BY DEFAULT');
    expect(s).toContain('HARD STOP');
    expect(s).toContain('15000'); // Nominatim recurring 4/min
    expect(s).toContain('--allow-paid');
    expect(s).not.toContain('commission');
  });
});
