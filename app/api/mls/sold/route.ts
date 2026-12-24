import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { fetchListings } from '../../../../lib/proptx';
// VOW sold data gates: registered account (name/email/password via /sign-in),
// verified email, explicit VOW terms + brokerage-relationship acknowledgement
// header, audit log, anti-scrape rate limit. Never public, never cached, never
// sent to email or AI systems.
const TERMS_VERSION = 'vow-2026-12-14';
const hits = new Map<string, number[]>();
export async function GET(req: Request) {
  const auth = req.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ') || req.headers.get('x-vow-terms') !== 'accepted')
    return NextResponse.json({ error: 'Register or sign in, verify your email, and accept the VOW terms first.' }, { status: 401 });
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '');
  const { data, error } = await sb.auth.getUser(auth.slice(7));
  if (error || !data.user) return NextResponse.json({ error: 'Session not verified.' }, { status: 401 });
  const user = data.user;
  if (!user.email_confirmed_at)
    return NextResponse.json({ error: 'Verify your email first — check your inbox for the confirmation link, then sign in again.' }, { status: 403 });
  if (!user.user_metadata?.full_name)
    return NextResponse.json({ error: 'Complete VOW registration with your full name first.' }, { status: 403 });
  const now = Date.now();
  const recent = (hits.get(user.id) ?? []).filter((t) => now - t < 3600e3);
  if (recent.length >= 60)
    return NextResponse.json({ error: 'Too many requests. Sold data is for personal viewing only.' }, { status: 429 });
  hits.set(user.id, [...recent, now]);
  const svcKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (svcKey) {
    const svc = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', svcKey, { auth: { persistSession: false } });
    await svc.from('vow_access_log').insert({ user_id: user.id, email: user.email, action: 'sold_view', terms_version: TERMS_VERSION });
  }
  const u = new URL(req.url);
  const n=(k:string)=>{const v=Number(u.searchParams.get(k));return Number.isFinite(v)&&v>0?v:undefined};
  const lat=n('lat'),lng=n('lng'); const bbox=lat&&lng?{minLat:lat-0.045,maxLat:lat+0.045,minLng:lng-0.06,maxLng:lng+0.06}:undefined;
  const res = await fetchListings('vow', { bbox, city: u.searchParams.get('city') ?? undefined, region: u.searchParams.get('region') ?? undefined, q: u.searchParams.get('q') ?? undefined, min:n('min'), max:n('max'), beds:n('beds'), baths:n('baths'), parking:n('parking'), sqft:n('sqft'), basement:u.searchParams.get('basement')??undefined, lot:n('lot'), type:u.searchParams.get('type') ?? undefined, sort:u.searchParams.get('sort') ?? undefined, sold: true, top: 60 });
  return NextResponse.json(res, { headers: { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
}
