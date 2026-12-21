import { NextResponse } from 'next/server';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';
import { parseProjectId } from '../../../lib/project-resolver';

// POST /api/plan-watch — "Watch this floor plan" (2026-11-26).
//
// Explicit opt-in is required (emailOptIn === true); a watch is NOT
// marketing consent. Guest watches are keyed by email + an unsubscribe
// token. OUTBOUND DELIVERY STAYS DISABLED in preview: a watch records
// + queues only — alerts land in plan_watch_alerts with status='queued'
// and nothing is sent until Sam approves live outbound notifications.
//
// POST /api/plan-watch/unsubscribe { token } — one-click opt-out; sets
// email_alerts=false on the watch. Service-role lookup (no anon SELECT
// policy on plan_watches by design).

const WATCH_TYPES = ['back_in_inventory', 'price_change', 'parking_included'] as const;

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
  );
}

function pickString(raw: unknown): string | null {
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null;
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/plan-watch:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  try {
    const body = await req.json();
    const email = pickString(body?.email);
    const projectIdRaw = pickString(body?.projectId ?? body?.project_id);
    const floorPlanName = pickString(body?.floorPlanName ?? body?.floor_plan_name);
    const unitId = pickString(body?.unitId ?? body?.unit_id);
    const scope = body?.scope === 'unit' ? 'unit' : 'plan';
    const watchTypesRaw = Array.isArray(body?.watchTypes) ? body.watchTypes : [];
    const watchTypes = watchTypesRaw.filter((t: unknown): t is string => typeof t === 'string' && (WATCH_TYPES as readonly string[]).includes(t));
    const emailOptIn = body?.emailOptIn === true;

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'A valid email is required to watch a floor plan.' }, { status: 400 });
    }
    if (!emailOptIn) {
      return NextResponse.json({ error: 'Opt-in is required — tick the box to receive floor-plan alerts.' }, { status: 400 });
    }
    if (!projectIdRaw) {
      return NextResponse.json({ error: 'A project is required.' }, { status: 400 });
    }
    const parsed = parseProjectId(projectIdRaw);
    if (parsed.kind === 'demo' || parsed.kind === 'unknown' || !parsed.bareUuid) {
      return NextResponse.json({ error: `"${projectIdRaw}" is not a recognised project id.` }, { status: 400 });
    }
    if (scope === 'unit' && !unitId) {
      return NextResponse.json({ error: 'A unit watch needs a unit.' }, { status: 400 });
    }
    if (scope === 'plan' && !floorPlanName) {
      return NextResponse.json({ error: 'A plan-wide watch needs a floor-plan name.' }, { status: 400 });
    }
    if (watchTypes.length === 0) {
      return NextResponse.json({ error: 'Choose at least one update type to watch.' }, { status: 400 });
    }

    // Guest insert via the anon client (anon INSERT policy, no SELECT):
    // the unsubscribe token is generated in the route and the row is
    // inserted without a read-back — the same RETURNING trap the HMC
    // upload route hit (anon has no SELECT policy, so .select() fails
    // with 42501).
    const anon = anonClient();
    const watchId = randomUUID();
    const unsubscribeToken = randomBytes(18).toString('hex');
    const { error } = await anon
      .from('plan_watches')
      .insert({
        id: watchId,
        email,
        project_id: parsed.bareUuid,
        unit_id: scope === 'unit' ? unitId : null,
        floor_plan_name: scope === 'plan' ? floorPlanName : null,
        scope,
        watch_types: watchTypes,
        email_alerts: true,
        unsubscribe_token: unsubscribeToken,
      });
    if (error) throw error;
    return NextResponse.json({
      received: true,
      watchId,
      unsubscribeToken,
      queuedOnly: true,
      note: 'Alerts are queued only in preview — nothing is sent yet.',
    });
  } catch (e: unknown) {
    console.error('Plan watch error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not save the watch' }, { status: 500 });
  }
}

// Unsubscribe handler lives in ./unsubscribe/route.ts (separate route so
// the token never travels as a query param on the create route).
