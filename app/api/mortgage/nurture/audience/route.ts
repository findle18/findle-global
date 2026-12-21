// GET /api/mortgage/nurture/audience — list the broker's enrolled
// realtors, newest first. POST — enrol a realtor (name + email
// required, phone optional). Broker-only.
//
// Marketing consent must be an explicit true in the request body —
// it is never defaulted. The consent timestamp is stamped at
// enrolment. A realtor without explicit consent is never enrolled.
import { NextResponse } from 'next/server';
import {
  addNurtureRealtor,
  listNurtureAudience,
  outreachBrokerFromCookies,
} from '../../../../../lib/mortgage-outreach';
import { checkRateLimit, rateLimitedResponse } from '../../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET() {
  const broker = await outreachBrokerFromCookies();
  if (!broker) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  try {
    const audience = await listNurtureAudience(broker.brokerId);
    return NextResponse.json({ audience });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Could not list the nurture audience.' },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/mortgage/nurture/audience:post' });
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
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  if (!name) return NextResponse.json({ error: 'Name is required.' }, { status: 400 });
  if (name.length > 120) return NextResponse.json({ error: 'Name is too long (max 120 characters).' }, { status: 400 });
  if (!email || !EMAIL_RE.test(email)) {
    return NextResponse.json({ error: 'A valid email address is required.' }, { status: 400 });
  }
  // Consent is a separate, explicit choice — the enrolment is refused
  // unless the broker confirms it in this request. Never defaulted.
  if (body.marketingConsent !== true) {
    return NextResponse.json(
      { error: 'Marketing consent is required — confirm the realtor agreed to receive nurture messages.' },
      { status: 400 },
    );
  }
  try {
    const realtor = await addNurtureRealtor(broker.brokerId, { name, email, phone: phone || null });
    return NextResponse.json({ realtor }, { status: 201 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Could not enrol the realtor.' },
      { status: 400 },
    );
  }
}
