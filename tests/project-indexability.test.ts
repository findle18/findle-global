import { describe, expect, it } from 'vitest';
import { projectFactScore, isProjectIndexable, isSoldOutOrCancelled } from '../lib/project-indexability';

describe('project indexability B 4+', () => {
  it('counts valid facts only', () => {
    expect(projectFactScore({
      price_text: 'From $599,990', beds_text: '3 Bedroom', sqft_text: '1,200 Sq.Ft',
      developer: 'Mattamy', image_url: 'https://x/y.jpg', address_text: '1 Main St',
      deposit_list: ['$5,000'],
    })).toBe(7);
    expect(projectFactScore({
      price_text: 'Pricing TBA', beds_text: 'TBA', sqft_text: 'See floor plans',
      developer: 'Mattamy', image_url: 'https://x/y.jpg',
    })).toBe(2);
  });
  it('threshold at 4', () => {
    const base = { developer: 'A', image_url: 'x', address_text: '1 St' };
    expect(isProjectIndexable(base)).toBe(false);
    expect(isProjectIndexable({ ...base, beds_text: '2-3' })).toBe(true);
  });
  it('sold out / cancelled', () => {
    expect(isSoldOutOrCancelled({ selling_status: 'Sold Out - Completed' })).toBe(true);
    expect(isSoldOutOrCancelled({ selling_status: 'Cancelled' })).toBe(true);
    expect(isSoldOutOrCancelled({ selling_status: 'Selling Now' })).toBe(false);
  });
});
