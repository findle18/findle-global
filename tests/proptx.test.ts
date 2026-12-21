import { describe, it, expect } from 'vitest';
import { fetchListings, rowToListing } from '../lib/proptx';
describe('proptx (Supabase-synced IDX/VOW)', () => {
  it('maps a synced row, media ordered, no commission fields', () => {
    const l = rowToListing({ listing_key: 'W1', listing_id: 'W123', list_price: '899000',
      city: 'Brampton', beds: 4, baths: 3, address: '1 Main St', list_office_name: 'ABC Realty',
      media: ['https://x/1.jpg', 'https://x/2.jpg'], building_area_total: 2100, listing_kind: 'rental' });
    expect(l.ListingKind).toBe('rental');
    expect(l.ListPrice).toBe(899000); expect(l.City).toBe('Brampton');
    expect(l.Media?.[0].MediaURL).toContain('1.jpg'); expect(l.LivingArea).toBe(2100);
    expect(JSON.stringify(l).toLowerCase()).not.toContain('commission');
  });
  it('no supabase env = gated, no fetch', async () => {
    const u = process.env.NEXT_PUBLIC_SUPABASE_URL, k = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL; delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    expect((await fetchListings('idx', {})).configured).toBe(false);
    if (u) process.env.NEXT_PUBLIC_SUPABASE_URL = u;
    if (k) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = k;
  });
});
