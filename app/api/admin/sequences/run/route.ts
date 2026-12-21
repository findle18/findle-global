// Findle Experts — /api/admin/sequences/run, CRM item 2 (2026-11-26).
// Admin-only (requireAdminUser: app_metadata.role === 'admin').
//
// API-FIRST contract — the future app consumes this same API:
//   GET  -> SequencesSummary: sequences + steps, enrolment counts,
//           enrolments due now, reminder tasks created so far.
//           No personal lead data.
//   POST {}            -> dry-run SequencesRunResult. Writes NOTHING.
//   POST { live: true } -> live SequencesRunResult. Writes enrolment
//           rows and crm_tasks reminder rows only. Never sends a
//           message or an email. Live runs need Sam's explicit go
//           per run.
import { NextResponse } from 'next/server';
import { requireAdminUser } from '../../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../../lib/rate-limit';
import { getSequencesSummary, runSequences } from '../../../../../lib/sequences-runner';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    const summary = await getSequencesSummary();
    return NextResponse.json(summary);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not load sequences summary.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/admin/sequences/run:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body: { live?: unknown } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const live = body.live === true;

  try {
    const result = await runSequences({ live });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sequences run failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
