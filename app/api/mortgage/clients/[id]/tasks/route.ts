// /api/mortgage/clients/[id]/tasks — tasks + appointments for one client.
// POST creates a task; PATCH with ?taskId= marks it done / not done.
// Broker-only; ownership of the client (and the task) is verified first.
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, getMortgageClient } from '../../../../../../lib/mortgage-crm';
import { serviceRoleClient } from '../../../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

const TASK_KINDS = ['condition', 'rate_hold', 'closing', 'follow_up', 'appointment'] as const;

async function brokerFromCookies() {
  const cookieStore = await cookies();
  const sb = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Swallow when cookies cannot be set from this handler.
          }
        },
      },
    },
  );
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return null;
  const broker = await getBrokerForUser(user.id);
  if (!broker) return null;
  return { user, broker };
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/mortgage/clients:tasks' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  const { id } = await params;
  const existing = await getMortgageClient(auth.broker.brokerId, id);
  if (!existing) return NextResponse.json({ error: 'Client file not found.' }, { status: 404 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) return NextResponse.json({ error: 'Task title is required.' }, { status: 400 });
  const kind =
    typeof body.kind === 'string' && (TASK_KINDS as readonly string[]).includes(body.kind)
      ? body.kind
      : 'follow_up';
  let dueDate: string | null = null;
  if (typeof body.dueDate === 'string' && body.dueDate) {
    // Accept a date (YYYY-MM-DD) or a full timestamp; store as given.
    dueDate = body.dueDate;
  }

  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Mortgage storage is temporarily unavailable.' }, { status: 503 });
  const { data, error } = await svc
    .from('mortgage_tasks')
    .insert({
      client_id: id,
      broker_id: auth.broker.brokerId,
      title: title.slice(0, 300),
      kind,
      due_date: dueDate,
      done: false,
    })
    .select('id, title, kind, due_date, done, created_at')
    .single();
  if (error || !data) {
    return NextResponse.json({ error: 'Could not create the task.' }, { status: 500 });
  }
  return NextResponse.json({ task: data }, { status: 201 });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/mortgage/clients:tasks' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  const { id } = await params;
  const taskId = new URL(req.url).searchParams.get('taskId') || '';
  if (!taskId) return NextResponse.json({ error: 'taskId is required.' }, { status: 400 });
  const existing = await getMortgageClient(auth.broker.brokerId, id);
  if (!existing) return NextResponse.json({ error: 'Client file not found.' }, { status: 404 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  if (typeof body.done !== 'boolean') {
    return NextResponse.json({ error: 'done must be true or false.' }, { status: 400 });
  }

  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Mortgage storage is temporarily unavailable.' }, { status: 503 });
  const { data, error } = await svc
    .from('mortgage_tasks')
    .update({ done: body.done })
    .eq('broker_id', auth.broker.brokerId)
    .eq('client_id', id)
    .eq('id', taskId)
    .select('id, done')
    .maybeSingle();
  if (error) return NextResponse.json({ error: 'Could not update the task.' }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Task not found.' }, { status: 404 });
  return NextResponse.json({ task: data });
}
