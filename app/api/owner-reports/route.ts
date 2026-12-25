// Owner Console opt-in + console API (Dec 25, 2026).
// POST: fresh explicit monthly-report opt-in ONLY. marketingConsent
// must be literal true; consent wording/version/timestamp recorded.
// Suppressed emails are refused. Nobody is emailed on opt-in —
// sending stays OFF until Sam enables OWNER_REPORTS_ENABLED.
// GET/PATCH: signed-in owner only (own rows by user_id or email).
import { NextResponse } from 'next/server';
import { svc, noStore } from '../../../lib/phase1-server';
import { authedClient } from '../../../lib/supabase';
import { parseHomeReportFacts } from '../../../lib/home-report';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';
import {
  OWNER_REPORT_CONSENT_TEXT, OWNER_REPORT_CONSENT_VERSION,
  parseSellTimeline, sellerIntentScore,
} from '../../../lib/owner-console';
import { tagSellerIntent } from '../../../lib/owner-console-server';

export const dynamic = 'force-dynamic';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function ownUser(req: Request) {
  if (!req.headers.get('authorization')) return null;
  const { data } = await authedClient(req).auth.getUser();
  return data?.user ?? null;
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/owner-reports:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const b = await req.json().catch(() => null);
  const facts = parseHomeReportFacts(b);
  const email = String(b?.email ?? '').trim().toLowerCase();
  if (!facts || !EMAIL.test(email)) {
    return NextResponse.json(
      { error: 'Address, city, home facts and a valid email are required.' },
      { status: 400, headers: noStore });
  }
  if (b?.marketingConsent !== true) {
    return NextResponse.json(
      { error: 'Please tick the monthly report box — it is a marketing email and needs your explicit consent.' },
      { status: 400, headers: noStore });
  }
  const db = svc();
  if (!db) return NextResponse.json({ error: 'Unavailable right now. Call Sales at 905-805-4955.' }, { status: 503, headers: noStore });

  // Suppression re-checked at opt-in: an opted-out email cannot be
  // re-enrolled by a form submit.
  const { data: supp, error: suppErr } = await db.from('email_suppressions')
    .select('email').eq('channel', 'email').eq('scope', 'global').eq('email', email).limit(1);
  if (suppErr) return NextResponse.json({ error: 'Could not verify consent status. Nothing was saved.' }, { status: 503, headers: noStore });
  if (supp?.length) {
    return NextResponse.json(
      { error: 'This email previously unsubscribed, so it cannot be re-enrolled here. Call Sales at 905-805-4955.' },
      { status: 409, headers: noStore });
  }

  const user = await ownUser(req).catch(() => null);
  const timeline = parseSellTimeline(b?.timeline ?? facts.timeline);
  const signals = { timeline, monthlyOptIn: true };
  const now = new Date().toISOString();
  const row = {
    user_id: user?.id ?? null,
    email,
    name: String(b?.name ?? '').slice(0, 160) || null,
    phone: String(b?.phone ?? '').slice(0, 40) || null,
    address: facts.address, unit: facts.unit ?? null, city: facts.city, postal_code: facts.postalCode ?? null,
    home_type: facts.type, beds: facts.beds, baths: facts.baths,
    sqft: facts.sqft ?? null,
    sell_timeline: timeline,
    seller_intent_score: sellerIntentScore(signals),
    status: 'active',
    marketing_consent: true,
    marketing_consent_at: now,
    consent_wording: OWNER_REPORT_CONSENT_TEXT,
    consent_version: OWNER_REPORT_CONSENT_VERSION,
    consent_source: String(b?.source ?? 'home-evaluation').slice(0, 60),
    updated_at: now,
  };
  const { data, error } = await db.from('owner_reports')
    .upsert(row, { onConflict: 'lower(email),lower(address),lower(city)' })
    .select('id,status,sell_timeline,seller_intent_score').single()
    .then((r: any) => r, (e: any) => ({ data: null, error: e }));
  let saved = data;
  if (error) {
    // Expression-index upsert may not be inferable by PostgREST; fall
    // back to select-then-insert/update on the same identity.
    const { data: existing } = await db.from('owner_reports').select('id')
      .ilike('email', email).ilike('address', facts.address).ilike('city', facts.city).limit(1);
    const q = existing?.[0]
      ? db.from('owner_reports').update(row).eq('id', existing[0].id)
      : db.from('owner_reports').insert(row);
    const r2 = await q.select('id,status,sell_timeline,seller_intent_score').single();
    if (r2.error) return NextResponse.json({ error: 'Could not save. Call Sales at 905-805-4955.' }, { status: 500, headers: noStore });
    saved = r2.data;
  }

  // CRM seller-intent tagging (visible to Sales; tagging sends nothing).
  await tagSellerIntent(db, email, signals).catch(() => false);

  return NextResponse.json({
    ok: true, id: saved.id, status: saved.status,
    message: 'Monthly home report is on for this home. Sending starts once Sales turns it on — you can pause or unsubscribe anytime in your Owner Console.',
  }, { headers: noStore });
}

export async function GET(req: Request) {
  const user = await ownUser(req);
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401, headers: noStore });
  const db = svc();
  if (!db) return NextResponse.json({ error: 'Unavailable.' }, { status: 503, headers: noStore });
  const email = (user.email ?? '').toLowerCase();
  const { data, error } = await db.from('owner_reports')
    .select('id,email,address,unit,city,postal_code,home_type,beds,baths,sqft,sell_timeline,seller_intent_score,status,marketing_consent,last_estimate,last_sent_at,created_at')
    .or(`user_id.eq.${user.id},email.eq.${email}`)
    .order('created_at', { ascending: false }).limit(20);
  if (error) return NextResponse.json({ error: 'Could not load your reports.' }, { status: 500, headers: noStore });
  return NextResponse.json({ ok: true, reports: data ?? [] }, { headers: noStore });
}

export async function PATCH(req: Request) {
  const user = await ownUser(req);
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401, headers: noStore });
  const b = await req.json().catch(() => null);
  const id = String(b?.id ?? '');
  if (!id) return NextResponse.json({ error: 'Report id required.' }, { status: 400, headers: noStore });
  const db = svc();
  if (!db) return NextResponse.json({ error: 'Unavailable.' }, { status: 503, headers: noStore });
  const email = (user.email ?? '').toLowerCase();
  const { data: rows } = await db.from('owner_reports')
    .select('id,email,status,sell_timeline,report_opens,comps_viewed,book_call_tap,valuation_reruns')
    .eq('id', id).or(`user_id.eq.${user.id},email.eq.${email}`).limit(1);
  const row = rows?.[0];
  if (!row) return NextResponse.json({ error: 'Report not found.' }, { status: 404, headers: noStore });

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (b?.timeline !== undefined) patch.sell_timeline = parseSellTimeline(b.timeline);
  if (b?.status === 'paused' || b?.status === 'active') patch.status = b.status;
  if (b?.status === 'unsubscribed') {
    patch.status = 'unsubscribed';
    patch.marketing_consent = false;
  }
  const signals = {
    timeline: (patch.sell_timeline as string) ?? row.sell_timeline,
    monthlyOptIn: patch.status !== 'unsubscribed' && row.status !== 'unsubscribed',
    reportOpens: row.report_opens, compsViewed: row.comps_viewed,
    bookCallTap: row.book_call_tap, valuationReruns: row.valuation_reruns,
  };
  patch.seller_intent_score = sellerIntentScore(signals);
  const { error } = await db.from('owner_reports').update(patch).eq('id', id);
  if (error) return NextResponse.json({ error: 'Could not save.' }, { status: 500, headers: noStore });
  await tagSellerIntent(db, row.email, signals, patch.status === 'unsubscribed').catch(() => false);
  return NextResponse.json({ ok: true, status: patch.status ?? row.status, sell_timeline: signals.timeline }, { headers: noStore });
}
