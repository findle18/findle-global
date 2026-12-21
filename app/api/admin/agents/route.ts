// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// /api/admin/agents — admin activation of pending agent signups.
//
// GET: list pending profiles (admin only).
// POST { profileId, action: 'approve' | 'reject' }:
//   approve — sets status 'active' with the ADMIN's own JWT (the
//     status-guard trigger requires public.is_admin() to be true, so
//     a service-role write would be refused by design).
//   reject — deletes the pending profile row (service role; the auth
//     account stays, so the person can apply again).
import { NextResponse } from 'next/server';
import { requireAdminUser, serviceRoleClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const service = serviceRoleClient();
  if (!service) return NextResponse.json({ error: 'Admin service is not configured.' }, { status: 503 });
  const { data, error } = await service
    .from('agent_profiles')
    .select('id, user_id, handle, display_name, brokerage, phone, tagline, bio, status, created_at')
    .eq('status', 'pending')
    .order('created_at', { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ pending: data || [] });
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 20, windowMs: 60_000, keyPrefix: 'api/admin/agents:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body: { profileId?: unknown; action?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const profileId = typeof body.profileId === 'string' ? body.profileId : '';
  const action = body.action === 'approve' || body.action === 'reject' ? body.action : '';
  if (!profileId || !action) {
    return NextResponse.json({ error: 'profileId and action (approve|reject) are required.' }, { status: 400 });
  }

  if (action === 'approve') {
    // Admin-JWT update: the status-guard trigger sees is_admin() true.
    const { data, error } = await auth.sb
      .from('agent_profiles')
      .update({ status: 'active' })
      .eq('id', profileId)
      .eq('status', 'pending')
      .select('id, handle, status')
      .maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data) return NextResponse.json({ error: 'Pending profile not found.' }, { status: 404 });
    return NextResponse.json({ profileId: (data as { id: string }).id, status: 'active' });
  }

  const service = serviceRoleClient();
  if (!service) return NextResponse.json({ error: 'Admin service is not configured.' }, { status: 503 });
  const { error } = await service.from('agent_profiles').delete().eq('id', profileId).eq('status', 'pending');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ profileId, status: 'rejected' });
}
