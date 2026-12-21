// Findle app shell v1 (2026-11-26) — /api/agent/queue.
// The agent call list (Start-here) as an API, so the /app shell consumes
// the same data as the web workspace instead of duplicating the query.
//
// GET — agent-authenticated (Bearer JWT from the browser session).
//   * 401 when no / invalid token; 403 when the caller has no ACTIVE
//     agent profile (and is not admin).
//   * Admin (Sam/HQ) sees all consented leads; an agent sees only rows
//     whose agent_id is their own profile. Reads go through the caller's
//     authed client, so RLS (agent_read_leads) enforces tenancy a second
//     time. agent_id is resolved server-side from the JWT, never trusted
//     from the request.
//   * Consent is server-enforced: only contact_consent = true rows are
//     read. Imported contacts with consent FALSE never surface here.
//   * List logic is lib/crm-dashboard.ts followUpHealth — the same
//     function behind the CRM Start-here cards — not a second copy.
//
// Response contract:
//   { scope: 'admin' | 'agent',
//     queue: [{ lead: { id, full_name, email, phone, target_property,
//                        buyer_type, status, source, stage, next_action,
//                        next_action_due, agent_id, created_at },
//               daysWaiting: number,
//               reason: 'Follow-up overdue' | 'No next action'
//                       | 'No contact yet' | 'Awaiting follow-up',
//               nextDue: string }],
//     total: number, generatedAt: string }
// Notes are never returned. `limit` (query param, default 10, max 50)
// caps the list; the default matches the CRM Start-here list.
import { NextResponse } from 'next/server';
import {
  buildQueuePayload,
  buildTouchIndex,
  QUEUE_LEAD_COLUMNS,
  resolveAppCaller,
  torontoToday,
  type DashLead,
} from '../../../../lib/app-shell';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

const LEAD_LIMIT = 500;

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/agent/queue:get' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const caller = await resolveAppCaller(req);
  if ('error' in caller) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }

  const url = new URL(req.url);
  const rawLimit = Number.parseInt(url.searchParams.get('limit') || '10', 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 50) : 10;

  // Consented leads only, scoped to the caller. Admin: every consented
  // lead. Agent: only their own agent_id rows.
  let query = caller.sb
    .from('leads')
    .select(QUEUE_LEAD_COLUMNS)
    .eq('contact_consent', true)
    .order('created_at', { ascending: false })
    .limit(LEAD_LIMIT);
  if (caller.scope === 'agent' && caller.profileId) {
    query = query.eq('agent_id', caller.profileId);
  }
  const { data: leads, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = (leads || []) as unknown as DashLead[];
  const ids = rows.map((l) => l.id);
  let touch = buildTouchIndex([], []);
  if (ids.length > 0) {
    const [actR, msgR] = await Promise.all([
      caller.sb.from('lead_activity').select('lead_id, created_at').in('lead_id', ids),
      caller.sb
        .from('whatsapp_messages')
        .select('lead_id, created_at')
        .not('lead_id', 'is', null)
        .in('lead_id', ids)
        .limit(5000),
    ]);
    touch = buildTouchIndex(
      (actR.data || []) as { lead_id: string; created_at: string }[],
      (msgR.data || []) as { lead_id: string | null; created_at: string }[],
    );
  }

  const payload = buildQueuePayload(rows, touch, torontoToday(), caller.scope, limit);
  return NextResponse.json(payload);
}
