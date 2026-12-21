// Findle Experts — Follow-up sequences runner, CRM item 2 (2026-11-26).
//
// SERVER-ONLY: uses the service-role client (bypasses RLS) and is
// called only from admin-gated entry points (/api/admin/sequences/run
// and scripts/sequences-run.mjs), plus the enrol helper called from
// the routing live path after a lead gains an agent. The pure
// decisions live in lib/followup-sequences.ts; this file only fetches
// rows, applies the plan, and writes enrolment / task rows.
//
// DRY-RUN IS THE DEFAULT: planning writes nothing. A live run
//   1. advances enrolments whose current step's task is done,
//   2. enrols consent-true leads that have an agent (or are HQ
//      leads, agent unassigned) and no active enrolment,
//   3. creates one public.crm_tasks row per due step.
// NOTHING here sends a message or an email. The only writes are
// lead_sequence_enrolments rows and crm_tasks rows (reminders).
// The consent gate is enforced three times: in the fetch query
// (contact_consent = true), in the engine, and in the enrol API.
//
// API CONTRACT (also the future app's contract — same data, same API):
//   GET  /api/admin/sequences/run -> SequencesSummary
//   POST /api/admin/sequences/run  { live?: false } -> SequencesRunResult (dry-run)
//   POST /api/admin/sequences/run  { live: true }   -> SequencesRunResult (live)
//   GET  /api/agent/sequences      -> AgentSequencesResponse (own + HQ default)
//   POST /api/agent/sequences      { action: 'create_sequence' | 'update_sequence'
//                                  | 'enrol' | 'pause' | 'resume'
//                                  | 'complete_task', ... }
import {
  advanceEnrolment,
  computeDueDate,
  isEnrollableLead,
  pickSequenceForAgent,
  planMaterialisation,
  stepsForSequence,
  taskTitleForStep,
  type FollowupEnrolment,
  type FollowupLead,
  type FollowupSequence,
  type FollowupSequenceStep,
  type FollowupTaskRef,
  type PlannedTask,
} from './followup-sequences';
import { serviceRoleClient } from './supabase';

export type SequenceWithSteps = FollowupSequence & {
  steps: FollowupSequenceStep[];
};

export type SequencesSummary = {
  generated_at: string;
  hq_profile_id: string | null;
  hq_sequence: SequenceWithSteps | null;
  sequences: SequenceWithSteps[];
  total_enrolments: number;
  active_enrolments: number;
  paused_enrolments: number;
  due_now: number;
  tasks_created: number;
  enrolments: Array<{
    id: string;
    lead_id: string;
    sequence_id: string;
    sequence_name: string | null;
    agent_profile_id: string;
    current_step: number;
    step_count: number;
    next_due_at: string | null;
    status: string;
    enrolled_at: string;
  }>;
};

export type SequencesRunResult = {
  dry_run: boolean;
  generated_at: string;
  hq_profile_id: string | null;
  enrolments_created: Array<{ lead_id: string; enrolment_id: string | null; sequence_id: string; sequence_name: string }>;
  enrolments_skipped: Array<{ lead_id: string; reason: string }>;
  tasks_created: PlannedTask[];
  tasks_skipped_already_open: string[];
  advanced: Array<{ enrolment_id: string; next_step: number; next_due_at: string }>;
  marked_done: string[];
  errors: Array<{ lead_id: string | null; error: string }>;
};

const HQ_HANDLE = 'samsharma';
const FETCH_LIMIT = 2000;

type ServiceClient = NonNullable<ReturnType<typeof serviceRoleClient>>;

type Fetched = {
  hqProfileId: string | null;
  sequences: SequenceWithSteps[];
  hqSequence: SequenceWithSteps | null;
  enrolments: FollowupEnrolment[];
  tasks: FollowupTaskRef[];
  now: Date;
};

async function fetchAll(service: ServiceClient, now: Date): Promise<Fetched> {
  const { data: profiles, error: profilesError } = await service
    .from('agent_profiles')
    .select('id, handle')
    .limit(FETCH_LIMIT);
  if (profilesError) throw new Error(`Could not load agent profiles: ${profilesError.message}`);
  const hq = (profiles || []).find((p) => (p as { handle: string }).handle === HQ_HANDLE) ?? null;
  const hqProfileId = hq ? (hq as { id: string }).id : null;

  const { data: seqRows, error: seqError } = await service
    .from('followup_sequences')
    .select('id, agent_profile_id, name, is_active')
    .order('created_at', { ascending: true })
    .limit(FETCH_LIMIT);
  if (seqError) throw new Error(`Could not load sequences: ${seqError.message}`);

  const { data: stepRows, error: stepError } = await service
    .from('followup_sequence_steps')
    .select('id, sequence_id, day_offset, channel, suggested_text, sort_order')
    .order('sort_order', { ascending: true })
    .limit(FETCH_LIMIT);
  if (stepError) throw new Error(`Could not load sequence steps: ${stepError.message}`);

  const steps = (stepRows || []) as FollowupSequenceStep[];
  const sequences: SequenceWithSteps[] = ((seqRows || []) as FollowupSequence[]).map((s) => ({
    ...s,
    steps: stepsForSequence(s.id, steps),
  }));
  const hqSequence = sequences.find((s) => s.agent_profile_id === null && s.is_active) ?? null;

  const { data: enrRows, error: enrError } = await service
    .from('lead_sequence_enrolments')
    .select('id, lead_id, sequence_id, agent_profile_id, current_step, next_due_at, status, enrolled_at')
    .neq('status', 'done')
    .order('enrolled_at', { ascending: false })
    .limit(FETCH_LIMIT);
  if (enrError) throw new Error(`Could not load enrolments: ${enrError.message}`);
  const enrolments = (enrRows || []) as FollowupEnrolment[];

  const enrolmentIds = enrolments.map((e) => e.id);
  let tasks: FollowupTaskRef[] = [];
  if (enrolmentIds.length > 0) {
    const { data: taskRows, error: taskError } = await service
      .from('crm_tasks')
      .select('id, followup_enrolment_id, followup_step_index, done')
      .in('followup_enrolment_id', enrolmentIds)
      .limit(FETCH_LIMIT);
    if (taskError) throw new Error(`Could not load sequence tasks: ${taskError.message}`);
    tasks = (taskRows || []) as FollowupTaskRef[];
  }

  return { hqProfileId, sequences, hqSequence, enrolments, tasks, now };
}

/** Admin summary for the /admin/sequences page (and the future app). No personal lead data. */
export async function getSequencesSummary(): Promise<SequencesSummary> {
  const service = serviceRoleClient();
  if (!service) throw new Error('Admin service is not configured.');
  const now = new Date();
  const input = await fetchAll(service, now);
  const nameById = new Map(input.sequences.map((s) => [s.id, s.name]));
  const stepCountById = new Map(input.sequences.map((s) => [s.id, s.steps.length]));
  const active = input.enrolments.filter((e) => e.status === 'active');
  const dueNow = active.filter(
    (e) => e.next_due_at && new Date(e.next_due_at).getTime() <= now.getTime(),
  ).length;
  const { count: tasksCreated } = await service
    .from('crm_tasks')
    .select('id', { count: 'exact', head: true })
    .not('followup_enrolment_id', 'is', null);
  return {
    generated_at: now.toISOString(),
    hq_profile_id: input.hqProfileId,
    hq_sequence: input.hqSequence,
    sequences: input.sequences,
    total_enrolments: input.enrolments.length,
    active_enrolments: active.length,
    paused_enrolments: input.enrolments.filter((e) => e.status === 'paused').length,
    due_now: dueNow,
    tasks_created: tasksCreated ?? 0,
    enrolments: input.enrolments.slice(0, 50).map((e) => ({
      id: e.id,
      lead_id: e.lead_id,
      sequence_id: e.sequence_id,
      sequence_name: nameById.get(e.sequence_id) ?? null,
      agent_profile_id: e.agent_profile_id,
      current_step: e.current_step,
      step_count: stepCountById.get(e.sequence_id) ?? 0,
      next_due_at: e.next_due_at,
      status: e.status,
      enrolled_at: e.enrolled_at,
    })),
  };
}

/**
 * Enrol one lead in the right sequence: the agent's active sequence,
 * else the HQ default. Shared by the runner's auto-enrol pass, the
 * routing live path (a lead that just gained an agent), and the
 * enrol API routes. Returns the enrolment (or the existing active
 * one) — or a plain-English reason when enrolment is refused.
 * Never enrols a consent-false lead; never creates a second active
 * enrolment for the same lead.
 */
export async function enrolLeadForAgent(
  service: ServiceClient,
  leadId: string,
  agentProfileId: string,
): Promise<
  | { ok: true; enrolment_id: string; sequence_id: string; sequence_name: string; existing: boolean }
  | { ok: false; reason: string }
> {
  const { data: leadRow, error: leadError } = await service
    .from('leads')
    .select('id, agent_id, contact_consent, target_property')
    .eq('id', leadId)
    .maybeSingle();
  if (leadError) return { ok: false, reason: `Could not load the lead: ${leadError.message}` };
  if (!leadRow) return { ok: false, reason: 'Lead not found.' };
  const lead = leadRow as FollowupLead;
  if (!isEnrollableLead(lead)) {
    return { ok: false, reason: 'This lead has not given service-contact consent, so they cannot be enrolled.' };
  }

  const { data: existing } = await service
    .from('lead_sequence_enrolments')
    .select('id, sequence_id')
    .eq('lead_id', leadId)
    .eq('status', 'active')
    .maybeSingle();
  if (existing) {
    const row = existing as { id: string; sequence_id: string };
    const { data: seqRow } = await service
      .from('followup_sequences')
      .select('name')
      .eq('id', row.sequence_id)
      .maybeSingle();
    return {
      ok: true,
      enrolment_id: row.id,
      sequence_id: row.sequence_id,
      sequence_name: ((seqRow as { name: string } | null)?.name ?? 'Follow-up') as string,
      existing: true,
    };
  }

  const { data: seqRows, error: seqError } = await service
    .from('followup_sequences')
    .select('id, agent_profile_id, name, is_active')
    .or(`agent_profile_id.eq.${agentProfileId},agent_profile_id.is.null`)
    .eq('is_active', true)
    .limit(FETCH_LIMIT);
  if (seqError) return { ok: false, reason: `Could not load sequences: ${seqError.message}` };
  const sequences = (seqRows || []) as FollowupSequence[];
  const hqDefault = sequences.find((s) => s.agent_profile_id === null) ?? null;
  const picked = pickSequenceForAgent(sequences, hqDefault);
  if (!picked) return { ok: false, reason: 'No active sequence exists to enrol into.' };

  const { data: stepRows, error: stepError } = await service
    .from('followup_sequence_steps')
    .select('id, sequence_id, day_offset, channel, suggested_text, sort_order')
    .eq('sequence_id', picked.id)
    .order('sort_order', { ascending: true });
  if (stepError) return { ok: false, reason: `Could not load sequence steps: ${stepError.message}` };
  const steps = stepsForSequence(picked.id, (stepRows || []) as FollowupSequenceStep[]);
  if (steps.length === 0) return { ok: false, reason: 'The sequence has no steps yet.' };

  const enrolledAt = new Date();
  const { data: inserted, error: insertError } = await service
    .from('lead_sequence_enrolments')
    .insert({
      lead_id: leadId,
      sequence_id: picked.id,
      agent_profile_id: agentProfileId,
      current_step: 0,
      next_due_at: computeDueDate(enrolledAt, steps[0].day_offset).toISOString(),
      status: 'active',
      enrolled_at: enrolledAt.toISOString(),
    })
    .select('id')
    .single();
  if (insertError) return { ok: false, reason: `Could not enrol the lead: ${insertError.message}` };
  return {
    ok: true,
    enrolment_id: (inserted as { id: string }).id,
    sequence_id: picked.id,
    sequence_name: picked.name,
    existing: false,
  };
}

/**
 * Advance every active enrolment whose current step's task is done.
 * Returns the advances applied (and enrolments marked done). Used by
 * the live run; the agent API does the same for one task at a time.
 */
async function advanceDoneEnrolments(
  service: ServiceClient,
  enrolments: FollowupEnrolment[],
  sequences: SequenceWithSteps[],
  tasks: FollowupTaskRef[],
  live: boolean,
): Promise<{ advanced: SequencesRunResult['advanced']; markedDone: string[]; errors: SequencesRunResult['errors'] }> {
  const advanced: SequencesRunResult['advanced'] = [];
  const markedDone: string[] = [];
  const errors: SequencesRunResult['errors'] = [];
  const stepsById = new Map(sequences.map((s) => [s.id, s.steps]));
  const now = new Date();
  for (const enrolment of enrolments) {
    if (enrolment.status !== 'active') continue;
    const stepTasks = tasks.filter(
      (t) => t.followup_enrolment_id === enrolment.id && t.followup_step_index === enrolment.current_step,
    );
    if (stepTasks.length === 0) continue;
    if (stepTasks.some((t) => !t.done)) continue; // an open task still exists
    const result = advanceEnrolment(enrolment, stepsById.get(enrolment.sequence_id) || [], now);
    if (result.kind === 'noop') continue;
    if (!live) {
      // Dry-run: apply the advance to the in-memory row only, so the
      // materialisation plan below uses the next step (no duplicate
      // task for the finished step). Nothing is written.
      if (result.kind === 'advanced') {
        enrolment.current_step = result.next_step;
        enrolment.next_due_at = result.next_due_at;
        advanced.push({ enrolment_id: enrolment.id, next_step: result.next_step, next_due_at: result.next_due_at });
      } else {
        enrolment.status = 'done';
        markedDone.push(enrolment.id);
      }
      continue;
    }
    if (result.kind === 'advanced') {
      const { error } = await service
        .from('lead_sequence_enrolments')
        .update({ current_step: result.next_step, next_due_at: result.next_due_at })
        .eq('id', enrolment.id)
        .eq('status', 'active');
      if (error) {
        errors.push({ lead_id: enrolment.lead_id, error: `Could not advance enrolment: ${error.message}` });
        continue;
      }
      enrolment.current_step = result.next_step;
      enrolment.next_due_at = result.next_due_at;
      advanced.push({ enrolment_id: enrolment.id, next_step: result.next_step, next_due_at: result.next_due_at });
    } else {
      const { error } = await service
        .from('lead_sequence_enrolments')
        .update({ status: 'done' })
        .eq('id', enrolment.id)
        .eq('status', 'active');
      if (error) {
        errors.push({ lead_id: enrolment.lead_id, error: `Could not finish enrolment: ${error.message}` });
        continue;
      }
      enrolment.status = 'done';
      markedDone.push(enrolment.id);
    }
  }
  return { advanced, markedDone, errors };
}

/**
 * Run sequences. Dry-run (default) plans and writes nothing. A live
 * run advances finished enrolments, enrols eligible leads, then
 * creates one crm_tasks row per due step — and nothing else.
 */
export async function runSequences(options: { live: boolean }): Promise<SequencesRunResult> {
  const service = serviceRoleClient();
  if (!service) throw new Error('Admin service is not configured.');
  const now = new Date();
  const input = await fetchAll(service, now);
  const live = options.live;

  const advances = await advanceDoneEnrolments(service, input.enrolments, input.sequences, input.tasks, live);

  // Auto-enrol: consent-true leads with an agent (or HQ leads, agent
  // unassigned) and no active enrolment. HQ leads enrol under Sam.
  const enrolledLeadIds = new Set(input.enrolments.filter((e) => e.status === 'active').map((e) => e.lead_id));
  const { data: leadRows, error: leadsError } = await service
    .from('leads')
    .select('id, agent_id, contact_consent, target_property')
    .eq('contact_consent', true)
    .order('created_at', { ascending: true })
    .limit(FETCH_LIMIT);
  if (leadsError) throw new Error(`Could not load eligible leads: ${leadsError.message}`);
  const candidates = ((leadRows || []) as FollowupLead[]).filter((l) => !enrolledLeadIds.has(l.id));

  const enrolmentsCreated: SequencesRunResult['enrolments_created'] = [];
  const enrolmentsSkipped: SequencesRunResult['enrolments_skipped'] = [];
  const errors: SequencesRunResult['errors'] = [...advances.errors];
  const newEnrolments: FollowupEnrolment[] = [];
  for (const lead of candidates) {
    const agentProfileId = lead.agent_id ?? input.hqProfileId;
    if (!agentProfileId) {
      enrolmentsSkipped.push({ lead_id: lead.id, reason: 'No HQ profile found, so no agent to enrol under.' });
      continue;
    }
    if (!live) {
      // Dry-run: plan the enrolment without writing it. Reuse the
      // picker (no DB write) to name the sequence it would use.
      const agentSeqs = input.sequences.filter(
        (s) => s.agent_profile_id === agentProfileId || s.agent_profile_id === null,
      );
      const hqDefault = input.sequences.find((s) => s.agent_profile_id === null && s.is_active) ?? null;
      const pickedBase = pickSequenceForAgent(agentSeqs, hqDefault);
      const picked = pickedBase ? input.sequences.find((s) => s.id === pickedBase.id) ?? null : null;
      if (!picked || picked.steps.length === 0) {
        enrolmentsSkipped.push({ lead_id: lead.id, reason: 'No active sequence with steps to enrol into.' });
        continue;
      }
      enrolmentsCreated.push({
        lead_id: lead.id,
        enrolment_id: null,
        sequence_id: picked.id,
        sequence_name: picked.name,
      });
      // Include the planned enrolment in the materialisation plan so
      // a day-0 first step shows its task in the dry-run. The id is
      // synthetic (no row is written) and never leaves the dry-run.
      newEnrolments.push({
        id: `dry-run:${lead.id}`,
        lead_id: lead.id,
        sequence_id: picked.id,
        agent_profile_id: agentProfileId,
        current_step: 0,
        next_due_at: computeDueDate(now, picked.steps[0].day_offset).toISOString(),
        status: 'active',
        enrolled_at: now.toISOString(),
      });
      continue;
    }
    const result = await enrolLeadForAgent(service, lead.id, agentProfileId);
    if (!result.ok) {
      enrolmentsSkipped.push({ lead_id: lead.id, reason: result.reason });
      continue;
    }
    enrolmentsCreated.push({
      lead_id: lead.id,
      enrolment_id: result.enrolment_id,
      sequence_id: result.sequence_id,
      sequence_name: result.sequence_name,
    });
    if (!result.existing) {
      const steps = input.sequences.find((s) => s.id === result.sequence_id)?.steps ?? [];
      newEnrolments.push({
        id: result.enrolment_id,
        lead_id: lead.id,
        sequence_id: result.sequence_id,
        agent_profile_id: agentProfileId,
        current_step: 0,
        next_due_at: steps.length > 0 ? computeDueDate(new Date(), steps[0].day_offset).toISOString() : null,
        status: 'active',
        enrolled_at: new Date().toISOString(),
      });
    }
  }

  // Materialise: one crm_tasks row per due step, nothing else.
  const activeEnrolments = [
    ...input.enrolments.filter((e) => e.status === 'active'),
    ...newEnrolments,
  ];
  const stepsBySequence = new Map(input.sequences.map((s) => [s.id, s.steps]));
  const leadLabels = new Map<string, string | null>(
    ((leadRows || []) as FollowupLead[]).map((l) => [l.id, l.target_property]),
  );
  // Labels for already-enrolled leads (not in the candidate list).
  if (activeEnrolments.some((e) => !leadLabels.has(e.lead_id))) {
    const missing = activeEnrolments.filter((e) => !leadLabels.has(e.lead_id)).map((e) => e.lead_id);
    const { data: moreLeads } = await service
      .from('leads')
      .select('id, target_property')
      .in('id', missing)
      .limit(FETCH_LIMIT);
    for (const row of (moreLeads || []) as Array<{ id: string; target_property: string | null }>) {
      leadLabels.set(row.id, row.target_property);
    }
  }
  const plan = planMaterialisation(activeEnrolments, stepsBySequence, input.tasks, leadLabels, now);

  if (live) {
    for (const task of plan.tasks) {
      const { error } = await service.from('crm_tasks').insert({
        title: task.title,
        lead_id: task.lead_id,
        deal_id: null,
        due_date: task.due_date,
        priority: 'Normal',
        done: false,
        agent_id: task.agent_profile_id,
        followup_enrolment_id: task.enrolment_id,
        followup_step_index: task.step_index,
      });
      if (error) {
        errors.push({ lead_id: task.lead_id, error: `Could not create reminder task: ${error.message}` });
      }
    }
    // Enrolments whose sequence has no step at the current index
    // (sequence shortened after enrolment) are finished, not stuck.
    for (const enrolmentId of plan.not_active) {
      const enrolment = activeEnrolments.find((e) => e.id === enrolmentId);
      if (!enrolment || enrolment.status !== 'active') continue;
      const steps = stepsBySequence.get(enrolment.sequence_id) || [];
      if (enrolment.current_step < steps.length) continue;
      const { error } = await service
        .from('lead_sequence_enrolments')
        .update({ status: 'done' })
        .eq('id', enrolment.id)
        .eq('status', 'active');
      if (!error) advances.markedDone.push(enrolment.id);
    }
  }

  return {
    dry_run: !live,
    generated_at: now.toISOString(),
    hq_profile_id: input.hqProfileId,
    enrolments_created: enrolmentsCreated,
    enrolments_skipped: enrolmentsSkipped,
    tasks_created: plan.tasks,
    tasks_skipped_already_open: plan.already_has_task,
    advanced: advances.advanced,
    marked_done: advances.markedDone,
    errors,
  };
}

/** Title helper re-export for API routes that build a task title. */
export { taskTitleForStep };
