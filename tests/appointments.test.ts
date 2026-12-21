// Findle Experts — Appointments engine tests, CRM item 4 (2026-11-26).
// Synthetic data only. No DB calls, no live rows, no real leads.
import { describe, expect, it } from 'vitest';
import {
  appointmentCompletion,
  bucketAppointments,
  canCreateForLead,
  findOverlaps,
  reminderTaskFor,
  typeLabel,
  validateCreate,
  validateTransition,
  validateUpdate,
  visibleAppointments,
  type AppointmentRow,
  type AppointmentView,
} from '../lib/appointments';
import { computeAgentReport, type ReportingInput } from '../lib/agent-reporting';

const AGENT_A = '11111111-1111-4111-8111-111111111111';
const AGENT_B = '22222222-2222-4222-8222-222222222222';
const LEAD_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const LEAD_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function appt(over: Partial<AppointmentRow> = {}): AppointmentRow {
  return {
    id: 'appt-1',
    lead_id: LEAD_1,
    agent_profile_id: AGENT_A,
    scheduled_at: '2026-11-27T15:00:00-05:00',
    duration_minutes: 30,
    type: 'call',
    location_text: null,
    status: 'scheduled',
    notes: null,
    created_at: '2026-11-26T10:00:00-05:00',
    updated_at: '2026-11-26T10:00:00-05:00',
    ...over,
  };
}

function view(over: Partial<AppointmentView> = {}): AppointmentView {
  return { ...appt(over), lead_name: 'Priya Sharma', ...over } as AppointmentView;
}

// Toronto "today" for the bucket tests: 2026-11-26. Now: 2026-11-26 12:00 EST.
const TODAY = '2026-11-26';
const NOW = new Date('2026-11-26T12:00:00-05:00');

describe('bucketAppointments — today / upcoming / needs a new time', () => {
  it('puts a later-today appointment in Today, a later date in Upcoming', () => {
    const rows = [
      view({ id: 'a1', scheduled_at: '2026-11-26T15:00:00-05:00' }),
      view({ id: 'a2', scheduled_at: '2026-11-28T10:00:00-05:00' }),
    ];
    const b = bucketAppointments(rows, TODAY, NOW);
    expect(b.today.map((r) => r.id)).toEqual(['a1']);
    expect(b.upcoming.map((r) => r.id)).toEqual(['a2']);
    expect(b.needsNewTime).toEqual([]);
    expect(b.done).toEqual([]);
  });

  it('puts a scheduled appointment whose window has ended in Needs a new time', () => {
    const rows = [
      view({ id: 'a1', scheduled_at: '2026-11-26T10:00:00-05:00', duration_minutes: 30 }),
      view({ id: 'a2', scheduled_at: '2026-11-24T10:00:00-05:00' }),
    ];
    const b = bucketAppointments(rows, TODAY, NOW);
    expect(b.needsNewTime.map((r) => r.id)).toEqual(['a2', 'a1']);
    expect(b.today).toEqual([]);
  });

  it('puts completed / cancelled / no-show in Done, newest first', () => {
    const rows = [
      view({ id: 'a1', status: 'completed', scheduled_at: '2026-11-25T10:00:00-05:00' }),
      view({ id: 'a2', status: 'cancelled', scheduled_at: '2026-11-26T09:00:00-05:00' }),
      view({ id: 'a3', status: 'no-show', scheduled_at: '2026-11-20T10:00:00-05:00' }),
    ];
    const b = bucketAppointments(rows, TODAY, NOW);
    expect(b.done.map((r) => r.id)).toEqual(['a2', 'a1', 'a3']);
  });

  it('sorts Today and Upcoming earliest first', () => {
    const rows = [
      view({ id: 'a2', scheduled_at: '2026-11-28T14:00:00-05:00' }),
      view({ id: 'a1', scheduled_at: '2026-11-28T09:00:00-05:00' }),
    ];
    const b = bucketAppointments(rows, TODAY, NOW);
    expect(b.upcoming.map((r) => r.id)).toEqual(['a1', 'a2']);
  });
});

describe('findOverlaps — warn, never block', () => {
  it('finds a scheduled appointment whose window intersects the candidate', () => {
    const existing = [appt({ id: 'e1', scheduled_at: '2026-11-27T15:15:00-05:00' })];
    const clashes = findOverlaps(
      { scheduled_at: '2026-11-27T15:00:00-05:00', duration_minutes: 30 },
      existing,
      AGENT_A,
    );
    expect(clashes.map((r) => r.id)).toEqual(['e1']);
  });

  it('does not clash with a back-to-back appointment (end == start)', () => {
    const existing = [appt({ id: 'e1', scheduled_at: '2026-11-27T15:30:00-05:00' })];
    expect(
      findOverlaps({ scheduled_at: '2026-11-27T15:00:00-05:00', duration_minutes: 30 }, existing, AGENT_A),
    ).toEqual([]);
  });

  it('ignores cancelled / completed / no-show rows and other agents', () => {
    const existing = [
      appt({ id: 'e1', status: 'cancelled' }),
      appt({ id: 'e2', status: 'completed' }),
      appt({ id: 'e3', status: 'no-show' }),
      appt({ id: 'e4', agent_profile_id: AGENT_B }),
    ];
    expect(
      findOverlaps({ scheduled_at: '2026-11-27T15:00:00-05:00', duration_minutes: 30 }, existing, AGENT_A),
    ).toEqual([]);
  });
});

describe('validateCreate', () => {
  it('accepts a valid future booking', () => {
    expect(
      validateCreate({ leadId: LEAD_1, scheduledAt: '2026-11-27T15:00:00-05:00', type: 'call' }, NOW),
    ).toEqual([]);
  });

  it('rejects a past time, a bad type, and a bad duration', () => {
    const errors = validateCreate(
      { leadId: LEAD_1, scheduledAt: '2026-11-25T15:00:00-05:00', type: 'smoke-signal', durationMinutes: 5 },
      NOW,
    );
    expect(errors.length).toBe(3);
  });

  it('rejects a missing lead and an unparseable time', () => {
    const errors = validateCreate({ leadId: '', scheduledAt: 'not-a-date' }, NOW);
    expect(errors.length).toBe(2);
  });
});

describe('validateTransition — status rules', () => {
  it('allows completing a past scheduled appointment', () => {
    expect(validateTransition(appt({ scheduled_at: '2026-11-26T10:00:00-05:00' }), 'complete', NOW)).toBeNull();
  });

  it('rejects completing a future appointment', () => {
    expect(validateTransition(appt(), 'complete', NOW)).toMatch(/future/);
  });

  it('rejects completing an already-completed appointment', () => {
    expect(validateTransition(appt({ status: 'completed' }), 'complete', NOW)).toMatch(/Only a scheduled/);
  });

  it('rejects cancelling a completed appointment', () => {
    expect(validateTransition(appt({ status: 'completed' }), 'cancel', NOW)).toMatch(/Only a scheduled/);
  });

  it('allows cancelling and no-show from scheduled; no-show only after the time has passed', () => {
    expect(validateTransition(appt(), 'cancel', NOW)).toBeNull();
    expect(validateTransition(appt(), 'no-show', NOW)).toMatch(/not happened yet/);
    expect(
      validateTransition(appt({ scheduled_at: '2026-11-26T10:00:00-05:00' }), 'no-show', NOW),
    ).toBeNull();
  });

  it('allows rescheduling a no-show (the rebook path) but not a completed one', () => {
    expect(validateTransition(appt({ status: 'no-show' }), 'reschedule', NOW)).toBeNull();
    expect(validateTransition(appt({ status: 'completed' }), 'reschedule', NOW)).toMatch(/Only a scheduled/);
    expect(validateTransition(appt({ status: 'cancelled' }), 'reschedule', NOW)).toMatch(/Only a scheduled/);
  });
});

describe('validateUpdate — a completed appointment keeps only its notes editable', () => {
  it('allows a notes-only edit on a completed appointment', () => {
    expect(validateUpdate(appt({ status: 'completed' }), { notes: 'Called, left voicemail.' }, NOW)).toEqual([]);
  });

  it('rejects time / location edits on a completed appointment', () => {
    const errors = validateUpdate(
      appt({ status: 'completed' }),
      { scheduledAt: '2026-11-28T10:00:00-05:00', locationText: 'Office' },
      NOW,
    );
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.join(' ')).toMatch(/Only the notes/);
  });

  it('allows rescheduling a scheduled appointment to a future time', () => {
    expect(
      validateUpdate(appt(), { scheduledAt: '2026-11-28T10:00:00-05:00' }, NOW),
    ).toEqual([]);
  });

  it('rejects rescheduling to the past', () => {
    expect(validateUpdate(appt(), { scheduledAt: '2026-11-25T10:00:00-05:00' }, NOW).join(' ')).toMatch(/past/);
  });
});

describe('reminderTaskFor — one reminder per appointment', () => {
  it('titles the task by type and lead name, due on the Toronto date', () => {
    const task = reminderTaskFor({ scheduled_at: '2026-11-27T15:00:00-05:00', type: 'call' }, 'Priya Sharma');
    expect(task).toEqual({ title: 'Call with Priya Sharma', due_date: '2026-11-27', priority: 'Normal' });
  });

  it('labels showing and video types in plain English', () => {
    expect(typeLabel('showing')).toBe('Showing');
    expect(typeLabel('video')).toBe('Video call');
    expect(
      reminderTaskFor({ scheduled_at: '2026-11-27T15:00:00-05:00', type: 'showing' }, 'Priya Sharma').title,
    ).toBe('Showing with Priya Sharma');
  });

  it('falls back to "lead" when the name is missing', () => {
    expect(
      reminderTaskFor({ scheduled_at: '2026-11-27T15:00:00-05:00', type: 'call' }, null).title,
    ).toBe('Call with lead');
  });
});

describe('agent isolation', () => {
  it('canCreateForLead requires the lead to belong to the agent (or admin)', () => {
    expect(canCreateForLead({ id: LEAD_1, agent_id: AGENT_A, full_name: 'A' }, AGENT_A)).toBe(true);
    expect(canCreateForLead({ id: LEAD_1, agent_id: AGENT_A, full_name: 'A' }, AGENT_B)).toBe(false);
    expect(canCreateForLead({ id: LEAD_1, agent_id: AGENT_A, full_name: 'A' }, AGENT_B, true)).toBe(true);
    expect(canCreateForLead({ id: LEAD_1, agent_id: null, full_name: 'A' }, AGENT_A)).toBe(false);
    expect(canCreateForLead(null, AGENT_A)).toBe(false);
  });

  it('visibleAppointments drops agent B rows from agent A lists (admin sees all)', () => {
    const rows = [
      view({ id: 'a1', agent_profile_id: AGENT_A }),
      view({ id: 'a2', agent_profile_id: AGENT_B }),
    ];
    expect(visibleAppointments(rows, AGENT_A).map((r) => r.id)).toEqual(['a1']);
    expect(visibleAppointments(rows, AGENT_B).map((r) => r.id)).toEqual(['a2']);
    expect(visibleAppointments(rows, AGENT_A, true).map((r) => r.id)).toEqual(['a1', 'a2']);
  });
});

describe('appointmentCompletion — completion rate', () => {
  it('counts completed over non-cancelled; cancelled rows are excluded, not failures', () => {
    const rows = [
      appt({ status: 'completed' }),
      appt({ status: 'completed' }),
      appt({ status: 'no-show' }),
      appt({ status: 'cancelled' }),
      appt({ status: 'scheduled' }),
    ];
    expect(appointmentCompletion(rows)).toEqual({ total: 4, completed: 2, completionPct: 50 });
  });

  it('is 0% (never NaN) with no countable appointments', () => {
    expect(appointmentCompletion([])).toEqual({ total: 0, completed: 0, completionPct: 0 });
    expect(appointmentCompletion([appt({ status: 'cancelled' })])).toEqual({
      total: 0,
      completed: 0,
      completionPct: 0,
    });
  });
});

describe('reporting wire — appointments now read from the appointments table', () => {
  function baseInput(over: Partial<ReportingInput> = {}): ReportingInput {
    return {
      leads: [
        { id: LEAD_1, agent_id: AGENT_A, stage: 'Qualified', contact_consent: true, created_at: '2026-11-20T10:00:00-05:00' },
        { id: LEAD_2, agent_id: AGENT_B, stage: 'New', contact_consent: true, created_at: '2026-11-20T10:00:00-05:00' },
      ],
      deals: [],
      tasks: [],
      routingLog: [],
      enrolments: [],
      touches: [],
      today: TODAY,
      now: NOW,
      ...over,
    };
  }

  it('counts an agent’s non-cancelled appointments and their completion rate', () => {
    const input = baseInput({
      appointments: [
        { id: 'ap1', agent_profile_id: AGENT_A, lead_id: LEAD_1, status: 'scheduled' },
        { id: 'ap2', agent_profile_id: AGENT_A, lead_id: LEAD_1, status: 'completed' },
        { id: 'ap3', agent_profile_id: AGENT_A, lead_id: LEAD_1, status: 'cancelled' },
        { id: 'ap4', agent_profile_id: AGENT_B, lead_id: LEAD_2, status: 'completed' },
      ],
    });
    const report = computeAgentReport(AGENT_A, 'Agent A', input);
    expect(report.appointments).toBe(2);
    expect(report.appointmentsCompleted).toBe(1);
    expect(report.appointmentsCompletionPct).toBe(50);
  });

  it('is honestly 0 when no appointments are supplied (old inputs still work)', () => {
    const report = computeAgentReport(AGENT_A, 'Agent A', baseInput());
    expect(report.appointments).toBe(0);
    expect(report.appointmentsCompleted).toBe(0);
    expect(report.appointmentsCompletionPct).toBe(0);
  });

  it('never counts another agent’s appointments', () => {
    const input = baseInput({
      appointments: [
        { id: 'ap4', agent_profile_id: AGENT_B, lead_id: LEAD_2, status: 'completed' },
      ],
    });
    const report = computeAgentReport(AGENT_A, 'Agent A', input);
    expect(report.appointments).toBe(0);
  });
});
