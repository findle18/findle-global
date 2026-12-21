import { describe, expect, it } from 'vitest';
import { resolvePin } from '../lib/mls-map-pins';
describe('mls fallback pins', () => {
  it('address geocode is exact and replaces fallback', () => {
    const p = resolvePin({ ListingKey: 'W1', Latitude: 43.7, Longitude: -79.76, GeoSource: 'address', City: 'Brampton', PostalCode: 'L6P 1A1' });
    expect(p?.precision).toBe('exact'); expect(p?.lat).toBe(43.7);
  });
  it('no geocode falls back to labelled city-area pin near city centre', () => {
    const p = resolvePin({ ListingKey: 'W2', City: 'Brampton', PostalCode: 'L6P 1A1' });
    expect(p?.precision).toBe('approximate'); expect(p?.tier).toBe('city'); expect(p?.basis).toBe('Brampton area');
    expect(Math.abs((p?.lat ?? 0) - 43.685832)).toBeLessThan(0.02);
    // deterministic: same listing, same pin every render
    expect(resolvePin({ ListingKey: 'W2', City: 'Brampton', PostalCode: 'L6P 1A1' })).toEqual(p);
  });
  it('stored postal centroid is never exact; unknown city gets no invented pin', () => {
    const w3 = resolvePin({ ListingKey: 'W3', Latitude: 43.7, Longitude: -79.7, GeoSource: 'postal' }); expect(w3?.precision).toBe('approximate'); expect(w3?.tier).toBe('postal');
    expect(resolvePin({ ListingKey: 'W4', City: 'Nowhereville' })).toBeNull();
  });
});
