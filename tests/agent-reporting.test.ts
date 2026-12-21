// Findle Experts — Per-agent reporting engine unit tests, CRM item 3.
// SYNTHETIC data only: no live rows, no live Auth, no network.
// Covers: pipeline counts per stage; conversion math incl. zero
// division (0 leads -> 0%, never NaN); agent isolation (agent A
// numbers never include agent B rows); HQ roll-up sums; speed medians
// with missing data -> null; tasks due/overdue; touches this week.
import { describe, it, expect } from 'vitest';
import {
  computeAgentReport,
  computeAgentReportForAll,
  computeReporting,
  median,
  type ReportingInput,
  type ReportingLead,
} from '../lib/agent-reporting';

const NOW = new Date('2026-11-26T19:00:00Z');
const TODAY = '2026-11-26';

const AGENT_A = 'agent-a-id';
const AGENT_B = 'agent-b-id';

function lead(
  id: string,
  agentId: string | null,
  stage: string,
  createdAt = '2026-11-20T10:00:00Z',
): ReportingLead {
  return { id, agent_id: agentId, stage, contact_consent: true, created_at: createdAt };
}

function baseInput(overrides: Partial<ReportingInput> = {}): ReportingInput {
  return {
    leads: [],
    deals: [],
    tasks: [],
    routingLog: [],
    enrolments: [],
    touches: [],
    today: TODAY,
    now: NOW,
    ...overrides,
  };
}

describe('median', () => {
  it('returns null for an empty list', () => {
    expect(median([])).toBeNull();
  });
  it('returns the middle value for an odd list', () => {
    expect(median([1, 3, 2])).toBe(2);
  });
  it('averages the middle two for an even list', () => {
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });
});

describe('pipeline counts', () => {
  it('counts every stage and shares sum to 100', () => {
    const input = baseInput({
      leads: [
        lead('l1', AGENT_A, 'New'),
        lead('l2', AGENT_A, 'New'),
        lead('l3', AGENT_A, 'Contacted'),
        lead('l4', AGENT_A, 'Qualified'),
        lead('l5', AGENT_A, 'Closed'),
      ],
    });
    const r = computeAgentReport(AGENT_A, 'Agent A', input);
    expect(r.totalLeads).toBe(5);
    const byStage = new Map(r.pipeline.map((p) => [p.stage, p]));
    expect(byStage.get('New')?.count).toBe(2);
    expect(byStage.get('New')?.sharePct).toBe(40);
    expect(byStage.get('Contacted')?.count).toBe(1);
    expect(byStage.get('Closed')?.count).toBe(1);
    expect(byStage.get('Nurture')?.count).toBe(0);
    expect(byStage.get('Nurture')?.sharePct).toBe(0);
    const totalShare = r.pipeline.reduce((s, p) => s + p.sharePct, 0);
    expect(totalShare).toBe(100);
    expect(r.qualified).toBe(1);
    expect(r.closed).toBe(1);
  });

  it('an empty pipeline shows 0 everywhere, never NaN', () => {
    const r = computeAgentReport(AGENT_A, 'Agent A', baseInput());
    expect(r.totalLeads).toBe(0);
    expect(r.pipeline.every((p) => p.count === 0 && p.sharePct === 0)).toBe(true);
    expect(r.leadToClosedPct).toBe(0);
    expect(r.conversions.every((c) => c.pct === 0)).toBe(true);
    expect(r.conversions.every((c) => Number.isFinite(c.pct))).toBe(true);
  });

  it('blank stage counts as New', () => {
    const input = baseInput({ leads: [lead('l1', AGENT_A, '')] });
    const r = computeAgentReport(AGENT_A, 'Agent A', input);
    expect(new Map(r.pipeline.map((p) => [p.stage, p.count])).get('New')).toBe(1);
  });
});

describe('conversion', () => {
  it('uses cumulative reach, so skipped stages cannot exceed 100%', () => {
    // 1 Qualified, 11 Actively searching: the old step-ratio read
    // 1100%. Cumulative reach keeps every rate <= 100%.
    const leads = [lead('q1', AGENT_A, 'Qualified')];
    for (let i = 0; i < 11; i++) leads.push(lead(`a${i}`, AGENT_A, 'Actively searching'));
    const r = computeAgentReport(AGENT_A, 'Agent A', baseInput({ leads }));
    for (const c of r.conversions) {
      expect(c.pct).toBeGreaterThanOrEqual(0);
      expect(c.pct).toBeLessThanOrEqual(100);
    }
    // New -> Contacted: 12 reached New, 12 reached Contacted (all are
    // at or past Contacted) -> 100%.
    expect(r.conversions[0]).toMatchObject({ from: 'New', to: 'Contacted', pct: 100 });
    // Contacted -> Qualified: 12 reached Contacted, 12 reached
    // Qualified (Qualified + Actively searching are past Qualified).
    expect(r.conversions[1]).toMatchObject({ from: 'Contacted', to: 'Qualified', pct: 100 });
    // Qualified -> Closed: 12 reached Qualified, 0 reached Closed.
    expect(r.conversions[2]).toMatchObject({ from: 'Qualified', to: 'Closed', pct: 0 });
    expect(r.leadToClosedPct).toBe(0);
  });

  it('lead-to-closed is closed / total', () => {
    const input = baseInput({
      leads: [
        lead('l1', AGENT_A, 'Closed'),
        lead('l2', AGENT_A, 'Closed'),
        lead('l3', AGENT_A, 'New'),
        lead('l4', AGENT_A, 'New'),
      ],
    });
    const r = computeAgentReport(AGENT_A, 'Agent A', input);
    expect(r.leadToClosedPct).toBe(50);
  });
});

describe('agent isolation', () => {
  const input = baseInput({
    leads: [
      lead('a1', AGENT_A, 'New'),
      lead('a2', AGENT_A, 'Closed'),
      lead('b1', AGENT_B, 'Qualified'),
      lead('b2', AGENT_B, 'Qualified'),
      lead('b3', AGENT_B, 'New'),
      lead('u1', null, 'New'),
    ],
    tasks: [
      { id: 't1', lead_id: 'a1', agent_id: AGENT_A, due_date: '2026-11-25', done: false, created_at: '2026-11-25T09:00:00Z' },
      { id: 't2', lead_id: 'b1', agent_id: AGENT_B, due_date: '2026-11-26', done: false, created_at: '2026-11-26T09:00:00Z' },
      // No agent_id on the task: attributed via its lead (agent B).
      { id: 't3', lead_id: 'b2', due_date: '2026-11-20', done: false, created_at: '2026-11-20T09:00:00Z' },
    ],
    touches: [
      { lead_id: 'a1', created_at: '2026-11-26T10:00:00Z' },
      { lead_id: 'b1', created_at: '2026-11-26T10:00:00Z' },
      { lead_id: 'b1', created_at: '2026-11-25T10:00:00Z' },
    ],
    enrolments: [
      { id: 'e1', lead_id: 'a1', sequence_id: 's1', agent_profile_id: AGENT_A, current_step: 0, next_due_at: null, status: 'active', enrolled_at: '2026-11-25T09:00:00Z' },
      { id: 'e2', lead_id: 'b1', sequence_id: 's1', agent_profile_id: AGENT_B, current_step: 1, next_due_at: null, status: 'paused', enrolled_at: '2026-11-25T09:00:00Z' },
    ],
  });

  it('agent A numbers never include agent B rows', () => {
    const r = computeAgentReport(AGENT_A, 'Agent A', input);
    expect(r.totalLeads).toBe(2);
    expect(r.closed).toBe(1);
    expect(r.tasksDue).toBe(1);
    expect(r.tasksOverdue).toBe(1);
    expect(r.touchesThisWeek).toBe(1);
    expect(r.enrolmentsActive).toBe(1);
    expect(r.enrolmentsPaused).toBe(0);
  });

  it('agent B numbers never include agent A rows', () => {
    const r = computeAgentReport(AGENT_B, 'Agent B', input);
    expect(r.totalLeads).toBe(3);
    expect(r.qualified).toBe(2);
    expect(r.tasksDue).toBe(2);
    expect(r.tasksOverdue).toBe(1);
    expect(r.touchesThisWeek).toBe(2);
    expect(r.leadsTouchedThisWeek).toBe(1);
    expect(r.enrolmentsActive).toBe(0);
    expect(r.enrolmentsPaused).toBe(1);
  });

  it('unassigned leads get their own bucket', () => {
    const r = computeAgentReport(null, 'Unassigned', input);
    expect(r.totalLeads).toBe(1);
    expect(r.tasksDue).toBe(0);
  });
});

describe('HQ roll-up', () => {
  it('sums per-agent totals and recomputes rates over all leads', () => {
    const input = baseInput({
      leads: [
        lead('a1', AGENT_A, 'Closed'),
        lead('a2', AGENT_A, 'New'),
        lead('b1', AGENT_B, 'Qualified'),
        lead('b2', AGENT_B, 'New'),
        lead('u1', null, 'New'),
      ],
      deals: [
        { id: 'd1', lead_id: 'a1', status: 'Conditional' },
        { id: 'd2', lead_id: 'b1', status: 'Firm' },
      ],
    });
    const rollup = computeReporting(
      [
        { id: AGENT_A, display_name: 'Agent A' },
        { id: AGENT_B, display_name: 'Agent B' },
      ],
      input,
    );
    expect(rollup.agents.map((a) => a.agent_label)).toEqual(['Agent A', 'Agent B', 'Unassigned']);
    expect(rollup.agents[0].totalLeads).toBe(2);
    expect(rollup.agents[1].totalLeads).toBe(2);
    expect(rollup.agents[2].totalLeads).toBe(1);
    expect(rollup.hq.totalLeads).toBe(5);
    expect(rollup.hq.closed).toBe(1);
    expect(rollup.hq.leadToClosedPct).toBe(20);
    expect(rollup.hq.dealsInProgress).toBe(2);
    const summed = rollup.agents.reduce((s, a) => s + a.totalLeads, 0);
    expect(summed).toBe(rollup.hq.totalLeads);
  });

  it('an agent with no leads still appears with zeros', () => {
    const rollup = computeReporting(
      [{ id: AGENT_A, display_name: 'Agent A' }],
      baseInput({ leads: [lead('b1', AGENT_B, 'New')] }),
    );
    const a = rollup.agents.find((r) => r.agent_profile_id === AGENT_A);
    expect(a?.totalLeads).toBe(0);
    expect(a?.leadToClosedPct).toBe(0);
    // Agent B has no profile row: still listed, never hidden.
    expect(rollup.agents.some((r) => r.agent_profile_id === AGENT_B)).toBe(true);
    expect(rollup.hq.totalLeads).toBe(1);
  });

  it('HQ medians are recomputed, not averaged across agents', () => {
    const input = baseInput({
      leads: [lead('a1', AGENT_A, 'New'), lead('b1', AGENT_B, 'New')],
      routingLog: [
        { lead_id: 'a1', agent_profile_id: AGENT_A, assigned_at: '2026-11-20T10:00:00Z', claimed_at: null, recycled_at: null, outcome: 'assigned', dry_run: false },
        { lead_id: 'b1', agent_profile_id: AGENT_B, assigned_at: '2026-11-20T10:00:00Z', claimed_at: null, recycled_at: null, outcome: 'assigned', dry_run: false },
      ],
      touches: [
        { lead_id: 'a1', created_at: '2026-11-21T10:00:00Z' },
        { lead_id: 'b1', created_at: '2026-11-25T10:00:00Z' },
      ],
    });
    const rollup = computeReporting(
      [
        { id: AGENT_A, display_name: 'Agent A' },
        { id: AGENT_B, display_name: 'Agent B' },
      ],
      input,
    );
    expect(rollup.agents[0].medianDaysToFirstTouch).toBe(1);
    expect(rollup.agents[1].medianDaysToFirstTouch).toBe(5);
    // Median of [1, 5] is 3 — not the average of the medians by luck
    // here, but recomputed from the same two values.
    expect(rollup.hq.medianDaysToFirstTouch).toBe(3);
  });
});

describe('speed medians', () => {
  it('median days assignment -> first touch', () => {
    const input = baseInput({
      leads: [lead('a1', AGENT_A, 'New'), lead('a2', AGENT_A, 'New'), lead('a3', AGENT_A, 'New')],
      routingLog: [
        { lead_id: 'a1', agent_profile_id: AGENT_A, assigned_at: '2026-11-20T10:00:00Z', claimed_at: null, recycled_at: null, outcome: 'assigned', dry_run: false },
        { lead_id: 'a2', agent_profile_id: AGENT_A, assigned_at: '2026-11-20T10:00:00Z', claimed_at: null, recycled_at: null, outcome: 'assigned', dry_run: false },
        { lead_id: 'a3', agent_profile_id: AGENT_A, assigned_at: '2026-11-20T10:00:00Z', claimed_at: null, recycled_at: null, outcome: 'assigned', dry_run: false },
      ],
      touches: [
        { lead_id: 'a1', created_at: '2026-11-21T10:00:00Z' },
        { lead_id: 'a2', created_at: '2026-11-23T10:00:00Z' },
        // a3 never touched: excluded, not counted as zero.
      ],
    });
    const r = computeAgentReport(AGENT_A, 'Agent A', input);
    expect(r.medianDaysToFirstTouch).toBe(2);
  });

  it('missing data -> null, never a guessed number', () => {
    // No routing log at all.
    const noLog = computeAgentReport(
      AGENT_A,
      'Agent A',
      baseInput({ leads: [lead('a1', AGENT_A, 'New')], touches: [{ lead_id: 'a1', created_at: '2026-11-21T10:00:00Z' }] }),
    );
    expect(noLog.medianDaysToFirstTouch).toBeNull();
    // Touch before assignment: not a first touch after assignment.
    const early = computeAgentReport(
      AGENT_A,
      'Agent A',
      baseInput({
        leads: [lead('a1', AGENT_A, 'New')],
        routingLog: [
          { lead_id: 'a1', agent_profile_id: AGENT_A, assigned_at: '2026-11-22T10:00:00Z', claimed_at: null, recycled_at: null, outcome: 'assigned', dry_run: false },
        ],
        touches: [{ lead_id: 'a1', created_at: '2026-11-21T10:00:00Z' }],
      }),
    );
    expect(early.medianDaysToFirstTouch).toBeNull();
    // Dry-run log rows are not assignments.
    const dry = computeAgentReport(
      AGENT_A,
      'Agent A',
      baseInput({
        leads: [lead('a1', AGENT_A, 'New')],
        routingLog: [
          { lead_id: 'a1', agent_profile_id: AGENT_A, assigned_at: '2026-11-20T10:00:00Z', claimed_at: null, recycled_at: null, outcome: 'assigned', dry_run: true },
        ],
        touches: [{ lead_id: 'a1', created_at: '2026-11-21T10:00:00Z' }],
      }),
    );
    expect(dry.medianDaysToFirstTouch).toBeNull();
  });

  it('median days to Qualified is null without stage history', () => {
    const r = computeAgentReport(
      AGENT_A,
      'Agent A',
      baseInput({ leads: [lead('a1', AGENT_A, 'Qualified')] }),
    );
    expect(r.medianDaysToQualified).toBeNull();
  });

  it('median days to Qualified computes when stage history is given', () => {
    const input = baseInput({
      leads: [lead('a1', AGENT_A, 'Qualified'), lead('a2', AGENT_A, 'Qualified')],
      routingLog: [
        { lead_id: 'a1', agent_profile_id: AGENT_A, assigned_at: '2026-11-20T10:00:00Z', claimed_at: null, recycled_at: null, outcome: 'assigned', dry_run: false },
        { lead_id: 'a2', agent_profile_id: AGENT_A, assigned_at: '2026-11-20T10:00:00Z', claimed_at: null, recycled_at: null, outcome: 'assigned', dry_run: false },
      ],
      stageHistory: [
        { lead_id: 'a1', stage: 'Qualified', changed_at: '2026-11-22T10:00:00Z' },
        { lead_id: 'a2', stage: 'Qualified', changed_at: '2026-11-24T10:00:00Z' },
      ],
    });
    const r = computeAgentReport(AGENT_A, 'Agent A', input);
    expect(r.medianDaysToQualified).toBe(3);
  });
});

describe('activity windows', () => {
  it('touches this week counts only the last 7 days', () => {
    const input = baseInput({
      leads: [lead('a1', AGENT_A, 'New')],
      touches: [
        { lead_id: 'a1', created_at: '2026-11-26T10:00:00Z' },
        { lead_id: 'a1', created_at: '2026-11-20T10:00:00Z' },
        { lead_id: 'a1', created_at: '2026-11-10T10:00:00Z' },
      ],
    });
    const r = computeAgentReport(AGENT_A, 'Agent A', input);
    expect(r.touchesThisWeek).toBe(2);
    expect(r.leadsTouchedThisWeek).toBe(1);
  });

  it('tasks due counts open tasks due today or earlier; done tasks never count', () => {
    const input = baseInput({
      leads: [lead('a1', AGENT_A, 'New')],
      tasks: [
        { id: 't1', lead_id: 'a1', agent_id: AGENT_A, due_date: '2026-11-25', done: false, created_at: '2026-11-25T09:00:00Z' },
        { id: 't2', lead_id: 'a1', agent_id: AGENT_A, due_date: '2026-11-26', done: false, created_at: '2026-11-26T09:00:00Z' },
        { id: 't3', lead_id: 'a1', agent_id: AGENT_A, due_date: '2026-11-27', done: false, created_at: '2026-11-26T09:00:00Z' },
        { id: 't4', lead_id: 'a1', agent_id: AGENT_A, due_date: '2026-11-20', done: true, created_at: '2026-11-20T09:00:00Z' },
        { id: 't5', lead_id: 'a1', agent_id: AGENT_A, due_date: null, done: false, created_at: '2026-11-26T09:00:00Z' },
      ],
    });
    const r = computeAgentReport(AGENT_A, 'Agent A', input);
    expect(r.tasksDue).toBe(2);
    expect(r.tasksOverdue).toBe(1);
  });

  it('appointments is honestly 0 until item 4', () => {
    const r = computeAgentReport(AGENT_A, 'Agent A', baseInput());
    expect(r.appointments).toBe(0);
    expect(computeAgentReportForAll(baseInput()).appointments).toBe(0);
  });
});
