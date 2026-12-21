// Lead-sync webhook (Phase 6): DISABLED BY DEFAULT. Meta automation was
// stopped Sep 22, 2026 and no Meta/Google account is connected, so this
// endpoint never creates a lead. If Sam ever enables it
// (CRM_LEAD_WEBHOOK_ENABLED=true + CRM_LEAD_WEBHOOK_SECRET), requests must
// carry a valid HMAC-SHA256 signature in x-findle-signature over the raw
// body — unsigned/invalid requests are rejected 401 — and even a valid
// request only reports the gate state until live sync is unlocked in a
// future approved phase. No public unauthenticated lead creation, ever.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { webhookGate } from '../../../../lib/crm-phase6';

export async function POST(req: Request) {
  const gate = webhookGate(process.env);
  if (!gate.enabled) {
    return NextResponse.json(
      { error: gate.reason, lead_created: false, sync: 'gated_off' },
      { status: 503 },
    );
  }
  const raw = await req.text();
  const provided = (req.headers.get('x-findle-signature') || '').replace(/^sha256=/, '');
  const expected = createHmac('sha256', process.env.CRM_LEAD_WEBHOOK_SECRET || '')
    .update(raw).digest('hex');
  const ok = provided.length === expected.length
    && timingSafeEqual(Buffer.from(provided), Buffer.from(expected));
  if (!ok) {
    return NextResponse.json(
      { error: 'Invalid or missing signature.', lead_created: false },
      { status: 401 },
    );
  }
  return NextResponse.json(
    { error: gate.reason, lead_created: false, sync: 'gated_off' },
    { status: 503 },
  );
}

export async function GET() {
  const gate = webhookGate(process.env);
  return NextResponse.json(
    { sync: 'gated_off', enabled: gate.enabled, detail: gate.reason },
    { status: 503 },
  );
}
