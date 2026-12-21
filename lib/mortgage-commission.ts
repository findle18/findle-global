// lib/mortgage-commission.ts — broker commission computation for the
// mortgage CRM (Phase 1 extension, preview only).
//
// Rules (Sam, Nov 28, 2026):
//   * amount = mortgage_amount_cents * rate_bps / 10000, integer cents.
//   * The rate is ENTERED BY THE BROKER per file. There is NO default
//     rate: a null rate means the amount is null and the UI shows
//     "Not set" — never $0, never an invented figure.
//   * Every unpaid/expected figure is labelled "Estimate only" in the
//     UI. Nothing here is a payment promise.
//   * Commission wording is CRM-internal only — it never appears on a
//     public page.

export const MORTGAGE_COMMISSION_STATUSES = [
  'expected',
  'paid',
  'clawback',
  'void',
] as const;
export type MortgageCommissionStatus =
  (typeof MORTGAGE_COMMISSION_STATUSES)[number];

export const MORTGAGE_COMMISSION_STATUS_LABELS: Record<
  MortgageCommissionStatus,
  string
> = {
  expected: 'Expected',
  paid: 'Paid',
  clawback: 'Clawback',
  void: 'Void',
};

export function isMortgageCommissionStatus(
  value: unknown,
): value is MortgageCommissionStatus {
  return (
    typeof value === 'string' &&
    (MORTGAGE_COMMISSION_STATUSES as readonly string[]).includes(value)
  );
}

/**
 * Commission amount in integer cents, or null when there is no rate
 * to compute from. Rounding is half-up to the nearest cent
 * (Math.round on the exact product) — the DB check constraint
 * mortgage_commissions_rate_amount_pair keeps a null rate paired
 * with a null amount and vice versa.
 */
export function computeCommissionCents(
  mortgageAmountCents: number | null,
  rateBps: number | null,
): number | null {
  if (mortgageAmountCents === null || rateBps === null) return null;
  if (!Number.isFinite(mortgageAmountCents) || !Number.isFinite(rateBps)) {
    return null;
  }
  if (mortgageAmountCents < 0 || rateBps < 0) return null;
  return Math.round((mortgageAmountCents * rateBps) / 10000);
}

/** Basis points → percent with two decimals (80 bps → "0.80%"). */
export function formatRateBps(rateBps: number | null): string {
  if (rateBps === null || rateBps === undefined) return 'Not set';
  return `${(rateBps / 100).toFixed(2)}%`;
}

/** Cents → "$4,160"; null stays "Not set" (never $0 for a missing amount). */
export function formatCommissionCents(amountCents: number | null): string {
  if (amountCents === null || amountCents === undefined) return 'Not set';
  return `$${Math.round(amountCents / 100).toLocaleString('en-CA')}`;
}
