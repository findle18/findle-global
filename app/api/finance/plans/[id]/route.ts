import { NextResponse } from 'next/server';
import { authedClient } from '../../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../../lib/rate-limit';
import {
  getFinancePlan,
  updateFinancePlan,
  deleteFinancePlan,
  validatePlanPayload,
  isPlainObject,
} from '../../../../../lib/finance-store';

// GET / PATCH / DELETE /api/finance/plans/[id] — one of the caller's own
// finance plans. A missing id, or an id that belongs to someone else,
// is answered 404 (never 403 — existence is not leaked).
//
// Auth: Bearer JWT required (401 otherwise). Rate limit: 30/min per IP.
// No financial values in URLs or logs.

type RouteParams = { params: Promise<{ id: string }> };

async function requireUser(req: Request) {
  const auth = req.headers.get('authorization');
  if (!auth) return null;
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) return null;
  return data.user;
}

function rateLimited(req: Request) {
  const rl = checkRateLimit(req, {
    limit: 30,
    windowMs: 60_000,
    keyPrefix: 'api/finance/plans-id',
  });
  return rl.allowed ? null : rateLimitedResponse(rl.retryAfterSec);
}

function storageError(e: unknown): NextResponse {
  const message = e instanceof Error ? e.message : '';
  if (message.includes('SUPABASE_SERVICE_ROLE_KEY')) {
    return NextResponse.json(
      { error: 'Finance storage is temporarily unavailable.' },
      { status: 503 },
    );
  }
  return NextResponse.json({ error: 'Could not load the finance plan.' }, { status: 500 });
}

const NOT_FOUND = () =>
  NextResponse.json({ error: 'Finance plan not found.' }, { status: 404 });

export async function GET(req: Request, { params }: RouteParams) {
  const limited = rateLimited(req);
  if (limited) return limited;
  const user = await requireUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sign in to see your finance plans.' }, { status: 401 });
  }
  const { id } = await params;
  try {
    const plan = await getFinancePlan(user.id, id);
    if (!plan) return NOT_FOUND();
    return NextResponse.json({ plan });
  } catch (e) {
    return storageError(e);
  }
}

export async function PATCH(req: Request, { params }: RouteParams) {
  const limited = rateLimited(req);
  if (limited) return limited;
  const user = await requireUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sign in to update a finance plan.' }, { status: 401 });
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
  const validationError = validatePlanPayload(body, true);
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }
  const { id } = await params;
  try {
    const updated = await updateFinancePlan(user.id, id, {
      ...(body.name !== undefined ? { name: body.name as string } : {}),
      ...(body.project_id !== undefined
        ? { project_id: body.project_id as string | null }
        : {}),
      ...(body.inputs !== undefined
        ? { inputs: body.inputs as Record<string, unknown> }
        : {}),
      ...(body.snapshot !== undefined
        ? { snapshot: body.snapshot as Record<string, unknown> | null }
        : {}),
      ...(body.checklist !== undefined
        ? { checklist: body.checklist as unknown[] }
        : {}),
    });
    if (!updated) return NOT_FOUND();
    return NextResponse.json({ plan: updated });
  } catch (e) {
    return storageError(e);
  }
}

export async function DELETE(req: Request, { params }: RouteParams) {
  const limited = rateLimited(req);
  if (limited) return limited;
  const user = await requireUser(req);
  if (!user) {
    return NextResponse.json({ error: 'Sign in to delete a finance plan.' }, { status: 401 });
  }
  const { id } = await params;
  try {
    const deleted = await deleteFinancePlan(user.id, id);
    if (!deleted) return NOT_FOUND();
    return NextResponse.json({ deleted: true });
  } catch (e) {
    return storageError(e);
  }
}
