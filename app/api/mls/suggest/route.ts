import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { freshnessCutoff } from '../../../../lib/mls-freshness';
// Suggestions from synced IDX table only (public display-permitted). No AI.
export async function GET(req: Request) {
  const u = new URL(req.url); const q = (u.searchParams.get('q') ?? '').replace(/[%_,()]/g, '').trim().slice(0,120);
  const kind = u.searchParams.get('kind') === 'rental' ? 'rental' : 'sale';
  if (q.length < 2) return NextResponse.json({ suggestions: [] });
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '');
  const cutoff = await freshnessCutoff(sb, [kind]);
  let query = sb.from('mls_listings')
    .select('listing_key,address,city,postal_code,list_price,listing_kind')
    .eq('status', 'Active').eq('listing_kind', kind);
  if (cutoff) query = query.gte('synced_at', cutoff);
  const { data } = await query
    .or(`address.ilike.%${q}%,city.ilike.%${q}%,postal_code.ilike.%${q}%,listing_key.ilike.%${q}%`)
    .limit(8);
  const cities = [...new Set((data ?? []).map((r: any) => r.city).filter(Boolean))].slice(0, 3)
    .map((c) => ({ label: c as string, sub: kind === 'rental' ? 'Rentals in this city' : 'Homes in this city', href: `${kind === 'rental' ? '/rentals' : '/mls'}?city=${encodeURIComponent(String(c).trim())}` }));
  const homes = (data ?? []).slice(0, 6).map((r: any) => ({
    label: r.address ?? r.listing_key, sub: `${r.city ?? ''} · MLS® ${r.listing_key} · $${Number(r.list_price ?? 0).toLocaleString('en-CA')}${kind === 'rental' ? '/mo' : ''}`,
    href: `/mls/${encodeURIComponent(r.listing_key)}`,
  }));
  return NextResponse.json({ suggestions: [...cities, ...homes] }, { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600' } });
}
