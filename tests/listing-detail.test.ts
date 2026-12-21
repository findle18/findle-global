import { describe, it, expect } from 'vitest';
import { classifyListing, commercialMonthlyBaseRent, financeHref, depositWindows, capRate, priceBasisLabel } from '../lib/listing-detail';

describe('listing-detail foundation', () => {
  it('commercial math: $25/sqft/yr × 2400 sqft = $5,000/mo', () => {
    expect(commercialMonthlyBaseRent(25, 2400)).toBe(5000);
    expect(commercialMonthlyBaseRent(0, 2400)).toBe(0);
  });
  it('classifies condo rental, commercial lease, land, multi-unit', () => {
    expect(classifyListing({ kind: 'rental', propertySubType: 'Condo Apartment' })).toContain('condo');
    expect(classifyListing({ kind: 'rental', propertySubType: 'Condo Apartment' })).toContain('rental');
    expect(classifyListing({ propertyType: 'Commercial', propertySubType: 'Industrial' })).toContain('commercial');
    expect(classifyListing({ propertySubType: 'Vacant Land' })).toContain('land');
    expect(classifyListing({ propertySubType: 'Duplex' })).toContain('multi-unit');
    expect(classifyListing({ propertySubType: 'Detached' })).toEqual(['resale-home']);
  });
  it('finance handoff preserves property and price', () => {
    const h = financeHref({ price: 899000, label: '1 Main St, Brampton', listingKey: 'X1' });
    expect(h).toContain('price=899000'); expect(h).toContain('listing=X1');
    expect(decodeURIComponent(h.split('+').join(' '))).toContain('1 Main St');
  });
  it('deposit windows and cap rate honesty', () => {
    expect(depositWindows([{ days: 0, amount: 10000 }, { days: 60, amount: 10000 }, { days: 400, amount: 5000 }]))
      .toEqual({ within30: 10000, within90: 20000, within365: 20000, total: 25000 });
    expect(capRate(1000000, 50000)).toBe(5);
    expect(capRate(1000000, undefined)).toBeNull();
  });
  it('price basis labels', () => {
    expect(priceBasisLabel(['rental'], true)).toBe('Monthly rent');
    expect(priceBasisLabel(['resale-home'], false)).toBe('Asking price');
  });
});
