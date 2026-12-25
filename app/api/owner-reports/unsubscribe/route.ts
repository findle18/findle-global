// One-click unsubscribe for monthly owner reports (RFC 8058).
// Token is HMAC-derived (lib/phase1-server); a valid token strips
// seller tags, suppresses the email globally, and stops the report.
import { NextResponse } from 'next/server';
import { svc, noStore, unsubscribeToken } from '../../../../lib/phase1-server';
import { tagSellerIntent } from '../../../../lib/owner-console-server';

export const dynamic = 'force-dynamic';

async function unsubscribe(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get('id') ?? '';
  const token = url.searchParams.get('token') ?? '';
  if (!id || token !== unsubscribeToken(id)) {
    return NextResponse.json({ error: 'Invalid unsubscribe link.' }, { status: 400, headers: noStore });
  }
  const db = svc();
  if (!db) return NextResponse.json({ error: 'Unavailable.' }, { status: 503, headers: noStore });
  const { data: rows } = await db.from('owner_reports').select('id,email').eq('id', id).limit(1);
  const row = rows?.[0];
  if (row) {
    await db.from('owner_reports')
      .update({ status: 'unsubscribed', marketing_consent: false, updated_at: new Date().toISOString() })
      .eq('id', id);
    await db.from('email_suppressions').insert({
      email: row.email.toLowerCase(), channel: 'email', scope: 'global',
      reason: 'owner-report-unsubscribe', source: 'owner-console',
    }).then(() => null, () => null);
    await tagSellerIntent(db, row.email, {}, true).catch(() => false);
  }
  return NextResponse.json(
    { ok: true, message: 'Unsubscribed. You will not receive monthly home reports.' },
    { headers: noStore });
}

export const GET = unsubscribe;
export const POST = unsubscribe;
