// Findle Experts — Follow-up sequences engine unit tests, CRM item 2.
// SYNTHETIC data only: no live rows, no live Auth, no network.
// Covers: sequence picking (agent's active else HQ default), due
// computation day 1/3/7, advance creating the next task and marking
// done at the end, pause stopping materialisation, the consent gate,
// one-active-enrolment planning (no duplicate task), and the
// never-sends guarantee (materialisation returns task descriptors
// only; the runner inserts crm_tasks rows and nothing else).
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  advanceEnrolment,
  computeDueDate,
  isEnrolmentDue,
  isEnrollableLead,
  pickSequenceForAgent,
  planMaterialisation,
  taskTitleForStep,
  validateSequenceInput,
  type FollowupEnrolment,
  type FollowupSequence,
  type FollowupSequenceStep,
} from '../lib/followup-sequences';

const NOW = new Date('2026-11-26T19:00:00Z');
const ENROLLED_AT = new Date('2026-11-26T15:00:00Z');

const HQ_SEQ: FollowupSequence = {
  id: 'hq-seq-id',
  agent_profile_id: null,
  name: 'First-week follow-up',
  is_active: true,
};

const AGENT_SEQ: FollowupSequence = {
  id: 'agent-seq-id',
  agent_profile_id: 'agent-profile-id',
  name: 'My follow-up',
  is_active: true,
};

function hqSteps(): FollowupSequenceStep[] {
  return [
    { id: 'step-1', sequence_id: 'hq-seq-id', day_offset: 1, channel: 'call', suggested_text: 'Day 1 call wording.', sort_order: 0 },
    { id: 'step-2', sequence_id: 'hq-seq-id', day_offset: 3, channel: 'whatsapp', suggested_text: 'Day 3 message wording.', sort_order: 1 },
    { id: 'step-3', sequence_id: 'hq-seq-id', day_offset: 7, channel: 'email', suggested_text: 'Day 7 email wording.', sort_order: 2 },
  ];
}

function enrolment(overrides: Partial<FollowupEnrolment> = {}): FollowupEnrolment {
  return {
    id: 'enrolment-id',
    lead_id: 'lead-id',
    sequence_id: 'hq-seq-id',
    agent_profile_id: 'hq-profile-id',
    current_step: 0,
    next_due_at: computeDueDate(ENROLLED_AT, 1).toISOString(),
    status: 'active',
    enrolled_at: ENROLLED_AT.toISOString(),
    ...overrides,
  };
}

describe('sequence picking — agent active else HQ default', () => {
  it('picks the agent sequence when the agent has an active one', () => {
    expect(pickSequenceForAgent([AGENT_SEQ], HQ_SEQ)).toBe(AGENT_SEQ);
  });

  it('falls back to the HQ default when the agent has no active sequence', () => {
    const inactive: FollowupSequence = { ...AGENT_SEQ, is_active: false };
    expect(pickSequenceForAgent([inactive], HQ_SEQ)).toBe(HQ_SEQ);
  });

  it('returns null when there is no agent sequence and no HQ default', () => {
    expect(pickSequenceForAgent([], null)).toBeNull();
  });

  it('ignores an inactive HQ default', () => {
    expect(pickSequenceForAgent([], { ...HQ_SEQ, is_active: false })).toBeNull();
  });
});

describe('due computation — day 1 / 3 / 7', () => {
  it('day 1 is enrolled_at + 1 day', () => {
    expect(computeDueDate(ENROLLED_AT, 1).toISOString()).toBe('2026-11-27T15:00:00.000Z');
  });

  it('day 3 is enrolled_at + 3 days', () => {
    expect(computeDueDate(ENROLLED_AT, 3).toISOString()).toBe('2026-11-29T15:00:00.000Z');
  });

  it('day 7 is enrolled_at + 7 days', () => {
    expect(computeDueDate(ENROLLED_AT, 7).toISOString()).toBe('2026-12-03T15:00:00.000Z');
  });

  it('a step is due when next_due_at is at or before now', () => {
    expect(isEnrolmentDue(enrolment({ next_due_at: NOW.toISOString() }), NOW)).toBe(true);
    expect(isEnrolmentDue(enrolment({ next_due_at: '2026-11-27T15:00:00Z' }), NOW)).toBe(false);
  });

  it('a paused enrolment is never due', () => {
    expect(isEnrolmentDue(enrolment({ status: 'paused' }), NOW)).toBe(false);
  });
});

describe('consent gate', () => {
  it('consent-true leads are enrollable', () => {
    expect(isEnrollableLead({ id: 'l', agent_id: null, contact_consent: true, target_property: null })).toBe(true);
  });

  it('consent-false and consent-null leads are never enrollable', () => {
    expect(isEnrollableLead({ id: 'l', agent_id: null, contact_consent: false, target_property: null })).toBe(false);
    expect(isEnrollableLead({ id: 'l', agent_id: null, contact_consent: null, target_property: null })).toBe(false);
  });
});

describe('advance on complete', () => {
  it('completing step 0 advances to step 1, due day 3', () => {
    const result = advanceEnrolment(enrolment({ current_step: 0 }), hqSteps(), NOW);
    expect(result.kind).toBe('advanced');
    if (result.kind !== 'advanced') throw new Error('expected advanced');
    expect(result.next_step).toBe(1);
    expect(result.next_due_at).toBe('2026-11-29T15:00:00.000Z');
  });

  it('completing step 1 advances to step 2, due day 7', () => {
    const result = advanceEnrolment(enrolment({ current_step: 1 }), hqSteps(), NOW);
    expect(result.kind).toBe('advanced');
    if (result.kind !== 'advanced') throw new Error('expected advanced');
    expect(result.next_step).toBe(2);
    expect(result.next_due_at).toBe('2026-12-03T15:00:00.000Z');
  });

  it('completing the last step marks the enrolment done', () => {
    const result = advanceEnrolment(enrolment({ current_step: 2 }), hqSteps(), NOW);
    expect(result.kind).toBe('done');
  });

  it('a paused enrolment does not advance', () => {
    const result = advanceEnrolment(enrolment({ status: 'paused' }), hqSteps(), NOW);
    expect(result.kind).toBe('noop');
  });

  it('an already-done enrolment does not advance', () => {
    const result = advanceEnrolment(enrolment({ status: 'done' }), hqSteps(), NOW);
    expect(result.kind).toBe('noop');
  });
});

describe('materialisation planning', () => {
  const stepsBySequence = new Map([['hq-seq-id', hqSteps()]]);
  const labels = new Map([['lead-id', 'Sunstone Towns']]);

  it('creates a task for a due active enrolment, with the step wording in the title', () => {
    const plan = planMaterialisation(
      [enrolment({ next_due_at: '2026-11-26T16:00:00Z' })],
      stepsBySequence,
      [],
      labels,
      NOW,
    );
    expect(plan.tasks).toHaveLength(1);
    expect(plan.tasks[0].step_index).toBe(0);
    expect(plan.tasks[0].channel).toBe('call');
    expect(plan.tasks[0].title).toContain('Day 1 call wording.');
    expect(plan.tasks[0].title).toContain('Sunstone Towns');
    expect(plan.tasks[0].due_date).toBe('2026-11-26');
  });

  it('creates no task before the step is due', () => {
    const plan = planMaterialisation([enrolment()], stepsBySequence, [], labels, NOW);
    expect(plan.tasks).toHaveLength(0);
  });

  it('pause stops materialisation', () => {
    const plan = planMaterialisation(
      [enrolment({ status: 'paused', next_due_at: '2026-11-26T16:00:00Z' })],
      stepsBySequence,
      [],
      labels,
      NOW,
    );
    expect(plan.tasks).toHaveLength(0);
    expect(plan.not_active).toContain('enrolment-id');
  });

  it('never creates a second task while one is open for the step', () => {
    const plan = planMaterialisation(
      [enrolment({ next_due_at: '2026-11-26T16:00:00Z' })],
      stepsBySequence,
      [{ id: 'task-1', followup_enrolment_id: 'enrolment-id', followup_step_index: 0, done: false }],
      labels,
      NOW,
    );
    expect(plan.tasks).toHaveLength(0);
    expect(plan.already_has_task).toContain('enrolment-id');
  });

  it('a done task for the step does not block the next run (advance handles it)', () => {
    const plan = planMaterialisation(
      [enrolment({ next_due_at: '2026-11-26T16:00:00Z' })],
      stepsBySequence,
      [{ id: 'task-1', followup_enrolment_id: 'enrolment-id', followup_step_index: 0, done: true }],
      labels,
      NOW,
    );
    expect(plan.tasks).toHaveLength(1);
  });
});

describe('task titles', () => {
  it('names the channel and the suggested wording', () => {
    const title = taskTitleForStep(hqSteps()[1], 'Maya Towns');
    expect(title).toBe('WhatsApp follow-up — Maya Towns: Day 3 message wording.');
  });
});

describe('sequence input validation', () => {
  it('accepts a valid 1/3/7 sequence', () => {
    const result = validateSequenceInput({
      name: 'First-week follow-up',
      isActive: true,
      steps: [
        { dayOffset: 1, channel: 'call', suggestedText: 'Call them.' },
        { dayOffset: 3, channel: 'whatsapp', suggestedText: 'Message them.' },
        { dayOffset: 7, channel: 'email', suggestedText: 'Email them.' },
      ],
    });
    expect(result.error).toBeUndefined();
    expect(result.sequence?.steps).toHaveLength(3);
  });

  it('rejects an empty name, no steps, a bad channel, and out-of-order days', () => {
    expect(validateSequenceInput({ name: ' ', isActive: true, steps: [{ dayOffset: 1, channel: 'call', suggestedText: 'x' }] }).error).toBeTruthy();
    expect(validateSequenceInput({ name: 'Ok', isActive: true, steps: [] }).error).toBeTruthy();
    expect(validateSequenceInput({ name: 'Ok', isActive: true, steps: [{ dayOffset: 1, channel: 'smoke-signal', suggestedText: 'x' }] }).error).toBeTruthy();
    expect(validateSequenceInput({ name: 'Ok', isActive: true, steps: [
      { dayOffset: 3, channel: 'call', suggestedText: 'x' },
      { dayOffset: 1, channel: 'call', suggestedText: 'y' },
    ] }).error).toBeTruthy();
    expect(validateSequenceInput({ name: 'Ok', isActive: true, steps: [{ dayOffset: 91, channel: 'call', suggestedText: 'x' }] }).error).toBeTruthy();
  });

  it('rejects more than 10 steps', () => {
    const steps = Array.from({ length: 11 }, (_, i) => ({ dayOffset: i, channel: 'call', suggestedText: 'x' }));
    expect(validateSequenceInput({ name: 'Ok', isActive: true, steps }).error).toMatch(/10/);
  });
});

describe('a sequence never sends', () => {
  it('materialisation returns task descriptors only — no message, email or recipient fields', () => {
    const plan = planMaterialisation(
      [enrolment({ next_due_at: '2026-11-26T16:00:00Z' })],
      new Map([['hq-seq-id', hqSteps()]]),
      [],
      new Map([['lead-id', 'Sunstone Towns']]),
      NOW,
    );
    expect(plan.tasks).toHaveLength(1);
    const keys = Object.keys(plan.tasks[0]).sort();
    expect(keys).toEqual([
      'agent_profile_id',
      'channel',
      'due_date',
      'enrolment_id',
      'lead_id',
      'step_index',
      'suggested_text',
      'title',
    ]);
  });

  it('the engine and runner sources contain no messaging or email send on the materialise path', () => {
    for (const file of ['lib/followup-sequences.ts', 'lib/sequences-runner.ts']) {
      const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
      expect(src).not.toMatch(/whatsapp_messages/);
      expect(src).not.toMatch(/resend|twilio|sendgrid|nodemailer/i);
      expect(src).not.toMatch(/sendMessage|sendEmail|sendSms/i);
      // The only table the runner writes is crm_tasks (+ enrolment rows).
      expect(src).not.toMatch(/\.from\('(leads|whatsapp_messages)'\)\.insert/);
    }
  });
});
