// Preference centre API (Dec 11, 2026). Signed token identifies the
// address; no account needed. Turning marketing off suppresses +
// withdraws; turning it on records express consent in the ledger.
import { NextResponse } from 'next/server';
import { serviceRoleClient } from '../../../../../lib/supabase';
import { verifyToken, suppressEmail } from '../../../../../lib/crm-marketing-server';
import { validatePreferences } from '../../../../../lib/crm-marketing-automation';

export async function POST(req: Request) {
  let body: any;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const p = verifyToken(process.env, String(body.token || ''));
  if (p?.kind !== 'prefs' || !p.email) {
    return NextResponse.json({ error: 'This preferences link is invalid or expired.' }, { status: 401 });
  }
  const v = validatePreferences(body.prefs);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Unavailable.' }, { status: 503 });
  const email = String(p.email).toLowerCase();
  const now = new Date().toISOString();
  await svc.from('crm_mkt_consent_ledger').insert({
    name: email, status: v.prefs!.marketing ? 'active' : 'withdrawn',
    payload: {
      email, basis: v.prefs!.marketing ? 'express' : 'withdrawn', source: 'preference-centre',
      prefs: v.prefs, grantedAt: v.prefs!.marketing ? now : null,
      withdrawnAt: v.prefs!.marketing ? null : now,
    },
  });
  if (!v.prefs!.marketing) await suppressEmail(svc, email, 'Preferences: marketing off', 'preference-centre');
  return NextResponse.json({ ok: true, prefs: v.prefs });
}
