// POST /api/intake/[token] — a client sends their intake details back.
//
// Public route: the token in the URL is the only credential. The token
// is re-validated here (valid + unexpired + not yet submitted) and the
// write is scoped to the token's broker + client, so a token can never
// touch another file. Rate-limited per IP: a shared link must survive
// being opened on a phone, but not being hammered.
import { NextResponse } from 'next/server';
import { submitMortgageIntake } from '../../../../lib/mortgage-intake';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 600_000, keyPrefix: 'api/intake:submit' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const { token } = await params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'The form could not be read. Please try again.' }, { status: 400 });
  }
  const result = await submitMortgageIntake(token, body);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
