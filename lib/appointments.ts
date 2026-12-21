// Findle Experts — Appointments engine, CRM item 4 (2026-11-26).
//
// PURE functions only: no DB calls, no I/O, no dates taken from the
// environment (callers pass `today` / `now`). Unit-testable with
// synthetic data. The API routes feed these functions real rows; the
// engine never sees a live table itself.
//
// RULES (the API routes enforce these server-side too; the engine is
// the single source of truth for what is valid):
//   * An appointment belongs to one agent and one lead. Creating one
//     requires the lead to belong to the calling agent (or admin).
//   * Overlap is a WARNING, never a hard block — an agent may
//     double-book deliberately. findOverlaps returns the clashing
//     scheduled appointments; the route still creates the row and
//     reports the clash.
//   * Status transitions:
//       scheduled -> completed (only once the time has arrived;
//         completing a future appointment is rejected)
//       scheduled -> cancelled / no-show
//       no-show -> scheduled (rebook with a new time — this is what
//         "Needs a new time" is for)
//       completed -> nothing except editing its notes
//       cancelled -> nothing except editing its notes
//   * A booking in the past is rejected (5-minute grace for clock skew).
//   * Duration is 15–240 minutes, default 30.
//   * One reminder task per appointment: the route creates a crm_tasks
//     row titled e.g. "Call with Priya Sharma", due on the
//     appointment's Toronto date. Completing the appointment marks
//     that task done; cancelling deletes it; a no-show leaves it open
//     so the agent still has to rebook.
//
// Tenancy: every function takes already-scoped rows. Agent isolation
// is enforced by the routes (agent_id scoping + RLS) AND by the
// engine's visibility filter — a row for agent B can never land in
// agent A's list, and the tests prove it.

/** Appointment types an agent can book. */
export const APPOINTMENT_TYPES = ['call', 'video', 'in-person', 'showing'] as const;
export type AppointmentType = (typeof APPOINTMENT_TYPES)[number];

/** Appointment statuses. */
export const APPOINTMENT_STATUSES = ['scheduled', 'completed', 'cancelled', 'no-show'] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** A lead row as the engine needs it (subset of public.leads). */
export type AppointmentLead = {
  id: string;
  agent_id: string | null;
  full_name: string | null;
};

/** An appointment row as the engine needs it (subset of public.appointments). */
export type AppointmentRow = {
  id: string;
  lead_id: string;
  agent_profile_id: string;
  scheduled_at: string;
  duration_minutes: number;
  type: AppointmentType | string;
  location_text: string | null;
  status: AppointmentStatus | string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

/** An appointment as the API returns it — the row plus the lead's name. */
export type AppointmentView = AppointmentRow & {
  lead_name: string | null;
};

/** The reminder task a new appointment creates (one per appointment). */
export type AppointmentReminderTask = {
  title: string;
  /** 'YYYY-MM-DD' in Toronto — the appointment's date. */
  due_date: string;
  priority: 'Normal';
};

export type AppointmentInput = {
  leadId: string;
  scheduledAt: string;
  durationMinutes?: number;
  type?: string;
  locationText?: string | null;
  notes?: string | null;
};

export type AppointmentBuckets = {
  /** Scheduled, dated today (Toronto). */
  today: AppointmentView[];
  /** Scheduled, dated after today. */
  upcoming: AppointmentView[];
  /** Scheduled, but the time has already passed — needs a new time. */
  needsNewTime: AppointmentView[];
  /** Completed, cancelled, or no-show. */
  done: AppointmentView[];
};

export type AppointmentCompletion = {
  /** Non-cancelled appointments. */
  total: number;
  completed: number;
  /** Completed / total as a %; 0 when total is 0. */
  completionPct: number;
};

const MIN_DURATION = 15;
const MAX_DURATION = 240;
const DEFAULT_DURATION = 30;
const PAST_GRACE_MS = 5 * 60 * 1000;

function torontoDateOf(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

/** % helper: 0 when the denominator is 0, rounded to 1 decimal. */
function pctOf(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

/** End of an appointment's window (start + duration). */
export function appointmentEndMs(appt: AppointmentRow): number {
  const duration = Number.isFinite(appt.duration_minutes) ? appt.duration_minutes : DEFAULT_DURATION;
  return new Date(appt.scheduled_at).getTime() + duration * 60 * 1000;
}

/**
 * Is this lead bookable by this caller? The lead must belong to the
 * agent. Admins (isAdmin) may book for any lead.
 */
export function canCreateForLead(
  lead: AppointmentLead | null | undefined,
  profileId: string,
  isAdmin = false,
): boolean {
  if (!lead) return false;
  if (isAdmin) return true;
  return lead.agent_id === profileId;
}

/** Validate a create payload. Returns plain-English errors (empty = valid). */
export function validateCreate(input: AppointmentInput, now: Date): string[] {
  const errors: string[] = [];
  if (!input.leadId) errors.push('Choose a lead for the appointment.');
  const startMs = new Date(input.scheduledAt).getTime();
  if (!input.scheduledAt || Number.isNaN(startMs)) {
    errors.push('Pick a date and time for the appointment.');
  } else if (startMs < now.getTime() - PAST_GRACE_MS) {
    errors.push('The appointment time is in the past. Pick a future time.');
  }
  const duration = input.durationMinutes ?? DEFAULT_DURATION;
  if (!Number.isInteger(duration) || duration < MIN_DURATION || duration > MAX_DURATION) {
    errors.push(`Duration must be ${MIN_DURATION}–${MAX_DURATION} minutes.`);
  }
  if (input.type !== undefined && !(APPOINTMENT_TYPES as readonly string[]).includes(input.type)) {
    errors.push(`Type must be one of: ${APPOINTMENT_TYPES.join(', ')}.`);
  }
  if (input.locationText !== undefined && input.locationText !== null && input.locationText.length > 500) {
    errors.push('Location must be 500 characters or fewer.');
  }
  if (input.notes !== undefined && input.notes !== null && input.notes.length > 2000) {
    errors.push('Notes must be 2000 characters or fewer.');
  }
  return errors;
}

/**
 * Scheduled appointments for the same agent whose time window overlaps
 * the candidate's. Cancelled / completed / no-show rows never clash.
 * A WARNING, never a block — the caller still creates the row.
 */
export function findOverlaps(
  candidate: { scheduled_at: string; duration_minutes: number },
  rows: AppointmentRow[],
  agentProfileId: string,
): AppointmentRow[] {
  const start = new Date(candidate.scheduled_at).getTime();
  if (Number.isNaN(start)) return [];
  const duration = Number.isFinite(candidate.duration_minutes)
    ? candidate.duration_minutes
    : DEFAULT_DURATION;
  const end = start + duration * 60 * 1000;
  return rows.filter((r) => {
    if (r.agent_profile_id !== agentProfileId) return false;
    if (r.status !== 'scheduled') return false;
    const rStart = new Date(r.scheduled_at).getTime();
    if (Number.isNaN(rStart)) return false;
    return start < appointmentEndMs(r) && rStart < end;
  });
}

/**
 * Validate a status transition. Returns a plain-English error, or null
 * when the transition is allowed.
 *
 *   complete:  only from scheduled, and only once the time has arrived.
 *   cancel:    only from scheduled or no-show (a completed appointment
 *              stays completed — it happened).
 *   no-show:   only from scheduled, and only once the time has passed.
 *   reschedule (new scheduled_at): only from scheduled or no-show.
 *   notes:     editable on any status — the one edit a completed or
 *              cancelled appointment allows.
 */
export function validateTransition(
  appt: AppointmentRow,
  action: 'complete' | 'cancel' | 'no-show' | 'reschedule',
  now: Date,
): string | null {
  const status = appt.status;
  const startMs = new Date(appt.scheduled_at).getTime();
  switch (action) {
    case 'complete':
      if (status !== 'scheduled') return `Only a scheduled appointment can be completed (this one is ${status}).`;
      if (!Number.isNaN(startMs) && startMs > now.getTime()) {
        return 'This appointment is still in the future — it cannot be completed yet.';
      }
      return null;
    case 'cancel':
      if (status !== 'scheduled' && status !== 'no-show') {
        return `Only a scheduled appointment can be cancelled (this one is ${status}).`;
      }
      return null;
    case 'no-show':
      if (status !== 'scheduled') return `Only a scheduled appointment can be marked no-show (this one is ${status}).`;
      if (!Number.isNaN(startMs) && startMs > now.getTime()) {
        return 'This appointment has not happened yet — it cannot be marked no-show.';
      }
      return null;
    case 'reschedule':
      if (status !== 'scheduled' && status !== 'no-show') {
        return `Only a scheduled or no-show appointment can be given a new time (this one is ${status}).`;
      }
      return null;
    default:
      return 'Unknown action.';
  }
}

/** Validate an update payload (notes / location / reschedule). */
export function validateUpdate(
  appt: AppointmentRow,
  patch: { notes?: string | null; locationText?: string | null; scheduledAt?: string; durationMinutes?: number; type?: string },
  now: Date,
): string[] {
  const errors: string[] = [];
  const wantsReschedule =
    patch.scheduledAt !== undefined || patch.durationMinutes !== undefined || patch.type !== undefined;
  const wantsLocation = patch.locationText !== undefined;
  if ((wantsReschedule || wantsLocation) && appt.status !== 'scheduled' && appt.status !== 'no-show') {
    errors.push(
      `Only the notes can be changed on a ${appt.status} appointment — the time, type and location are fixed.`,
    );
  }
  if (wantsReschedule) {
    const err = validateTransition(appt, 'reschedule', now);
    if (err) errors.push(err);
  }
  if (patch.scheduledAt !== undefined) {
    const startMs = new Date(patch.scheduledAt).getTime();
    if (Number.isNaN(startMs)) errors.push('Pick a valid date and time for the new time.');
    else if (startMs < now.getTime() - PAST_GRACE_MS) {
      errors.push('The new time is in the past. Pick a future time.');
    }
  }
  if (patch.durationMinutes !== undefined) {
    if (!Number.isInteger(patch.durationMinutes) || patch.durationMinutes < MIN_DURATION || patch.durationMinutes > MAX_DURATION) {
      errors.push(`Duration must be ${MIN_DURATION}–${MAX_DURATION} minutes.`);
    }
  }
  if (patch.type !== undefined && !(APPOINTMENT_TYPES as readonly string[]).includes(patch.type)) {
    errors.push(`Type must be one of: ${APPOINTMENT_TYPES.join(', ')}.`);
  }
  if (patch.locationText !== undefined && patch.locationText !== null && patch.locationText.length > 500) {
    errors.push('Location must be 500 characters or fewer.');
  }
  if (patch.notes !== undefined && patch.notes !== null && patch.notes.length > 2000) {
    errors.push('Notes must be 2000 characters or fewer.');
  }
  return errors;
}

/** Human label for a type, for reminder titles and list rows. */
export function typeLabel(type: string): string {
  switch (type) {
    case 'call':
      return 'Call';
    case 'video':
      return 'Video call';
    case 'in-person':
      return 'In-person meeting';
    case 'showing':
      return 'Showing';
    default:
      return 'Appointment';
  }
}

/**
 * The reminder task a new appointment creates: one crm_tasks row,
 * due on the appointment's Toronto date.
 */
export function reminderTaskFor(
  appt: { scheduled_at: string; type: string },
  leadName: string | null,
): AppointmentReminderTask {
  const name = (leadName || '').trim() || 'lead';
  return {
    title: `${typeLabel(appt.type)} with ${name}`,
    due_date: torontoDateOf(appt.scheduled_at),
    priority: 'Normal',
  };
}

/**
 * Split an agent's appointments into Today / Upcoming / Needs a new
 * time / Done. Buckets compare Toronto calendar dates for today vs
 * upcoming, and the actual time for past-due: a scheduled appointment
 * whose window has ended is "Needs a new time" even if it is dated
 * today.
 */
export function bucketAppointments(
  rows: AppointmentView[],
  today: string,
  now: Date,
): AppointmentBuckets {
  const buckets: AppointmentBuckets = { today: [], upcoming: [], needsNewTime: [], done: [] };
  for (const row of rows) {
    if (row.status !== 'scheduled') {
      buckets.done.push(row);
      continue;
    }
    if (appointmentEndMs(row) <= now.getTime()) {
      buckets.needsNewTime.push(row);
      continue;
    }
    const date = torontoDateOf(row.scheduled_at);
    if (date === today) buckets.today.push(row);
    else if (date > today) buckets.upcoming.push(row);
    else buckets.needsNewTime.push(row);
  }
  const byTime = (a: AppointmentView, b: AppointmentView) =>
    new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime();
  buckets.today.sort(byTime);
  buckets.upcoming.sort(byTime);
  buckets.needsNewTime.sort(byTime);
  buckets.done.sort((a, b) => new Date(b.scheduled_at).getTime() - new Date(a.scheduled_at).getTime());
  return buckets;
}

/**
 * Only this agent's appointments are visible to them. Admins see all.
 * Rows whose agent does not match are dropped — a row for agent B can
 * never land in agent A's list.
 */
export function visibleAppointments(
  rows: AppointmentView[],
  profileId: string,
  isAdmin = false,
): AppointmentView[] {
  if (isAdmin) return rows;
  return rows.filter((r) => r.agent_profile_id === profileId);
}

/**
 * Completion rate over non-cancelled appointments: completed / total.
 * Cancelled appointments are excluded — cancelling is not a failure
 * to show up, it is a decision. 0% when there is nothing to count.
 */
export function appointmentCompletion(rows: AppointmentRow[]): AppointmentCompletion {
  const counted = rows.filter((r) => r.status !== 'cancelled');
  const completed = counted.filter((r) => r.status === 'completed').length;
  return { total: counted.length, completed, completionPct: pctOf(completed, counted.length) };
}
