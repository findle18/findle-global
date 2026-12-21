// Findle app shell — device-token store, Capacitor milestone 4.
// POST /api/agent/push-subscriptions — register this device for
// routed-lead push. DELETE — unregister a token.
//
//   * Agent-authenticated (Bearer JWT). The agent profile id is
//     resolved server-side from the JWT (resolveAppCaller) — never
//     trusted from the request body. Admin (Sam/HQ) registers under
//     the HQ agent profile (handle 'samsharma').
//   * Body: { token: string, platform: 'android' | 'ios' }.
//     The token is the FCM/APNs device token issued by the native
//     plugin; it is stored as-is, never generated or invented here.
//   * The table (public.push_subscriptions) is created by migration
//     20261126_push_subscriptions.sql — MIGRATION FILE ONLY, not yet
//     applied to any database. Until it is applied, this route returns
//     503 (table missing) instead of pretending the token was saved.
//   * Tokens are device identifiers, not lead data: no lead PII ever
//     passes through this route.
import { NextResponse } from 'next/server';
import { resolveAppCaller } from '../../../../lib/app-shell';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import { serviceRoleClient } from '../../../../lib/supabase';

export const dynamic = 'force-dynamic';

const HQ_HANDLE = 'samsharma';

/** Resolve the agent_profile_id a token belongs to (agent or HQ admin). */
async function resolveProfileId(caller: {
  scope: 'admin' | 'agent';
  profileId: string | null;
}): Promise<{ profileId: string } | { error: string; status: number }> {
  if (caller.scope === 'agent' && caller.profileId) {
    return { profileId: caller.profileId };
  }
  const service = serviceRoleClient();
  if (!service) {
    return { error: 'Admin service is not configured.', status: 503 };
  }
  const { data, error } = await service
    .from('agent_profiles')
    .select('id')
    .eq('handle', HQ_HANDLE)
    .maybeSingle();
  if (error || !data) {
    return { error: 'HQ agent profile not found.', status: 503 };
  }
  return { profileId: (data as { id: string }).id };
}

function validToken(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 1000;
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/agent/push-subscriptions:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const caller = await resolveAppCaller(req);
  if ('error' in caller) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const resolved = await resolveProfileId(caller);
  if ('error' in resolved) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const { token, platform } = body as { token?: unknown; platform?: unknown };
  if (!validToken(token)) {
    return NextResponse.json({ error: 'A device token is required.' }, { status: 400 });
  }
  if (platform !== 'android' && platform !== 'ios') {
    return NextResponse.json({ error: "platform must be 'android' or 'ios'." }, { status: 400 });
  }

  const service = serviceRoleClient();
  if (!service) {
    return NextResponse.json({ error: 'Admin service is not configured.', status: 503 });
  }
  const { error } = await service.from('push_subscriptions').upsert(
    {
      agent_profile_id: resolved.profileId,
      token: token.trim(),
      platform,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'token' },
  );
  if (error) {
    // The common cause until the migration is applied: the table does
    // not exist yet. Say so plainly instead of a generic 500.
    const missingTable = /relation .* does not exist|Could not find the table/i.test(error.message);
    return NextResponse.json(
      {
        error: missingTable
          ? 'push_subscriptions is not set up yet — migration 20261126_push_subscriptions.sql has not been applied.'
          : error.message,
      },
      { status: 503 },
    );
  }
  return NextResponse.json({ ok: true, registered: true });
}

export async function DELETE(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/agent/push-subscriptions:delete' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const caller = await resolveAppCaller(req);
  if ('error' in caller) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const resolved = await resolveProfileId(caller);
  if ('error' in resolved) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const { token } = body as { token?: unknown };
  if (!validToken(token)) {
    return NextResponse.json({ error: 'A device token is required.' }, { status: 400 });
  }

  const service = serviceRoleClient();
  if (!service) {
    return NextResponse.json({ error: 'Admin service is not configured.', status: 503 });
  }
  const { error } = await service
    .from('push_subscriptions')
    .delete()
    .eq('token', token.trim())
    .eq('agent_profile_id', resolved.profileId);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, registered: false });
}
