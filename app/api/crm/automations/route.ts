// CRM Phase 3 automation actions. Authenticated team members only.
// DRY-RUN LOCKED server-side: any client request to send live is ignored;
// the engine only queues/logs would-sends. No public webhook — nothing
// here fires on production leads automatically.
import { NextResponse } from 'next/server';
import { authedClient, serviceRoleClient } from '../../../../lib/supabase';
import { PHASE3_MARKER } from '../../../../lib/crm-phase3';
import {
  composeDraft, runNewLeadAutomation, runNurtureSchedule, runReassignmentCheck, smsStatus,
} from '../../../../lib/crm-phase3-engine';

async function requireTeamMember(req: Request) {
  if (!req.headers.get('authorization')) return null;
  const { data } = await authedClient(req).auth.getUser();
  if (!data?.user) return null;
  const svc = serviceRoleClient();
  if (!svc) return null;
  const { data: member } = await svc.from('crm_team_members')
    .select('user_id, role, vertical').eq('user_id', data.user.id).maybeSingle();
  return member ? { user: data.user, member } : null;
}

export async function GET(req: Request) {
  const auth = await requireTeamMember(req);
  if (!auth) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  return NextResponse.json({
    marker: PHASE3_MARKER, dry_run_locked: true, live_sends: false,
    sms: smsStatus(),
  });
}

export async function POST(req: Request) {
  const auth = await requireTeamMember(req);
  if (!auth) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const action = String(body.action || '');
  const contactId = String(body.contact_id || '');
  if (!contactId) return NextResponse.json({ error: 'contact_id required.' }, { status: 400 });
  // body.live / body.dry_run are deliberately ignored — always dry-run.
  if (action === 'new_lead') {
    const r = await runNewLeadAutomation(contactId);
    return NextResponse.json(r, { status: 'error' in r ? r.status : 200 });
  }
  if (action === 'reassign_check') {
    const age = typeof body.age_seconds === 'number' ? body.age_seconds : undefined;
    const r = await runReassignmentCheck(contactId, age);
    return NextResponse.json(r, { status: 'error' in r ? r.status : 200 });
  }
  if (action === 'nurture') {
    const r = await runNurtureSchedule(contactId);
    return NextResponse.json(r, { status: 'error' in r ? r.status : 200 });
  }
  if (action === 'compose') {
    const channel = body.channel === 'sms' ? 'sms' : 'email';
    const text = String(body.body || '').trim();
    if (!text) return NextResponse.json({ error: 'Message body required.' }, { status: 400 });
    const r = await composeDraft(contactId, channel, text);
    return NextResponse.json(r, { status: 'error' in r ? r.status : 200 });
  }
  return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
}
