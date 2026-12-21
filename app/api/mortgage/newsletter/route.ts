// GET /api/mortgage/newsletter — list the broker's newsletter
// editions, newest first. POST — create a draft edition (subject +
// market note + optional launch ref + body). PATCH — approve a draft
// edition (draft -> approved only). Broker-only.
//
// The UI NEVER sends: approving queues the edition for the newsletter
// send script (backend agent), which is the only sender. A draft that
// is not approved can never go out.
import { NextResponse } from 'next/server';
import {
  approveNewsletterEdition,
  createNewsletterEdition,
  listNewsletterEditions,
  outreachBrokerFromCookies,
} from '../../../../lib/mortgage-outreach';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET() {
  const broker = await outreachBrokerFromCookies();
  if (!broker) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  try {
    const editions = await listNewsletterEditions(broker.brokerId);
    return NextResponse.json({ editions });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Could not list newsletter editions.' },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/mortgage/newsletter:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const broker = await outreachBrokerFromCookies();
  if (!broker) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const marketNote = typeof body.marketNote === 'string' ? body.marketNote.trim() : '';
  const launchRef = typeof body.launchRef === 'string' ? body.launchRef.trim() : '';
  const editionBody = typeof body.body === 'string' ? body.body.trim() : '';
  if (!subject) return NextResponse.json({ error: 'Subject is required.' }, { status: 400 });
  if (subject.length > 200) return NextResponse.json({ error: 'Subject is too long (max 200 characters).' }, { status: 400 });
  if (!editionBody) return NextResponse.json({ error: 'Body is required.' }, { status: 400 });
  if (marketNote.length > 2000) return NextResponse.json({ error: 'Market note is too long (max 2000 characters).' }, { status: 400 });
  if (launchRef.length > 200) return NextResponse.json({ error: 'Launch reference is too long (max 200 characters).' }, { status: 400 });
  try {
    const edition = await createNewsletterEdition(broker.brokerId, {
      subject,
      marketNote: marketNote || null,
      launchRef: launchRef || null,
      body: editionBody,
    });
    return NextResponse.json({ edition }, { status: 201 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Could not create the draft edition.' },
      { status: 400 },
    );
  }
}

export async function PATCH(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/mortgage/newsletter:patch' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const broker = await outreachBrokerFromCookies();
  if (!broker) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const id = typeof body.id === 'string' ? body.id : '';
  if (!id || body.action !== 'approve') {
    return NextResponse.json({ error: 'Only approving a draft edition is supported (id + action "approve").' }, { status: 400 });
  }
  try {
    const edition = await approveNewsletterEdition(broker.brokerId, id, broker.brokerId);
    if (!edition) {
      return NextResponse.json({ error: 'Edition not found, or it is not a draft.' }, { status: 404 });
    }
    return NextResponse.json({ edition });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Could not approve the edition.' },
      { status: 400 },
    );
  }
}
