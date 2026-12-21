import { NextResponse } from 'next/server';
import { authedClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import {
  getFinancePlans,
  createFinancePlan,
  validatePlanPayload,
  isPlainObject,
} from '../../../../lib/finance-store';

// GET /api/finance/plans — list the caller's own finance plans.
// POST /api/finance/plans — create one. Accepts an optional client-
// generated idempotencyKey: a repeat POST with the same key returns the
// existing plan (200, deduped) instead of creating a duplicate.
//
// Auth: Bearer JWT required (401 otherwise). Ownership is enforced in
// the store queries (owner_id = caller). No financial values in URLs
// or logs. Rate limit: 30/min per IP, same pattern as /api/ask.

async function requireUser(req: Request) {
  const auth = req.headers.get('authorization');
  if (!auth) return null;
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) return null;
  return data.user;
}

function storageError(e: unknown): NextResponse {
  const message = e instanceof Error ? e.message : '';
  if (message.includes('SUPABASE_SERVICE_ROLE_KEY')) {
    return NextResponse.json(
      { error: 'Finance storage is temporarily unavailable.' },
      { status: 503 },
    );
  }
  return NextResponse.json({ error: 'Could not load finance plans.' }, { status: 500 });
}

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/finance/plans' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const user = await requireUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sign in to see your finance plans.' }, { status: 401 });
  }
  try {
    const plans = await getFinancePlans(user.id);
    return NextResponse.json({ plans });
  } catch (e) {
    return storageError(e);
  }
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/finance/plans' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const user = await requireUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sign in to save a finance plan.' }, { status: 401 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  if (!isPlainObject(body)) {
    return NextResponse.json({ error: 'Request body must be a JSON object.' }, { status: 400 });
  }
  const validationError = validatePlanPayload(body);
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }
  try {
    const idempotencyKey =
      typeof body.idempotencyKey === 'string' ? body.idempotencyKey : null;
    const { plan, deduped } = await createFinancePlan(
      user.id,
      {
        name: body.name as string,
        project_id: (body.project_id as string | null | undefined) ?? null,
        inputs: body.inputs as Record<string, unknown>,
        snapshot: (body.snapshot as Record<string, unknown> | null | undefined) ?? null,
        checklist: Array.isArray(body.checklist) ? body.checklist : [],
      },
      idempotencyKey,
    );
    return NextResponse.json({ plan, deduped }, { status: deduped ? 200 : 201 });
  } catch (e) {
    return storageError(e);
  }
}
