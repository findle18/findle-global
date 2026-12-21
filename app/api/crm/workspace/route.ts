// CRM workspace API (Dec 15, 2026): contact edit, duplicate detection +
// merge preview (execution gated), team management, in-app
// notifications, sync-status, shared scoring points. Team-only,
// role-checked server-side (owner any, agent own, broker finance).
// No email/WhatsApp/SMS send path exists in this route; merge/delete
// execution is refused by construction.
import { NextResponse } from 'next/server';
import { authedClient, serviceRoleClient } from '../../../../lib/supabase';
import { isFinanceLead, normEmail } from '../../../../lib/crm-unified';
import {
  canEditContact, duplicateGroups, freshnessLabel, freshnessState,
  isActiveTeamRole, mergePreview, sanitizeScorePoints, taskDueNotification,
  validateContactEdit, validateTeamChange, validateTeamInvite,
  SCORING_SETTINGS_NAME, SCORING_SETTINGS_STATUS, type DupRow,
} from '../../../../lib/crm-workspace';

export const dynamic = 'force-dynamic';

async function requireTeam(req: Request) {
  if (!req.headers.get('authorization')) return null;
  const { data } = await authedClient(req).auth.getUser();
  if (!data?.user) return null;
  const svc = serviceRoleClient();
  if (!svc) return null;
  const { data: member } = await svc.from('crm_team_members')
    .select('id,user_id,email,role,vertical').eq('user_id', data.user.id).maybeSingle();
  if (!member || !isActiveTeamRole(member.role)) return null;
  return { user: data.user, member, svc };
}

const newest = async (svc: any, table: string, col: string) => {
  const { data, error } = await svc.from(table).select(col)
    .order(col, { ascending: false, nullsFirst: false }).limit(1).maybeSingle();
  return error ? null : (data?.[col] || null);
};

export async function GET(req: Request) {
  const auth = await requireTeam(req);
  if (!auth) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const { member, svc, user } = auth;
  const view = new URL(req.url).searchParams.get('view') || 'full';
  const now = Date.now();
  const [notifQ, teamQ, scoringQ, leadAt, eventAt, waAt, mlsAt, mlsSoldAt] = await Promise.all([
    svc.from('crm_notifications').select('id,kind,status,detail,created_at')
      .eq('user_id', user.id).eq('channel', 'in_app')
      .order('created_at', { ascending: false }).limit(30),
    svc.from('crm_team_members').select('id,user_id,email,role,vertical'),
    svc.from('crm_mkt_settings').select('payload,updated_at')
      .eq('name', SCORING_SETTINGS_NAME).eq('status', SCORING_SETTINGS_STATUS)
      .order('updated_at', { ascending: false }).limit(1).maybeSingle(),
    newest(svc, 'leads', 'created_at'),
    newest(svc, 'crm_site_events', 'occurred_at'),
    newest(svc, 'whatsapp_messages', 'created_at'),
    newest(svc, 'mls_listings', 'synced_at'),
    newest(svc, 'mls_sold_listings', 'synced_at'),
  ]);
  const notifications = (notifQ.data || []).map((n: any) => ({
    id: n.id, kind: n.kind, unread: n.status === 'unread',
    title: n.detail?.title || n.kind, href: n.detail?.href || '/crm',
    at: n.created_at,
  }));

  // Duplicate detection, scoped like the rest of the CRM.
  let dupGroups: ReturnType<typeof duplicateGroups> = [];
  if (view === 'full') {
    const [contactsQ, leadsQ] = await Promise.all([
      svc.from('crm_contacts').select('id,lead_id,owner_id,vertical,name,emails,phones,stage,is_test,created_at')
        .order('created_at', { ascending: false }).limit(1000),
      svc.from('leads').select('id,full_name,email,phone,stage,assigned_agent,agent_id,source,intent,requested_action,is_test,created_at')
        .order('created_at', { ascending: false }).limit(1000),
    ]);
    let contacts = (contactsQ.data || []).filter((c: any) => !c.is_test);
    let leads = (leadsQ.data || []).filter((l: any) => !l.is_test);
    if (member.role === 'broker') {
      contacts = contacts.filter((c: any) => c.vertical === 'finance' || c.vertical === 'both');
      leads = leads.filter(isFinanceLead);
    }
    if (member.role === 'agent') {
      contacts = contacts.filter((c: any) => c.owner_id === member.user_id);
      leads = leads.filter((l: any) => l.agent_id === member.user_id
        || normEmail(l.assigned_agent) === normEmail(member.email));
    }
    const rows: DupRow[] = [
      ...contacts.map((c: any) => ({
        id: c.id, kind: 'contact' as const, name: c.name,
        email: (c.emails || [])[0] || null, phone: (c.phones || [])[0] || null,
        stage: c.stage, owner: c.owner_id, createdAt: c.created_at, leadId: c.lead_id,
      })),
      ...leads.map((l: any) => ({
        id: l.id, kind: 'lead' as const, name: l.full_name, email: l.email,
        phone: l.phone, stage: l.stage, owner: l.assigned_agent, createdAt: l.created_at,
      })),
    ];
    dupGroups = duplicateGroups(rows).slice(0, 50);
  }

  const syncItem = (label: string, at: string | null, staleHours = 26) => ({
    label, at, ago: freshnessLabel(at, now), state: freshnessState(at, now, staleHours),
  });
  return NextResponse.json({
    role: member.role,
    notifications,
    unread: notifications.filter((n: any) => n.unread).length,
    team: teamQ.data || [],
    scoring: scoringQ.data?.payload?.points
      ? { points: sanitizeScorePoints(scoringQ.data.payload.points), updatedAt: scoringQ.data.updated_at, shared: true }
      : { points: null, updatedAt: null, shared: false },
    duplicates: dupGroups,
    sync: {
      checkedAt: new Date(now).toISOString(),
      items: [
        syncItem('Newest lead', leadAt, 72),
        syncItem('Newest site event', eventAt),
        syncItem('Newest WhatsApp message', waAt, 72),
        syncItem('MLS listings sync', mlsAt),
        syncItem('MLS sold (VOW) sync', mlsSoldAt),
      ],
      note: 'Read-only snapshot. Bot/tracker run outside the site (connector + 30-min tracker) — WhatsApp message freshness above is their visible heartbeat; a paused bot is Sam\'s call, not a sync failure.',
    },
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const { member, svc, user } = auth;
  const b = await req.json().catch(() => null);
  if (!b?.action) return NextResponse.json({ error: 'action required' }, { status: 400 });

  if (b.action === 'edit_contact') {
    if (!b.contactId) return NextResponse.json({ error: 'contactId required' }, { status: 400 });
    const v = validateContactEdit(b.fields || {});
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    const { data: contact } = await svc.from('crm_contacts')
      .select('id,lead_id,owner_id,vertical').eq('id', b.contactId).maybeSingle();
    if (!contact) return NextResponse.json({ error: 'Contact not found.' }, { status: 404 });
    let lead: any = null;
    if (contact.lead_id) {
      const { data } = await svc.from('leads').select('id,agent_id,assigned_agent')
        .eq('id', contact.lead_id).maybeSingle();
      lead = data;
    }
    const gate = canEditContact(member, contact, lead);
    if (!gate.ok) return NextResponse.json({ error: gate.error }, { status: 403 });
    const { error } = await svc.from('crm_contacts')
      .update({ ...v.edit.contact, updated_at: new Date().toISOString() }).eq('id', contact.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (contact.lead_id && Object.keys(v.edit.lead).length) {
      const { error: leadErr } = await svc.from('leads').update(v.edit.lead).eq('id', contact.lead_id);
      if (leadErr) return NextResponse.json({ error: `Contact saved; lead mirror failed: ${leadErr.message}` }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (b.action === 'merge_preview' || b.action === 'merge_execute') {
    if (member.role !== 'owner')
      return NextResponse.json({ error: 'Duplicate merge is owner-only.' }, { status: 403 });
    if (b.action === 'merge_execute')
      return NextResponse.json({
        error: 'Merge execution is gated — preview only. Nothing was merged or deleted. Sam confirms merges case by case.',
        gated: true,
      }, { status: 403 });
    const rows: DupRow[] = Array.isArray(b.rows) ? b.rows.slice(0, 20) : [];
    if (rows.length < 2 || !b.confirm)
      return NextResponse.json({ error: 'Pick the record to keep and confirm to preview the merge.' }, { status: 400 });
    return NextResponse.json({ ok: true, preview: mergePreview(rows, String(b.keepId || '')) });
  }

  if (b.action === 'team_invite') {
    if (member.role !== 'owner')
      return NextResponse.json({ error: 'Team management is owner-only.' }, { status: 403 });
    const v = validateTeamInvite(b);
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    const { data: existing } = await svc.from('crm_team_members')
      .select('id,email,role').ilike('email', v.email).maybeSingle();
    if (existing)
      return NextResponse.json({ error: `${v.email} is already on the team (${existing.role}).` }, { status: 409 });
    // A team row needs a real auth user. If the person already has a
    // Findle account, activate now; otherwise record an honest pending
    // invite (no email is sent from here) until they sign up.
    let authUser: any = null;
    try {
      const { data } = await svc.auth.admin.listUsers({ page: 1, perPage: 200 });
      authUser = (data?.users || []).find((u: any) => normEmail(u.email) === v.email) || null;
    } catch { authUser = null; }
    if (authUser) {
      const { error } = await svc.from('crm_team_members')
        .insert({ user_id: authUser.id, email: v.email, role: v.role, vertical: v.vertical });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true, status: 'active', note: `${v.email} added as ${v.role} (${v.vertical}). They can sign in to the CRM now.` });
    }
    const { error } = await svc.from('crm_mkt_settings').insert({
      name: 'crm_team_invite', status: 'invite_pending', vertical: v.vertical,
      payload: { email: v.email, role: v.role, vertical: v.vertical, invitedBy: member.email, at: new Date().toISOString() },
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({
      ok: true, status: 'invite_pending',
      note: `Invite recorded for ${v.email} — pending. No email was sent. They must create a Findle account with this email first; then add them again here to activate.`,
    });
  }

  if (b.action === 'team_update') {
    if (!b.memberId) return NextResponse.json({ error: 'memberId required' }, { status: 400 });
    const { data: team } = await svc.from('crm_team_members').select('id,user_id,email,role,vertical');
    const target = (team || []).find((m: any) => m.id === b.memberId);
    if (!target) return NextResponse.json({ error: 'Team member not found.' }, { status: 404 });
    const ownerCount = (team || []).filter((m: any) => m.role === 'owner').length;
    const v = validateTeamChange(member, target, b, ownerCount);
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 403 });
    const { error } = await svc.from('crm_team_members').update(v.patch).eq('id', target.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({
      ok: true, patch: v.patch,
      note: v.patch.role === 'deactivated'
        ? `${target.email} deactivated — CRM access removed. Reversible: change the role back here. No data deleted.`
        : `${target.email} updated to ${v.patch.role || target.role} (${v.patch.vertical || target.vertical}).`,
    });
  }

  if (b.action === 'notification_read') {
    const q = svc.from('crm_notifications').update({ status: 'read' })
      .eq('user_id', user.id).eq('channel', 'in_app');
    const { error } = b.id ? await q.eq('id', b.id) : await q.eq('status', 'unread');
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (b.action === 'sync_notifications') {
    // Task-due in-app notifications for the caller only. Deduped; no sends.
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
    const { data: tasks } = await svc.from('crm_tasks')
      .select('id,title,contact_id,due_date,done').eq('assignee_id', user.id)
      .eq('done', false).not('due_date', 'is', null).lte('due_date', today).limit(100);
    let created = 0;
    for (const t of tasks || []) {
      const row = taskDueNotification({
        userId: user.id, taskId: t.id, title: t.title, dueDate: t.due_date,
        contactId: t.contact_id, overdue: t.due_date < today,
      });
      const { data: existing } = await svc.from('crm_notifications')
        .select('id').eq('dedupe_key', row.dedupe_key).limit(1);
      if (existing?.length) continue;
      const { error } = await svc.from('crm_notifications').insert(row);
      if (!error) created++;
    }
    return NextResponse.json({ ok: true, created });
  }

  if (b.action === 'scoring_save') {
    if (member.role !== 'owner')
      return NextResponse.json({ error: 'Scoring points are owner-only.' }, { status: 403 });
    const points = sanitizeScorePoints(b.points);
    const payload = { points, updatedBy: member.email, at: new Date().toISOString() };
    const { data: existing } = await svc.from('crm_mkt_settings').select('id')
      .eq('name', SCORING_SETTINGS_NAME).eq('status', SCORING_SETTINGS_STATUS)
      .order('updated_at', { ascending: false }).limit(1).maybeSingle();
    const { error } = existing
      ? await svc.from('crm_mkt_settings')
          .update({ payload, updated_at: new Date().toISOString() }).eq('id', existing.id)
      : await svc.from('crm_mkt_settings').insert({
          name: SCORING_SETTINGS_NAME, status: SCORING_SETTINGS_STATUS,
          vertical: 'realty', payload,
        });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, points, note: 'Scoring points saved server-side — every device and team member now scores the same.' });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
