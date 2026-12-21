// Findle Experts — /api/agent/leads/imports, CRM item 5 (2026-11-26).
// The importing agent's own import log: one row per confirmed
// import (previews are never logged). Agent-only; the profile is
// resolved server-side from the JWT and RLS enforces the tenancy a
// second time — an agent sees only their own log rows.
//
// API-FIRST contract — the future app consumes this same API:
//   GET -> { agent_profile_id, imports: ImportLogRow[],
//            generatedAt }. Newest first, max 100.
//   ImportLogRow: { id, agent_profile_id, filename, rows_total,
//     rows_valid, rows_imported, rows_skipped, created_at }.
//   401 without auth; 403 when the caller is not an active agent.
import { NextResponse } from 'next/server';
import { resolveAppCaller } from '../../../../../lib/app-shell';
import { checkRateLimit, rateLimitedResponse } from '../../../../../lib/rate-limit';
import type { ImportLogRow } from '../../../../../lib/agent-lead-import';

export const dynamic = 'force-dynamic';

export type AgentImportsResponse = {
  agent_profile_id: string;
  imports: ImportLogRow[];
  generatedAt: string;
};

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/agent/leads/imports:get' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const caller = await resolveAppCaller(req);
  if ('error' in caller) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  if (caller.scope !== 'agent' || !caller.profileId) {
    return NextResponse.json(
      { error: 'This log is for agents. HQ uses /api/admin/imports.' },
      { status: 403 },
    );
  }

  try {
    const { data, error } = await caller.sb
      .from('agent_lead_imports')
      .select('id, agent_profile_id, filename, rows_total, rows_valid, rows_imported, rows_skipped, created_at')
      .eq('agent_profile_id', caller.profileId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return NextResponse.json({
      agent_profile_id: caller.profileId,
      imports: (data || []) as ImportLogRow[],
      generatedAt: new Date().toISOString(),
    } satisfies AgentImportsResponse);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not load the import log.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
