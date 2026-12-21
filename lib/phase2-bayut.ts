// Phase 2 Bayut-style layer (Sam Dec 18, 2026 — preview first).
// Honest-data rules: verified only with a verified date on file,
// good-deal only from the Findle Estimate comps model (withheld
// under 8 comps in lib/purchase-test), monthly is an editable
// example assumption (lib/finance-assumptions), never a quote.
import { EXAMPLE_AMORT_YEARS, EXAMPLE_DOWN_PCT, EXAMPLE_RATE_PCT } from './finance-assumptions';
import { monthlyMortgagePaymentCents } from './mortgage';

export function parsePriceDollars(text?: string | number | null): number | null {
  if (typeof text === 'number') return Number.isFinite(text) && text > 10000 ? text : null;
  if (!text) return null;
  // A descriptive band ("Townhomes from the $600,000s", Rolling Woods)
  // or TBA price has no exact purchasable figure: the band floor must
  // never feed monthly/finance math as if it were the price.
  if (/pricing\s*tba|price\s*tba|contact for pricing/i.test(String(text))) return null;
  const m = String(text).replace(/,/g, '').match(/\$\s*([\d.]+)\s*([kKmM])?([sS])?\b/);
  if (!m || m[3]) return null;
  let n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return null;
  if (m[2]?.toLowerCase() === 'k') n *= 1_000;
  if (m[2]?.toLowerCase() === 'm') n *= 1_000_000;
  return n > 10000 ? Math.round(n) : null;
}

export interface MonthlyBreakdown {
  price: number; down: number; mortgage: number; payment: number;
  condoFee: number; taxMonthly: number; total: number;
  ratePct: number; amortYears: number; downPct: number;
}

export function monthlyBreakdown(
  price: number,
  opts: { condoFee?: number | null; taxAnnual?: number | null } = {},
): MonthlyBreakdown | null {
  if (!Number.isFinite(price) || price <= 10000) return null;
  const down = Math.round((price * EXAMPLE_DOWN_PCT) / 100);
  const mortgage = price - down;
  // PR2: Canadian semi-annual compounding via lib/mortgage.ts —
  // was rate/12 (US), which overstated Arbor Grove by ~$15/mo.
  const payment = Math.round(monthlyMortgagePaymentCents(mortgage * 100, EXAMPLE_RATE_PCT, EXAMPLE_AMORT_YEARS) / 100);
  const condoFee = opts.condoFee && opts.condoFee > 0 ? Math.round(opts.condoFee) : 0;
  const taxMonthly = opts.taxAnnual && opts.taxAnnual > 100 ? Math.round(opts.taxAnnual / 12) : 0;
  return {
    price, down, mortgage, payment, condoFee, taxMonthly,
    total: payment + condoFee + taxMonthly,
    ratePct: EXAMPLE_RATE_PCT, amortYears: EXAMPLE_AMORT_YEARS, downPct: EXAMPLE_DOWN_PCT,
  };
}

export const money = (n: number) => `$${Math.round(n).toLocaleString('en-CA')}`;

/** Good-deal label from estimate verdict — null (withheld) unless the
 *  estimate itself passed the >=8 comps gate and priced below range. */
export function goodDealLabel(est: {
  ok: boolean; verdict?: string; gapPct?: number; compsUsed: number;
} | null | undefined): string | null {
  if (!est?.ok || est.compsUsed < 8 || est.verdict !== 'below') return null;
  const gap = est.gapPct != null && est.gapPct < 0 ? ` ${Math.abs(est.gapPct)}% below estimate` : '';
  return `Good deal${gap} · ${est.compsUsed} comps`;
}
