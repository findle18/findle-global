// lib/mortgage.ts — ONE Canadian mortgage formula site-wide (PR2).
// Canadian semi-annual compounding: monthly rate j = (1 + rate/2)^(1/6) − 1
// payment = P · j / (1 − (1 + j)^−n). Never rate/12 (US monthly compounding).
// All money integer cents; invalid inputs return 0.

function cleanCents(cents: number): number {
  if (!Number.isFinite(cents) || cents <= 0) return 0;
  return Math.floor(cents);
}

export function canadianMonthlyRate(annualRatePct: number): number {
  return Math.pow(1 + annualRatePct / 200, 1 / 6) - 1;
}

export function monthlyMortgagePaymentCents(
  principalCents: number,
  annualRatePct: number,
  amortYears: number,
): number {
  const principal = cleanCents(principalCents);
  const n = Math.floor(amortYears * 12);
  if (principal === 0 || n <= 0) return 0;
  if (!Number.isFinite(annualRatePct) || annualRatePct <= 0) {
    return Math.floor((principal + n / 2) / n);
  }
  const r = canadianMonthlyRate(annualRatePct);
  const payment = (principal * r) / (1 - Math.pow(1 + r, -n));
  if (!Number.isFinite(payment) || payment <= 0) return 0;
  return Math.round(payment);
}

/** Inverse of monthlyMortgagePaymentCents — same rate formula. */
export function maxMortgageFromPaymentCents(
  monthlyPaymentCents: number,
  annualRatePct: number,
  amortYears: number,
): number {
  const payment = cleanCents(monthlyPaymentCents);
  const n = Math.floor(amortYears * 12);
  if (payment === 0 || n <= 0) return 0;
  if (!Number.isFinite(annualRatePct) || annualRatePct < 0) return 0;
  if (annualRatePct === 0) return payment * n;
  const r = canadianMonthlyRate(annualRatePct);
  const principal = (payment * (1 - Math.pow(1 + r, -n))) / r;
  if (!Number.isFinite(principal) || principal <= 0) return 0;
  return Math.round(principal);
}
