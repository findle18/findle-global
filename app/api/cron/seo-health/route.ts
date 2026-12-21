// SEO health monitoring cron (Principal SEO Batch 2, Dec 21, 2026).
// Auth: Bearer CRON_SECRET or MKT_CRON_SECRET (existing cron pattern,
// same as /api/cron/mls-alerts). GET runs the read-only checks in
// lib/seo-health.ts against the live site and returns the report as
// JSON. It sends nothing, writes nothing and pings nobody — a failed
// check is visible in the response (ok:false, HTTP 200 so Vercel Cron
// records the run; the checks array names every failure).
import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { noStore } from '../../../../lib/phase1-server';
import { runSeoHealth } from '../../../../lib/seo-health';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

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
  if (!authorized(req)) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401, headers: noStore });
  }
  const weekly = new URL(req.url).searchParams.get('weekly') === '1';
  const report = await runSeoHealth(undefined, { weekly: weekly || undefined });
  return NextResponse.json(report, { headers: noStore });
}
