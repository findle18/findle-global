// POST /api/sms/inbound — Twilio inbound SMS webhook (follow-up +
// renewal engine, Phase 3, preview only; spec §8).
//
// Twilio POSTs form-encoded From / Body / MessageSid here. The route
// verifies the X-Twilio-Signature, matches the sender's phone
// (last-10) to a mortgage_clients row, and stores the message in
// mortgage_sms_messages (direction 'in') so it joins the one-inbox
// thread in getMortgageThread. Unmatched numbers are stored anyway
// with broker_id / client_id NULL — nothing is lost, and no broker
// sees them through RLS.
//
// This route NEVER sends a reply SMS. Replies go through the Outbox
// approval gate and the delivery script, like every other outbound
// message.
//
// NOT wired anywhere yet: Twilio is not configured (no
// TWILIO_AUTH_TOKEN on file — verified 2026-12-01), so this route
// answers 503 "SMS inbound not configured" until Sam supplies the
// token via the secure flow and the webhook URL is set in Twilio.

import { NextResponse } from 'next/server';
import { serviceRoleClient } from '../../../../lib/supabase';
import { parseInboundSms, verifyTwilioSignature } from '../../../../lib/mortgage-sms';
import { phoneKey } from '../../../../lib/whatsapp-webhook';
import { isSmsOptOut, recordOptOut } from '../../../../lib/unsubscribe';

export const dynamic = 'force-dynamic';

const TWIML_EMPTY =
  '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

function twiml(): NextResponse {
  return new NextResponse(TWIML_EMPTY, {
    status: 200,
    headers: { 'Content-Type': 'text/xml' },
  });
}

export async function POST(req: Request) {
  const authToken = process.env.TWILIO_AUTH_TOKEN || '';
  if (!authToken) {
    return NextResponse.json(
      { error: 'SMS inbound not configured' },
      { status: 503 },
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Expected a form-encoded body.' }, { status: 400 });
  }
  const params: Record<string, string> = {};
  form.forEach((value, key) => {
    if (typeof value === 'string') params[key] = value;
  });
  const inbound = parseInboundSms(params);
  if (!inbound) {
    // No usable From number — acknowledge so Twilio stops retrying,
    // but store nothing (an anonymous row cannot join any thread).
    return twiml();
  }

  // Twilio signs the full request URL + sorted POST params.
  const signature = req.headers.get('x-twilio-signature') || '';
  if (!verifyTwilioSignature(authToken, req.url, params, signature)) {
    return NextResponse.json({ error: 'Invalid Twilio signature.' }, { status: 403 });
  }

  const svc = serviceRoleClient();
  if (!svc) {
    return NextResponse.json(
      { error: 'SMS storage is temporarily unavailable.' },
      { status: 503 },
    );
  }

  // Match the sender to a client file by phone last-10. The match is
  // by the client's own stored phone, across all brokers — but the
  // stored row carries that client's broker_id, so RLS still scopes
  // who can ever read it.
  const key = phoneKey(inbound.from);
  let brokerId: string | null = null;
  let clientId: string | null = null;
  if (key) {
    const { data, error } = await svc
      .from('mortgage_clients')
      .select('id, broker_id, phone')
      .not('phone', 'is', null);
    if (error) {
      console.error('SMS inbound client match failed:', error.message);
      return NextResponse.json({ error: 'Could not match the sender.' }, { status: 500 });
    }
    const match = ((data ?? []) as Record<string, unknown>[]).find(
      (r) => phoneKey(String(r.phone ?? '')) === key,
    );
    if (match) {
      clientId = String(match.id);
      brokerId = String(match.broker_id);
    }
  }

  // Phase 3: STOP / ARRET / UNSUBSCRIBE / CANCEL -> unified
  // suppression (phone; client email when matched so marketing
  // consent flips too). The message is still stored below; this
  // route still never sends a reply.
  if (isSmsOptOut(inbound.body)) {
    let clientEmail: string | null = null;
    if (clientId) {
      const { data: client } = await svc.from('mortgage_clients')
        .select('email').eq('id', clientId).maybeSingle();
      clientEmail = (client as { email?: string } | null)?.email || null;
    }
    await recordOptOut(svc, {
      phone: inbound.from, email: clientEmail, channel: 'sms',
      reason: 'SMS STOP/opt-out', source: 'sms_inbound',
    }).catch(() => {});
  }

  const { error: insertError } = await svc.from('mortgage_sms_messages').insert({
    broker_id: brokerId,
    client_id: clientId,
    phone: inbound.from,
    direction: 'in',
    body: inbound.body,
    twilio_sid: inbound.sid,
  });
  if (insertError) {
    console.error('SMS inbound store failed:', insertError.message);
    return NextResponse.json({ error: 'Could not store the message.' }, { status: 500 });
  }
  return twiml();
}
