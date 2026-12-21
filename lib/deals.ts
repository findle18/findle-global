// Phase 0 — Deal file logic (Sam's CRM, single-tenant).
//
// Pure helpers shared by /admin/deals, /admin/tasks and the CRM lead view.
// Money is ALWAYS integer cents: instalment sums are compared in cents so a
// displayed total can never drift from the sum of its instalments
// (findle_release_checks). Dates are plain 'YYYY-MM-DD' strings in
// America/Toronto terms — callers pass `today` in that format so the logic
// is deterministic and unit-testable.

export const DEAL_STATUSES = [
  'Offer submitted',
  'Conditional',
  'Firm',
  'Closed',
  'Fell through',
  'On hold',
] as const;

export type DealStatus = (typeof DEAL_STATUSES)[number];

/** Deals in these statuses still carry live obligations. */
export const ACTIVE_DEAL_STATUSES: readonly string[] = [
  'Offer submitted',
  'Conditional',
  'Firm',
  'On hold',
];

export type Deal = {
  id: string;
  lead_id: string | null;
  listing_id: string | null;
  project_title: string;
  unit: string | null;
  purchase_price_cents: number | null;
  price_basis: string;
  deposit_total_cents: number | null;
  status: string;
  offer_date: string | null;
  irrevocable_at: string | null;
  condition_deadline: string | null;
  firm_date: string | null;
  closing_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type DealDeposit = {
  id: string;
  deal_id: string;
  label: string;
  due_date: string;
  amount_cents: number;
  paid_on: string | null;
  paid_amount_cents: number | null;
  sort: number;
  created_at: string;
};

export type DealDocument = {
  id: string;
  deal_id: string;
  name: string;
  storage_path: string;
  mime_type: string | null;
  size_bytes: number | null;
  uploaded_at: string;
};

export type CrmTask = {
  id: string;
  title: string;
  lead_id: string | null;
  deal_id: string | null;
  due_date: string | null;
  priority: string;
  done: boolean;
  done_at: string | null;
  created_at: string;
  updated_at: string;
  /** Sequence reminder linkage (CRM item 2). NULL on ordinary tasks. */
  followup_enrolment_id?: string | null;
  followup_step_index?: number | null;
};

/** Format integer cents as a CAD string, e.g. 12500000 -> "$125,000". */
export function formatMoney(cents: number | null | undefined): string {
  if (cents == null || !Number.isFinite(cents)) return '—';
  const dollars = cents / 100;
  const hasCents = cents % 100 !== 0;
  return dollars.toLocaleString('en-CA', {
    style: 'currency',
    currency: 'CAD',
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

/** Parse a user-typed dollar amount ("125,000", "$125000.50") into cents. */
export function parseMoneyToCents(raw: string): number | null {
  const cleaned = raw.replace(/[$,\s]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export type DepositTotals = {
  /** Sum of every instalment amount, in cents. */
  scheduledCents: number;
  /** Sum actually paid (paid_amount_cents, falling back to amount when only a paid date is set), in cents. */
  paidCents: number;
  /** Scheduled minus paid, never below zero. */
  outstandingCents: number;
  /** True when the deal carries an expected total and the instalments do not sum to it. */
  sumMismatch: boolean;
};

export function depositTotals(
  deposits: Pick<DealDeposit, 'amount_cents' | 'paid_on' | 'paid_amount_cents'>[],
  expectedTotalCents?: number | null,
): DepositTotals {
  let scheduled = 0;
  let paid = 0;
  for (const d of deposits) {
    scheduled += d.amount_cents;
    if (d.paid_amount_cents != null) paid += d.paid_amount_cents;
    else if (d.paid_on) paid += d.amount_cents;
  }
  return {
    scheduledCents: scheduled,
    paidCents: paid,
    outstandingCents: Math.max(0, scheduled - paid),
    sumMismatch: expectedTotalCents != null && expectedTotalCents !== scheduled,
  };
}

export function isDepositPaid(d: Pick<DealDeposit, 'paid_on' | 'paid_amount_cents' | 'amount_cents'>): boolean {
  if (d.paid_amount_cents != null) return d.paid_amount_cents >= d.amount_cents;
  return d.paid_on != null;
}

/** Whole days from `today` to `date` (both 'YYYY-MM-DD'); negative = past. */
export function daysUntil(date: string, today: string): number {
  const a = Date.parse(`${date}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  return Math.round((a - b) / 86_400_000);
}

export type ObligationKind = 'deposit' | 'condition' | 'irrevocable' | 'closing' | 'task';

export type Obligation = {
  kind: ObligationKind;
  /** Human label, e.g. "Deposit 2 — $25,000" or "Condition deadline". */
  label: string;
  /** 'YYYY-MM-DD' the obligation falls due (irrevocable uses its date part). */
  date: string;
  daysUntil: number;
  overdue: boolean;
  dealId: string | null;
  dealTitle: string | null;
  leadId: string | null;
  taskId?: string;
  depositId?: string;
  amountCents?: number | null;
};

/** How many days ahead the reminder engine surfaces an item. */
export const REMINDER_WINDOW_DAYS = 7;

function pushDateObligation(
  out: Obligation[],
  kind: ObligationKind,
  label: string,
  date: string | null,
  today: string,
  deal: Deal,
) {
  if (!date) return;
  const d = daysUntil(date, today);
  if (d > REMINDER_WINDOW_DAYS) return;
  out.push({
    kind,
    label,
    date,
    daysUntil: d,
    overdue: d < 0,
    dealId: deal.id,
    dealTitle: deal.project_title,
    leadId: deal.lead_id,
  });
}

/**
 * Every live obligation for one deal: unpaid deposits due within the
 * reminder window (or overdue), plus condition / irrevocable / closing
 * dates in the same window. Closed and fell-through deals carry none.
 * Sorted most urgent first.
 */
export function dealObligations(
  deal: Deal,
  deposits: DealDeposit[],
  today: string,
): Obligation[] {
  if (!ACTIVE_DEAL_STATUSES.includes(deal.status)) return [];
  const out: Obligation[] = [];

  for (const dep of deposits) {
    if (dep.deal_id !== deal.id || isDepositPaid(dep)) continue;
    const d = daysUntil(dep.due_date, today);
    if (d > REMINDER_WINDOW_DAYS) continue;
    out.push({
      kind: 'deposit',
      label: `${dep.label} — ${formatMoney(dep.amount_cents)}`,
      date: dep.due_date,
      daysUntil: d,
      overdue: d < 0,
      dealId: deal.id,
      dealTitle: deal.project_title,
      leadId: deal.lead_id,
      depositId: dep.id,
      amountCents: dep.amount_cents,
    });
  }

  pushDateObligation(out, 'condition', 'Condition deadline', deal.condition_deadline, today, deal);
  pushDateObligation(
    out,
    'irrevocable',
    'Offer irrevocable deadline',
    deal.irrevocable_at ? deal.irrevocable_at.slice(0, 10) : null,
    today,
    deal,
  );
  pushDateObligation(out, 'closing', 'Closing date', deal.closing_date, today, deal);

  return out.sort((a, b) => a.daysUntil - b.daysUntil || a.date.localeCompare(b.date));
}

/** Open tasks due within the reminder window (or overdue), most urgent first. */
export function taskObligations(
  tasks: CrmTask[],
  dealTitles: Map<string, string>,
  today: string,
): Obligation[] {
  const out: Obligation[] = [];
  for (const t of tasks) {
    if (t.done || !t.due_date) continue;
    const d = daysUntil(t.due_date, today);
    if (d > REMINDER_WINDOW_DAYS) continue;
    out.push({
      kind: 'task',
      label: t.title,
      date: t.due_date,
      daysUntil: d,
      overdue: d < 0,
      dealId: t.deal_id,
      dealTitle: t.deal_id ? (dealTitles.get(t.deal_id) ?? null) : null,
      leadId: t.lead_id,
      taskId: t.id,
    });
  }
  return out.sort((a, b) => a.daysUntil - b.daysUntil || a.date.localeCompare(b.date));
}

/** Today's date in America/Toronto as 'YYYY-MM-DD'. */
export function torontoToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
