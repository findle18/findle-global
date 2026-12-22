import { NextResponse } from 'next/server';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';
import { validateEmail } from '../../../lib/email-validation';
import { svc, noStore } from '../../../lib/phase1-server';
import { CONSENT_TEXT_VERSION, MARKETING_CONSENT_TEXT } from '../../../lib/consent-capture';

export const dynamic = 'force-dynamic';

// Signup Phase 2: alert requests (project price/deposit/launch, weekly
// city, HST reminder, calculator result, comparison). The explicit
// request is consent for THAT alert only; marketing is a separate
// unticked box, never required. Exact wording + page + time are saved
// with the row. Fail-soft until the Phase 2 migration is applied:
// answers pendingMigration and the UI says alerts switch on soon.
// Response never reveals whether the email already has an account.
const KINDS = ['project', 'weekly_city', 'hst_reminder', 'calculator_result', 'comparison'];
export const ALERT_CONSENT_TEXT =
  'Email me the alert I asked for above. I can unsubscribe anytime.';

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 5, windowMs: 60_000, keyPrefix: 'api/alert-subscribe' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: noStore });
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const kind = typeof body.kind === 'string' ? body.kind : '';
  if (!validateEmail(email).ok) return NextResponse.json({ error: 'Please provide a valid email.' }, { status: 400, headers: noStore });
  if (!KINDS.includes(kind)) return NextResponse.json({ error: 'Unknown alert type.' }, { status: 400, headers: noStore });
  if (body.alertConsent !== true)
    return NextResponse.json({ error: 'Please tick the box so we may email this alert.' }, { status: 400, headers: noStore });
  const marketingConsent = body.marketingConsent === true;
  const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : null);
  const db = svc();
  if (!db) return NextResponse.json({ ok: true, recorded: false, pendingMigration: true }, { headers: noStore });
  const { error } = await db.from('project_alert_subscriptions').insert({
    email, kind,
    project_slug: str(body.projectSlug, 160),
    project_title: str(body.projectTitle, 200),
    city: str(body.city, 80),
    payload: typeof body.payload === 'object' && body.payload ? body.payload : {},
    status: 'active',
    alert_consent: true,
    marketing_consent: marketingConsent,
    consent_at: new Date().toISOString(),
    consent_page: str(body.page, 200),
    consent_wording: ALERT_CONSENT_TEXT + (marketingConsent ? ` Marketing: ${MARKETING_CONSENT_TEXT}` : ''),
    consent_text_version: CONSENT_TEXT_VERSION,
  });
  if (error) {
    // Table pending migration (or duplicate) — never reveal which.
    return NextResponse.json({ ok: true, recorded: false, pendingMigration: true }, { headers: noStore });
  }
  return NextResponse.json({ ok: true, recorded: true }, { status: 201, headers: noStore });
}
