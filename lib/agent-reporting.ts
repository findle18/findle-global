// Findle Experts — Per-agent reporting engine, CRM item 3 (2026-11-26).
//
// PURE functions only: no DB calls, no I/O, no dates taken from the
// environment (callers pass `today` / `now`). Unit-testable with
// synthetic data. The API routes feed these functions real rows; the
// engine never sees a live table itself.
//
// WHAT THE NUMBERS MEAN (honesty rules, same as the HQ dashboard):
//   * Pipeline counts are a snapshot of each lead's CURRENT stage.
//     A stage with zero leads shows 0, never a placeholder.
//   * Conversion is CUMULATIVE reach, not step ratios: reached(X) is
//     the count of leads whose current stage is at or past X in the
//     stage order. The Nov 26 dashboard note applies here too — step
//     ratios mislead when stages are skipped (11 "Actively searching"
//     over 1 "Qualified" would read as 1100%). So "Contacted ->
//     Qualified" is reached(Qualified) / reached(Contacted): of the
//     leads that got as far as Contacted, how many got as far as
//     Qualified. A denominator of zero gives 0%, never NaN.
//   * Speed medians need real timestamps. medianDaysToFirstTouch uses
//     the routing log (assigned_at) and the first touch (lead_activity
//     / WhatsApp message) for the same lead. medianDaysToQualified
//     needs stage-change history, which Findle does not record yet —
//     it is null until a stage-history feed exists (the engine accepts
//     one via `stageHistory` and computes it when present). Nothing
//     is estimated or smoothed.
//   * Appointments (CRM item 4) count from the appointments table:
//     non-cancelled appointments on the agent's leads, plus a
//     completion rate (completed / non-cancelled). Cancelled rows are
//     excluded, not counted as failures.
//   * Only consent-true leads are counted: the routes filter on
//     contact_consent server-side before calling here, the same rule
//     as the agent queue. Consent-false rows never surface.
//
// Tenancy: every function takes already-scoped rows. Agent isolation
// is enforced by the routes (agent_id scoping + RLS) AND by the
// engine grouping on agent_id — a row for agent B can never land in
// agent A's report, and the tests prove it.
import { STAGES, stageOf } from './crm-notes';
import { ACTIVE_DEAL_STATUSES } from './deals';
import type { FollowupEnrolment } from './followup-sequences';
import type { RoutingLogRow } from './lead-routing';

/** A lead row as the engine needs it (subset of public.leads). */
export type ReportingLead = {
  id: string;
  agent_id: string | null;
  stage: string | null;
  contact_consent: boolean | null;
  created_at: string;
};

/** A deal row as the engine needs it (subset of public.deals). */
export type ReportingDeal = {
  id: string;
  lead_id: string | null;
  status: string;
};

/** A task row as the engine needs it (subset of public.crm_tasks). */
export type ReportingTask = {
  id: string;
  lead_id: string | null;
  /** NULL on older rows — the engine falls back to the lead's agent. */
  agent_id?: string | null;
  due_date: string | null;
  done: boolean;
  created_at: string;
};

/** One touch event: a lead_activity row or a WhatsApp message. */
export type ReportingTouch = {
  lead_id: string;
  created_at: string;
};

/** One stage change, when a stage-history feed exists (none yet). */
export type StageChange = {
  lead_id: string;
  stage: string;
  changed_at: string;
};

/** One appointment row as the engine needs it (subset of public.appointments). */
export type ReportingAppointment = {
  id: string;
  agent_profile_id: string | null;
  lead_id: string;
  status: string;
};

export type ReportingInput = {
  leads: ReportingLead[];
  deals: ReportingDeal[];
  tasks: ReportingTask[];
  routingLog: RoutingLogRow[];
  enrolments: FollowupEnrolment[];
  touches: ReportingTouch[];
  /** Optional: appointments (CRM item 4). Absent -> counts are 0. */
  appointments?: ReportingAppointment[];
  /** Optional: stage-change history. Absent -> medianDaysToQualified null. */
  stageHistory?: StageChange[];
  /** 'YYYY-MM-DD' in Toronto, for due/overdue + this-week windows. */
  today: string;
  now: Date;
};

/** The funnel milestones conversion is measured across. */
export const CONVERSION_MILESTONES = ['New', 'Contacted', 'Qualified', 'Closed'] as const;

export type PipelineRow = {
  stage: string;
  count: number;
  /** % of this agent's pipeline; 0 when the pipeline is empty. */
  sharePct: number;
};

export type ConversionRow = {
  from: string;
  to: string;
  /** Leads that reached at least `from`. */
  reachedFrom: number;
  /** Leads that reached at least `to`. */
  reachedTo: number;
  /** reachedTo / reachedFrom as a %; 0 when reachedFrom is 0. */
  pct: number;
};

export type AgentReport = {
  agent_profile_id: string | null;
  agent_label: string;
  totalLeads: number;
  qualified: number;
  closed: number;
  dealsInProgress: number;
  pipeline: PipelineRow[];
  conversions: ConversionRow[];
  /** Closed / total leads as a %; 0 when there are no leads. */
  leadToClosedPct: number;
  /** Touch events on this agent's leads in the last 7 days. */
  touchesThisWeek: number;
  /** Distinct leads touched in the last 7 days. */
  leadsTouchedThisWeek: number;
  /** Open tasks due today or earlier. */
  tasksDue: number;
  /** Open tasks due before today. */
  tasksOverdue: number;
  enrolmentsActive: number;
  enrolmentsPaused: number;
  /** Non-cancelled appointments on this agent's leads (CRM item 4). */
  appointments: number;
  /** Completed appointments on this agent's leads. */
  appointmentsCompleted: number;
  /** Completed / non-cancelled appointments as a %; 0 when none. */
  appointmentsCompletionPct: number;
  /** Median days assignment -> first touch; null when no lead has both. */
  medianDaysToFirstTouch: number | null;
  /** Median days assignment -> Qualified; null until stage history exists. */
  medianDaysToQualified: number | null;
  generatedAt: string;
};

export type ReportingRollup = {
  /** One report per agent, plus an 'Unassigned' row when unassigned
   *  leads exist. Sorted by total leads, biggest first. */
  agents: AgentReport[];
  /** The same metrics across every lead in the input. */
  hq: AgentReport;
  generatedAt: string;
};

const DAY_MS = 86_400_000;

/** Whole days from `from` to `to` (fractional, rounded to 1 decimal). */
function daysBetween(fromMs: number, toMs: number): number {
  return Math.round(((toMs - fromMs) / DAY_MS) * 10) / 10;
}

/** Median of a list of numbers; null when the list is empty. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const raw =
    sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return Math.round(raw * 10) / 10;
}

/** % helper: 0 when the denominator is 0, rounded to 1 decimal. */
function pctOf(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

/** Stage order index; unknown stages sort after the known list. */
function stageIndex(stage: string): number {
  const i = STAGES.indexOf(stage as (typeof STAGES)[number]);
  return i === -1 ? STAGES.length : i;
}

/**
 * One agent's report from already-scoped rows. `agentId` null means
 * the unassigned bucket. Rows for other agents are ignored, so a
 * caller that passes the whole table still gets a per-agent report.
 */
export function computeAgentReport(
  agentId: string | null,
  agentLabel: string,
  input: ReportingInput,
): AgentReport {
  const leads = input.leads.filter((l) => l.agent_id === agentId);
  const leadIds = new Set(leads.map((l) => l.id));
  const total = leads.length;

  // --- Pipeline: one row per stage, in stage order, zeros included. --
  const counts = new Map<string, number>();
  for (const s of STAGES) counts.set(s, 0);
  for (const lead of leads) {
    const s = stageOf(lead.stage);
    counts.set(s, (counts.get(s) || 0) + 1);
  }
  const pipeline: PipelineRow[] = STAGES.map((stage) => ({
    stage,
    count: counts.get(stage) || 0,
    sharePct: pctOf(counts.get(stage) || 0, total),
  }));
  // Unknown stage values get their own row so no lead is dropped.
  for (const [stage, count] of counts) {
    if (!STAGES.includes(stage as (typeof STAGES)[number])) {
      pipeline.push({ stage, count, sharePct: pctOf(count, total) });
    }
  }

  // --- Conversion: cumulative reach across the milestones. ------------
  const reached = (milestone: string): number => {
    const idx = stageIndex(milestone);
    return leads.filter((l) => stageIndex(stageOf(l.stage)) >= idx).length;
  };
  const conversions: ConversionRow[] = [];
  for (let i = 1; i < CONVERSION_MILESTONES.length; i++) {
    const from = CONVERSION_MILESTONES[i - 1];
    const to = CONVERSION_MILESTONES[i];
    const reachedFrom = reached(from);
    const reachedTo = reached(to);
    conversions.push({ from, to, reachedFrom, reachedTo, pct: pctOf(reachedTo, reachedFrom) });
  }
  const closed = counts.get('Closed') || 0;
  const qualified = counts.get('Qualified') || 0;

  // --- Deals: in-progress deal files on this agent's leads. -----------
  const dealsInProgress = input.deals.filter(
    (d) => d.lead_id !== null && leadIds.has(d.lead_id) && ACTIVE_DEAL_STATUSES.includes(d.status),
  ).length;

  // --- Activity: touches this week (last 7 days, incl. today). --------
  const weekStartMs = input.now.getTime() - 7 * DAY_MS;
  const weekTouches = input.touches.filter(
    (t) => leadIds.has(t.lead_id) && new Date(t.created_at).getTime() >= weekStartMs,
  );
  const touchesThisWeek = weekTouches.length;
  const leadsTouchedThisWeek = new Set(weekTouches.map((t) => t.lead_id)).size;

  // --- Tasks: due / overdue, attributed via task.agent_id first,
  //     falling back to the task's lead's agent (resolved against ALL
  //     leads in the input, so a task on another agent's lead never
  //     lands in this agent's report — or in the Unassigned bucket).
  //     Appointments (below) use the same lead->agent map.
  const leadAgent = new Map(input.leads.map((l) => [l.id, l.agent_id]));
  const myTasks = input.tasks.filter((t) => {
    const owner = t.agent_id ?? (t.lead_id ? leadAgent.get(t.lead_id) ?? null : null);
    return owner === agentId;
  });
  const openTasks = myTasks.filter((t) => !t.done);
  const tasksDue = openTasks.filter((t) => t.due_date !== null && t.due_date <= input.today).length;
  const tasksOverdue = openTasks.filter(
    (t) => t.due_date !== null && t.due_date < input.today,
  ).length;

  // --- Sequences: this agent's enrolments. -----------------------------
  const myEnrolments = input.enrolments.filter((e) => e.agent_profile_id === agentId);
  const enrolmentsActive = myEnrolments.filter((e) => e.status === 'active').length;
  const enrolmentsPaused = myEnrolments.filter((e) => e.status === 'paused').length;

  // --- Appointments: non-cancelled count + completion rate (item 4).
  //     Attributed via agent_profile_id first, falling back to the
  //     appointment's lead's agent — the same rule as tasks. Cancelled
  //     appointments are excluded, not counted as failures.
  const myAppointments = (input.appointments || []).filter((a) => {
    const owner = a.agent_profile_id ?? leadAgent.get(a.lead_id) ?? null;
    return owner === agentId;
  });
  const countedAppointments = myAppointments.filter((a) => a.status !== 'cancelled');
  const appointmentsCompleted = countedAppointments.filter((a) => a.status === 'completed').length;
  const appointments = countedAppointments.length;
  const appointmentsCompletionPct = pctOf(appointmentsCompleted, appointments);

  // --- Speed: assignment -> first touch. -------------------------------
  const firstTouchMs = new Map<string, number>();
  for (const t of input.touches) {
    if (!leadIds.has(t.lead_id)) continue;
    const ms = new Date(t.created_at).getTime();
    const prev = firstTouchMs.get(t.lead_id);
    if (prev === undefined || ms < prev) firstTouchMs.set(t.lead_id, ms);
  }
  const assignedAt = new Map<string, number>();
  for (const row of input.routingLog) {
    if (row.agent_profile_id !== agentId) continue;
    if (!leadIds.has(row.lead_id)) continue;
    // First assignment wins; dry runs are not assignments.
    if (row.dry_run) continue;
    const ms = new Date(row.assigned_at).getTime();
    const prev = assignedAt.get(row.lead_id);
    if (prev === undefined || ms < prev) assignedAt.set(row.lead_id, ms);
  }
  const toFirstTouch: number[] = [];
  for (const [leadId, assignedMs] of assignedAt) {
    const touchMs = firstTouchMs.get(leadId);
    if (touchMs !== undefined && touchMs >= assignedMs) {
      toFirstTouch.push(daysBetween(assignedMs, touchMs));
    }
  }

  // --- Speed: assignment -> Qualified (needs stage history). -----------
  let medianDaysToQualified: number | null = null;
  if (input.stageHistory && input.stageHistory.length > 0) {
    const firstQualifiedMs = new Map<string, number>();
    for (const change of input.stageHistory) {
      if (change.stage !== 'Qualified') continue;
      if (!leadIds.has(change.lead_id)) continue;
      const ms = new Date(change.changed_at).getTime();
      const prev = firstQualifiedMs.get(change.lead_id);
      if (prev === undefined || ms < prev) firstQualifiedMs.set(change.lead_id, ms);
    }
    const toQualified: number[] = [];
    for (const [leadId, assignedMs] of assignedAt) {
      const qMs = firstQualifiedMs.get(leadId);
      if (qMs !== undefined && qMs >= assignedMs) {
        toQualified.push(daysBetween(assignedMs, qMs));
      }
    }
    medianDaysToQualified = median(toQualified);
  }

  return {
    agent_profile_id: agentId,
    agent_label: agentLabel,
    totalLeads: total,
    qualified,
    closed,
    dealsInProgress,
    pipeline,
    conversions,
    leadToClosedPct: pctOf(closed, total),
    touchesThisWeek,
    leadsTouchedThisWeek,
    tasksDue,
    tasksOverdue,
    enrolmentsActive,
    enrolmentsPaused,
    appointments,
    appointmentsCompleted,
    appointmentsCompletionPct,
    medianDaysToFirstTouch: median(toFirstTouch),
    medianDaysToQualified,
    generatedAt: input.now.toISOString(),
  };
}

/**
 * The full reporting roll-up: one report per agent (plus an
 * 'Unassigned' row when unassigned leads exist) and the HQ roll-up
 * across every lead. Medians are recomputed over all rows, never
 * averaged across agents.
 */
export function computeReporting(
  agents: Array<{ id: string; display_name: string }>,
  input: ReportingInput,
): ReportingRollup {
  const byId = new Map(agents.map((a) => [a.id, a.display_name]));
  const reports: AgentReport[] = agents.map((a) =>
    computeAgentReport(a.id, a.display_name, input),
  );
  const unassignedLeads = input.leads.filter((l) => l.agent_id === null);
  if (unassignedLeads.length > 0) {
    reports.push(computeAgentReport(null, 'Unassigned', input));
  }
  // Agents in the table with no profile row (e.g. a deleted profile)
  // still get a row, labelled by id, so their leads are never hidden.
  const knownIds = new Set([...byId.keys(), null]);
  const orphanIds = [...new Set(input.leads.map((l) => l.agent_id))].filter(
    (id): id is string => id !== null && !knownIds.has(id),
  );
  for (const id of orphanIds) {
    reports.push(computeAgentReport(id, `Agent ${id.slice(0, 8)}`, input));
  }
  reports.sort((a, b) => b.totalLeads - a.totalLeads);
  const hqReport = computeAgentReportForAll(input);
  return { agents: reports, hq: hqReport, generatedAt: input.now.toISOString() };
}

/**
 * HQ roll-up: the same metrics across every lead in the input.
 * Implemented by reusing computeAgentReport with all leads retagged
 * to a single HQ bucket, so HQ numbers are computed — never summed —
 * from the same code path as the per-agent ones.
 */
export function computeAgentReportForAll(input: ReportingInput): AgentReport {
  const HQ_ID = '__hq__';
  const leadIds = new Set(input.leads.map((l) => l.id));
  // Retag only rows that belong to the input's leads. A task or
  // enrolment whose lead sits outside the input keeps its own agent
  // and is excluded — HQ never absorbs another scope's rows.
  const retagged: ReportingInput = {
    ...input,
    leads: input.leads.map((l) => ({ ...l, agent_id: HQ_ID })),
    tasks: input.tasks.map((t) =>
      t.lead_id === null || leadIds.has(t.lead_id)
        ? { ...t, agent_id: HQ_ID }
        : t,
    ),
    routingLog: input.routingLog.map((r) => ({ ...r, agent_profile_id: HQ_ID })),
    enrolments: input.enrolments.map((e) =>
      leadIds.has(e.lead_id) ? { ...e, agent_profile_id: HQ_ID } : e,
    ),
    appointments: (input.appointments || []).map((a) =>
      leadIds.has(a.lead_id) ? { ...a, agent_profile_id: HQ_ID } : a,
    ),
  };
  const report = computeAgentReport(HQ_ID, 'All agents', retagged);
  return { ...report, agent_profile_id: null, agent_label: 'All agents' };
}
