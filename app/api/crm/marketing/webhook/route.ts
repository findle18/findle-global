// Resend delivery webhook (Dec 11, 2026). Svix-signature-verified;
// unverified requests are rejected and store nothing. Bounce/complaint
// auto-suppress, complaint also withdraws consent. Events feed the
// suite analytics (crm_mkt_delivery_events). Configure in Resend only
// at go-live (Sam's step) pointing at /api/crm/marketing/webhook with
// RESEND_WEBHOOK_SECRET set in env.
import { NextResponse } from 'next/server';
import { serviceRoleClient } from '../../../../../lib/supabase';
import { mapResendEvent } from '../../../../../lib/crm-marketing-automation';
import { verifyResendWebhook, suppressEmail } from '../../../../../lib/crm-marketing-server';

export async function POST(req: Request) {
  const raw = await req.text();
  const ok = verifyResendWebhook(process.env, {
    id: req.headers.get('svix-id'),
    timestamp: req.headers.get('svix-timestamp'),
    signature: req.headers.get('svix-signature'),
  }, raw);
  if (!ok) return NextResponse.json({ error: 'Invalid signature.' }, { status: 401 });
  let body: any;
  try { body = JSON.parse(raw); } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const mapped = mapResendEvent(String(body.type || ''));
  if (!mapped) return NextResponse.json({ ok: true, ignored: body.type || null });
  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Unavailable.' }, { status: 503 });
  const email = String(body.data?.to?.[0] || body.data?.email || '').toLowerCase() || null;
  const providerId = body.data?.email_id || null;
  await svc.from('crm_mkt_delivery_events').insert({
    name: mapped.kind, status: mapped.kind,
    payload: { kind: mapped.kind, email, providerId, source: 'resend-webhook', at: new Date().toISOString() },
  });
  if (email && mapped.suppress) {
    await suppressEmail(svc, email, mapped.kind === 'complained' ? 'Spam complaint' : 'Hard bounce', 'resend-webhook');
  }
  return NextResponse.json({ ok: true, kind: mapped.kind });
}
