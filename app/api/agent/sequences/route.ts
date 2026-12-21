// Findle Experts — /api/agent/sequences, CRM item 2 (2026-11-26).
// An agent reads and edits ONLY their own sequences and enrolments.
// Ownership is resolved server-side from the caller's JWT (their
// active agent profile) — the profile id is NEVER trusted from the
// request body — and RLS enforces it a second time. The HQ default
// sequence (owner NULL) is readable by every agent but editable by
// no agent.
//
// Sequences NEVER send anything: a due step creates a crm_tasks row
// (a reminder) via the runner. Completing that task advances the
// enrolment; the agent writes and sends in their own words.
//
// API-FIRST contract — the future app consumes this same API:
//   GET  -> { agent_profile_id, sequences: [{ id, agent_profile_id,
//           name, is_active, steps: [{ id, day_offset, channel,
//           suggested_text, sort_order }], is_hq_default }],
//           enrolments: [{ id, lead_id, sequence_id, sequence_name,
//           current_step, step_count, next_due_at, status, enrolled_at }] }
//   POST { action: 'create_sequence', name, steps, isActive }
//        -> the created sequence with steps. Activating one deactivates
//           the agent's other active sequences (one active per agent).
//   POST { action: 'update_sequence', sequenceId, name, steps, isActive }
//        -> the updated sequence with steps (own sequences only).
//   POST { action: 'enrol', leadId, sequenceId? }
//        -> { enrolment_id, sequence_id, sequence_name, existing }.
//           The lead must belong to the agent and must have given
//           service-contact consent; otherwise a plain-English error.
//   POST { action: 'pause' | 'resume', enrolmentId }
//        -> the updated enrolment. Paused enrolments create no tasks.
//   POST { action: 'complete_task', taskId }
//        -> marks the agent's task done and advances its enrolment
//           ({ advanced: { next_step, next_due_at } | done: true |
//           noop: true }). A task with no sequence link is just marked done.
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { authedClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import {
  advanceEnrolment,
  computeDueDate,
  isEnrollableLead,
  pickSequenceForAgent,
  stepsForSequence,
  validateSequenceInput,
  type FollowupEnrolment,
  type FollowupSequence,
  type FollowupSequenceStep,
} from '../../../../lib/followup-sequences';

export const dynamic = 'force-dynamic';

type SequenceRow = FollowupSequence & { steps: FollowupSequenceStep[]; is_hq_default: boolean };

export type AgentSequencesResponse = {
  agent_profile_id: string;
  sequences: SequenceRow[];
  enrolments: Array<{
    id: string;
    lead_id: string;
    sequence_id: string;
    sequence_name: string | null;
    current_step: number;
    step_count: number;
    next_due_at: string | null;
    status: string;
    enrolled_at: string;
  }>;
};

async function callerProfile(req: Request) {
  const authHeader = req.headers.get('authorization');
  if (!authHeader) return { error: 'Missing Authorization header.', status: 401 } as const;
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) return { error: 'Invalid or expired session.', status: 401 } as const;
  const { data: profile } = await sb
    .from('agent_profiles')
    .select('id, status')
    .eq('user_id', data.user.id)
    .maybeSingle();
  if (!profile || (profile as { status: string }).status !== 'active') {
    return { error: 'An active agent profile is required.', status: 403 } as const;
  }
  return { sb, profileId: (profile as { id: string }).id } as const;
}

type AuthedSb = SupabaseClient<any>;

async function loadSequences(sb: AuthedSb, profileId: string): Promise<SequenceRow[]> {
  const { data: seqRows, error: seqError } = await sb
    .from('followup_sequences')
    .select('id, agent_profile_id, name, is_active')
    .or(`agent_profile_id.eq.${profileId},agent_profile_id.is.null`)
    .order('created_at', { ascending: true });
  if (seqError) throw new Error(seqError.message);
  const { data: stepRows, error: stepError } = await sb
    .from('followup_sequence_steps')
    .select('id, sequence_id, day_offset, channel, suggested_text, sort_order')
    .order('sort_order', { ascending: true });
  if (stepError) throw new Error(stepError.message);
  const steps = (stepRows || []) as FollowupSequenceStep[];
  return ((seqRows || []) as FollowupSequence[]).map((s) => ({
    ...s,
    steps: stepsForSequence(s.id, steps),
    is_hq_default: s.agent_profile_id === null,
  }));
}

async function loadEnrolments(sb: AuthedSb, profileId: string) {
  const { data: enrRows, error: enrError } = await sb
    .from('lead_sequence_enrolments')
    .select('id, lead_id, sequence_id, agent_profile_id, current_step, next_due_at, status, enrolled_at')
    .eq('agent_profile_id', profileId)
    .order('enrolled_at', { ascending: false });
  if (enrError) throw new Error(enrError.message);
  const enrolments = (enrRows || []) as FollowupEnrolment[];
  const { data: seqRows } = await sb
    .from('followup_sequences')
    .select('id, name, is_active')
    .or(`agent_profile_id.eq.${profileId},agent_profile_id.is.null`);
  const seqById = new Map(((seqRows || []) as FollowupSequence[]).map((s) => [s.id, s]));
  const { data: stepRows } = await sb
    .from('followup_sequence_steps')
    .select('id, sequence_id, day_offset, channel, suggested_text, sort_order');
  const steps = (stepRows || []) as FollowupSequenceStep[];
  return enrolments.map((e) => ({
    id: e.id,
    lead_id: e.lead_id,
    sequence_id: e.sequence_id,
    sequence_name: seqById.get(e.sequence_id)?.name ?? null,
    current_step: e.current_step,
    step_count: stepsForSequence(e.sequence_id, steps).length,
    next_due_at: e.next_due_at,
    status: e.status,
    enrolled_at: e.enrolled_at,
  }));
}

export async function GET(req: Request) {
  const resolved = await callerProfile(req);
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  try {
    const sequences = await loadSequences(resolved.sb, resolved.profileId);
    const enrolments = await loadEnrolments(resolved.sb, resolved.profileId);
    return NextResponse.json({
      agent_profile_id: resolved.profileId,
      sequences,
      enrolments,
    } satisfies AgentSequencesResponse);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not load sequences.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

async function replaceSteps(
  sb: AuthedSb,
  sequenceId: string,
  steps: Array<{ dayOffset: number; channel: string; suggestedText: string }>,
) {
  const { error: deleteError } = await sb
    .from('followup_sequence_steps')
    .delete()
    .eq('sequence_id', sequenceId);
  if (deleteError) throw new Error(deleteError.message);
  const { data, error } = await sb
    .from('followup_sequence_steps')
    .insert(
      steps.map((s, i) => ({
        sequence_id: sequenceId,
        day_offset: s.dayOffset,
        channel: s.channel,
        suggested_text: s.suggestedText,
        sort_order: i,
      })),
    )
    .select('id, sequence_id, day_offset, channel, suggested_text, sort_order');
  if (error) throw new Error(error.message);
  return (data || []) as FollowupSequenceStep[];
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 20, windowMs: 60_000, keyPrefix: 'api/agent/sequences:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const resolved = await callerProfile(req);
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  const { sb, profileId } = resolved;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const action = body.action;

  try {
    if (action === 'create_sequence' || action === 'update_sequence') {
      const validated = validateSequenceInput(body);
      if (validated.error || !validated.sequence) {
        return NextResponse.json({ error: validated.error || 'Invalid sequence.' }, { status: 400 });
      }
      const seq = validated.sequence;
      const sequenceId = action === 'update_sequence' ? body.sequenceId : null;
      if (action === 'update_sequence') {
        // Ownership first: never touch the agent's other sequences when
        // the sequence being edited is not theirs.
        if (typeof sequenceId !== 'string' || !sequenceId) {
          return NextResponse.json({ error: 'sequenceId is required.' }, { status: 400 });
        }
        const { data: owned } = await sb
          .from('followup_sequences')
          .select('id')
          .eq('id', sequenceId)
          .eq('agent_profile_id', profileId)
          .maybeSingle();
        if (!owned) {
          return NextResponse.json({ error: 'Sequence not found, or it is not yours to edit.' }, { status: 404 });
        }
      }
      if (seq.isActive) {
        // One active sequence per agent: deactivate the agent's others first.
        const { error: offError } = await sb
          .from('followup_sequences')
          .update({ is_active: false })
          .eq('agent_profile_id', profileId)
          .eq('is_active', true);
        if (offError) return NextResponse.json({ error: offError.message }, { status: 500 });
      }
      if (action === 'create_sequence') {
        const { data, error } = await sb
          .from('followup_sequences')
          .insert({ agent_profile_id: profileId, name: seq.name, is_active: seq.isActive })
          .select('id, agent_profile_id, name, is_active')
          .single();
        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
        const row = data as FollowupSequence;
        const steps = await replaceSteps(sb, row.id, seq.steps);
        return NextResponse.json({ ...row, steps, is_hq_default: false } satisfies SequenceRow);
      }
      const { data, error } = await sb
        .from('followup_sequences')
        .update({ name: seq.name, is_active: seq.isActive, updated_at: new Date().toISOString() })
        .eq('id', sequenceId as string)
        .eq('agent_profile_id', profileId)
        .select('id, agent_profile_id, name, is_active')
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      const row = data as FollowupSequence;
      const steps = await replaceSteps(sb, row.id, seq.steps);
      return NextResponse.json({ ...row, steps, is_hq_default: false } satisfies SequenceRow);
    }

    if (action === 'enrol') {
      const leadId = body.leadId;
      if (typeof leadId !== 'string' || !leadId) {
        return NextResponse.json({ error: 'leadId is required.' }, { status: 400 });
      }
      const { data: leadRow, error: leadError } = await sb
        .from('leads')
        .select('id, agent_id, contact_consent, target_property')
        .eq('id', leadId)
        .eq('agent_id', profileId)
        .maybeSingle();
      if (leadError) return NextResponse.json({ error: leadError.message }, { status: 500 });
      if (!leadRow) {
        return NextResponse.json({ error: 'Lead not found, or it is not in your pipeline.' }, { status: 404 });
      }
      if (!isEnrollableLead(leadRow as { id: string; agent_id: string | null; contact_consent: boolean | null; target_property: string | null })) {
        return NextResponse.json(
          { error: 'This lead has not given service-contact consent, so they cannot be enrolled.' },
          { status: 400 },
        );
      }
      const { data: existing } = await sb
        .from('lead_sequence_enrolments')
        .select('id, sequence_id')
        .eq('lead_id', leadId)
        .eq('status', 'active')
        .maybeSingle();
      if (existing) {
        const row = existing as { id: string; sequence_id: string };
        return NextResponse.json({ enrolment_id: row.id, sequence_id: row.sequence_id, existing: true });
      }
      const sequences = await loadSequences(sb, profileId);
      const requestedId = typeof body.sequenceId === 'string' ? body.sequenceId : null;
      let picked: SequenceRow | null = null;
      if (requestedId) {
        picked = sequences.find((s) => s.id === requestedId && s.is_active) ?? null;
        if (!picked) return NextResponse.json({ error: 'Sequence not found, or it is not active.' }, { status: 404 });
      } else {
        const base = pickSequenceForAgent(
          sequences,
          sequences.find((s) => s.is_hq_default) ?? null,
        );
        picked = base ? sequences.find((s) => s.id === base.id) ?? null : null;
      }
      if (!picked || picked.steps.length === 0) {
        return NextResponse.json({ error: 'No active sequence with steps to enrol into.' }, { status: 400 });
      }
      const enrolledAt = new Date();
      const { data, error } = await sb
        .from('lead_sequence_enrolments')
        .insert({
          lead_id: leadId,
          sequence_id: picked.id,
          agent_profile_id: profileId,
          current_step: 0,
          next_due_at: computeDueDate(enrolledAt, picked.steps[0].day_offset).toISOString(),
          status: 'active',
          enrolled_at: enrolledAt.toISOString(),
        })
        .select('id')
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({
        enrolment_id: (data as { id: string }).id,
        sequence_id: picked.id,
        sequence_name: picked.name,
        existing: false,
      });
    }

    if (action === 'pause' || action === 'resume') {
      const enrolmentId = body.enrolmentId;
      if (typeof enrolmentId !== 'string' || !enrolmentId) {
        return NextResponse.json({ error: 'enrolmentId is required.' }, { status: 400 });
      }
      const status = action === 'pause' ? 'paused' : 'active';
      const { data, error } = await sb
        .from('lead_sequence_enrolments')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', enrolmentId)
        .eq('agent_profile_id', profileId)
        .in('status', action === 'pause' ? ['active'] : ['paused'])
        .select('id, lead_id, sequence_id, current_step, next_due_at, status, enrolled_at')
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      if (!data) return NextResponse.json({ error: 'Enrolment not found, or it is not yours.' }, { status: 404 });
      return NextResponse.json(data);
    }

    if (action === 'complete_task') {
      const taskId = body.taskId;
      if (typeof taskId !== 'string' || !taskId) {
        return NextResponse.json({ error: 'taskId is required.' }, { status: 400 });
      }
      const { data: taskRow, error: taskError } = await sb
        .from('crm_tasks')
        .select('id, done, followup_enrolment_id, followup_step_index')
        .eq('id', taskId)
        .eq('agent_id', profileId)
        .maybeSingle();
      if (taskError) return NextResponse.json({ error: taskError.message }, { status: 500 });
      if (!taskRow) return NextResponse.json({ error: 'Task not found, or it is not yours.' }, { status: 404 });
      const task = taskRow as { id: string; done: boolean; followup_enrolment_id: string | null; followup_step_index: number | null };
      if (task.done) return NextResponse.json({ task_id: task.id, noop: true, reason: 'Task is already done.' });
      const { error: doneError } = await sb
        .from('crm_tasks')
        .update({ done: true, done_at: new Date().toISOString() })
        .eq('id', task.id)
        .eq('agent_id', profileId);
      if (doneError) return NextResponse.json({ error: doneError.message }, { status: 500 });
      if (!task.followup_enrolment_id) {
        return NextResponse.json({ task_id: task.id, noop: true, reason: 'Not a sequence reminder — just marked done.' });
      }
      const { data: enrRow, error: enrError } = await sb
        .from('lead_sequence_enrolments')
        .select('id, lead_id, sequence_id, agent_profile_id, current_step, next_due_at, status, enrolled_at')
        .eq('id', task.followup_enrolment_id)
        .eq('agent_profile_id', profileId)
        .maybeSingle();
      if (enrError) return NextResponse.json({ error: enrError.message }, { status: 500 });
      if (!enrRow) return NextResponse.json({ task_id: task.id, noop: true, reason: 'Enrolment not found.' });
      const enrolment = enrRow as FollowupEnrolment;
      const sequences = await loadSequences(sb, profileId);
      const sequence = sequences.find((s) => s.id === enrolment.sequence_id);
      const result = advanceEnrolment(enrolment, sequence ? sequence.steps : [], new Date());
      if (result.kind === 'advanced') {
        const { error } = await sb
          .from('lead_sequence_enrolments')
          .update({ current_step: result.next_step, next_due_at: result.next_due_at })
          .eq('id', enrolment.id)
          .eq('status', 'active');
        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
        return NextResponse.json({ task_id: task.id, advanced: { next_step: result.next_step, next_due_at: result.next_due_at } });
      }
      if (result.kind === 'done') {
        const { error } = await sb
          .from('lead_sequence_enrolments')
          .update({ status: 'done' })
          .eq('id', enrolment.id)
          .eq('status', 'active');
        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
        return NextResponse.json({ task_id: task.id, done: true });
      }
      return NextResponse.json({ task_id: task.id, noop: true, reason: result.reason });
    }

    return NextResponse.json(
      { error: 'Unknown action. Use create_sequence, update_sequence, enrol, pause, resume or complete_task.' },
      { status: 400 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sequence request failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
