// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// /api/agents/leads — the agent's own CRM leads, tenancy-enforced.
//
// agent_id is NEVER trusted from the request body: it is resolved
// server-side from the caller's JWT (their active agent profile).
// Writes go through the caller's authed client, so RLS
// (agent_*_leads) enforces the tenancy a second time.
// Manual leads require the agent to confirm service-contact consent
// (separate optional marketing consent, both timestamped) — a lead
// without service consent is never created.
import { NextResponse } from 'next/server';
import { authedClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import { AGENT_LEAD_STAGES } from '../../../../lib/agent-side';

export const dynamic = 'force-dynamic';

async function callerProfile(req: Request) {
  const authHeader = req.headers.get('authorization');
  if (!authHeader) return { error: 'Missing Authorization header.', status: 401 } as const;
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) return { error: 'Invalid or expired session.', status: 401 } as const;
  const { data: profile } = await sb
    .from('agent_profiles')
    .select('id, status')
    .eq('user_id', data.user.id)
    .maybeSingle();
  if (!profile || (profile as { status: string }).status !== 'active') {
    return { error: 'An active agent profile is required.', status: 403 } as const;
  }
  return { sb, profileId: (profile as { id: string }).id } as const;
}

export async function GET(req: Request) {
  const resolved = await callerProfile(req);
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  const { data, error } = await resolved.sb
    .from('leads')
    .select(
      'id, full_name, email, phone, target_property, buyer_type, status, source, stage, budget, areas, next_action, next_action_due, agent_id, created_at',
    )
    .eq('agent_id', resolved.profileId)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ leads: data || [] });
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/agents/leads:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const resolved = await callerProfile(req);
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!fullName || fullName.length > 200) {
    return NextResponse.json({ error: 'Full name is required (max 200 characters).' }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'A valid email is required.' }, { status: 400 });
  }
  if (body.serviceConsent !== true) {
    return NextResponse.json(
      { error: 'Service-contact consent is required to add a lead.' },
      { status: 400 },
    );
  }
  const marketingConsent = body.marketingConsent === true;
  const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 40) : null;
  const budget = typeof body.budget === 'string' ? body.budget.trim().slice(0, 120) : null;
  const areas = typeof body.areas === 'string' ? body.areas.trim().slice(0, 300) : null;

  const { data, error } = await resolved.sb
    .from('leads')
    .insert({
      full_name: fullName,
      email,
      phone,
      budget,
      areas,
      stage: 'New',
      status: 'new',
      source: 'agent-manual',
      agent_id: resolved.profileId,
      contact_consent: true,
      marketing_consent: marketingConsent,
      consent_at: new Date().toISOString(),
    })
    .select('id, full_name, email, stage, agent_id, created_at')
    .single();
  if (error || !data) {
    return NextResponse.json({ error: error?.message || 'Could not add the lead.' }, { status: 500 });
  }
  return NextResponse.json({ lead: data });
}

export async function PATCH(req: Request) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/agents/leads:patch' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const resolved = await callerProfile(req);
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 });
  const patch: Record<string, unknown> = {};
  if (typeof body.stage === 'string' && (AGENT_LEAD_STAGES as readonly string[]).includes(body.stage)) {
    patch.stage = body.stage;
  }
  if (typeof body.nextAction === 'string') patch.next_action = body.nextAction.trim().slice(0, 300) || null;
  if (typeof body.nextActionDue === 'string' || body.nextActionDue === null) {
    patch.next_action_due = body.nextActionDue || null;
  }
  if (typeof body.status === 'string') patch.status = body.status.trim().slice(0, 60);
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'Nothing to update.' }, { status: 400 });
  }
  // RLS (agent_update_leads) refuses rows outside this agent's tenancy,
  // so a foreign id simply matches nothing and returns 404 here.
  const { data, error } = await resolved.sb
    .from('leads')
    .update(patch)
    .eq('id', id)
    .eq('agent_id', resolved.profileId)
    .select('id, stage, next_action, next_action_due, status')
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Lead not found.' }, { status: 404 });
  return NextResponse.json({ lead: data });
}

export async function DELETE(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/agents/leads:delete' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const resolved = await callerProfile(req);
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 });
  const { error } = await resolved.sb
    .from('leads')
    .delete()
    .eq('id', id)
    .eq('agent_id', resolved.profileId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
