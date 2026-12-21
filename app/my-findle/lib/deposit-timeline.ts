// Homepage redesign (2026-11-28) — deposit timeline rows for the
// Finance cash plan graph + table.
//
// Each row shows BOTH the payment due at that milestone AND the total
// deposits due by then (running total). Builder wording is preserved:
// until the visitor supplies a signing date, the due text is the
// builder's own wording ("30 days after signing", "At signing") —
// never an invented calendar date. With a signing date, the same steps
// resolve to real dates (signing date + due days).
import {
  resolveInstalments,
  dueLabel,
  type DepositInput,
} from '../../../lib/help-me-choose';

export interface DepositTimelineRow {
  /** Builder wording, e.g. "30 days after signing" (or the schedule's own label). */
  label: string;
  /** Due text shown: a real date once a signing date is given, else the builder wording. */
  dueText: string;
  /** Resolved calendar date (YYYY-MM-DD) when a signing date was given, else null. */
  dueDate: string | null;
  amountCents: number;
  runningTotalCents: number;
}

function addDays(isoDate: string, days: number): string | null {
  const d = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function buildDepositTimeline(
  deposits: DepositInput[],
  priceCents: number | null,
  startDateISO: string | null,
): { rows: DepositTimelineRow[]; totalCents: number } {
  const { instalments } = resolveInstalments(deposits, priceCents);
  const rows: DepositTimelineRow[] = [];
  let running = 0;
  for (const ins of instalments) {
    running += ins.amountCents;
    const dueDate =
      startDateISO && typeof ins.dueDays === 'number'
        ? addDays(startDateISO, ins.dueDays)
        : null;
    rows.push({
      label: ins.label ?? dueLabel(ins.dueDays),
      dueText: dueDate ?? (ins.label ?? dueLabel(ins.dueDays)),
      dueDate,
      amountCents: ins.amountCents,
      runningTotalCents: running,
    });
  }
  return { rows, totalCents: running };
}

// ---------------------------------------------------------------------------
// Cash due in the first 30 days (customer journey §2, 2026-11-28).
//
// The comparison's FIRST row: signing deposit + every instalment due
// within 30 days of signing, from the documented builder schedule.
// "Later deposits" is everything dated after day 30. The two never
// overlap and never double-count:
//
// - A signing deposit listed twice counts ONCE. Builder schedules
//   sometimes state the same payment two ways ("$25,000 at signing"
//   AND a first instalment of 5% that resolves to $25,000); identical
//   (due point, amount) entries are merged and `dedupedCount` records
//   how many lines were merged, so the merge is visible, never silent.
// - Undated instalments and percent instalments without a price are
//   NEVER counted into either window — they are flagged in
//   `incompleteTotal` and the caller shows "Confirm with builder".
// - A missing schedule (no instalments at all) returns nulls with
//   needsConfirmation — the caller must NOT render an estimate.
// ---------------------------------------------------------------------------

export interface First30DaysCash {
  /** Deposits due at signing + within 30 days, cents. null = cannot be
   *  computed (no dated instalments / percentage without a price). */
  first30Cents: number | null;
  /** Deposits due after day 30, cents. null = cannot be computed.
   *  0 is a real value: the whole schedule falls in the first 30 days. */
  laterCents: number | null;
  /** Amount due at signing (day 0), cents — part of first30Cents.
   *  null when nothing is due at signing or it cannot be computed. */
  signingCents: number | null;
  /** True when the schedule is missing, undated, or partly unresolvable. */
  needsConfirmation: boolean;
  /** Which total is incomplete, for the "Confirm with builder" label. */
  incompleteTotal: string | null;
  /** Duplicate schedule lines merged so a payment counts once. */
  dedupedCount: number;
  /** The first-30-days instalments, in due order, for the breakdown. */
  rows: { label: string; dueText: string; amountCents: number }[];
}

export function cashDueInFirst30Days(
  deposits: DepositInput[],
  priceCents: number | null,
): First30DaysCash {
  const { instalments, unresolvedPercent } = resolveInstalments(deposits, priceCents);
  // Merge identical (due point, amount) entries: a signing deposit
  // stated twice is one payment, not two.
  const seen = new Set<string>();
  const deduped: typeof instalments = [];
  let dedupedCount = 0;
  for (const ins of instalments) {
    const key = `${ins.dueDays ?? 'null'}:${ins.amountCents}`;
    if (seen.has(key)) {
      dedupedCount += 1;
      continue;
    }
    seen.add(key);
    deduped.push(ins);
  }
  const dated = deduped.filter((x) => x.dueDays !== null);
  const undated = deduped.filter((x) => x.dueDays === null);
  const sorted = [...dated].sort((a, b) => (a.dueDays as number) - (b.dueDays as number));
  const within30 = sorted.filter((x) => (x.dueDays as number) <= 30);
  const after30 = sorted.filter((x) => (x.dueDays as number) > 30);
  const signing = sorted.filter((x) => x.dueDays === 0);
  const sum = (xs: typeof sorted) => xs.reduce((s, x) => s + x.amountCents, 0);
  const needsConfirmation =
    deduped.length === 0 || unresolvedPercent || undated.length > 0;
  return {
    first30Cents: dated.length > 0 ? sum(within30) : null,
    laterCents: dated.length > 0 ? sum(after30) : null,
    signingCents: signing.length > 0 ? sum(signing) : null,
    needsConfirmation,
    incompleteTotal: needsConfirmation
      ? deduped.length === 0
        ? 'deposit schedule'
        : 'deposit due dates'
      : null,
    dedupedCount,
    rows: within30.map((ins) => ({
      label: ins.label ?? dueLabel(ins.dueDays),
      dueText: ins.label ?? dueLabel(ins.dueDays),
      amountCents: ins.amountCents,
    })),
  };
}
