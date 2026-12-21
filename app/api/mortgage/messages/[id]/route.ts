// PATCH /api/mortgage/messages/[id] — act on one Outbox row.
// Broker-only; the broker must own the row (404 otherwise).
//
// Actions (the approval gate, server-side):
// - approve: draft -> approved ONLY. A row that is not a draft (already
//   approved, sent, failed, superseded) is refused — approving twice,
//   or approving a sent row, is impossible by construction (the UPDATE
//   is guarded by status='draft').
// - supersede: draft/approved -> superseded (take-over). A superseded
//   row can never send.
// - edit: change a DRAFT's body. Approved/sent/failed rows are frozen.
// There is deliberately NO send action here: the web app contains no
// send code path. The delivery script (mortgage_message_delivery.py)
// is the only sender, and it only acts on 'approved' rows.
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser } from '../../../../../lib/mortgage-crm';
import {
  approveDraft,
  getMortgageMessage,
  supersedeDraft,
  updateDraftBody,
} from '../../../../../lib/mortgage-messages';
import { checkRateLimit, rateLimitedResponse } from '../../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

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

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/mortgage/messages:patch' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  const { id } = await params;
  const existing = await getMortgageMessage(auth.broker.brokerId, id);
  if (!existing) return NextResponse.json({ error: 'Message not found.' }, { status: 404 });
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const action = typeof body.action === 'string' ? body.action : '';
  try {
    if (action === 'approve') {
      const row = await approveDraft(auth.broker.brokerId, id, auth.user.id);
      if (!row) {
        return NextResponse.json(
          { error: 'Only a draft can be approved. This message is no longer a draft.' },
          { status: 409 },
        );
      }
      return NextResponse.json({ message: row });
    }
    if (action === 'supersede') {
      const row = await supersedeDraft(auth.broker.brokerId, id);
      if (!row) {
        return NextResponse.json(
          { error: 'Only a draft or approved message can be taken over.' },
          { status: 409 },
        );
      }
      return NextResponse.json({ message: row });
    }
    if (action === 'edit') {
      if (typeof body.body !== 'string' || !body.body.trim()) {
        return NextResponse.json({ error: 'Draft text is required.' }, { status: 400 });
      }
      if (existing.kind === 'template') {
        return NextResponse.json(
          { error: 'The reactivation template is Meta-locked and cannot be edited.' },
          { status: 400 },
        );
      }
      const row = await updateDraftBody(auth.broker.brokerId, id, body.body);
      if (!row) {
        return NextResponse.json(
          { error: 'Only a draft can be edited. This message is no longer a draft.' },
          { status: 409 },
        );
      }
      return NextResponse.json({ message: row });
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Could not update the message.' },
      { status: 400 },
    );
  }
}
