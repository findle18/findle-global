// lib/crm-phase3-engine.ts — Findle CRM Phase 3 server engine (Dec 3, 2026).
// DRY-RUN LOCKED: this phase never sends email/SMS/push to anyone. Every
// would-send is written to crm_automation_runs + crm_notifications with a
// dedupe_key and detail.dry_run=true. There is deliberately no code path
// here that calls Resend or Twilio. Live sends need a future phase +
// Sam's explicit go + FINDLE_CRM_AUTOMATIONS_LIVE (not honoured yet).
// Trigger surface is an authenticated team-member CRM action only — no
// public webhook fires on production leads.
import { serviceRoleClient } from './supabase';
import type { CrmContact, CrmConsent } from './crm-phase2';
import {
  AUTOMATION_DEFS, consentVerdict, dedupe, evaluateReassignment, evaluateRouting,
  instantReplyEmail, instantReplySms, renderNurtureStep, NURTURE_STEPS, smsStatus,
  type RoutingRule, type TeamMemberLite,
} from './crm-phase3';

type Svc = NonNullable<ReturnType<typeof serviceRoleClient>>;

export { smsStatus } from './crm-phase3';

async function ensureAutomation(svc: Svc, teamId: string | null, key: string) {
  const def = AUTOMATION_DEFS.find((a) => a.key === key)!;
  const { data: existing } = await svc.from('crm_automations')
    .select('id, enabled').eq('trigger', def.trigger).limit(1);
  if (existing?.[0]) return existing[0] as { id: string; enabled: boolean };
  const { data } = await svc.from('crm_automations')
    .insert({ team_id: teamId, name: def.name, trigger: def.trigger, conditions: { dry_run_locked: true }, steps: [], enabled: false })
    .select('id, enabled').single();
  return data as { id: string; enabled: boolean };
}

async function logRun(svc: Svc, row: {
  team_id: string | null; automation_id: string; contact_id: string;
  status: string; detail: Record<string, unknown>;
}) {
  await svc.from('crm_automation_runs').insert(row);
}

/** Insert a notification unless dedupe_key already exists. Returns true if new. */
async function notifyOnce(svc: Svc, row: {
  team_id: string | null; user_id: string | null; kind: string;
  contact_id: string; channel: string; dedupe_key: string;
}): Promise<boolean> {
  const { data: existing } = await svc.from('crm_notifications')
    .select('id').eq('dedupe_key', row.dedupe_key).limit(1);
  if (existing?.length) return false;
  const { error } = await svc.from('crm_notifications')
    .insert({ ...row, sent_at: null }); // dry-run: never marked sent
  return !error;
}

async function loadContext(svc: Svc, contactId: string) {
  const [{ data: contact }, { data: consents }, { data: members }, { data: rules }] = await Promise.all([
    svc.from('crm_contacts').select('*').eq('id', contactId).maybeSingle(),
    svc.from('crm_consents').select('*').eq('contact_id', contactId),
    svc.from('crm_team_members').select('user_id, email, role, vertical'),
    svc.from('crm_routing_rules').select('*').order('created_at', { ascending: true }),
  ]);
  if (!contact) return null;
  let leadConsent = null;
  let projectTitle: string | null = null;
  if (contact.lead_id) {
    const { data: lead } = await svc.from('leads')
      .select('contact_consent, marketing_consent, target_property').eq('id', contact.lead_id).maybeSingle();
    if (lead) { leadConsent = lead; projectTitle = lead.target_property ?? null; }
  }
  return {
    contact: contact as CrmContact,
    consents: (consents || []) as CrmConsent[],
    members: (members || []) as TeamMemberLite[],
    rules: (rules || []) as RoutingRule[],
    leadConsent, projectTitle,
  };
}

export type NewLeadResult = {
  dry_run: true; contact_id: string; routed_to: string | null; routing_reason: string;
  email: 'queued_dry_run' | 'skipped_no_consent' | 'skipped_excluded' | 'deduped';
  sms: 'SMS-BLOCKED' | 'queued_dry_run' | 'skipped_no_consent' | 'skipped_excluded' | 'deduped';
  owner_alert: 'recorded_dry_run' | 'deduped';
  call_task: 'created' | 'deduped'; queued_ms: number;
};

/** New-lead automation, dry-run only. Safe to replay: dedupe keys make
 *  the second run record no second reply/alert/task. */
export async function runNewLeadAutomation(contactId: string): Promise<NewLeadResult | { error: string; status: number }> {
  const started = Date.now();
  const svc = serviceRoleClient();
  if (!svc) return { error: 'CRM engine not configured (service role missing).', status: 503 };
  const ctx = await loadContext(svc, contactId);
  if (!ctx) return { error: 'Contact not found.', status: 404 };
  const { contact, consents, members, rules, leadConsent, projectTitle } = ctx;
  const automation = await ensureAutomation(svc, contact.team_id, 'new_lead');
  const verdict = consentVerdict(contact, consents, leadConsent);
  const decision = evaluateRouting(contact, rules, members, projectTitle);

  // Replay guard: an existing owner-alert dedupe record means this
  // trigger already ran — do not re-route or advance round-robin.
  const { data: priorAlert } = await svc.from('crm_notifications')
    .select('id').eq('dedupe_key', dedupe.ownerAlert(contact.id)).limit(1);
  const isReplay = Boolean(priorAlert?.length);
  // Route (dry-run for test/excluded; assignment write only, no message).
  if (!isReplay && decision.assigneeId && contact.owner_id !== decision.assigneeId && (!verdict.excluded || contact.is_test)) {
    await svc.from('crm_contacts').update({ owner_id: decision.assigneeId }).eq('id', contact.id);
    if (decision.ruleId) {
      await svc.from('crm_routing_rules')
        .update({ round_robin_pointer: decision.nextPointer }).eq('id', decision.ruleId);
    }
  }

  const owner = members.find((m) => m.role === 'owner');
  const alertNew = await notifyOnce(svc, {
    team_id: contact.team_id, user_id: owner?.user_id ?? null, kind: 'new_lead_owner_alert',
    contact_id: contact.id, channel: 'dry_run', dedupe_key: dedupe.ownerAlert(contact.id),
  });

  const hardExcluded = verdict.excluded && !contact.is_test;
  let email: NewLeadResult['email'];
  if (hardExcluded) email = 'skipped_excluded';
  else if (!verdict.service) email = 'skipped_no_consent';
  else {
    const tpl = instantReplyEmail(contact, projectTitle);
    const isNew = await notifyOnce(svc, {
      team_id: contact.team_id, user_id: decision.assigneeId, kind: 'instant_email_reply',
      contact_id: contact.id, channel: 'email_dry_run', dedupe_key: dedupe.instantEmail(contact.id),
    });
    email = isNew ? 'queued_dry_run' : 'deduped';
    if (isNew) {
      await svc.from('crm_activities').insert({
        team_id: contact.team_id, contact_id: contact.id, kind: 'email', direction: 'outbound',
        body: `[DRY-RUN queued, not sent] ${tpl.subject}\n\n${tpl.body}`, outcome: 'dry_run_queued',
      });
    }
  }

  let sms: NewLeadResult['sms'];
  if (hardExcluded) sms = 'skipped_excluded';
  else if (!verdict.service) sms = 'skipped_no_consent';
  else if (smsStatus().state === 'SMS-BLOCKED') {
    sms = 'SMS-BLOCKED';
    await notifyOnce(svc, {
      team_id: contact.team_id, user_id: decision.assigneeId, kind: 'instant_sms_reply_blocked',
      contact_id: contact.id, channel: 'sms_blocked', dedupe_key: dedupe.instantSms(contact.id),
    });
  } else {
    const isNew = await notifyOnce(svc, {
      team_id: contact.team_id, user_id: decision.assigneeId, kind: 'instant_sms_reply',
      contact_id: contact.id, channel: 'sms_dry_run', dedupe_key: dedupe.instantSms(contact.id),
    });
    sms = isNew ? 'queued_dry_run' : 'deduped';
    if (isNew) {
      await svc.from('crm_activities').insert({
        team_id: contact.team_id, contact_id: contact.id, kind: 'sms', direction: 'outbound',
        body: `[DRY-RUN queued, not sent] ${instantReplySms(contact, projectTitle)}`, outcome: 'dry_run_queued',
      });
    }
  }

  // "Call within 5 min" task — deduped via existing open auto task title.
  const { data: existingTasks } = await svc.from('crm_tasks')
    .select('id').eq('contact_id', contact.id).eq('title', 'Call within 5 min').eq('done', false).limit(1);
  let callTask: NewLeadResult['call_task'] = 'deduped';
  if (!existingTasks?.length) {
    const { error } = await svc.from('crm_tasks').insert({
      team_id: contact.team_id, contact_id: contact.id, lead_id: contact.lead_id,
      assignee_id: decision.assigneeId, title: 'Call within 5 min',
      due_at: new Date(Date.now() + 5 * 60_000).toISOString(),
      due_date: new Date().toISOString().slice(0, 10),
      priority: 'High', done: false, auto_created: true,
    });
    callTask = error ? 'deduped' : 'created';
  }

  const queuedMs = Date.now() - started;
  await logRun(svc, {
    team_id: contact.team_id, automation_id: automation.id, contact_id: contact.id,
    status: 'dry_run',
    detail: {
      dry_run: true, trigger: 'new_lead', dedupe_key: dedupe.ownerAlert(contact.id),
      routing: decision, consent: verdict, email, sms,
      owner_alert: alertNew ? 'recorded_dry_run' : 'deduped', call_task: callTask,
      automation_enabled: automation.enabled, queued_ms: queuedMs,
      note: 'Dry-run only — no message sent to anyone.',
    },
  });
  return {
    dry_run: true, contact_id: contact.id, routed_to: decision.assigneeEmail,
    routing_reason: decision.reason, email, sms,
    owner_alert: alertNew ? 'recorded_dry_run' : 'deduped',
    call_task: callTask, queued_ms: queuedMs,
  };
}

/** 5-minute no-response check. `ageSeconds` lets tests simulate the clock. */
export async function runReassignmentCheck(contactId: string, ageSeconds?: number) {
  const svc = serviceRoleClient();
  if (!svc) return { error: 'CRM engine not configured.', status: 503 as const };
  const ctx = await loadContext(svc, contactId);
  if (!ctx) return { error: 'Contact not found.', status: 404 as const };
  const { contact, members, rules, projectTitle } = ctx;
  const automation = await ensureAutomation(svc, contact.team_id, 'no_response_5min');
  const decision = evaluateRouting(contact, rules, members, projectTitle);
  const pool = members
    .filter((m) => (contact.vertical === 'finance' ? m.role === 'broker' || m.role === 'owner' : m.role === 'agent' || m.role === 'owner'))
    .map((m) => m.user_id);
  const { data: acts } = await svc.from('crm_activities')
    .select('id').eq('contact_id', contact.id).eq('direction', 'outbound')
    .neq('outcome', 'dry_run_queued').limit(1);
  const now = Date.now();
  const assignedAt = ageSeconds != null ? now - ageSeconds * 1000 : Date.parse(contact.updated_at || contact.created_at);
  const verdict = evaluateReassignment({
    assignedAtMs: assignedAt, nowMs: now, timeoutSeconds: decision.timeoutSeconds,
    currentOwnerId: contact.owner_id, pool, responded: Boolean(acts?.length),
  });
  let alert: 'recorded_dry_run' | 'deduped' | 'not_due' = 'not_due';
  if (verdict.due && verdict.nextAssigneeId) {
    const owner = members.find((m) => m.role === 'owner');
    const isNew = await notifyOnce(svc, {
      team_id: contact.team_id, user_id: owner?.user_id ?? null, kind: 'reassign_owner_alert',
      contact_id: contact.id, channel: 'dry_run',
      dedupe_key: dedupe.reassignAlert(contact.id, contact.owner_id),
    });
    alert = isNew ? 'recorded_dry_run' : 'deduped';
    if (isNew && !contact.is_test) {
      await svc.from('crm_contacts').update({ owner_id: verdict.nextAssigneeId }).eq('id', contact.id);
    }
  }
  await logRun(svc, {
    team_id: contact.team_id, automation_id: automation.id, contact_id: contact.id,
    status: 'dry_run',
    detail: { dry_run: true, trigger: 'no_response_5min', verdict, alert, simulated_age_seconds: ageSeconds ?? null },
  });
  return { dry_run: true as const, due: verdict.due, reason: verdict.reason, alert, next_assignee: verdict.nextAssigneeId };
}

/** Contacted-stage nurture: schedule draft/dry-run steps, marketing gate. */
export async function runNurtureSchedule(contactId: string) {
  const svc = serviceRoleClient();
  if (!svc) return { error: 'CRM engine not configured.', status: 503 as const };
  const ctx = await loadContext(svc, contactId);
  if (!ctx) return { error: 'Contact not found.', status: 404 as const };
  const { contact, consents, leadConsent, projectTitle } = ctx;
  const automation = await ensureAutomation(svc, contact.team_id, 'nurture_contacted');
  const verdict = consentVerdict(contact, consents, leadConsent);
  const steps: { key: string; day: number; state: string }[] = [];
  for (const step of NURTURE_STEPS) {
    const hardExcluded = verdict.excluded && !contact.is_test;
    if (hardExcluded || !verdict.marketing) {
      steps.push({ key: step.key, day: step.day, state: hardExcluded ? 'skipped_excluded' : 'skipped_no_marketing_consent' });
      continue;
    }
    const isNew = await notifyOnce(svc, {
      team_id: contact.team_id, user_id: contact.owner_id, kind: `nurture_${step.key}`,
      contact_id: contact.id, channel: 'email_dry_run', dedupe_key: dedupe.nurtureStep(contact.id, step.key),
    });
    if (isNew) {
      await svc.from('crm_activities').insert({
        team_id: contact.team_id, contact_id: contact.id, kind: 'email', direction: 'outbound',
        body: `[DRY-RUN nurture draft, day ${step.day}, not sent] ${step.label}: ${renderNurtureStep(step, projectTitle)}`,
        outcome: 'dry_run_scheduled',
      });
    }
    steps.push({ key: step.key, day: step.day, state: isNew ? 'scheduled_dry_run' : 'deduped' });
  }
  await logRun(svc, {
    team_id: contact.team_id, automation_id: automation.id, contact_id: contact.id,
    status: 'dry_run',
    detail: { dry_run: true, trigger: 'stage_contacted', consent: verdict, steps },
  });
  return { dry_run: true as const, steps, consent: verdict };
}

/** Inbox compose: draft/logged would-send only. Never sends. */
export async function composeDraft(contactId: string, channel: 'email' | 'sms', body: string) {
  const svc = serviceRoleClient();
  if (!svc) return { error: 'CRM engine not configured.', status: 503 as const };
  const ctx = await loadContext(svc, contactId);
  if (!ctx) return { error: 'Contact not found.', status: 404 as const };
  const verdict = consentVerdict(ctx.contact, ctx.consents, ctx.leadConsent);
  if (verdict.excluded) return { error: `Blocked: ${verdict.reason}`, status: 403 as const };
  if (!verdict.service) return { error: 'Blocked: no service consent on file.', status: 403 as const };
  if (channel === 'sms' && smsStatus().state === 'SMS-BLOCKED') {
    return { error: smsStatus().detail, status: 503 as const, sms: 'SMS-BLOCKED' as const };
  }
  await svc.from('crm_activities').insert({
    team_id: ctx.contact.team_id, contact_id: contactId, kind: channel, direction: 'outbound',
    body: `[DRY-RUN draft, not sent] ${body.slice(0, 2000)}`, outcome: 'dry_run_draft',
  });
  return { dry_run: true as const, state: 'draft_logged_not_sent' as const };
}
