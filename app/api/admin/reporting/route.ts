// Findle Experts — /api/admin/reporting, CRM item 3 (2026-11-26).
// HQ per-agent reporting as an API, so the admin page and the future
// app consume the same data.
//
// GET — admin-only (requireAdminUser: app_metadata.role === 'admin').
//   * 401 when no / invalid token; 403 when the caller is not admin.
//   * Consent is server-enforced: only contact_consent = true leads
//     are counted. No notes, no contact details, no lead names leave
//     the server — the payload is counts and rates only.
//
// API-FIRST contract — the future app consumes this same API:
//   GET -> { scope: 'admin', agents: AgentReport[], hq: AgentReport,
//            generatedAt }
//   agents is one AgentReport per agent (plus an 'Unassigned' row
//   when unassigned leads exist), sorted by total leads, biggest
//   first. hq is the same metrics across every lead. See
//   /api/agent/reporting for the AgentReport shape.
import { NextResponse } from 'next/server';
import { requireAdminUser } from '../../../../lib/supabase';
import { computeReporting, type AgentReport } from '../../../../lib/agent-reporting';
import { loadReportingInput } from '../../../../lib/reporting-loader';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

export type AdminReportingResponse = {
  scope: 'admin';
  agents: AgentReport[];
  hq: AgentReport;
  generatedAt: string;
};

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/admin/reporting:get' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const { input, agents } = await loadReportingInput(auth.sb, { kind: 'admin' });
    const rollup = computeReporting(agents, input);
    return NextResponse.json({
      scope: 'admin',
      agents: rollup.agents,
      hq: rollup.hq,
      generatedAt: rollup.generatedAt,
    } satisfies AdminReportingResponse);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not load reporting.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
