// Findle Experts — /api/admin/sequences/enrol, CRM item 2 (2026-11-26).
// Admin-only (requireAdminUser). Manual enrolment of one lead:
//   POST { leadId, agentProfileId? }
// The agent defaults to the lead's own agent, else the HQ profile
// (Sam). Enrolment refuses consent-false leads and leads that
// already have an active enrolment. Writes one
// lead_sequence_enrolments row at most — never a message.
import { NextResponse } from 'next/server';
import { requireAdminUser } from '../../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../../lib/rate-limit';
import { enrolLeadForAgent } from '../../../../../lib/sequences-runner';
import { serviceRoleClient } from '../../../../../lib/supabase';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 20, windowMs: 60_000, keyPrefix: 'api/admin/sequences/enrol:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body: { leadId?: unknown; agentProfileId?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  if (typeof body.leadId !== 'string' || !body.leadId) {
    return NextResponse.json({ error: 'leadId is required.' }, { status: 400 });
  }

  const service = serviceRoleClient();
  if (!service) return NextResponse.json({ error: 'Admin service is not configured.' }, { status: 503 });

  let agentProfileId = typeof body.agentProfileId === 'string' ? body.agentProfileId : null;
  if (!agentProfileId) {
    const { data: leadRow } = await service
      .from('leads')
      .select('agent_id')
      .eq('id', body.leadId)
      .maybeSingle();
    agentProfileId = (leadRow as { agent_id: string | null } | null)?.agent_id ?? null;
    if (!agentProfileId) {
      const { data: hq } = await service
        .from('agent_profiles')
        .select('id')
        .eq('handle', 'samsharma')
        .maybeSingle();
      agentProfileId = (hq as { id: string } | null)?.id ?? null;
    }
  }
  if (!agentProfileId) {
    return NextResponse.json({ error: 'No agent to enrol under — no HQ profile found.' }, { status: 400 });
  }

  const result = await enrolLeadForAgent(service, body.leadId, agentProfileId);
  if (!result.ok) return NextResponse.json({ error: result.reason }, { status: 400 });
  return NextResponse.json(result);
}
