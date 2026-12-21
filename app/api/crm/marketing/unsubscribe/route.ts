// One-click unsubscribe (RFC 8058 POST + human GET). Signed token only.
// Suppresses + withdraws consent + audits immediately; reveals nothing
// about whether the address was on any list.
import { NextResponse } from 'next/server';
import { serviceRoleClient } from '../../../../../lib/supabase';
import { verifyToken, suppressEmail } from '../../../../../lib/crm-marketing-server';

async function handle(req: Request) {
  const token = new URL(req.url).searchParams.get('token') || '';
  const p = verifyToken(process.env, token);
  const svc = serviceRoleClient();
  if (p?.kind === 'unsub' && p.email && svc) {
    await suppressEmail(svc, String(p.email), 'Unsubscribed', 'one-click');
  }
  return new NextResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Unsubscribed — Findle</title></head>
<body style="font-family:Calibri,Arial,sans-serif;background:#F7FAFC;color:#060d36;margin:0;padding:40px 16px">
<main style="max-width:480px;margin:auto;background:#fff;border:1px solid rgba(6,13,54,.1);border-radius:20px;padding:28px">
<h1 style="font-size:24px;margin:0 0 8px">You are unsubscribed</h1>
<p style="color:#5B6B8C;line-height:1.6">Marketing emails from Findle will stop. Service messages about requests you made may still reach you.</p>
<p><a href="https://www.findle.global/" style="color:#0e7490;font-weight:600">Back to Findle</a></p>
</main></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  );
}
export const GET = handle;
export const POST = handle; // List-Unsubscribe-Post: One-Click
