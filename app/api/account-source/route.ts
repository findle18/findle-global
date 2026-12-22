import { NextResponse } from 'next/server';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';
import { validateEmail } from '../../../lib/email-validation';
import { svc, noStore } from '../../../lib/phase1-server';
import { parseAccountSource } from '../../../lib/signup-phase2';

export const dynamic = 'force-dynamic';

// Signup Phase 2: store where an account came from (landing page,
// referrer host, UTM, coarse source label) for the admin
// signups-by-day/source view. Fail-soft until migration applied.
export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/account-source' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!validateEmail(email).ok) return NextResponse.json({ error: 'Invalid email.' }, { status: 400, headers: noStore });
  const src = parseAccountSource(
    typeof body.landingUrl === 'string' ? body.landingUrl : '',
    typeof body.referrer === 'string' ? body.referrer : '',
    typeof body.source === 'string' ? body.source : null,
  );
  const db = svc();
  if (!db) return NextResponse.json({ ok: true, recorded: false, pendingMigration: true }, { headers: noStore });
  const { error } = await db.from('account_sources').insert({ email, ...src });
  if (error) return NextResponse.json({ ok: true, recorded: false, pendingMigration: true }, { headers: noStore });
  return NextResponse.json({ ok: true, recorded: true }, { status: 201, headers: noStore });
}
