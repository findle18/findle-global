// Project alerts cron (Signup Phase 2, Dec 22, 2026).
// GET ?status=1 — gate status only. POST {test:true} — sends TEST
// copies ONLY to Sam (hardcoded) so copy can be approved; never to
// users. POST {} — one run: dry-run unless every gate is on
// (PROJECT_ALERTS_ENABLED only, separate from MKT_*). First run seeds
// snapshots and sends nothing. Suppression + consent re-checked at
// send time; unsubscribe link on every email.
import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { svc, noStore, unsubscribeToken } from '../../../../lib/phase1-server';
import {
  projectAlertGateStatus, detectProjectChanges, composeWelcomeEmail,
  composeProjectChangeEmail, composeWeeklyCityEmail, composeHstReminderEmail,
  type ProjectSnapshot,
} from '../../../../lib/project-alerts';
import { sendAlertEmail, TEST_RECIPIENT } from '../../../../lib/project-alerts-server';

export const dynamic = 'force-dynamic';
const SITE = 'https://www.findle.global';

function authorized(req: Request): boolean {
  const header = req.headers.get('authorization') || '';
  for (const secret of [process.env.CRON_SECRET, process.env.PROJECT_ALERTS_CRON_SECRET]) {
    if (!secret) continue;
    const a = Buffer.from(header), b = Buffer.from(`Bearer ${secret}`);
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  return false;
}
const unsub = (id: string) => `${SITE}/api/mls-alerts/unsubscribe?id=${encodeURIComponent(id)}&token=${unsubscribeToken(id)}`;
const casl = () => process.env.MKT_CASL_MAILING_ADDRESS?.trim() || '[CASL mailing address not set]';

export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401, headers: noStore });
  const gates = projectAlertGateStatus(process.env);
  return NextResponse.json({ sendingEnabled: gates.sendingEnabled, blockers: gates.blockers }, { headers: noStore });
}

export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401, headers: noStore });
  const body = await req.json().catch(() => ({}));
  if (body?.test === true) {
    const samples = [
      composeWelcomeEmail({ savedProjectTitle: 'Sample Project (test)', caslAddress: casl(), unsubscribeUrl: unsub('test') }),
      composeProjectChangeEmail({ changes: [{ slug: 'sample', title: 'Sample Project (test)', field: 'price', from: '$699,990', to: '$649,990' }], caslAddress: casl(), unsubscribeUrl: unsub('test') }),
      composeWeeklyCityEmail({ city: 'Brampton', projects: [{ title: 'Sample Project (test)', slug: 'sample', priceText: 'From $649,990' }], caslAddress: casl(), unsubscribeUrl: unsub('test') }),
      composeHstReminderEmail({ caslAddress: casl(), unsubscribeUrl: unsub('test') }),
    ];
    const results = [];
    for (const [i, mail] of samples.entries()) {
      results.push(await sendAlertEmail({
        to: TEST_RECIPIENT, testOnly: true, idempotencyKey: `project-alert-test:${Date.now()}:${i}`,
        mail: { ...mail, subject: `[TEST] ${mail.subject}` },
      }));
    }
    return NextResponse.json({ ok: true, testTo: TEST_RECIPIENT, results }, { headers: noStore });
  }

  const gates = projectAlertGateStatus(process.env);
  const db = svc();
  if (!db) return NextResponse.json({ error: 'Alerts unavailable.' }, { status: 503, headers: noStore });
  const { data: subs, error } = await db.from('project_alert_subscriptions')
    .select('*').eq('status', 'active').eq('alert_consent', true).limit(5000);
  if (error) return NextResponse.json({ ok: true, mode: 'dry-run', pendingMigration: true, blockers: gates.blockers }, { headers: noStore });
  const summary = { mode: gates.sendingEnabled ? 'send' : 'dry-run', blockers: gates.blockers,
    subscriptions: subs?.length ?? 0, changes: 0, emailsSent: 0, emailsFailed: 0, skippedSuppressed: 0 };
  if (!gates.sendingEnabled) return NextResponse.json({ ok: true, summary }, { headers: noStore });

  // Suppressions (global email scope) — fail closed if unreadable.
  const { data: supp, error: suppErr } = await db.from('email_suppressions')
    .select('email').eq('channel', 'email').eq('scope', 'global').limit(10000);
  if (suppErr) return NextResponse.json({ ok: false, error: 'Suppression check failed — nothing sent.' }, { status: 503, headers: noStore });
  const suppressed = new Set((supp || []).map((r: any) => (r.email || '').toLowerCase()));

  const projectSubs = (subs || []).filter((s: any) => s.kind === 'project' && s.project_slug);
  const slugs = [...new Set(projectSubs.map((s: any) => s.project_slug))];
  const { data: projects } = slugs.length
    ? await db.from('c21_portal_listings').select('slug,title,city,price_text,deposit_list,selling_status').in('slug', slugs)
    : { data: [] };
  const { data: snaps } = await db.from('project_alert_snapshots').select('*').limit(5000);
  const snapBySlug = new Map((snaps || []).map((s: any) => [s.slug, s]));
  const changesBySlug = new Map<string, ReturnType<typeof detectProjectChanges>>();
  for (const p of projects || []) {
    const cur: ProjectSnapshot = { slug: p.slug, title: p.title, city: p.city,
      priceText: p.price_text, depositText: Array.isArray(p.deposit_list) ? p.deposit_list.join('; ') : null,
      status: p.selling_status };
    const prevRow: any = snapBySlug.get(p.slug);
    const prev: ProjectSnapshot | null = prevRow ? { slug: prevRow.slug, title: prevRow.title, city: prevRow.city,
      priceText: prevRow.price_text, depositText: prevRow.deposit_text, status: prevRow.status } : null;
    const changes = detectProjectChanges(prev, cur);
    if (changes.length) changesBySlug.set(p.slug, changes);
    await db.from('project_alert_snapshots').upsert({
      slug: cur.slug, title: cur.title, city: cur.city, price_text: cur.priceText,
      deposit_text: cur.depositText, status: cur.status, checked_at: new Date().toISOString(),
    }, { onConflict: 'slug' });
  }
  summary.changes = [...changesBySlug.values()].flat().length;
  for (const sub of projectSubs) {
    const changes = changesBySlug.get(sub.project_slug);
    if (!changes?.length) continue;
    if (suppressed.has((sub.email || '').toLowerCase())) { summary.skippedSuppressed += 1; continue; }
    const r = await sendAlertEmail({ to: sub.email, idempotencyKey: `project-alert:${sub.id}:${changes.map((c) => c.field + c.to).join('|')}`,
      mail: composeProjectChangeEmail({ changes, caslAddress: casl(), unsubscribeUrl: unsub(sub.id) }) });
    if (r.sent) { summary.emailsSent += 1; await db.from('project_alert_subscriptions').update({ last_sent_at: new Date().toISOString() }).eq('id', sub.id); }
    else summary.emailsFailed += 1;
  }
  // Weekly city launch list (Mondays UTC) + HST reminder (from Mar 1, 2027).
  const now = new Date();
  for (const sub of subs || []) {
    if (suppressed.has((sub.email || '').toLowerCase())) continue;
    if (sub.kind === 'weekly_city' && sub.city && now.getUTCDay() === 1) {
      const since = new Date(now.getTime() - 7 * 86400e3).toISOString();
      const { data: fresh } = await db.from('c21_portal_listings')
        .select('slug,title,price_text,updated_at').ilike('city', sub.city)
        .gte('updated_at', since).order('updated_at', { ascending: false }).limit(10);
      const r = await sendAlertEmail({ to: sub.email,
        idempotencyKey: `weekly-city:${sub.id}:${now.toISOString().slice(0, 10)}`,
        mail: composeWeeklyCityEmail({ city: sub.city, caslAddress: casl(), unsubscribeUrl: unsub(sub.id),
          projects: (fresh || []).map((p: any) => ({ title: p.title, slug: p.slug, priceText: p.price_text })) }) });
      if (r.sent) summary.emailsSent += 1; else summary.emailsFailed += 1;
    }
    if (sub.kind === 'hst_reminder' && !sub.last_sent_at && now >= new Date('2027-03-01T00:00:00Z')) {
      const r = await sendAlertEmail({ to: sub.email, idempotencyKey: `hst-reminder:${sub.id}`,
        mail: composeHstReminderEmail({ caslAddress: casl(), unsubscribeUrl: unsub(sub.id) }) });
      if (r.sent) { summary.emailsSent += 1;
        await db.from('project_alert_subscriptions').update({ last_sent_at: now.toISOString() }).eq('id', sub.id); }
      else summary.emailsFailed += 1;
    }
  }
  return NextResponse.json({ ok: true, summary }, { headers: noStore });
}
