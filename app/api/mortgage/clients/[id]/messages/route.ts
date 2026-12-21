// GET /api/mortgage/clients/[id]/messages — message rows on one
// client file (Outbox drafts + send log). POST — create a DRAFT.
// Broker-only; the broker must own the client (404 otherwise, never
// 403, so file existence is not leaked). Drafts are born 'draft' and
// NOTHING here sends — the delivery script is the only sender and it
// only acts on 'approved' rows.
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, getMortgageClient } from '../../../../../../lib/mortgage-crm';
import {
  createDraft,
  listMessagesForClient,
} from '../../../../../../lib/mortgage-messages';
import type { MortgageMessageKind } from '../../../../../../lib/mortgage-messages';
import { checkRateLimit, rateLimitedResponse } from '../../../../../../lib/rate-limit';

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

const KINDS: readonly string[] = [
  'first_reply',
  'qualification',
  'renewal_120',
  'renewal_90',
  'renewal_60',
  'renewal_30',
  'manual',
  'template',
];

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  const { id } = await params;
  const client = await getMortgageClient(auth.broker.brokerId, id);
  if (!client) return NextResponse.json({ error: 'Client file not found.' }, { status: 404 });
  const messages = await listMessagesForClient(auth.broker.brokerId, id);
  return NextResponse.json({ messages });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/mortgage/clients:messages:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  const { id } = await params;
  const client = await getMortgageClient(auth.broker.brokerId, id);
  if (!client) return NextResponse.json({ error: 'Client file not found.' }, { status: 404 });
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  // Phase 1 sends WhatsApp only. SMS is Phase 2 — no sender is
  // configured, so an SMS draft would be undeliverable; refuse it
  // here instead of letting it sit in the Outbox.
  if (body.channel !== undefined && body.channel !== 'whatsapp') {
    return NextResponse.json(
      { error: 'SMS is Phase 2 — WhatsApp only for now.' },
      { status: 400 },
    );
  }
  const kind =
    typeof body.kind === 'string' && KINDS.includes(body.kind)
      ? (body.kind as MortgageMessageKind)
      : 'manual';
  const text = typeof body.body === 'string' ? body.body.trim() : '';
  if (!text) {
    return NextResponse.json({ error: 'Draft text is required.' }, { status: 400 });
  }
  if (!client.phone) {
    return NextResponse.json(
      { error: 'This client has no phone number on file — add one before drafting a WhatsApp message.' },
      { status: 400 },
    );
  }
  // Template rows carry the approved template name + hook; the body
  // is the template's rendered text (Meta-locked — the broker sees
  // exactly what will go out). Free-form rows carry neither.
  const templateName = kind === 'template' ? 'findle_reactivation' : null;
  const templateHook =
    kind === 'template' && typeof body.templateHook === 'string' && body.templateHook.trim()
      ? body.templateHook.trim().slice(0, 200)
      : null;
  try {
    const message = await createDraft(auth.broker.brokerId, id, {
      channel: 'whatsapp',
      kind,
      body: text,
      templateName,
      templateHook,
    });
    return NextResponse.json({ message }, { status: 201 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Could not create the draft.' },
      { status: 400 },
    );
  }
}
