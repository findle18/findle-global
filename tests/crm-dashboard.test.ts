import { describe, it, expect } from 'vitest';
import {
  addDays,
  attentionCounts,
  buildTouchIndex,
  campaignCoverage,
  followUpHealth,
  funnel,
  kpiStats,
  leadsOverTime,
  matchesDashFilter,
  sourceBreakdown,
  torontoDateOf,
  type DashContext,
  type DashLead,
} from '../lib/crm-dashboard';
import type { CrmTask, Deal, DealDeposit } from '../lib/deals';

// Fixed "now": Tue Nov 24, 2026, noon Toronto (17:00 UTC).
const TODAY = '2026-11-24';
const NOW_MS = Date.parse('2026-11-24T17:00:00Z');

function lead(overrides: Partial<DashLead> = {}): DashLead {
  return {
    id: 'lead-1',
    full_name: 'Test Lead',
    email: 'test@example.invalid',
    source: 'website',
    stage: 'New',
    status: 'New',
    created_at: '2026-11-20T15:00:00Z',
    notes: null,
    next_action: null,
    next_action_due: null,
    assigned_agent: null,
    follow_up_task: null,
    budget: null,
    areas: null,
    financing: null,
    requested_action: null,
    campaign: null,
    ...overrides,
  };
}

function ctx(overrides: Partial<DashContext> = {}): DashContext {
  return {
    touch: buildTouchIndex([], []),
    dealLeadIds: new Set<string>(),
    today: TODAY,
    nowMs: NOW_MS,
    ...overrides,
  };
}

describe('dates', () => {
  it('buckets timestamps by Toronto date', () => {
    // 2026-11-24T02:30Z is still Nov 23 in Toronto (EST, UTC-5).
    expect(torontoDateOf('2026-11-24T02:30:00Z')).toBe('2026-11-23');
    expect(torontoDateOf('2026-11-24T17:00:00Z')).toBe('2026-11-24');
  });
  it('adds days across month boundaries', () => {
    expect(addDays('2026-11-24', -29)).toBe('2026-10-26');
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
  });
});

describe('touch index', () => {
  it('merges activity + messages and keeps the latest touch', () => {
    const idx = buildTouchIndex(
      [{ lead_id: 'a', created_at: '2026-11-20T10:00:00Z' }],
      [
        { lead_id: 'a', created_at: '2026-11-22T10:00:00Z' },
        { lead_id: 'b', created_at: '2026-11-21T10:00:00Z' },
        { lead_id: null, created_at: '2026-11-21T10:00:00Z' },
      ],
    );
    expect(idx.touchedIds.has('a')).toBe(true);
    expect(idx.touchedIds.has('b')).toBe(true);
    expect(idx.lastTouchByLead.get('a')).toBe('2026-11-22T10:00:00Z');
  });
});

describe('attention predicates', () => {
  it('untouched = New/Contact requested, >24h old, no touch on record', () => {
    const old = lead({ id: 'old', created_at: '2026-11-20T15:00:00Z' });
    const fresh = lead({ id: 'fresh', created_at: '2026-11-24T16:00:00Z' });
    const touched = lead({ id: 'touched', created_at: '2026-11-20T15:00:00Z' });
    const c = ctx({
      touch: buildTouchIndex([], [{ lead_id: 'touched', created_at: '2026-11-21T00:00:00Z' }]),
    });
    expect(matchesDashFilter(old, { kind: 'untouched', label: '' }, c)).toBe(true);
    expect(matchesDashFilter(fresh, { kind: 'untouched', label: '' }, c)).toBe(false);
    expect(matchesDashFilter(touched, { kind: 'untouched', label: '' }, c)).toBe(false);
    // A Contacted lead is never "untouched" even with no logged touch.
    const contacted = lead({ id: 'c', stage: 'Contacted', created_at: '2026-11-01T00:00:00Z' });
    expect(matchesDashFilter(contacted, { kind: 'untouched', label: '' }, c)).toBe(false);
  });

  it('no-next-action counts active stages only', () => {
    const c = ctx();
    expect(matchesDashFilter(lead({ stage: 'New' }), { kind: 'no-next-action', label: '' }, c)).toBe(true);
    expect(matchesDashFilter(lead({ stage: 'Nurture' }), { kind: 'no-next-action', label: '' }, c)).toBe(false);
    expect(matchesDashFilter(lead({ stage: 'Closed' }), { kind: 'no-next-action', label: '' }, c)).toBe(false);
    expect(
      matchesDashFilter(
        lead({ stage: 'Contacted', next_action: 'Call', next_action_due: '2026-11-30' }),
        { kind: 'no-next-action', label: '' },
        c,
      ),
    ).toBe(false);
    // Legacy notes fallback still counts as having a next action.
    expect(
      matchesDashFilter(
        lead({ stage: 'Contacted', notes: '[2026-11-05] Next: Call to confirm budget — by 2026-11-07' }),
        { kind: 'no-next-action', label: '' },
        c,
      ),
    ).toBe(false);
  });

  it('overdue = past-due next action, never for Closed', () => {
    const c = ctx();
    const overdue = lead({ next_action: 'Call', next_action_due: '2026-11-20' });
    const dueToday = lead({ next_action: 'Call', next_action_due: TODAY });
    const closed = lead({ stage: 'Closed', next_action: 'Call', next_action_due: '2026-11-20' });
    expect(matchesDashFilter(overdue, { kind: 'overdue', label: '' }, c)).toBe(true);
    expect(matchesDashFilter(dueToday, { kind: 'overdue', label: '' }, c)).toBe(false);
    expect(matchesDashFilter(closed, { kind: 'overdue', label: '' }, c)).toBe(false);
  });

  it('no-deal-file flags deal stages without a deal row', () => {
    const c = ctx({ dealLeadIds: new Set(['has-deal']) });
    expect(
      matchesDashFilter(lead({ id: 'x', stage: 'Under contract' }), { kind: 'no-deal-file', label: '' }, c),
    ).toBe(true);
    expect(
      matchesDashFilter(lead({ id: 'has-deal', stage: 'Under contract' }), { kind: 'no-deal-file', label: '' }, c),
    ).toBe(false);
    expect(
      matchesDashFilter(lead({ id: 'y', stage: 'Qualified' }), { kind: 'no-deal-file', label: '' }, c),
    ).toBe(false);
  });
});

describe('attentionCounts', () => {
  it('counters equal the matching list sizes (one definition)', () => {
    const leads = [
      lead({ id: '1', created_at: '2026-11-01T00:00:00Z' }),
      lead({ id: '2', stage: 'Contacted', next_action: 'Call', next_action_due: '2026-11-10' }),
      lead({ id: '3', stage: 'Closed', next_action: 'Call', next_action_due: '2026-11-10' }),
      lead({ id: '4', stage: 'Under contract' }),
    ];
    const c = ctx();
    const att = attentionCounts(leads, [], [], [], c);
    const countFor = (kind: Parameters<typeof matchesDashFilter>[1]['kind']) =>
      leads.filter((l) => matchesDashFilter(l, { kind, label: '' }, c)).length;
    expect(att.untouched24h).toBe(countFor('untouched'));
    expect(att.noNextAction).toBe(countFor('no-next-action'));
    expect(att.overdueFollowUps).toBe(countFor('overdue'));
    expect(att.unassigned).toBe(countFor('unassigned'));
    expect(att.noDealFile).toBe(1);
    expect(att.overdueFollowUps).toBe(1); // lead 3 is Closed — excluded
  });

  it('sums deposits due within 7 days from the Phase 0 engine', () => {
    const deal: Deal = {
      id: 'd1', lead_id: '1', listing_id: null, project_title: 'Maya Towns', unit: null,
      purchase_price_cents: 61_999_000, price_basis: 'As recorded on the agreement',
      deposit_total_cents: null, status: 'Conditional', offer_date: null,
      irrevocable_at: null, condition_deadline: null, firm_date: null,
      closing_date: null, notes: null, created_at: '2026-11-20T00:00:00Z', updated_at: '2026-11-20T00:00:00Z',
    };
    const deposits: DealDeposit[] = [
      { id: 'p1', deal_id: 'd1', label: 'Deposit 1', due_date: '2026-11-25', amount_cents: 2_500_000, paid_on: null, paid_amount_cents: null, sort: 1, created_at: '2026-11-20T00:00:00Z' },
      { id: 'p2', deal_id: 'd1', label: 'Deposit 2', due_date: '2026-11-20', amount_cents: 1_000_000, paid_on: null, paid_amount_cents: null, sort: 2, created_at: '2026-11-20T00:00:00Z' },
      { id: 'p3', deal_id: 'd1', label: 'Deposit 3', due_date: '2027-02-01', amount_cents: 9_000_000, paid_on: null, paid_amount_cents: null, sort: 3, created_at: '2026-11-20T00:00:00Z' },
      { id: 'p4', deal_id: 'd1', label: 'Deposit 0', due_date: '2026-11-21', amount_cents: 5_000_000, paid_on: '2026-11-21', paid_amount_cents: 5_000_000, sort: 0, created_at: '2026-11-20T00:00:00Z' },
    ];
    const tasks: CrmTask[] = [
      { id: 't1', title: 'Overdue task', lead_id: null, deal_id: null, due_date: '2026-11-23', priority: 'High', done: false, done_at: null, created_at: '2026-11-20T00:00:00Z', updated_at: '2026-11-20T00:00:00Z' },
      { id: 't2', title: 'Done task', lead_id: null, deal_id: null, due_date: '2026-11-23', priority: 'High', done: true, done_at: '2026-11-23T00:00:00Z', created_at: '2026-11-20T00:00:00Z', updated_at: '2026-11-20T00:00:00Z' },
    ];
    const att = attentionCounts([], [deal], deposits, tasks, ctx());
    expect(att.depositsDueCount).toBe(2); // due in 1d + overdue; far-future and paid excluded
    expect(att.depositsDueCents).toBe(3_500_000);
    expect(att.depositsOverdueCount).toBe(1);
    expect(att.tasksOverdue).toBe(1);
  });
});

describe('kpiStats', () => {
  it('windows and delta are computed from Toronto arrival dates', () => {
    const leads = [
      lead({ id: 'a', created_at: '2026-11-24T12:00:00Z' }), // today
      lead({ id: 'b', created_at: '2026-11-10T12:00:00Z' }), // within 30d
      lead({ id: 'c', created_at: '2026-10-10T12:00:00Z' }), // prior 30d window
      lead({ id: 'd', created_at: '2026-08-01T12:00:00Z', stage: 'Closed' }), // old + closed
      lead({ id: 'e', created_at: '2026-08-01T12:00:00Z', stage: 'Qualified' }),
    ];
    const k = kpiStats(leads, TODAY);
    expect(k.total).toBe(5);
    expect(k.new30).toBe(2);
    expect(k.new7).toBe(1);
    expect(k.newPrev30).toBe(1);
    expect(k.new30DeltaPct).toBe(100);
    expect(k.qualified).toBe(1);
    expect(k.closed).toBe(1);
    expect(k.dailyNew30).toHaveLength(30);
    expect(k.dailyNew30.reduce((s, d) => s + d.count, 0)).toBe(2);
    expect(k.cumulative30[k.cumulative30.length - 1].count).toBe(5);
  });
});

describe('sourceBreakdown', () => {
  it('groups raw source values honestly, blanks labelled, range applied', () => {
    const leads = [
      lead({ id: '1', source: 'Meta Ads', created_at: '2026-11-20T00:00:00Z' }),
      lead({ id: '2', source: 'Meta Ads', stage: 'Closed', created_at: '2026-11-20T00:00:00Z' }),
      lead({ id: '3', source: null, created_at: '2026-11-20T00:00:00Z' }),
      lead({ id: '4', source: 'website', created_at: '2026-06-01T00:00:00Z' }), // outside 30d
    ];
    const all = sourceBreakdown(leads, null, TODAY);
    expect(all[0].source).toBe('Meta Ads');
    expect(all[0].total).toBe(2);
    expect(all[0].closed).toBe(1);
    expect(all[0].closedPct).toBe(50);
    expect(all.find((r) => r.source === '(No source recorded)')?.total).toBe(1);
    const ranged = sourceBreakdown(leads, 30, TODAY);
    expect(ranged.reduce((s, r) => s + r.total, 0)).toBe(3);
    expect(ranged.find((r) => r.source === 'website')).toBeUndefined();
  });
});

describe('funnel', () => {
  it('keeps canonical stage order; Nurture has no step conversion', () => {
    const leads = [
      lead({ id: '1', stage: 'New' }),
      lead({ id: '2', stage: 'New' }),
      lead({ id: '3', stage: 'Contacted' }),
      lead({ id: '4', stage: 'Nurture' }),
      lead({ id: '5', stage: null }),
    ];
    const rows = funnel(leads);
    expect(rows.map((r) => r.stage)).toEqual([
      'New', 'Contact requested', 'Contacted', 'Consultation scheduled', 'Qualified',
      'Actively searching', 'Offer preparation', 'Under contract', 'Closed', 'Nurture',
    ]);
    expect(rows[0].count).toBe(3); // null stage reads as New
    expect(rows[2].fromPrevPct).toBeNull(); // previous stage (Contact requested) is 0
    expect(rows[9].fromPrevPct).toBeNull(); // Nurture — side stage
    expect(rows[9].count).toBe(1);
  });
});

describe('leadsOverTime + campaignCoverage + followUpHealth', () => {
  it('buckets sum to arrivals in the window', () => {
    const leads = [
      lead({ id: '1', created_at: '2026-11-24T12:00:00Z' }),
      lead({ id: '2', created_at: '2026-11-24T13:00:00Z' }),
      lead({ id: '3', created_at: '2026-10-01T12:00:00Z' }),
    ];
    const rows = leadsOverTime(leads, 30, TODAY);
    expect(rows).toHaveLength(30);
    expect(rows.reduce((s, r) => s + r.count, 0)).toBe(2);
    expect(rows[29]).toEqual({ date: TODAY, count: 2 });
  });

  it('coverage rolls up last activity per source group', () => {
    const leads = [
      lead({ id: '1', source: 'Meta Ads', created_at: '2026-11-01T00:00:00Z' }),
      lead({ id: '2', source: 'Meta Ads', stage: 'Contacted', created_at: '2026-11-05T12:00:00Z' }),
      lead({ id: '3', source: 'website', created_at: '2026-11-03T00:00:00Z' }),
    ];
    const touch = buildTouchIndex([], [{ lead_id: '1', created_at: '2026-11-23T10:00:00Z' }]);
    const rows = campaignCoverage(leads, touch);
    const meta = rows.find((r) => r.source === 'Meta Ads')!;
    expect(meta.leads).toBe(2);
    expect(meta.worked).toBe(1);
    expect(meta.newestLead).toBe('2026-11-05');
    expect(meta.lastActivity).toBe('2026-11-23T10:00:00Z');
    expect(rows.find((r) => r.source === 'website')!.lastActivity).toBeNull();
  });

  it('health ranks overdue first, then longest waiting; healthy leads excluded', () => {
    const leads = [
      lead({ id: 'overdue', stage: 'Contacted', next_action: 'Call', next_action_due: '2026-11-15', created_at: '2026-11-01T00:00:00Z' }),
      lead({ id: 'stale', stage: 'New', created_at: '2026-10-01T00:00:00Z' }),
      lead({ id: 'healthy', stage: 'Contacted', next_action: 'Call', next_action_due: '2026-12-01', created_at: '2026-11-01T00:00:00Z' }),
      lead({ id: 'nurture', stage: 'Nurture', created_at: '2026-01-01T00:00:00Z' }),
    ];
    const touch = buildTouchIndex([], [{ lead_id: 'healthy', created_at: '2026-11-23T00:00:00Z' }]);
    const rows = followUpHealth(leads, touch, TODAY);
    expect(rows.map((r) => r.lead.id)).toEqual(['overdue', 'stale']);
    expect(rows[0].reason).toBe('Follow-up overdue');
    expect(rows[1].reason).toBe('No contact yet');
    expect(rows[1].daysWaiting).toBeGreaterThan(30);
  });
});
