import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
// Card detail for ONE tapped pin (Dec 19 map fix). Public IDX only,
// sold/VOW never served. Brokerage + MLS number always included.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const key = (u.searchParams.get('key') ?? '').slice(0, 120);
  const rental = u.searchParams.get('kind') === 'rental';
  if (!key) return NextResponse.json({ error: 'key required' }, { status: 400 });
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', { auth: { persistSession: false } });
  const { data, error } = await sb.from('mls_listings')
    .select('listing_key,listing_id,list_price,city,address,list_office_name,beds,baths,property_sub_type,building_area_total,days_on_market,original_entry_ts,media')
    .eq('status', 'Active').eq('listing_kind', rental ? 'rental' : 'sale')
    .eq('listing_key', key).maybeSingle();
  if (error || !data) return NextResponse.json({ error: 'not found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const media = Array.isArray(data.media) ? (data.media as string[]) : [];
  const photo = media.find((x) => typeof x === 'string' && !/\.pdf(\?|$)/i.test(x) && !/raw:true/i.test(x)) ?? '';
  const days = data.days_on_market != null ? Number(data.days_on_market)
    : data.original_entry_ts ? Math.max(0, Math.floor((Date.now() - new Date(data.original_entry_ts as string).getTime()) / 86400e3)) : -1;
  return NextResponse.json({ key: data.listing_key, price: data.list_price ?? 0, address: data.address ?? '',
    city: data.city ?? '', brokerage: data.list_office_name ?? '', beds: data.beds ?? 0, baths: data.baths ?? 0,
    type: data.property_sub_type ?? '', mls: data.listing_id ?? data.listing_key, photo,
    sqft: data.building_area_total ?? 0, days },
    { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600' } });
}
