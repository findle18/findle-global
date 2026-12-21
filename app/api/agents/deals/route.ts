// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// POST /api/agents/deals — open a deal file inside the agent's own
// tenancy. agent_id is resolved server-side from the caller's JWT
// (their active agent profile), never trusted from the body. The
// deal's project must be a real Findle listing the agent picks; the
// price is recorded as-agreed with its basis (typed price basis,
// findle_release_checks). Deposit schedule and dates are added inside
// the deal file, which writes directly under RLS (agent_all_deals /
// agent_all_deal_deposits) like the admin deal file does.
import { NextResponse } from 'next/server';
import { authedClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import { DEAL_STATUSES, parseMoneyToCents } from '../../../../lib/deals';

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

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/agents/deals:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const resolved = await callerProfile(req);
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const projectTitle = typeof body.projectTitle === 'string' ? body.projectTitle.trim() : '';
  if (!projectTitle) return NextResponse.json({ error: 'Project title is required.' }, { status: 400 });
  const status =
    typeof body.status === 'string' && (DEAL_STATUSES as readonly string[]).includes(body.status)
      ? body.status
      : 'Offer submitted';
  const priceCents =
    typeof body.purchasePrice === 'string' && body.purchasePrice.trim()
      ? parseMoneyToCents(body.purchasePrice)
      : null;
  const priceBasis =
    typeof body.priceBasis === 'string' && body.priceBasis.trim()
      ? body.priceBasis.trim().slice(0, 200)
      : 'As recorded on the agreement';
  const leadId = typeof body.leadId === 'string' && body.leadId ? body.leadId : null;
  const listingId = typeof body.listingId === 'string' && body.listingId ? body.listingId : null;
  const unit = typeof body.unit === 'string' ? body.unit.trim().slice(0, 120) || null : null;
  const closingDate =
    typeof body.closingDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.closingDate)
      ? body.closingDate
      : null;

  // A lead link may only point at one of this agent's own leads.
  if (leadId) {
    const { data: lead } = await resolved.sb
      .from('leads')
      .select('id')
      .eq('id', leadId)
      .eq('agent_id', resolved.profileId)
      .maybeSingle();
    if (!lead) return NextResponse.json({ error: 'Lead not found.' }, { status: 400 });
  }

  const { data, error } = await resolved.sb
    .from('deals')
    .insert({
      lead_id: leadId,
      listing_id: listingId,
      project_title: projectTitle,
      unit,
      purchase_price_cents: priceCents,
      price_basis: priceBasis,
      status,
      closing_date: closingDate,
      agent_id: resolved.profileId,
    })
    .select('id, project_title, status, agent_id, created_at')
    .single();
  if (error || !data) {
    return NextResponse.json({ error: error?.message || 'Could not open the deal.' }, { status: 500 });
  }
  return NextResponse.json({ deal: data });
}
