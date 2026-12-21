// Findle Experts — Follow-up sequences engine, CRM item 2 (2026-11-26).
//
// PURE functions only: no DB calls, no I/O, no dates taken from the
// environment (callers pass `now`). Unit-testable with synthetic data.
// The runner (lib/sequences-runner.ts) feeds these functions real
// rows; the engine never sees a live table itself.
//
// WHAT A SEQUENCE NEVER DOES: a sequence never sends anything. The
// only thing a due step produces is a public.crm_tasks row (a
// reminder for the agent). The agent writes and sends in their own
// words. There is no message, email, or notification call anywhere
// on this path — planMaterialisation returns task descriptors only,
// and the runner inserts crm_tasks rows only.
//
// HARD RULES baked in here:
//   * CONSENT GATE: a lead is enrolled automatically ONLY when
//     contact_consent is true. Consent-false rows are never enrolled.
//   * ONE ACTIVE ENROLMENT PER LEAD: enrolment refuses when the lead
//     already has an active enrolment (the database enforces it too
//     with a partial unique index).
//   * ONE ACTIVE SEQUENCE PER AGENT: pickSequenceForAgent returns the
//     agent's active sequence, else the HQ default, else null.
//   * PAUSED enrolments create no tasks until resumed.
//   * DUE DATE: next_due_at = enrolled_at + current step's day_offset.
//     A step is due when next_due_at is at or before `now`.
//   * ADVANCE: completing the task for step N moves the enrolment to
//     step N+1 (or marks it done after the last step). A step with an
//     open task is never materialised twice.

export type SequenceChannel = 'call' | 'whatsapp' | 'text' | 'email';

export const SEQUENCE_CHANNELS: SequenceChannel[] = ['call', 'whatsapp', 'text', 'email'];

export const CHANNEL_LABELS: Record<SequenceChannel, string> = {
  call: 'Call',
  whatsapp: 'WhatsApp',
  text: 'Text',
  email: 'Email',
};

/** A sequence row as the engine needs it (subset of public.followup_sequences). */
export type FollowupSequence = {
  id: string;
  agent_profile_id: string | null;
  name: string;
  is_active: boolean;
};

/** A step row as the engine needs it (subset of public.followup_sequence_steps). */
export type FollowupSequenceStep = {
  id: string;
  sequence_id: string;
  day_offset: number;
  channel: SequenceChannel;
  suggested_text: string;
  sort_order: number;
};

/** An enrolment row as the engine needs it (subset of public.lead_sequence_enrolments). */
export type FollowupEnrolment = {
  id: string;
  lead_id: string;
  sequence_id: string;
  agent_profile_id: string;
  current_step: number;
  next_due_at: string | null;
  status: 'active' | 'paused' | 'done';
  enrolled_at: string;
};

/** A lead row as the engine needs it for enrolment (subset of public.leads). */
export type FollowupLead = {
  id: string;
  agent_id: string | null;
  contact_consent: boolean | null;
  target_property: string | null;
};

/** An open (not done) reminder task for a sequence step. */
export type FollowupTaskRef = {
  id: string;
  followup_enrolment_id: string | null;
  followup_step_index: number | null;
  done: boolean;
};

/** One reminder task the runner should create. A task only — never a message. */
export type PlannedTask = {
  lead_id: string;
  agent_profile_id: string;
  enrolment_id: string;
  step_index: number;
  channel: SequenceChannel;
  suggested_text: string;
  title: string;
  /** YYYY-MM-DD (Toronto calendar date the task is due). */
  due_date: string;
};

export type MaterialisationPlan = {
  tasks: PlannedTask[];
  /** Enrolments skipped because their current step already has an open task. */
  already_has_task: string[];
  /** Enrolments skipped because they are paused (or done). */
  not_active: string[];
};

export const MAX_STEPS_PER_SEQUENCE = 10;
export const MAX_DAY_OFFSET = 90;
export const MAX_NAME_CHARS = 100;
export const MAX_SUGGESTED_TEXT_CHARS = 500;

// ---------------------------------------------------------------------------
// Due dates
// ---------------------------------------------------------------------------

/** enrolled_at + day_offset days. Pure date math; callers pass both inputs. */
export function computeDueDate(enrolledAt: Date, dayOffset: number): Date {
  return new Date(enrolledAt.getTime() + dayOffset * 24 * 60 * 60 * 1000);
}

/** YYYY-MM-DD in America/Toronto for a timestamp (the date a task shows as due). */
export function torontoDate(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

// ---------------------------------------------------------------------------
// Sequence picking + consent gate
// ---------------------------------------------------------------------------

/** The hard consent gate for automatic enrolment: consent must be exactly true. */
export function isEnrollableLead(lead: FollowupLead): boolean {
  return lead.contact_consent === true;
}

/**
 * Pick the sequence a lead is enrolled into: the agent's active
 * sequence when they have one, else the HQ default (owner NULL),
 * else null (no sequence to enrol into). `sequences` are the
 * agent's own rows plus the HQ default row.
 */
export function pickSequenceForAgent(
  sequences: FollowupSequence[],
  hqDefault: FollowupSequence | null,
): FollowupSequence | null {
  const own = sequences.find((s) => s.agent_profile_id !== null && s.is_active);
  if (own) return own;
  if (hqDefault && hqDefault.is_active) return hqDefault;
  return null;
}

/** Steps for one sequence, in the order the agent sees them. */
export function stepsForSequence(
  sequenceId: string,
  allSteps: FollowupSequenceStep[],
): FollowupSequenceStep[] {
  return allSteps
    .filter((s) => s.sequence_id === sequenceId)
    .sort((a, b) => a.sort_order - b.sort_order || a.day_offset - b.day_offset);
}

// ---------------------------------------------------------------------------
// Task titles (reminders only — the wording inside is a suggestion)
// ---------------------------------------------------------------------------

/** "Call: <suggested wording>" — the crm_tasks title for a due step. */
export function taskTitleForStep(step: FollowupSequenceStep, leadLabel: string | null): string {
  const label = leadLabel ? ` — ${leadLabel}` : '';
  return `${CHANNEL_LABELS[step.channel]} follow-up${label}: ${step.suggested_text}`;
}

// ---------------------------------------------------------------------------
// Materialisation (pure plan: which tasks a run should create)
// ---------------------------------------------------------------------------

/**
 * Plan the reminder tasks for a run. Only ACTIVE enrolments whose
 * current step is due (next_due_at <= now) and that have no open
 * task for that step get a task. Paused/done enrolments and steps
 * with an open task are reported as skipped, never duplicated.
 * Returns descriptors only — creating the rows is the runner's job,
 * and nothing here (or there) sends a message.
 */
export function planMaterialisation(
  enrolments: FollowupEnrolment[],
  stepsBySequence: Map<string, FollowupSequenceStep[]>,
  openTasks: FollowupTaskRef[],
  leadLabels: Map<string, string | null>,
  now: Date,
): MaterialisationPlan {
  const tasks: PlannedTask[] = [];
  const alreadyHasTask: string[] = [];
  const notActive: string[] = [];

  const openStepKeys = new Set(
    openTasks
      .filter((t) => !t.done && t.followup_enrolment_id !== null && t.followup_step_index !== null)
      .map((t) => `${t.followup_enrolment_id}:${t.followup_step_index}`),
  );

  for (const enrolment of enrolments) {
    if (enrolment.status !== 'active') {
      notActive.push(enrolment.id);
      continue;
    }
    const steps = stepsBySequence.get(enrolment.sequence_id) || [];
    const step = steps[enrolment.current_step];
    if (!step) {
      // No step at this index (sequence shortened after enrolment):
      // nothing to materialise; the runner marks it done.
      notActive.push(enrolment.id);
      continue;
    }
    if (!enrolment.next_due_at) continue;
    if (new Date(enrolment.next_due_at).getTime() > now.getTime()) continue;
    if (openStepKeys.has(`${enrolment.id}:${enrolment.current_step}`)) {
      alreadyHasTask.push(enrolment.id);
      continue;
    }
    tasks.push({
      lead_id: enrolment.lead_id,
      agent_profile_id: enrolment.agent_profile_id,
      enrolment_id: enrolment.id,
      step_index: enrolment.current_step,
      channel: step.channel,
      suggested_text: step.suggested_text,
      title: taskTitleForStep(step, leadLabels.get(enrolment.lead_id) ?? null),
      due_date: torontoDate(enrolment.next_due_at),
    });
  }
  return { tasks, already_has_task: alreadyHasTask, not_active: notActive };
}

// ---------------------------------------------------------------------------
// Advance on complete
// ---------------------------------------------------------------------------

export type AdvanceResult =
  | {
      kind: 'advanced';
      enrolment_id: string;
      next_step: number;
      next_due_at: string;
    }
  | { kind: 'done'; enrolment_id: string }
  | { kind: 'noop'; enrolment_id: string; reason: string };

/**
 * Advance an enrolment after its current step's task is completed.
 * Moves to the next step (next_due_at = enrolled_at + next step's
 * day_offset) or marks the enrolment done after the last step.
 * Paused enrolments do not advance; an enrolment past its last step
 * is marked done.
 */
export function advanceEnrolment(
  enrolment: FollowupEnrolment,
  steps: FollowupSequenceStep[],
  now: Date,
): AdvanceResult {
  if (enrolment.status === 'paused') {
    return { kind: 'noop', enrolment_id: enrolment.id, reason: 'Enrolment is paused.' };
  }
  if (enrolment.status === 'done') {
    return { kind: 'noop', enrolment_id: enrolment.id, reason: 'Enrolment is already done.' };
  }
  const ordered = [...steps].sort((a, b) => a.sort_order - b.sort_order || a.day_offset - b.day_offset);
  const nextStep = enrolment.current_step + 1;
  if (nextStep >= ordered.length) {
    return { kind: 'done', enrolment_id: enrolment.id };
  }
  const next = ordered[nextStep];
  const due = computeDueDate(new Date(enrolment.enrolled_at), next.day_offset);
  // A next step whose due date already passed is due immediately;
  // the runner materialises it on the next run (never backdated).
  void now;
  return {
    kind: 'advanced',
    enrolment_id: enrolment.id,
    next_step: nextStep,
    next_due_at: due.toISOString(),
  };
}

/** True when an enrolment's current step is due at `now`. */
export function isEnrolmentDue(enrolment: FollowupEnrolment, now: Date): boolean {
  if (enrolment.status !== 'active') return false;
  if (!enrolment.next_due_at) return false;
  return new Date(enrolment.next_due_at).getTime() <= now.getTime();
}

// ---------------------------------------------------------------------------
// Validation (server-enforced, plain-English errors)
// ---------------------------------------------------------------------------

export type SequenceStepInput = {
  dayOffset: number;
  channel: string;
  suggestedText: string;
};

export type SequenceInput = {
  name: string;
  steps: SequenceStepInput[];
  isActive: boolean;
};

export function validateSequenceInput(body: Record<string, unknown>): {
  error?: string;
  sequence?: SequenceInput;
} {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) return { error: 'Give the sequence a name.' };
  if (name.length > MAX_NAME_CHARS) return { error: 'The name must be 100 characters or fewer.' };
  if (typeof body.isActive !== 'boolean') return { error: 'isActive must be true or false.' };
  const steps = body.steps;
  if (!Array.isArray(steps) || steps.length === 0) {
    return { error: 'Add at least one step to the sequence.' };
  }
  if (steps.length > MAX_STEPS_PER_SEQUENCE) {
    return { error: `A sequence has at most ${MAX_STEPS_PER_SEQUENCE} steps.` };
  }
  const cleanSteps: SequenceStepInput[] = [];
  for (const raw of steps as Array<Record<string, unknown>>) {
    const dayOffset = raw.dayOffset;
    if (typeof dayOffset !== 'number' || !Number.isInteger(dayOffset) || dayOffset < 0 || dayOffset > MAX_DAY_OFFSET) {
      return { error: 'Each step needs a day from 0 to 90.' };
    }
    const channel = raw.channel;
    if (typeof channel !== 'string' || !(SEQUENCE_CHANNELS as string[]).includes(channel)) {
      return { error: 'Each step needs a channel: call, WhatsApp, text or email.' };
    }
    const suggestedText = typeof raw.suggestedText === 'string' ? raw.suggestedText.trim() : '';
    if (!suggestedText) return { error: 'Each step needs suggested wording.' };
    if (suggestedText.length > MAX_SUGGESTED_TEXT_CHARS) {
      return { error: 'Suggested wording must be 500 characters or fewer.' };
    }
    cleanSteps.push({ dayOffset, channel: channel as SequenceChannel, suggestedText });
  }
  // Steps must be in day order (ties keep the given order).
  for (let i = 1; i < cleanSteps.length; i += 1) {
    if (cleanSteps[i].dayOffset < cleanSteps[i - 1].dayOffset) {
      return { error: 'List the steps in day order, earliest first.' };
    }
  }
  return { sequence: { name, steps: cleanSteps, isActive: body.isActive } };
}
