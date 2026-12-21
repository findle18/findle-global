// GET /finance/unsubscribe?token=… — one-click opt-out for Findle
// Finance marketing emails (follow-up + renewal engine, Phase 3,
// preview only; spec §6 newsletter, §7 nurture). No auth needed:
// the HMAC token IS the auth — it binds one recipient to one
// edition, and it authorizes exactly one action: setting that
// recipient's marketing_consent to false. The row is kept (audit
// trail) but never marketed to again.
//
// The token is built by lib/mortgage-newsletter.ts
// (makeUnsubscribeToken) and mirrored in mortgage_newsletter.py /
// mortgage_nurture_drip.py. For a newsletter the recipient is a
// mortgage_clients row; for the nurture drip it is a
// mortgage_drip_audience row — the route checks the client table
// first, then the audience table. An invalid token answers 400; a
// valid token for a recipient that no longer exists also answers
// 400 (the link is not recognised).

import { NextResponse } from 'next/server';
import { serviceRoleClient } from '../../../../lib/supabase';
import { verifyUnsubscribeToken } from '../../../../lib/mortgage-newsletter';
import { recordOptOut } from '../../../../lib/unsubscribe';

export const dynamic = 'force-dynamic';

function page(title: string, lines: string[]): NextResponse {
  const body = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title}</title></head>
<body style="margin:0;padding:40px 20px;background:#F2F4F8;font-family:system-ui,-apple-system,sans-serif;">
<div style="max-width:520px;margin:0 auto;background:#ffffff;padding:32px;border-radius:12px;">
<h1 style="margin:0 0 12px;font-size:22px;color:#0B1233;">${title}</h1>
${lines.map((l) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#33415C;">${l}</p>`).join('\n')}
<p style="margin:24px 0 0;font-size:13px;color:#8A94B8;">Findle Finance &middot; Nidhi Sharma, Mortgage Agent Level 2, Mortgage Alliance</p>
</div>
</body>
</html>`;
  return new NextResponse(body, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = (url.searchParams.get('token') ?? '').trim();
  if (!token) {
    return new NextResponse('An unsubscribe token is required.', {
      status: 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!serviceKey) {
    return new NextResponse('Unsubscribe is unavailable right now.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  const verified = verifyUnsubscribeToken(serviceKey, token);
  if (!verified) {
    return new NextResponse('That unsubscribe link is not recognised.', {
      status: 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  const svc = serviceRoleClient();
  if (!svc) {
    return new NextResponse('Unsubscribe is unavailable right now.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  const { data: client, error: readError } = await svc
    .from('mortgage_clients')
    .select('id, email, marketing_consent')
    .eq('id', verified.clientId)
    .maybeSingle();
  if (readError) {
    return new NextResponse('That unsubscribe link is not recognised.', {
      status: 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  if (client) {
    if ((client as Record<string, unknown>).marketing_consent !== false) {
      const { error: updateError } = await svc
        .from('mortgage_clients')
        .update({
          marketing_consent: false,
          marketing_consent_at: new Date().toISOString(),
        })
        .eq('id', verified.clientId);
      if (updateError) {
        console.error('Finance unsubscribe update failed:', updateError.message);
        return new NextResponse('Could not unsubscribe — please try again later.', {
          status: 500,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }
    }
    // Phase 3 unified record (global email suppression + log).
    await recordOptOut(svc, {
      email: (client as Record<string, unknown>).email as string | undefined,
      channel: 'finance', reason: 'Finance unsubscribe', source: 'finance_unsubscribe',
    }).catch(() => {});
    return page('You are unsubscribed', [
      'You will no longer receive marketing emails from Findle Finance.',
      'Nidhi can still contact you about your own mortgage file — this only stops the marketing emails.',
      'Changed your mind? Just tell Nidhi and she can add you back.',
    ]);
  }
  // Not a client — try the realtor nurture audience (the drip token
  // binds the audience row id, not a client id).
  const { data: audience, error: audienceError } = await svc
    .from('mortgage_drip_audience')
    .select('id, email, marketing_consent')
    .eq('id', verified.clientId)
    .maybeSingle();
  if (audienceError || !audience) {
    return new NextResponse('That unsubscribe link is not recognised.', {
      status: 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
  if ((audience as Record<string, unknown>).marketing_consent !== false) {
    const { error: updateError } = await svc
      .from('mortgage_drip_audience')
      .update({
        marketing_consent: false,
        consent_at: new Date().toISOString(),
      })
      .eq('id', verified.clientId);
    if (updateError) {
      console.error('Finance unsubscribe (audience) update failed:', updateError.message);
      return new NextResponse('Could not unsubscribe — please try again later.', {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  }
  await recordOptOut(svc, {
    email: (audience as Record<string, unknown>).email as string | undefined,
    channel: 'finance', reason: 'Finance unsubscribe', source: 'finance_unsubscribe',
  }).catch(() => {});
  return page('You are unsubscribed', [
    'You will no longer receive realtor nurture emails from Findle Finance.',
    'Changed your mind? Just tell Nidhi and she can add you back.',
  ]);
}
