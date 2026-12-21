// Findle Experts — /api/agent/reporting, CRM item 3 (2026-11-26).
// The agent's own pipeline + reporting numbers as an API, so the
// workspace page and the future app consume the same data.
//
// GET — agent-authenticated (Bearer JWT from the browser session).
//   * 401 when no / invalid token; 403 when the caller has no ACTIVE
//     agent profile, or when the caller is an admin (HQ uses
//     /api/admin/reporting).
//   * The agent sees ONLY their own numbers: agent_id is resolved
//     server-side from the JWT, never trusted from the request, and
//     RLS enforces tenancy a second time.
//   * Consent is server-enforced: only contact_consent = true leads
//     are counted. No notes, no contact details, no lead names leave
//     the server — the payload is counts and rates only.
//
// API-FIRST contract — the future app consumes this same API:
//   GET -> { scope: 'agent', agent_profile_id, report: AgentReport,
//            generatedAt }
//   AgentReport: { agent_profile_id, agent_label, totalLeads,
//     qualified, closed, dealsInProgress,
//     pipeline: [{ stage, count, sharePct }],
//     conversions: [{ from, to, reachedFrom, reachedTo, pct }],
//     leadToClosedPct, touchesThisWeek, leadsTouchedThisWeek,
//     tasksDue, tasksOverdue, enrolmentsActive, enrolmentsPaused,
//     appointments, appointmentsCompleted, appointmentsCompletionPct
//     (read from the appointments table, CRM item 4),
//     medianDaysToFirstTouch (null when no data),
//     medianDaysToQualified (null until stage history exists),
//     generatedAt }
import { NextResponse } from 'next/server';
import { resolveAppCaller } from '../../../../lib/app-shell';
import { computeAgentReport, type AgentReport } from '../../../../lib/agent-reporting';
import { loadReportingInput } from '../../../../lib/reporting-loader';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

export type AgentReportingResponse = {
  scope: 'agent';
  agent_profile_id: string;
  report: AgentReport;
  generatedAt: string;
};

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/agent/reporting:get' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const caller = await resolveAppCaller(req);
  if ('error' in caller) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  if (caller.scope !== 'agent' || !caller.profileId) {
    return NextResponse.json(
      { error: 'This report is for agents. HQ uses /api/admin/reporting.' },
      { status: 403 },
    );
  }

  try {
    const { input } = await loadReportingInput(caller.sb, {
      kind: 'agent',
      profileId: caller.profileId,
    });
    const report = computeAgentReport(caller.profileId, 'My pipeline', input);
    return NextResponse.json({
      scope: 'agent',
      agent_profile_id: caller.profileId,
      report,
      generatedAt: input.now.toISOString(),
    } satisfies AgentReportingResponse);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not load reporting.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
