// lib/crm-dashboard.ts — Findle Experts CRM home (graphical dashboard).
//
// Pure computations behind the /admin/crm dashboard. Everything here is a
// function of the SAME leads array the CRM list renders, plus the Phase 0
// deals/deposits/tasks tables and the touch evidence (lead_activity +
// whatsapp_messages) — so a dashboard number and the list it drills into
// can never disagree (findle_release_checks: one canonical count).
//
// Design target: crm-benchmark-matrix-2026-11-24.md §3 (dashboard spec) +
// §4 ("nothing missed" checklist). Definitions are deliberately explicit
// and labelled in the UI, because several Nova-import fields were never
// populated (assigned_agent, campaign, next_action columns are empty on
// every row today; next actions historically lived in notes — reads go
// through lib/crm-notes' column-first fallbacks).

import {
  STAGES,
  stageOf,
  nextValue,
  fieldValue,
  type LeadRecord,
} from './crm-notes';
import {
  dealObligations,
  daysUntil,
  type Deal,
  type DealDeposit,
  type CrmTask,
} from './deals';

export type DashLead = LeadRecord & {
  id: string;
  full_name: string | null;
  email: string | null;
  /** Optional: only rows that carry it can show one-tap Call / WhatsApp
   *  on the follow-up cards (the CRM list passes full Lead rows, which
   *  have it; tests build DashLeads without it). */
  phone?: string | null;
  /** Optional, same pattern — used in the WhatsApp greeting prefill. */
  target_property?: string | null;
  source: string | null;
  stage: string | null;
  status: string | null;
  created_at: string;
};

/** Stages where a lead is actively being worked and must carry a next
 *  action. Nurture is long-term (no daily follow-up expected) and Closed
 *  is finished — both are excluded from the defect counters. */
export const ACTIVE_STAGES: readonly string[] = [
  'New',
  'Contact requested',
  'Contacted',
  'Consultation scheduled',
  'Qualified',
  'Actively searching',
  'Offer preparation',
  'Under contract',
];

/** Stages counted as the qualified pipeline (mirrors the CRM header). */
export const QUALIFIED_STAGES: readonly string[] = [
  'Qualified',
  'Actively searching',
  'Offer preparation',
  'Under contract',
];

/** Stages that mean "never contacted yet". */
export const UNTOUCHED_STAGES: readonly string[] = ['New', 'Contact requested'];

/** Stages that imply a deal file should exist (checklist §4 #12). */
export const DEAL_FILE_STAGES: readonly string[] = ['Offer preparation', 'Under contract'];

export const NO_SOURCE_LABEL = '(No source recorded)';

export function sourceLabel(source: string | null | undefined): string {
  const s = (source || '').trim();
  return s || NO_SOURCE_LABEL;
}

// --- Dates ---------------------------------------------------------------
// All bucketing is by America/Toronto calendar date, matching lib/deals.

export function torontoDateOf(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

/** Add n days to a 'YYYY-MM-DD' string (UTC-safe). */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Whole days from date a to date b (b − a), both 'YYYY-MM-DD'. */
export function daysBetween(a: string, b: string): number {
  return daysUntil(b, a);
}

// --- Touch evidence --------------------------------------------------------
// A lead counts as "touched" when any contact attempt is on record: a
// lead_activity row or a WhatsApp message linked to the lead. (Calls and
// emails are not logged in Findle yet — the UI labels the basis.)

export type TouchIndex = {
  touchedIds: Set<string>;
  lastTouchByLead: Map<string, string>; // lead_id -> latest ISO timestamp
};

export function buildTouchIndex(
  activity: { lead_id: string; created_at: string }[],
  messages: { lead_id: string | null; created_at: string }[],
): TouchIndex {
  const touchedIds = new Set<string>();
  const lastTouchByLead = new Map<string, string>();
  const add = (leadId: string | null, at: string) => {
    if (!leadId) return;
    touchedIds.add(leadId);
    const prev = lastTouchByLead.get(leadId);
    if (!prev || at > prev) lastTouchByLead.set(leadId, at);
  };
  for (const a of activity) add(a.lead_id, a.created_at);
  for (const m of messages) add(m.lead_id, m.created_at);
  return { touchedIds, lastTouchByLead };
}

// --- Drill-down filters ----------------------------------------------------
// The attention counters are computed by counting leads that match these
// predicates, and the CRM list applies the SAME predicates when a counter
// is clicked — the number and the list are one definition, not two.

export type DashFilterKind =
  | 'unassigned'
  | 'untouched'
  | 'overdue'
  | 'no-next-action'
  | 'no-deal-file'
  | 'new30'
  | 'qualified'
  | 'source'
  | 'day';

export type DashFilter = {
  kind: DashFilterKind;
  /** Raw source string for kind='source'; 'YYYY-MM-DD' for kind='day'. */
  param?: string;
  label: string;
};

export type DashContext = {
  touch: TouchIndex;
  dealLeadIds: Set<string>;
  today: string; // 'YYYY-MM-DD' (Toronto)
  nowMs: number;
};

const DAY_MS = 86_400_000;

export function isUntouched(lead: DashLead, ctx: DashContext): boolean {
  if (!UNTOUCHED_STAGES.includes(stageOf(lead.stage))) return false;
  if (ctx.touch.touchedIds.has(lead.id)) return false;
  // Arrived more than 24h ago (Nova's "Incomplete Follow Ups" analogue is
  // about leads sitting unworked, not leads that arrived this morning).
  return Date.parse(lead.created_at) <= ctx.nowMs - DAY_MS;
}

export function isOverdueFollowUp(lead: DashLead, today: string): boolean {
  if (stageOf(lead.stage) === 'Closed' || lead.status === 'Closed') return false;
  const due = nextValue(lead).due;
  return due !== '' && due < today;
}

export function hasNoNextAction(lead: DashLead): boolean {
  if (!ACTIVE_STAGES.includes(stageOf(lead.stage))) return false;
  return nextValue(lead).action === '';
}

export function matchesDashFilter(
  lead: DashLead,
  filter: DashFilter,
  ctx: DashContext,
): boolean {
  switch (filter.kind) {
    case 'unassigned':
      return fieldValue(lead, 'assigned_agent', 'Agent') === '';
    case 'untouched':
      return isUntouched(lead, ctx);
    case 'overdue':
      return isOverdueFollowUp(lead, ctx.today);
    case 'no-next-action':
      return hasNoNextAction(lead);
    case 'no-deal-file':
      return (
        DEAL_FILE_STAGES.includes(stageOf(lead.stage)) &&
        !ctx.dealLeadIds.has(lead.id)
      );
    case 'new30': {
      const d = torontoDateOf(lead.created_at);
      return d >= addDays(ctx.today, -29) && d <= ctx.today;
    }
    case 'qualified':
      return QUALIFIED_STAGES.includes(stageOf(lead.stage));
    case 'source':
      return sourceLabel(lead.source) === filter.param;
    case 'day':
      return torontoDateOf(lead.created_at) === filter.param;
    default:
      return true;
  }
}

// --- Attention strip ---------------------------------------------------------

export type Attention = {
  unassigned: number;
  untouched24h: number;
  overdueFollowUps: number;
  noNextAction: number;
  /** Unpaid deposits on active deals due within 7 days or overdue. */
  depositsDueCount: number;
  depositsDueCents: number;
  depositsOverdueCount: number;
  tasksOverdue: number;
  noDealFile: number;
};

export function attentionCounts(
  leads: DashLead[],
  deals: Deal[],
  deposits: DealDeposit[],
  tasks: CrmTask[],
  ctx: DashContext,
): Attention {
  const count = (kind: DashFilterKind) =>
    leads.filter((l) => matchesDashFilter(l, { kind, label: '' }, ctx)).length;

  let depositsDueCount = 0;
  let depositsDueCents = 0;
  let depositsOverdueCount = 0;
  for (const deal of deals) {
    for (const ob of dealObligations(deal, deposits, ctx.today)) {
      if (ob.kind !== 'deposit') continue;
      depositsDueCount += 1;
      depositsDueCents += ob.amountCents ?? 0;
      if (ob.overdue) depositsOverdueCount += 1;
    }
  }

  return {
    unassigned: count('unassigned'),
    untouched24h: count('untouched'),
    overdueFollowUps: count('overdue'),
    noNextAction: count('no-next-action'),
    depositsDueCount,
    depositsDueCents,
    depositsOverdueCount,
    tasksOverdue: tasks.filter(
      (t) => !t.done && t.due_date !== null && t.due_date < ctx.today,
    ).length,
    noDealFile: count('no-deal-file'),
  };
}

// --- KPI cards ---------------------------------------------------------------

export type Kpis = {
  total: number;
  new7: number;
  new30: number;
  newPrev30: number;
  /** % change of new30 vs the prior 30 days; null when prior window is 0. */
  new30DeltaPct: number | null;
  qualified: number;
  closed: number;
  /** Daily new-lead counts for the last 30 days, oldest first. */
  dailyNew30: { date: string; count: number }[];
  /** Cumulative lead total at the end of each of the last 30 days. */
  cumulative30: { date: string; count: number }[];
};

export function kpiStats(leads: DashLead[], today: string): Kpis {
  const start30 = addDays(today, -29);
  const startPrev = addDays(today, -59);
  const endPrev = addDays(today, -30);
  const start7 = addDays(today, -6);

  let new7 = 0;
  let new30 = 0;
  let newPrev30 = 0;
  const byDay = new Map<string, number>();
  for (const lead of leads) {
    const d = torontoDateOf(lead.created_at);
    byDay.set(d, (byDay.get(d) || 0) + 1);
    if (d >= start7 && d <= today) new7 += 1;
    if (d >= start30 && d <= today) new30 += 1;
    if (d >= startPrev && d <= endPrev) newPrev30 += 1;
  }

  const dailyNew30: { date: string; count: number }[] = [];
  const cumulative30: { date: string; count: number }[] = [];
  let running = leads.filter((l) => torontoDateOf(l.created_at) < start30).length;
  for (let i = 0; i < 30; i += 1) {
    const date = addDays(start30, i);
    const count = byDay.get(date) || 0;
    dailyNew30.push({ date, count });
    running += count;
    cumulative30.push({ date, count: running });
  }

  return {
    total: leads.length,
    new7,
    new30,
    newPrev30,
    new30DeltaPct:
      newPrev30 > 0 ? Math.round(((new30 - newPrev30) / newPrev30) * 100) : null,
    qualified: leads.filter((l) => QUALIFIED_STAGES.includes(stageOf(l.stage))).length,
    closed: leads.filter(
      (l) => stageOf(l.stage) === 'Closed' || l.status === 'Closed',
    ).length,
    dailyNew30,
    cumulative30,
  };
}

// --- Leads by source -----------------------------------------------------------

export type SourceRow = {
  source: string;
  total: number;
  /** Leads moved past New / Contact requested. */
  worked: number;
  closed: number;
  /** Share of all leads in the same window, %. */
  sharePct: number;
  /** Closed as % of this source's leads in the window. */
  closedPct: number;
};

/**
 * Per-source breakdown over raw `source` values, exactly as recorded.
 * (The Nova import preserved original campaign names in `source`, so most
 * rows are campaigns, not channels — the UI labels this basis and never
 * renames a source.) `rangeDays` limits arrivals to the last N Toronto
 * days; null = all time. worked/closed describe those same arrivals'
 * current stage.
 */
export function sourceBreakdown(
  leads: DashLead[],
  rangeDays: number | null,
  today: string,
): SourceRow[] {
  const inRange = (lead: DashLead) => {
    if (rangeDays === null) return true;
    const d = torontoDateOf(lead.created_at);
    return d >= addDays(today, -(rangeDays - 1)) && d <= today;
  };
  const scoped = leads.filter(inRange);
  const groups = new Map<string, SourceRow>();
  for (const lead of scoped) {
    const key = sourceLabel(lead.source);
    let row = groups.get(key);
    if (!row) {
      row = { source: key, total: 0, worked: 0, closed: 0, sharePct: 0, closedPct: 0 };
      groups.set(key, row);
    }
    row.total += 1;
    if (!UNTOUCHED_STAGES.includes(stageOf(lead.stage))) row.worked += 1;
    if (stageOf(lead.stage) === 'Closed' || lead.status === 'Closed') row.closed += 1;
  }
  const rows = [...groups.values()].sort((a, b) => b.total - a.total);
  for (const row of rows) {
    row.sharePct = scoped.length > 0 ? Math.round((row.total / scoped.length) * 1000) / 10 : 0;
    row.closedPct = row.total > 0 ? Math.round((row.closed / row.total) * 1000) / 10 : 0;
  }
  return rows;
}

// --- Pipeline funnel -----------------------------------------------------------

export type FunnelRow = {
  stage: string;
  count: number;
  sharePct: number;
  /** % of the previous pipeline stage's count; null where a step ratio
   *  is not meaningful (first stage, and Nurture — a side stage leads are
   *  parked in, not a step after Closed). */
  fromPrevPct: number | null;
};

export function funnel(leads: DashLead[]): FunnelRow[] {
  const counts = new Map<string, number>();
  for (const s of STAGES) counts.set(s, 0);
  for (const lead of leads) {
    const s = stageOf(lead.stage);
    counts.set(s, (counts.get(s) || 0) + 1);
  }
  return STAGES.map((stage, i) => {
    const count = counts.get(stage) || 0;
    let fromPrevPct: number | null = null;
    if (i > 0 && stage !== 'Nurture') {
      const prev = counts.get(STAGES[i - 1]) || 0;
      if (prev > 0) fromPrevPct = Math.round((count / prev) * 1000) / 10;
    }
    return {
      stage,
      count,
      sharePct: leads.length > 0 ? Math.round((count / leads.length) * 1000) / 10 : 0,
      fromPrevPct,
    };
  });
}

// --- Leads over time -------------------------------------------------------------

export function leadsOverTime(
  leads: DashLead[],
  days: number,
  today: string,
): { date: string; count: number }[] {
  const byDay = new Map<string, number>();
  for (const lead of leads) {
    const d = torontoDateOf(lead.created_at);
    byDay.set(d, (byDay.get(d) || 0) + 1);
  }
  const out: { date: string; count: number }[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = addDays(today, -i);
    out.push({ date, count: byDay.get(date) || 0 });
  }
  return out;
}

// --- Campaign coverage -------------------------------------------------------------

export type CampaignRow = {
  source: string;
  leads: number;
  worked: number;
  closed: number;
  /** Toronto date of the newest lead in the group. */
  newestLead: string | null;
  /** Latest WhatsApp message / logged activity timestamp among the
   *  group's leads (ISO), or null when no touch is on record. */
  lastActivity: string | null;
};

export function campaignCoverage(
  leads: DashLead[],
  touch: TouchIndex,
): CampaignRow[] {
  const groups = new Map<string, CampaignRow & { ids: string[] }>();
  for (const lead of leads) {
    const key = sourceLabel(lead.source);
    let row = groups.get(key);
    if (!row) {
      row = {
        source: key,
        leads: 0,
        worked: 0,
        closed: 0,
        newestLead: null,
        lastActivity: null,
        ids: [],
      };
      groups.set(key, row);
    }
    row.leads += 1;
    row.ids.push(lead.id);
    if (!UNTOUCHED_STAGES.includes(stageOf(lead.stage))) row.worked += 1;
    if (stageOf(lead.stage) === 'Closed' || lead.status === 'Closed') row.closed += 1;
    const d = torontoDateOf(lead.created_at);
    if (!row.newestLead || d > row.newestLead) row.newestLead = d;
  }
  const rows = [...groups.values()];
  for (const row of rows) {
    for (const id of row.ids) {
      const at = touch.lastTouchByLead.get(id);
      if (at && (!row.lastActivity || at > row.lastActivity)) row.lastActivity = at;
    }
  }
  return rows
    .map(({ ids: _ids, ...rest }) => rest)
    .sort((a, b) => b.leads - a.leads);
}

// --- Follow-up health -----------------------------------------------------------------

export type HealthRow = {
  lead: DashLead;
  /** Days since the last recorded touch (or since arrival when untouched). */
  daysWaiting: number;
  reason: 'Follow-up overdue' | 'No next action' | 'No contact yet' | 'Awaiting follow-up';
  nextDue: string;
};

/**
 * The leads most at risk of being missed, worst first: overdue follow-ups
 * (oldest due first), then no-next-action / never-contacted leads by days
 * waiting. Only active stages are considered.
 */
export function followUpHealth(
  leads: DashLead[],
  touch: TouchIndex,
  today: string,
  limit = 10,
): HealthRow[] {
  const rows: HealthRow[] = [];
  for (const lead of leads) {
    if (!ACTIVE_STAGES.includes(stageOf(lead.stage))) continue;
    const next = nextValue(lead);
    const overdue = isOverdueFollowUp(lead, today);
    const lastTouch = touch.lastTouchByLead.get(lead.id);
    const waitingFrom = lastTouch ? torontoDateOf(lastTouch) : torontoDateOf(lead.created_at);
    const daysWaiting = Math.max(0, daysBetween(waitingFrom, today));
    let reason: HealthRow['reason'];
    if (overdue) reason = 'Follow-up overdue';
    else if (next.action === '') {
      reason = UNTOUCHED_STAGES.includes(stageOf(lead.stage)) && !lastTouch
        ? 'No contact yet'
        : 'No next action';
    } else reason = 'Awaiting follow-up';
    // A lead with a future next action and a recent touch is healthy —
    // leave it off the list.
    if (reason === 'Awaiting follow-up' && daysWaiting < 7) continue;
    rows.push({ lead, daysWaiting, reason, nextDue: next.due });
  }
  const rank = (r: HealthRow) =>
    r.reason === 'Follow-up overdue' ? 0 : r.reason === 'No contact yet' ? 1 : r.reason === 'No next action' ? 2 : 3;
  return rows
    .sort((a, b) => {
      const byRank = rank(a) - rank(b);
      if (byRank !== 0) return byRank;
      if (a.reason === 'Follow-up overdue') return a.nextDue.localeCompare(b.nextDue);
      return b.daysWaiting - a.daysWaiting;
    })
    .slice(0, limit);
}
