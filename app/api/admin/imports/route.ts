// Findle Experts — /api/admin/imports, CRM item 5 (2026-11-26).
// HQ view of every agent's import log: one row per confirmed
// import, with the agent's name. Admin-only (requireAdminUser:
// app_metadata.role === 'admin').
//
// API-FIRST contract — the future app consumes this same API:
//   GET -> { scope: 'admin', imports: ImportLogRow[] (with
//            agent_name), generatedAt }. Newest first, max 200.
//   401 without auth; 403 when the caller is not admin.
import { NextResponse } from 'next/server';
import { requireAdminUser } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import type { ImportLogRow } from '../../../../lib/agent-lead-import';

export const dynamic = 'force-dynamic';

export type AdminImportsResponse = {
  scope: 'admin';
  imports: ImportLogRow[];
  generatedAt: string;
};

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/admin/imports:get' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const { data, error } = await auth.sb
      .from('agent_lead_imports')
      .select('id, agent_profile_id, filename, rows_total, rows_valid, rows_imported, rows_skipped, created_at')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    const rows = (data || []) as ImportLogRow[];
    const { data: agentRows } = await auth.sb
      .from('agent_profiles')
      .select('id, display_name')
      .in(
        'id',
        [...new Set(rows.map((r) => r.agent_profile_id))],
      );
    const names = new Map(
      ((agentRows || []) as Array<{ id: string; display_name: string }>).map((a) => [a.id, a.display_name]),
    );
    return NextResponse.json({
      scope: 'admin',
      imports: rows.map((r) => ({ ...r, agent_name: names.get(r.agent_profile_id) ?? null })),
      generatedAt: new Date().toISOString(),
    } satisfies AdminImportsResponse);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not load the import log.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
