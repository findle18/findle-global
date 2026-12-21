// Findle Experts — /api/admin/routing/run, CRM item 1 (2026-11-26).
// Admin-only (requireAdminUser: app_metadata.role === 'admin').
//
// API-FIRST contract — the future app consumes this same API:
//   GET  -> RoutingSummary: agents + prefs, lead counts, recycle
//           candidates, recent log. No personal lead data.
//   POST {}            -> dry-run RoutingRunResult. Writes NOTHING.
//   POST { live: true } -> live RoutingRunResult. Writes one
//           lead_routing_log row + leads.agent_id per assignment.
//           Live runs need Sam's explicit go per run.
// No broker-compensation wording in this layer.
import { NextResponse } from 'next/server';
import { requireAdminUser } from '../../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../../lib/rate-limit';
import { getRoutingSummary, runRouting } from '../../../../../lib/routing-runner';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    const summary = await getRoutingSummary();
    return NextResponse.json(summary);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not load routing summary.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/admin/routing/run:post' });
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
    const result = await runRouting({ live });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Routing run failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
