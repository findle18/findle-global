// Monthly owner report cron (Dec 25, 2026). Dry-run by default:
// sending requires OWNER_REPORTS_ENABLED=true + CASL address +
// Resend, which Sam turns on separately. Deploying this sends
// nothing. GET = gate status. POST {test:true} = TEST copy to Sam
// only. POST {} = one run; consent + suppression re-checked at
// send time; under 8 neighbourhood comps = email with no number.
import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { svc, noStore, unsubscribeToken } from '../../../../lib/phase1-server';
import {
  ownerReportGateStatus, ownerReportEligible, composeOwnerReportEmail,
} from '../../../../lib/owner-console';
import { ownerEstimateFor, sendOwnerReportEmail, OWNER_TEST_RECIPIENT } from '../../../../lib/owner-console-server';
import type { HomeReportFacts } from '../../../../lib/home-report';

export const dynamic = 'force-dynamic';
const SITE = 'https://www.findle.global';

function authorized(req: Request): boolean {
  const header = req.headers.get('authorization') || '';
  for (const secret of [process.env.CRON_SECRET, process.env.MKT_CRON_SECRET]) {
    if (!secret) continue;
    const a = Buffer.from(header), b = Buffer.from(`Bearer ${secret}`);
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  return false;
}
const unsub = (id: string) =>
  `${SITE}/api/owner-reports/unsubscribe?id=${encodeURIComponent(id)}&token=${unsubscribeToken(id)}`;
const casl = () => process.env.MKT_CASL_MAILING_ADDRESS?.trim() || '[CASL mailing address not set]';

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401, headers: noStore });
  const gates = ownerReportGateStatus(process.env);
  return NextResponse.json({ sendingEnabled: gates.sendingEnabled, blockers: gates.blockers }, { headers: noStore });
}

export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401, headers: noStore });
  const body = await req.json().catch(() => ({}));
  if (body?.test === true) {
    const mail = composeOwnerReportEmail({
      address: 'Sample home (test)', city: 'Brampton', estimate: null,
      caslAddress: casl(), unsubscribeUrl: unsub('test'), consoleUrl: `${SITE}/my/home`,
    });
    const result = await sendOwnerReportEmail({
      to: OWNER_TEST_RECIPIENT, testOnly: true,
      idempotencyKey: `owner-report-test:${Date.now()}`,
      mail: { ...mail, subject: `[TEST] ${mail.subject}` },
    });
    return NextResponse.json({ ok: true, testTo: OWNER_TEST_RECIPIENT, result }, { headers: noStore });
  }

  const gates = ownerReportGateStatus(process.env);
  const db = svc();
  if (!db) return NextResponse.json({ error: 'Owner reports unavailable.' }, { status: 503, headers: noStore });
  const { data: rows, error } = await db.from('owner_reports')
    .select('*').eq('status', 'active').eq('marketing_consent', true).limit(5000);
  if (error) return NextResponse.json({ ok: true, mode: 'dry-run', pendingMigration: true, blockers: gates.blockers }, { headers: noStore });

  const { data: supp, error: suppErr } = await db.from('email_suppressions')
    .select('email').eq('channel', 'email').eq('scope', 'global').limit(10000);
  if (suppErr) return NextResponse.json({ ok: false, error: 'Suppression check failed — nothing sent.' }, { status: 503, headers: noStore });
  const suppressed = new Set((supp || []).map((r: any) => (r.email || '').toLowerCase()));
  const eligible = (rows || []).filter((r: any) => ownerReportEligible(r, suppressed));

  const summary = {
    mode: gates.sendingEnabled ? 'send' : 'dry-run', blockers: gates.blockers,
    activeConsented: rows?.length ?? 0, eligible: eligible.length,
    skippedSuppressed: (rows?.length ?? 0) - eligible.length,
    emailsSent: 0, emailsFailed: 0, noNumber: 0,
  };
  if (!gates.sendingEnabled) return NextResponse.json({ ok: true, summary }, { headers: noStore });

  const month = new Date().toISOString().slice(0, 7);
  for (const row of eligible) {
    const facts: HomeReportFacts = {
      address: row.address, unit: row.unit ?? undefined, city: row.city,
      type: row.home_type, beds: Number(row.beds), baths: Number(row.baths), postalCode: row.postal_code ?? undefined,
      sqft: row.sqft ? Number(row.sqft) : undefined,
    };
    const result = await ownerEstimateFor(db, facts);
    if (!result.estimate) summary.noNumber += 1;
    const mail = composeOwnerReportEmail({
      address: row.address, city: row.city, estimate: result.estimate,
      caslAddress: casl(), unsubscribeUrl: unsub(row.id), consoleUrl: `${SITE}/my/home`,
    });
    const r = await sendOwnerReportEmail({
      to: row.email, mail, idempotencyKey: `owner-report:${row.id}:${month}`,
    });
    if (r.sent) {
      summary.emailsSent += 1;
      await db.from('owner_reports').update({
        last_sent_at: new Date().toISOString(),
        last_estimate: result.estimate
          ? { ...result.estimate, month } : { estimate: null, compsFound: result.compsFound, month },
        updated_at: new Date().toISOString(),
      }).eq('id', row.id);
    } else summary.emailsFailed += 1;
  }
  return NextResponse.json({ ok: true, summary }, { headers: noStore });
}
