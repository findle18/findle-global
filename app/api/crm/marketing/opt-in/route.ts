// Double opt-in confirmation (Dec 11, 2026). A marketing consent captured
// on a form starts as 'pending_optin' in the ledger; clicking the signed
// link in the confirmation email activates it (express basis, timestamp,
// source). Until confirmed, the address is NOT sendable. Confirmation
// emails themselves only send once the email channel is enabled.
import { NextResponse } from 'next/server';
import { serviceRoleClient } from '../../../../../lib/supabase';
import { verifyToken } from '../../../../../lib/crm-marketing-server';

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get('token') || '';
  const p = verifyToken(process.env, token);
  const svc = serviceRoleClient();
  let done = false;
  if (p?.kind === 'optin' && p.email && svc) {
    const email = String(p.email).toLowerCase();
    const { data: pending } = await svc.from('crm_mkt_consent_ledger').select('id,payload')
      .eq('status', 'pending_optin').contains('payload', { email }).limit(1);
    if (pending?.length) {
      await svc.from('crm_mkt_consent_ledger').update({
        status: 'active', updated_at: new Date().toISOString(),
        payload: { ...pending[0].payload, basis: 'express', confirmedAt: new Date().toISOString() },
      }).eq('id', pending[0].id);
      done = true;
    }
  }
  return new NextResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${done ? 'Confirmed' : 'Link expired'} — Findle</title></head>
<body style="font-family:Calibri,Arial,sans-serif;background:#F7FAFC;color:#060d36;margin:0;padding:40px 16px">
<main style="max-width:480px;margin:auto;background:#fff;border:1px solid rgba(6,13,54,.1);border-radius:20px;padding:28px">
<h1 style="font-size:24px;margin:0 0 8px">${done ? 'You are confirmed' : 'This link has expired'}</h1>
<p style="color:#5B6B8C;line-height:1.6">${done
      ? 'Thanks — you will receive Findle updates you asked for. Unsubscribe any time from any email.'
      : 'Please sign up again on findle.global and we will send a fresh confirmation.'}</p>
<p><a href="https://www.findle.global/" style="color:#0e7490;font-weight:600">Back to Findle</a></p>
</main></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );
}
