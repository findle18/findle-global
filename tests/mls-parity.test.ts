import { describe, expect, it } from 'vitest';
import { rowToListing } from '../lib/proptx';
describe('mls parity mapping', () => {
  it('maps detail fields and DOM fallback', () => {
    const l = rowToListing({ listing_key: 'W1', city_region: "Fletcher's Creek South", living_area_range: '1100-1500', lot_width_ft: 35, lot_depth_ft: 80, basement: 'Finished', tax_annual: 4775, original_entry_ts: new Date(Date.now() - 10 * 86400e3).toISOString(), latitude: 43.7, longitude: -79.7, geo_source: 'postal', style: '2-Storey', heating: 'Gas Forced Air' });
    expect(l.CityRegion).toContain('Fletcher');
    expect(l.LivingAreaRange).toBe('1100-1500');
    expect(l.LotWidthFt).toBe(35); expect(l.DaysOnMarket).toBe(10);
    expect(l.Latitude).toBe(43.7); expect(l.GeoSource).toBe('postal');
  });
  it('missing fields stay undefined, never invented', () => {
    const l = rowToListing({ listing_key: 'W2' });
    expect(l.LivingArea).toBeUndefined(); expect(l.TaxAnnual).toBeUndefined(); expect(l.Latitude).toBeUndefined();
  });
});
