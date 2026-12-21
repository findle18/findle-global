// /unsubscribe — Findle Security Phase 3 (Dec 20, 2026).
// The one public unsubscribe door: signed token, one click.
// GET = human click from an email footer; POST = RFC 8058
// List-Unsubscribe-Post one-click from the mail client. Both do the
// same thing immediately — no login, no form, no confirmation step.
// A valid token records a global opt-out (lib/unsubscribe
// recordOptOut: suppression + marketing consent false + log). An
// invalid/missing token changes nothing and says so plainly.
import { NextResponse } from 'next/server';
import { serviceRoleClient } from '../../lib/supabase';
import { verifyToken, recordOptOut } from '../../lib/unsubscribe';

export const dynamic = 'force-dynamic';

function page(heading: string, body: string, status = 200): NextResponse {
  return new NextResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Unsubscribe — Findle</title></head>
<body style="font-family:Calibri,Arial,sans-serif;background:#F7FAFC;color:#060d36;margin:0;padding:40px 16px">
<main style="max-width:480px;margin:auto;background:#fff;border:1px solid rgba(6,13,54,.1);border-radius:20px;padding:28px">
<p style="margin:0 0 16px;font-weight:800;letter-spacing:.04em">Findle</p>
<h1 style="font-size:24px;margin:0 0 8px">${heading}</h1>
${body}
<p style="color:#5B6B8C;line-height:1.6;font-size:14px">Questions, or unsubscribed by mistake? Write to <a href="mailto:connect@findle.global" style="color:#0e7490;font-weight:600">connect@findle.global</a> and we will help.</p>
<p><a href="https://www.findle.global/" style="color:#0e7490;font-weight:600">Back to Findle</a></p>
</main></body></html>`,
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    },
  );
}

async function handle(req: Request) {
  const token = new URL(req.url).searchParams.get('token') || '';
  const p = verifyToken(process.env, token);
  if (!token || p?.kind !== 'unsub' || !p.email) {
    return page(
      'This unsubscribe link is not valid.',
      '<p style="color:#5B6B8C;line-height:1.6">The link may have been copied incompletely or altered. Nothing has been changed. Please use the unsubscribe link in the most recent Findle email.</p>',
      400,
    );
  }
  const svc = serviceRoleClient();
  if (!svc) {
    return page(
      'Unsubscribe is not available right now.',
      '<p style="color:#5B6B8C;line-height:1.6">We could not record the unsubscribe. Nothing has been changed — please try the link again later.</p>',
      503,
    );
  }
  const result = await recordOptOut(svc, {
    email: String(p.email),
    channel: 'email',
    reason: 'Unsubscribed',
    source: req.method === 'POST' ? 'one-click' : 'unsubscribe-page',
  });
  if (!result.recorded) {
    return page(
      'We could not record the unsubscribe.',
      '<p style="color:#5B6B8C;line-height:1.6">Something went wrong on our side. Please try the link again later.</p>',
      503,
    );
  }
  return page(
    'You are unsubscribed.',
    '<p style="color:#5B6B8C;line-height:1.6">Marketing emails from Findle will stop. Service messages about a request you made — for example a booking, an introduction, or an alert you set up — may still reach you. To stop those too, just tell us.</p>',
  );
}

export const GET = handle;
export const POST = handle; // List-Unsubscribe-Post: One-Click
