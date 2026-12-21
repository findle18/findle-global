// One-click unsubscribe for MLS saved-search alerts (Phase 0).
// GET (human click) + POST (RFC 8058 List-Unsubscribe-Post).
// Token is the per-alert HMAC (lib/phase1-server unsubscribeToken);
// only its hash is stored. Sets status='unsubscribed' — the consent
// record is preserved, sending stops immediately, and the response
// reveals nothing about whether the alert existed.
import { NextResponse } from 'next/server';
import { svc, sha256 } from '../../../../lib/phase1-server';
import { recordOptOut } from '../../../../lib/unsubscribe';

export const dynamic = 'force-dynamic';

const page = () => new NextResponse(
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Unsubscribed — Findle</title></head>
<body style="font-family:Calibri,Arial,sans-serif;background:#F7FAFC;color:#060d36;margin:0;padding:40px 16px">
<main style="max-width:480px;margin:auto;background:#fff;border:1px solid rgba(6,13,54,.1);border-radius:20px;padding:28px">
<h1 style="font-size:24px;margin:0 0 8px">You are unsubscribed</h1>
<p style="color:#5B6B8C;line-height:1.6">This saved-search alert will no longer email you. You can create a new alert any time.</p>
<p><a href="https://www.findle.global/" style="color:#0e7490;font-weight:600">Back to Findle</a></p>
</main></body></html>`,
  { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } },
);

async function handle(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get('id') || '';
  const token = url.searchParams.get('token') || '';
  if (/^[0-9a-f-]{36}$/i.test(id) && token) {
    const sb = svc();
    if (sb) {
      const { data } = await sb.from('mls_saved_search_alerts')
        .select('id,email,unsubscribe_token_hash').eq('id', id).maybeSingle();
      if (data && data.unsubscribe_token_hash === sha256(token)) {
        await sb.from('mls_saved_search_alerts')
          .update({ status: 'unsubscribed', updated_at: new Date().toISOString() })
          .eq('id', id);
        // Phase 3 unified record, scoped to this alert only.
        await recordOptOut(sb, {
          email: data.email, channel: 'mls_alerts', scope: `alert:${id}`,
          reason: 'Saved-search alert unsubscribe', source: 'mls_alerts_unsubscribe',
        }).catch(() => {});
      }
    }
  }
  return page();
}

export const GET = handle;
export const POST = handle; // List-Unsubscribe-Post: One-Click
