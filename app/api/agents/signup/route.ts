// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// POST /api/agents/signup — self-serve signup request.
//
// A signup creates a PENDING agent profile (status 'pending'), never
// an active one: the RLS owner_insert policy only allows a non-admin
// insert with status = 'pending', and the profile is invisible on
// /agents (public read is active-only) until an admin activates it
// via /api/admin/agents. Never auto-publishes an agent.
import { NextResponse } from 'next/server';
import { authedClient, serviceRoleClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import { isValidHandle, normalizeHandle } from '../../../../lib/agents';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 5, windowMs: 60_000, keyPrefix: 'api/agents/signup:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  let body: {
    handle?: unknown;
    displayName?: unknown;
    brokerage?: unknown;
    phone?: unknown;
    tagline?: unknown;
    bio?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }

  const authHeader = req.headers.get('authorization');
  if (!authHeader) {
    return NextResponse.json(
      { error: 'Sign in first, then request an agent profile.' },
      { status: 401 },
    );
  }
  const sb = authedClient(req);
  const { data, error: userError } = await sb.auth.getUser();
  if (userError || !data?.user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }
  const user = data.user;

  const handle = normalizeHandle(typeof body.handle === 'string' ? body.handle : '');
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : '';
  if (!isValidHandle(handle)) {
    return NextResponse.json(
      { error: 'Handle must be 3–40 lowercase letters, digits or hyphens.' },
      { status: 400 },
    );
  }
  if (!displayName || displayName.length > 120) {
    return NextResponse.json({ error: 'Display name is required (max 120 characters).' }, { status: 400 });
  }
  const brokerage = typeof body.brokerage === 'string' ? body.brokerage.trim().slice(0, 200) : null;
  const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 40) : null;
  const tagline = typeof body.tagline === 'string' ? body.tagline.trim().slice(0, 200) : null;
  const bio = typeof body.bio === 'string' ? body.bio.trim().slice(0, 2000) : null;

  // One profile per account.
  const { data: existing } = await sb
    .from('agent_profiles')
    .select('id, status')
    .eq('user_id', user.id)
    .maybeSingle();
  if (existing) {
    return NextResponse.json(
      { error: 'This account already has an agent profile.', status: (existing as { status: string }).status },
      { status: 409 },
    );
  }

  // Handle uniqueness must cover PENDING rows too, which the caller
  // cannot see (public read is active-only) — check with the service
  // role, which only reads the handle column for this check.
  const service = serviceRoleClient();
  if (!service) {
    return NextResponse.json({ error: 'Signup is not configured.' }, { status: 503 });
  }
  const { data: taken } = await service
    .from('agent_profiles')
    .select('id')
    .eq('handle', handle)
    .maybeSingle();
  if (taken) {
    return NextResponse.json({ error: 'That handle is already taken.' }, { status: 409 });
  }

  // Insert as the caller so RLS enforces the pending-only rule
  // (owner_insert_agent_profiles: status must be 'pending').
  const { data: inserted, error: insertError } = await sb
    .from('agent_profiles')
    .insert({
      user_id: user.id,
      handle,
      display_name: displayName,
      brokerage,
      phone,
      tagline,
      bio,
      status: 'pending',
    })
    .select('id, handle, status')
    .single();
  if (insertError || !inserted) {
    return NextResponse.json(
      { error: insertError?.message || 'Could not create the signup request.' },
      { status: 500 },
    );
  }
  return NextResponse.json({
    profileId: (inserted as { id: string }).id,
    handle: (inserted as { handle: string }).handle,
    status: 'pending',
    message: 'Request received. An admin will review it before your profile appears on Findle.',
  });
}
