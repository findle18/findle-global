// Marketing automation worker endpoint (Dec 11, 2026).
// POST {action:'tick'}    — advance enrolments + process queue.
// POST {action:'trigger', trigger, contactId, email, source, payload}
//                         — ingest a journey trigger.
// Auth: signed-in CRM team member, OR cron bearer MKT_CRON_SECRET.
// Live sending additionally requires env gates (default OFF) + approval
// + send-time consent/suppression re-checks inside the worker. A tick
// with gates off is a pure dry-run and sends nothing.
import { NextResponse } from 'next/server';
import { authedClient, serviceRoleClient } from '../../../../../lib/supabase';
import { resolveConfig, channelBlockers, AUTOMATION_MARKER } from '../../../../../lib/crm-marketing-automation';
import { runAutomationTick, ingestTrigger } from '../../../../../lib/crm-marketing-server';

async function authorized(req: Request): Promise<boolean> {
  const cron = process.env.MKT_CRON_SECRET;
  if (cron && req.headers.get('authorization') === `Bearer ${cron}`) return true;
  if (!req.headers.get('authorization')) return false;
  const { data } = await authedClient(req).auth.getUser();
  if (!data?.user) return false;
  const svc = serviceRoleClient();
  if (!svc) return false;
  const { data: member } = await svc.from('crm_team_members')
    .select('user_id').eq('user_id', data.user.id).maybeSingle();
  return !!member;
}

export async function GET(req: Request) {
  if (!(await authorized(req))) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const svc = serviceRoleClient();
  let settings = null;
  if (svc) {
    const { data } = await svc.from('crm_mkt_settings').select('payload')
      .eq('status', 'active').order('created_at', { ascending: false }).limit(1).maybeSingle();
    settings = data?.payload || null;
  }
  const cfg = resolveConfig(process.env, settings);
  return NextResponse.json({
    marker: AUTOMATION_MARKER,
    gates: {
      automation: cfg.automationEnabled, email: cfg.emailEnabled,
      whatsapp: cfg.whatsappEnabled, sms: cfg.smsEnabled, killSwitch: cfg.killSwitch,
    },
    blockers: {
      email: channelBlockers(cfg, 'email'),
      whatsapp: channelBlockers(cfg, 'whatsapp'),
      sms: channelBlockers(cfg, 'sms'),
    },
    sender: { name: cfg.senderName, email: cfg.senderEmail },
    caslAddressConfirmed: !!cfg.caslMailingAddress.trim(),
    ratePerMinute: cfg.ratePerMinute, dailyCap: cfg.dailyCap, doubleOptIn: cfg.doubleOptIn,
  });
}

export async function POST(req: Request) {
  if (!(await authorized(req))) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Automation unavailable.' }, { status: 503 });
  let body: Record<string, any>;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  if (body.action === 'tick') {
    const summary = await runAutomationTick(svc, process.env);
    return NextResponse.json({ ok: true, summary });
  }
  if (body.action === 'trigger') {
    const r = await ingestTrigger(svc, {
      trigger: String(body.trigger || ''), contactId: body.contactId || null,
      email: body.email || null, source: String(body.source || 'api'),
      payload: body.payload || {},
    });
    return NextResponse.json({ ok: true, ...r });
  }
  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
}
