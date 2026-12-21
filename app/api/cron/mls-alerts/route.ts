// MLS saved-search alerts cron endpoint (Phase 0, Dec 16, 2026).
//
// Auth: Bearer CRON_SECRET or MKT_CRON_SECRET (existing cron pattern).
// GET  — one alerts run (Vercel Cron GET, vercel.json every 30 min);
//        GET ?status=1 returns gate status only (no data, no run).
// POST — one alerts run. Sending happens ONLY when every env gate is on
//        (ALERTS_SENDING_ENABLED + MKT_AUTOMATION_ENABLED +
//        MKT_EMAIL_ENABLED + MKT_CASL_MAILING_ADDRESS + RESEND_API_KEY);
//        otherwise the run is a dry-run that writes and sends nothing.
//        POST {dryRun:true} forces dry-run even when gates are on.
//
// Sam switched alerts ON Dec 16, 2026 (Vercel Cron schedule live).
// Instant alerts are bounded by that cadence and the ~6h MLS sync.
import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { svc, noStore } from '../../../../lib/phase1-server';
import { alertGateStatus } from '../../../../lib/mls-alerts';
import { runMlsAlerts, supabaseAlertStore } from '../../../../lib/mls-alerts-server';

export const dynamic = 'force-dynamic';

function authorized(req: Request): boolean {
  const header = req.headers.get('authorization') || '';
  for (const secret of [process.env.CRON_SECRET, process.env.MKT_CRON_SECRET]) {
    if (!secret) continue;
    const expected = `Bearer ${secret}`;
    const a = Buffer.from(header);
    const b = Buffer.from(expected);
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  return false;
}

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401, headers: noStore });
  if (new URL(req.url).searchParams.get('status') === '1') {
    const gates = alertGateStatus(process.env);
    return NextResponse.json(
      { sendingEnabled: gates.sendingEnabled, blockers: gates.blockers },
      { headers: noStore },
    );
  }
  const sb = svc();
  if (!sb) return NextResponse.json({ error: 'Alerts are temporarily unavailable.' }, { status: 503, headers: noStore });
  const summary = await runMlsAlerts(supabaseAlertStore(sb), process.env, { forceDryRun: false });
  return NextResponse.json({ ok: true, summary }, { headers: noStore });
}

export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401, headers: noStore });
  const sb = svc();
  if (!sb) return NextResponse.json({ error: 'Alerts are temporarily unavailable.' }, { status: 503, headers: noStore });
  let forceDryRun = false;
  try {
    const body = await req.json().catch(() => ({}));
    forceDryRun = body?.dryRun === true;
  } catch { /* empty body = normal run */ }
  const summary = await runMlsAlerts(supabaseAlertStore(sb), process.env, { forceDryRun });
  return NextResponse.json({ ok: true, summary }, { headers: noStore });
}
