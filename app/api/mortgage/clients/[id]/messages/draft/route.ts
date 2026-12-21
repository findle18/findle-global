// POST /api/mortgage/clients/[id]/messages/draft — generate a
// follow-up draft from the Finance bot's rules (lib/mortgage-drafts)
// and store it as a 'draft' row. Broker-only; the broker must own
// the client. The draft engine uses ONLY facts already on the file
// (name, stage, source, renewal date, lender) — it never invents a
// rate, a price, or a promise. The broker approves the exact text in
// the Outbox before anything can send.
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, getMortgageClient } from '../../../../../../../lib/mortgage-crm';
import { createDraft } from '../../../../../../../lib/mortgage-messages';
import type { DraftKind } from '../../../../../../../lib/mortgage-drafts';
import {
  draftFirstReply,
  draftQualificationFollowUp,
  draftRenewalMessage,
  renderReactivationTemplate,
  templateHookFor,
} from '../../../../../../../lib/mortgage-drafts';
import { getBrokerSettings } from '../../../../../../../lib/mortgage-messages';
import { checkRateLimit, rateLimitedResponse } from '../../../../../../../lib/rate-limit';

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

const GENERATABLE: readonly string[] = [
  'first_reply',
  'qualification',
  'renewal_120',
  'renewal_90',
  'renewal_60',
  'renewal_30',
  'template',
];

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/mortgage/clients:messages:draft' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  const { id } = await params;
  const client = await getMortgageClient(auth.broker.brokerId, id);
  if (!client) return NextResponse.json({ error: 'Client file not found.' }, { status: 404 });
  if (!client.phone) {
    return NextResponse.json(
      { error: 'This client has no phone number on file — add one before drafting a WhatsApp message.' },
      { status: 400 },
    );
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const kind = typeof body.kind === 'string' ? body.kind : '';
  if (!GENERATABLE.includes(kind)) {
    return NextResponse.json({ error: 'Unknown draft kind.' }, { status: 400 });
  }
  const settings = await getBrokerSettings(auth.broker.brokerId);
  const facts = {
    firstName: client.firstName,
    lastName: client.lastName,
    stage: client.stage,
    source: client.source,
    isFirstTimeBuyer: client.isFirstTimeBuyer,
    propertyPriceCents: client.propertyPriceCents,
    closingDate: client.closingDate,
    renewalDate: client.renewalDate,
    lenderName: client.lenderName,
  };

  let text: string;
  let templateName: string | null = null;
  let templateHook: string | null = null;
  if (kind === 'first_reply') {
    text = draftFirstReply(facts, settings.bookingUrl).body;
  } else if (kind === 'qualification') {
    const said = typeof body.clientSaid === 'string' ? body.clientSaid : '';
    text = draftQualificationFollowUp(facts, said, settings.bookingUrl).body;
  } else if (kind === 'template') {
    // The reactivation template is Meta-locked: the broker sees the
    // exact text that will go out, and cannot edit it into a
    // different message.
    templateHook = templateHookFor(facts);
    templateName = 'findle_reactivation';
    text = renderReactivationTemplate(client.firstName ?? '', templateHook);
  } else {
    // Renewal kinds: the file must carry a renewal date — the engine
    // never guesses one.
    if (!client.renewalDate) {
      return NextResponse.json(
        { error: 'No renewal date on this file — enter one first. The renewal engine never guesses a date.' },
        { status: 400 },
      );
    }
    const days = kind === 'renewal_120' ? 120 : kind === 'renewal_90' ? 90 : kind === 'renewal_60' ? 60 : 30;
    text = draftRenewalMessage(facts, days);
  }

  try {
    const message = await createDraft(auth.broker.brokerId, id, {
      channel: 'whatsapp',
      kind: kind as DraftKind,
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
