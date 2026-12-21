// CRM Phase 6 growth/reports actions. Team members only, scoped in the
// engine (owner all, agent own, broker finance-only). GATED / DRY-RUN:
// no Meta/Google connection, no live sync, no send. Spend + lead imports
// and daily-brief settings are owner-only. Client live/send flags ignored.
import { NextResponse } from 'next/server';
import { authedClient, serviceRoleClient } from '../../../../lib/supabase';
import { PHASE6_MARKER } from '../../../../lib/crm-phase6';
import {
  growthSummary, importLeads, importSpend, reportsSummary,
  runReengagementScan, runReferralScan, saveDailyBriefSettings,
  setReferralSource, type Actor,
} from '../../../../lib/crm-phase6-engine';

async function requireTeamMember(req: Request): Promise<Actor | null> {
  if (!req.headers.get('authorization')) return null;
  const { data } = await authedClient(req).auth.getUser();
  const user = data?.user;
  if (!user) return null;
  const svc = serviceRoleClient();
  if (!svc) return null;
  const { data: member } = await svc.from('crm_team_members')
    .select('user_id, role, vertical').eq('user_id', user.id).maybeSingle();
  return member ? { userId: user.id, role: member.role, vertical: member.vertical } : null;
}

const reply = (r: unknown) =>
  NextResponse.json(r, {
    status: r && typeof r === 'object' && 'error' in r
      ? ((r as unknown as { status: number }).status || 500) : 200,
  });

export async function GET(req: Request) {
  const actor = await requireTeamMember(req);
  if (!actor) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  return NextResponse.json({
    marker: PHASE6_MARKER, role: actor.role, vertical: actor.vertical,
    meta_sync: 'gated_off_no_account_connected',
    google_sync: 'gated_off_no_account_connected',
    live_lead_sync: false, ad_spend_from_crm: false, offline_conversions: false,
    reengagement: 'dry_run_tasks_and_drafts_only',
    referral: 'dry_run_drafts_only',
    financial_data: 'private_crm_only',
  });
}

export async function POST(req: Request) {
  const actor = await requireTeamMember(req);
  if (!actor) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const action = String(body.action || '');
  const s = (k: string) => String(body[k] || '');
  // body.live / body.send / body.sync are deliberately ignored.
  switch (action) {
    case 'growth_summary':
      return reply(await growthSummary(actor, { from: s('from') || undefined, to: s('to') || undefined, asOf: s('as_of') || undefined }));
    case 'reports_summary':
      return reply(await reportsSummary(actor, { from: s('from') || undefined, to: s('to') || undefined, asOf: s('as_of') || undefined }));
    case 'spend_import_csv':
      return reply(await importSpend(actor, { csv: s('csv'), entryKind: 'csv_import' }));
    case 'spend_manual':
      return reply(await importSpend(actor, {
        entryKind: 'manual',
        rows: [{
          date: s('date'), source: s('source'), campaign: s('campaign'),
          amount: s('amount'), external_ref: s('external_ref'), note: s('note'),
        }],
      }));
    case 'lead_import_csv':
      return reply(await importLeads(actor, { csv: s('csv') }));
    case 'reengagement_scan':
      return reply(await runReengagementScan(actor, { asOf: s('as_of') || undefined }));
    case 'referral_scan':
      return reply(await runReferralScan(actor, { asOf: s('as_of') || undefined }));
    case 'referral_source_set':
      return reply(await setReferralSource(actor, {
        contactId: s('contact_id'),
        referredByContactId: s('referred_by_contact_id') || undefined,
        referralSource: s('referral_source'),
      }));
    case 'daily_brief_settings':
      return reply(await saveDailyBriefSettings(actor, {
        time: s('time'),
        weekdays: Array.isArray(body.weekdays) ? body.weekdays.map(String) : undefined,
        enabled: body.enabled === true,
      }));
    default:
      return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  }
}
