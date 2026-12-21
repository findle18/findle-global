import { describe, it, expect } from 'vitest';
import {
  formatMoney,
  parseMoneyToCents,
  depositTotals,
  isDepositPaid,
  daysUntil,
  dealObligations,
  taskObligations,
  type Deal,
  type DealDeposit,
  type CrmTask,
} from '../lib/deals';

const TODAY = '2026-11-24';

function deal(overrides: Partial<Deal> = {}): Deal {
  return {
    id: 'deal-1',
    lead_id: 'lead-1',
    listing_id: null,
    project_title: 'Maya Towns',
    unit: '32',
    purchase_price_cents: 61_999_000,
    price_basis: 'As recorded on the agreement',
    deposit_total_cents: null,
    status: 'Conditional',
    offer_date: '2026-11-20',
    irrevocable_at: null,
    condition_deadline: null,
    firm_date: null,
    closing_date: null,
    notes: null,
    created_at: '2026-11-20T00:00:00Z',
    updated_at: '2026-11-20T00:00:00Z',
    ...overrides,
  };
}

function deposit(overrides: Partial<DealDeposit> = {}): DealDeposit {
  return {
    id: 'dep-1',
    deal_id: 'deal-1',
    label: 'Deposit 1',
    due_date: '2026-11-25',
    amount_cents: 2_500_000,
    paid_on: null,
    paid_amount_cents: null,
    sort: 0,
    created_at: '2026-11-20T00:00:00Z',
    ...overrides,
  };
}

describe('formatMoney / parseMoneyToCents', () => {
  it('formats whole dollars without cents and keeps cents when present', () => {
    expect(formatMoney(12_500_000)).toBe('$125,000');
    expect(formatMoney(61_999_050)).toBe('$619,990.50');
    expect(formatMoney(null)).toBe('—');
  });

  it('parses typed amounts into exact cents', () => {
    expect(parseMoneyToCents('125,000')).toBe(12_500_000);
    expect(parseMoneyToCents('$619,990.50')).toBe(61_999_050);
    expect(parseMoneyToCents('')).toBeNull();
    expect(parseMoneyToCents('abc')).toBeNull();
    expect(parseMoneyToCents('-5')).toBeNull();
  });
});

describe('depositTotals — sums in cents', () => {
  it('sums scheduled and paid exactly, including a partial payment', () => {
    const deps = [
      deposit({ amount_cents: 2_500_000, paid_on: '2026-11-21', paid_amount_cents: 2_500_000 }),
      deposit({ id: 'dep-2', amount_cents: 2_500_000, paid_on: null, paid_amount_cents: 1_000_000 }),
      deposit({ id: 'dep-3', amount_cents: 5_000_000 }),
    ];
    const t = depositTotals(deps, 10_000_000);
    expect(t.scheduledCents).toBe(10_000_000);
    expect(t.paidCents).toBe(3_500_000);
    expect(t.outstandingCents).toBe(6_500_000);
    expect(t.sumMismatch).toBe(false);
  });

  it('treats a paid date with no paid amount as paid in full', () => {
    const t = depositTotals([deposit({ paid_on: '2026-11-21' })]);
    expect(t.paidCents).toBe(2_500_000);
    expect(t.outstandingCents).toBe(0);
  });

  it('flags when instalments do not sum to the expected total', () => {
    const t = depositTotals([deposit({ amount_cents: 2_500_000 })], 10_000_000);
    expect(t.sumMismatch).toBe(true);
  });

  it('isDepositPaid honours partial payments', () => {
    expect(isDepositPaid(deposit({ paid_amount_cents: 2_500_000 }))).toBe(true);
    expect(isDepositPaid(deposit({ paid_amount_cents: 1_000_000 }))).toBe(false);
    expect(isDepositPaid(deposit({}))).toBe(false);
  });
});

describe('daysUntil', () => {
  it('counts whole days, negative when past', () => {
    expect(daysUntil('2026-11-24', TODAY)).toBe(0);
    expect(daysUntil('2026-12-01', TODAY)).toBe(7);
    expect(daysUntil('2026-11-20', TODAY)).toBe(-4);
  });
});

describe('dealObligations — the reminder engine', () => {
  it('surfaces an unpaid deposit due within 7 days and an overdue one', () => {
    const deps = [
      deposit({ id: 'a', due_date: '2026-11-30' }),
      deposit({ id: 'b', label: 'Deposit 2', due_date: '2026-11-22' }),
      deposit({ id: 'c', label: 'Deposit 3', due_date: '2027-03-01' }), // outside window
      deposit({ id: 'd', label: 'Deposit 4', due_date: '2026-11-26', paid_on: '2026-11-24' }), // paid
    ];
    const obs = dealObligations(deal(), deps, TODAY);
    expect(obs.map((o) => o.depositId)).toEqual(['b', 'a']);
    expect(obs[0].overdue).toBe(true);
    expect(obs[1].daysUntil).toBe(6);
  });

  it('surfaces condition, irrevocable and closing dates inside the window only', () => {
    const d = deal({
      condition_deadline: '2026-11-27',
      irrevocable_at: '2026-11-24T23:59:00-05:00',
      closing_date: '2027-06-01',
    });
    const obs = dealObligations(d, [], TODAY);
    expect(obs.map((o) => o.kind)).toEqual(['irrevocable', 'condition']);
  });

  it('closed and fell-through deals carry no obligations', () => {
    const deps = [deposit({ due_date: '2026-11-22' })];
    expect(dealObligations(deal({ status: 'Closed' }), deps, TODAY)).toEqual([]);
    expect(dealObligations(deal({ status: 'Fell through' }), deps, TODAY)).toEqual([]);
  });
});

describe('taskObligations', () => {
  it('surfaces open tasks due in the window, skips done and undated', () => {
    const tasks: CrmTask[] = [
      {
        id: 't1', title: 'Call the lawyer', lead_id: 'lead-1', deal_id: 'deal-1',
        due_date: '2026-11-25', priority: 'High', done: false, done_at: null,
        created_at: '2026-11-24T00:00:00Z', updated_at: '2026-11-24T00:00:00Z',
      },
      {
        id: 't2', title: 'Done thing', lead_id: null, deal_id: null,
        due_date: '2026-11-24', priority: 'Normal', done: true, done_at: '2026-11-24T00:00:00Z',
        created_at: '2026-11-24T00:00:00Z', updated_at: '2026-11-24T00:00:00Z',
      },
      {
        id: 't3', title: 'Someday', lead_id: null, deal_id: null,
        due_date: null, priority: 'Low', done: false, done_at: null,
        created_at: '2026-11-24T00:00:00Z', updated_at: '2026-11-24T00:00:00Z',
      },
    ];
    const obs = taskObligations(tasks, new Map([['deal-1', 'Maya Towns']]), TODAY);
    expect(obs).toHaveLength(1);
    expect(obs[0].label).toBe('Call the lawyer');
    expect(obs[0].dealTitle).toBe('Maya Towns');
  });
});
