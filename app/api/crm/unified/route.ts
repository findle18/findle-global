// Unified CRM integration API (Dec 14, 2026). Team-only, role-scoped
// server-side: owner (Sam) all, broker (Nidhi) finance only, agent own.
// Routing is dry-run only; automation drafts are disabled by construction;
// no email/WhatsApp/SMS send path exists in this route.
import { NextResponse } from 'next/server';
import { authedClient, serviceRoleClient } from '../../../../lib/supabase';
import { automationEligible, canMutateLeads, dedupeKey, isFinanceLead, normEmail, sourceLabel, spamLike, stageOf, suggestAssignee, PIPELINE_STAGES } from '../../../../lib/crm-unified';
import { evaluateAutomationDryRun, AUTOMATION_TRIGGERS } from '../../../../lib/crm-automation-dryrun';
import { assignmentNotification, isActiveTeamRole } from '../../../../lib/crm-workspace';
import { autoTaskFor, pipelineSla, reports, todayQueue, validateStageMove, LOST_REASONS } from '../../../../lib/crm-professional';

export const dynamic = 'force-dynamic';

async function requireTeam(req: Request) {
  if (!req.headers.get('authorization')) return null;
  const { data } = await authedClient(req).auth.getUser();
  if (!data?.user) return null;
  const svc = serviceRoleClient();
  if (!svc) return null;
  const { data: member } = await svc.from('crm_team_members')
    .select('id,user_id,email,role,vertical').eq('user_id', data.user.id).maybeSingle();
  return member && isActiveTeamRole(member.role) ? { user: data.user, member, svc } : null;
}


export async function GET(req: Request) {
  const auth = await requireTeam(req);
  if (!auth) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const { member, svc } = auth;
  const [leadsQ, contactsQ, tasksQ, teamQ, savedQ, prefsQ, alertsQ, draftsQ, runsQ] = await Promise.all([
    svc.from('leads').select('id,full_name,email,phone,source,stage,intent,target_property,requested_action,next_action,assigned_agent,agent_id,contact_consent,marketing_consent,is_test,created_at,notes,budget,areas').order('created_at', { ascending: false }).limit(1000),
    svc.from('crm_contacts').select('id,lead_id,owner_id,vertical,name,emails,phones,source,stage,tags,is_test,areas,created_at').order('created_at', { ascending: false }).limit(1000),
    svc.from('crm_tasks').select('id,title,lead_id,contact_id,assignee_id,due_date,due_at,priority,done,created_at').order('due_date', { ascending: true, nullsFirst: false }).limit(300),
    svc.from('crm_team_members').select('id,user_id,email,role,vertical'),
    svc.from('customer_saved_listings').select('id,user_id,listing_key,listing_kind,created_at').order('created_at', { ascending: false }).limit(500),
    svc.from('customer_portal_preferences').select('user_id,share_with_agent,assigned_agent_id,consent_at'),
    svc.from('mls_saved_search_alerts').select('id,email,filters,status,created_at').order('created_at', { ascending: false }).limit(300),
    svc.from('crm_automation_drafts').select('*').order('created_at', { ascending: false }).limit(50),
    svc.from('crm_routing_dry_runs').select('*').order('created_at', { ascending: false }).limit(50),
  ]);
  let leads = (leadsQ.data || []).filter((l: any) => !l.is_test);
  let contacts = (contactsQ.data || []).filter((c: any) => !c.is_test);
  if (member.role === 'broker') { leads = leads.filter(isFinanceLead); contacts = contacts.filter((c: any) => c.vertical === 'finance' || c.vertical === 'both'); }
  if (member.role === 'agent') {
    leads = leads.filter((l: any) => l.agent_id === member.user_id || normEmail(l.assigned_agent) === normEmail(member.email));
    contacts = contacts.filter((c: any) => c.owner_id === member.user_id);
  }
  const prefs = new Map((prefsQ.data || []).map((p: any) => [p.user_id, p]));
  const savedVisible = (savedQ.data || []).filter((s: any) => {
    const p: any = prefs.get(s.user_id);
    return member.role === 'owner' || (p?.share_with_agent && p?.assigned_agent_id);
  });
  const alertsByEmail = new Map<string, any[]>();
  for (const a of alertsQ.data || []) alertsByEmail.set(normEmail(a.email), [...(alertsByEmail.get(normEmail(a.email)) || []), a]);

  // Dedupe customers across leads + contacts by email/phone.
  const customers = new Map<string, any>();
  const ensure = (key: string, seed: any) => {
    if (!customers.has(key)) customers.set(key, { key, name: seed.name || 'Unnamed', email: seed.email || null, phone: seed.phone || null, vertical: seed.vertical || 'realty', stage: 'New', sources: [], timeline: [], saved: [], alerts: [], tasks: [], leadIds: [], contactId: null, consent: false, spam: false, doNotContact: false, lastAt: '' });
    return customers.get(key);
  };
  for (const l of leads) {
    const c = ensure(dedupeKey(l.email, l.phone, l.full_name), { name: l.full_name, email: l.email, phone: l.phone, vertical: isFinanceLead(l) ? 'finance' : 'realty' });
    c.leadIds.push(l.id); c.stage = stageOf(l.stage); c.owner = l.assigned_agent || c.owner || null; c.nextAction = l.next_action || c.nextAction || null; c.consent = c.consent || !!l.contact_consent || !!l.marketing_consent;
    c.spam = c.spam || spamLike(l.full_name, l.email);
    if (!c.sources.includes(sourceLabel(l.source))) c.sources.push(sourceLabel(l.source));
    c.timeline.push({ at: l.created_at, kind: sourceLabel(l.source), text: [l.requested_action, l.target_property, l.next_action].filter(Boolean).join(' · ') || l.intent || 'Lead received' });
    if (l.created_at > c.lastAt) c.lastAt = l.created_at;
    c.alerts = alertsByEmail.get(normEmail(l.email)) || c.alerts;
  }
  for (const ct of contacts) {
    const email = (ct.emails || [])[0] || null; const phone = (ct.phones || [])[0] || null;
    const c = ensure(dedupeKey(email, phone, ct.name), { name: ct.name, email, phone, vertical: ct.vertical });
    c.contactId = ct.id; if (ct.vertical) c.vertical = ct.vertical;
    c.doNotContact = c.doNotContact || (ct.tags || []).some((t: string) => /do[- ]not[- ]contact|unsubscribed|not interested/i.test(t));
    if (!c.sources.includes(sourceLabel(ct.source))) c.sources.push(sourceLabel(ct.source));
    c.timeline.push({ at: ct.created_at, kind: 'CRM contact', text: `Stage ${stageOf(ct.stage)}${(ct.areas || []).length ? ' · ' + ct.areas.join(', ') : ''}` });
    if (ct.created_at > c.lastAt) c.lastAt = ct.created_at;
  }
  const leadToKey = new Map<string, string>();
  for (const c of customers.values()) for (const id of c.leadIds) leadToKey.set(id, c.key);
  for (const t of tasksQ.data || []) {
    const key = t.lead_id ? leadToKey.get(t.lead_id) : null;
    const c = key ? customers.get(key) : [...customers.values()].find((x) => x.contactId === t.contact_id);
    if (c) { c.tasks.push(t); c.timeline.push({ at: t.created_at, kind: 'Task', text: `${t.title}${t.due_date ? ' · due ' + t.due_date : ''}${t.done ? ' · done' : ''}` }); }
  }
  // Saved homes attach by portal user -> lead user link is not stored on
  // leads read here; expose consent-visible saved count in summary and
  // attach when email match via alerts is impossible — honest aggregate.
  const list = [...customers.values()].map((c) => ({
    ...c, timeline: c.timeline.sort((a: any, b: any) => String(b.at).localeCompare(String(a.at))).slice(0, 30),
    automation: automationEligible({ contactConsent: c.consent, spam: c.spam, doNotContact: c.doNotContact }),
  })).sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)));

  const bySource: Record<string, number> = {}; const byStage: Record<string, number> = {};
  for (const l of leads) bySource[sourceLabel(l.source)] = (bySource[sourceLabel(l.source)] || 0) + 1;
  for (const c of list) byStage[c.stage] = (byStage[c.stage] || 0) + 1;
  const team = (teamQ.data || []).map((m: any) => ({ ...m, openLeads: leads.filter((l: any) => normEmail(l.assigned_agent) === normEmail(m.email) && stageOf(l.stage) !== 'Closed').length }));

  const proLeads = leads.map((l:any)=>({id:l.id,name:l.full_name,stage:l.stage,source:sourceLabel(l.source),owner:l.assigned_agent,nextAction:l.next_action,createdAt:l.created_at,spam:spamLike(l.full_name,l.email),hot:/hot/i.test(l.notes||'')}));
  const professional = { today: todayQueue(proLeads).slice(0,50), sla: pipelineSla(proLeads), reports: reports(proLeads), lostReasons: LOST_REASONS,
    gaps: { noNextAction: proLeads.filter((l:any)=>!l.nextAction&&!l.spam).length, unassigned: proLeads.filter((l:any)=>!l.owner&&!l.spam).length } };
  return NextResponse.json({
    professional,
    role: member.role, vertical: member.vertical, stages: PIPELINE_STAGES,
    summary: { customers: list.length, loadedLeads: leads.length, loadedContacts: contacts.length, truncated: leads.length >= 1000 || contacts.length >= 1000, orphanLeads: leads.filter((l:any)=>!(contactsQ.data||[]).some((c:any)=>c.lead_id===l.id)).length, leads: leads.length, contacts: contacts.length, savedVisible: savedVisible.length, alerts: (alertsQ.data || []).length, openTasks: (tasksQ.data || []).filter((t: any) => !t.done).length, spamSilent: list.filter((c) => c.spam).length },
    bySource, byStage, customers: list.slice(0, 200), team,
    drafts: draftsQ.data || [], dryRuns: runsQ.data || [],
    gates: { routing: 'dry-run only', automation: 'drafts disabled — no live sends without Sam go', spam: 'silent' },
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: Request) {
  const auth = await requireTeam(req);
  if (!auth) return NextResponse.json({ error: 'Team sign-in required.' }, { status: 401 });
  const { member, svc, user } = auth;
  const b = await req.json().catch(() => null);
  if (!b?.action) return NextResponse.json({ error: 'action required' }, { status: 400 });
  // A2: ownership check before any service-role mutation of leads.
  const guardLeads = async (ids: string[], action: string) => {
    if (!ids.length) return null;
    const { data } = await svc.from('leads').select('id,agent_id,assigned_agent,source,intent,requested_action').in('id', ids);
    if (!data || data.length !== ids.length) return NextResponse.json({ error: 'Lead not found.' }, { status: 404 });
    const v = canMutateLeads(member, data, action);
    return v.ok ? null : NextResponse.json({ error: v.error }, { status: 403 });
  };

  if (b.action === 'stage') {
    if (!PIPELINE_STAGES.includes(b.stage)) return NextResponse.json({ error: 'Unknown stage' }, { status: 400 });
    const vm = validateStageMove(b.stage, b.lostReason); if (!vm.ok) return NextResponse.json({ error: vm.error }, { status: 400 });
    const ids: string[] = Array.isArray(b.leadIds) ? b.leadIds.slice(0, 20) : [];
    const deniedStage = await guardLeads(ids, 'stage'); if (deniedStage) return deniedStage;
    if (ids.length) { const { error } = await svc.from('leads').update({ stage: b.stage }).in('id', ids); if (error) return NextResponse.json({ error: error.message }, { status: 500 }); }
    if (b.contactId) await svc.from('crm_contacts').update({ stage: b.stage }).eq('id', b.contactId);
    return NextResponse.json({ ok: true, stage: b.stage });
  }
  if (b.action === 'route_dry_run') {
    const { data: team } = await svc.from('crm_team_members').select('id,user_id,email,role,vertical');
    const s = suggestAssignee({ vertical: b.vertical || 'realty' }, (team || []).map((m: any) => ({ ...m, openLeads: 0 })));
    const { error } = await svc.from('crm_routing_dry_runs').insert({
      lead_id: (b.leadIds || [])[0] || null, contact_key: b.key || null, vertical: b.vertical || 'realty',
      suggested_member_id: s.member?.id || null, suggested_email: s.member?.email || null, reason: s.reason, created_by: user.id,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, dryRun: true, suggested: s.member?.email || null, reason: s.reason, note: 'Dry-run only — assignment unchanged.' });
  }
  if (b.action === 'task') {
    if (!b.title) return NextResponse.json({ error: 'title required' }, { status: 400 });
    const deniedTask = await guardLeads(Array.isArray(b.leadIds) ? b.leadIds.slice(0,20) : [], 'task'); if (deniedTask) return deniedTask;
    const { error } = await svc.from('crm_tasks').insert({
      title: String(b.title).slice(0, 200), lead_id: (b.leadIds || [])[0] || null, contact_id: b.contactId || null,
      assignee_id: user.id, due_date: b.dueDate || null, priority: ['Low','Normal','High'].includes(b.priority) ? b.priority : 'Normal', done: false,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  if (b.action === 'assign' || b.action === 'next_action') {
    const ids: string[] = Array.isArray(b.leadIds) ? b.leadIds.slice(0,20) : [];
    if (!ids.length) return NextResponse.json({ error:'leadIds required' },{status:400});
    const denied = await guardLeads(ids, b.action); if (denied) return denied;
    let patch:any;
    if (b.action==='assign') {
      const ownerEmail = String(b.owner||'').slice(0,120);
      const { data: target } = await svc.from('crm_team_members').select('user_id,email').ilike('email', ownerEmail).maybeSingle();
      patch = { assigned_agent: ownerEmail || null, agent_id: target?.user_id || null };
      if (b.contactId && target?.user_id) await svc.from('crm_contacts').update({ owner_id: target.user_id }).eq('id', b.contactId);
    } else {
      patch = { next_action: String(b.nextAction||'').slice(0,200) || null };
    }
    const { error } = await svc.from('leads').update(patch).in('id', ids);
    if (error) return NextResponse.json({ error:error.message },{status:500});
    if (b.action==='assign' && patch.agent_id && patch.agent_id !== user.id) {
      // In-app notification only — no email/WhatsApp send.
      const { data: named } = await svc.from('leads').select('full_name').in('id', ids).limit(1);
      await svc.from('crm_notifications').insert(assignmentNotification({
        userId: patch.agent_id, leadId: ids[0], contactId: b.contactId || null,
        leadName: named?.[0]?.full_name || null, assignedBy: member.email,
        at: new Date().toISOString(),
      })).then(() => {}, () => {});
    }
    return NextResponse.json({ ok:true, ...patch });
  }
  if (b.action === 'ensure_tasks') {
    // A5 flood guard: owner-only, preview first, explicit cap, old New
    // leads skipped unless Sam opts in. No sends.
    if (member.role !== 'owner') return NextResponse.json({ error: 'Auto-tasks are owner-only.' }, { status: 403 });
    const cap = Math.min(Math.max(Number(b.cap) || 25, 1), 100);
    const [{data:ls},{data:ts}] = await Promise.all([
      svc.from('leads').select('id,full_name,email,stage,assigned_agent,agent_id,is_test,created_at').eq('is_test',false).order('created_at',{ascending:false}).limit(2000),
      svc.from('crm_tasks').select('lead_id').eq('done',false).limit(2000)]);
    const has = new Set((ts||[]).map((t:any)=>t.lead_id));
    const cutoff = Date.now() - 90*86400_000;
    const eligible:any[] = []; let skippedOld = 0;
    for (const l of ls||[]) { if (has.has(l.id)) continue;
      if (!b.includeOld && stageOf(l.stage)==='New' && new Date(l.created_at).getTime() < cutoff) { skippedOld++; continue; }
      const t = autoTaskFor({id:l.id,name:l.full_name,stage:l.stage,owner:l.assigned_agent,createdAt:l.created_at,spam:spamLike(l.full_name,l.email)});
      if (t) eligible.push({ l, t });
    }
    const byStage: Record<string,number> = {};
    for (const e of eligible) byStage[stageOf(e.l.stage)] = (byStage[stageOf(e.l.stage)]||0)+1;
    if (b.preview) return NextResponse.json({ ok:true, preview:true, eligible: eligible.length, cap, skippedOld, byStage,
      note:`Preview only — nothing created. Confirm creates at most ${cap}.` });
    let created=0;
    for (const {l,t} of eligible) {
      const { error } = await svc.from('crm_tasks').insert({title:t.title,lead_id:l.id,assignee_id:l.agent_id||user.id,due_date:t.dueAt.slice(0,10),due_at:t.dueAt,priority:t.priority,done:false,auto_created:true});
      if (!error) created++; if (created>=cap) break;
    }
    return NextResponse.json({ ok:true, created, eligible: eligible.length, cap, skippedOld, note:'Auto-tasks created; no sends.' });
  }
  if (b.action === 'automation_draft') {
    if (member.role !== 'owner') return NextResponse.json({ error: 'Automation drafts are owner-only.' }, { status: 403 });
    if (!b.name || !b.trigger || !b.template) return NextResponse.json({ error: 'name, trigger, template required' }, { status: 400 });
    const { error } = await svc.from('crm_automation_drafts').insert({
      name: String(b.name).slice(0, 120), trigger: String(b.trigger).slice(0, 80),
      channel: b.channel === 'whatsapp' ? 'whatsapp' : 'email', template: String(b.template).slice(0, 2000),
      enabled: false, created_by: user.id,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, enabled: false, note: 'Draft saved disabled. No live send without Sam go.' });
  }

  if (b.action === 'automation_dry_run') {
    if (!AUTOMATION_TRIGGERS.includes(b.trigger)) return NextResponse.json({ error: 'Unknown trigger' }, { status: 400 });
    const { data: team } = await svc.from('crm_team_members').select('id,user_id,email,role,vertical');
    const result = evaluateAutomationDryRun({
      trigger: b.trigger, name: b.name, email: b.email, vertical: b.vertical,
      contactConsent: !!b.contactConsent, marketingConsent: !!b.marketingConsent,
      doNotContact: !!b.doNotContact, property: b.property,
      shareWithAgent: !!b.shareWithAgent, replied: !!b.replied,
      hoursSinceContact: typeof b.hoursSinceContact === 'number' ? b.hoursSinceContact : null,
      team: (team || []).map((m: any) => ({ ...m, openLeads: 0 })),
    });
    // Persisting is test-records-only: every lead id must be is_test.
    // Real customers get a preview only; nothing is queued or sent.
    let persisted: any = null;
    if (b.persistTest) {
      const ids: string[] = Array.isArray(b.leadIds) ? b.leadIds.slice(0, 5) : [];
      if (!ids.length) return NextResponse.json({ error: 'persistTest requires test leadIds' }, { status: 400 });
      const { data: testLeads } = await svc.from('leads').select('id,is_test').in('id', ids);
      if (!testLeads?.length || testLeads.some((l: any) => !l.is_test)) {
        return NextResponse.json({ error: 'Refusing to persist automation for non-test records' }, { status: 403 });
      }
      if (result.status === 'draft_ready' && result.draft && result.task) {
        const due = new Date(Date.now() + result.task.dueOffsetHours * 3600_000);
        const [draftQ, taskQ, routeQ] = await Promise.all([
          svc.from('crm_automation_drafts').insert({
            name: `TEST dry-run ${result.trigger}`, trigger: result.trigger, channel: 'email',
            template: `${result.draft.subject}\n\n${result.draft.body}`, enabled: false, created_by: user.id,
          }).select('id,enabled').single(),
          svc.from('crm_tasks').insert({
            title: `TEST ${result.task.title}`, lead_id: ids[0], assignee_id: user.id,
            due_date: due.toISOString().slice(0, 10), priority: result.task.priority, done: false, auto_created: true,
          }).select('id').single(),
          svc.from('crm_routing_dry_runs').insert({
            lead_id: ids[0], contact_key: b.key || null, vertical: b.vertical || 'realty',
            suggested_email: result.routing.suggestedEmail, reason: result.routing.reason, created_by: user.id,
          }).select('id').single(),
        ]);
        const err = draftQ.error || taskQ.error || routeQ.error;
        if (err) return NextResponse.json({ error: err.message }, { status: 500 });
        persisted = { draftId: draftQ.data?.id, draftEnabled: draftQ.data?.enabled, taskId: taskQ.data?.id, routingId: routeQ.data?.id };
      }
    }
    return NextResponse.json({ ok: true, dryRun: true, send: false, result, persisted });
  }
  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
