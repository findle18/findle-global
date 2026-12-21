import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

/**
 * /api/saved-places — Save My Places (signed-in only).
 *
 * Auth pattern copied from /api/save-home: the client sends
 * `Authorization: Bearer <supabase access token>` (from
 * supabase.auth.getSession()) and the server verifies it with
 * auth.getUser(). No token → 401. Nothing is ever saved locally as if
 * it were an account — guests get the sign-in prompt in the UI instead.
 *
 * Table: public.findle_saved_places (user_id, label, lat, lng, place_id,
 * created_at) — see supabase/migrations/20261105_explore_geo.sql.
 * NOTE: that migration must be applied to the live database for writes
 * to succeed; a missing table surfaces as a 500 with a plain message,
 * never a silent success.
 */

export const dynamic = 'force-dynamic';

function authedClient(req: Request) {
  const auth = req.headers.get('authorization') || '';
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    { global: { headers: { Authorization: auth } } },
  );
}

async function requireUser(req: Request) {
  const auth = req.headers.get('authorization');
  if (!auth) return null;
  const sb = authedClient(req);
  const { data } = await sb.auth.getUser();
  return data?.user ?? null;
}

// GET: the signed-in user's saved places, newest first.
export async function GET(req: Request) {
  const user = await requireUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sign in to see your saved places.' }, { status: 401 });
  }
  const sb = authedClient(req);
  const { data, error } = await sb
    .from('findle_saved_places')
    .select('id,label,lat,lng,place_id,created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });
  if (error) {
    return NextResponse.json({ error: 'Could not load saved places.' }, { status: 500 });
  }
  return NextResponse.json({ saved: data ?? [] });
}

// POST: save one place. Body: { label, lat, lng, place_id? }
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sign in to save places.' }, { status: 401 });
  }
  let body: { label?: string; lat?: number; lng?: number; place_id?: string | null };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const label = (body.label || '').trim();
  const { lat, lng } = body;
  if (!label || label.length > 120) {
    return NextResponse.json({ error: 'A label (max 120 characters) is required.' }, { status: 400 });
  }
  if (
    typeof lat !== 'number' || typeof lng !== 'number' ||
    lat < -90 || lat > 90 || lng < -180 || lng > 180
  ) {
    return NextResponse.json({ error: 'Valid lat/lng coordinates are required.' }, { status: 400 });
  }
  const sb = authedClient(req);
  const { data, error } = await sb
    .from('findle_saved_places')
    .insert({
      user_id: user.id,
      label,
      lat,
      lng,
      place_id: body.place_id ?? null,
    })
    .select('id,label,lat,lng,place_id,created_at')
    .single();
  if (error) {
    return NextResponse.json({ error: 'Could not save this place.' }, { status: 500 });
  }
  return NextResponse.json({ saved: data });
}

// DELETE: remove one saved place. Body: { id }
export async function DELETE(req: Request) {
  const user = await requireUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sign in to remove saved places.' }, { status: 401 });
  }
  let body: { id?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  if (!body.id) {
    return NextResponse.json({ error: 'id is required.' }, { status: 400 });
  }
  const sb = authedClient(req);
  const { error } = await sb
    .from('findle_saved_places')
    .delete()
    .eq('user_id', user.id)
    .eq('id', body.id);
  if (error) {
    return NextResponse.json({ error: 'Could not remove this place.' }, { status: 500 });
  }
  return NextResponse.json({ removed: true });
}
