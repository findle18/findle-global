// Findle International — Phase 1 preview logic (Dec 25, 2026).
// Sam approved the branded-sleek preview ("Goood to go"). Preview only:
// isolated mock state, noindex, no leads/emails/WhatsApp, no ID documents,
// no binding reservation/agreement/deposit. The proposed new residential
// property exemption is PENDING until final regulations and commencement
// are verified — eligibility defaults to manual review and nothing here
// advertises universal foreign-buyer eligibility.

export const INTL_CURRENCIES = ['CAD', 'USD', 'INR', 'AED', 'GBP', 'EUR', 'CNY'] as const;
export type IntlCurrency = (typeof INTL_CURRENCIES)[number];

/** Sample preview rates only. CAD is always the calculation currency. */
export const INTL_SAMPLE_FX: Record<IntlCurrency, { rate: number; symbol: string }> = {
  CAD: { rate: 1, symbol: '$' },
  USD: { rate: 0.72, symbol: 'US$' },
  INR: { rate: 61, symbol: '₹' },
  AED: { rate: 2.68, symbol: 'AED ' },
  GBP: { rate: 0.57, symbol: '£' },
  EUR: { rate: 0.67, symbol: '€' },
  CNY: { rate: 5.2, symbol: '¥' },
};

export const INTL_FX_LABEL =
  'Sample exchange rates — preview only · production shows source + timestamp · CAD remains the calculation currency';

export function formatIntl(cadAmount: number, currency: IntlCurrency): string {
  const { rate, symbol } = INTL_SAMPLE_FX[currency];
  const sign = cadAmount < 0 ? '−' : '';
  return `${sign}${symbol}${Math.round(Math.abs(cadAmount) * rate).toLocaleString('en-CA')}`;
}

/** Ontario land transfer tax, tiered (illustrative). */
export function ontarioLtt(priceCad: number): number {
  const tiers: Array<[number, number]> = [
    [55_000, 0.005],
    [250_000, 0.01],
    [400_000, 0.015],
    [Number.POSITIVE_INFINITY, 0.02],
  ];
  let tax = 0;
  let prev = 0;
  for (const [cap, rate] of tiers) {
    if (priceCad > prev) tax += (Math.min(priceCad, cap) - prev) * rate;
    prev = cap;
  }
  return tax;
}

export interface IntlNumbers {
  priceCad: number;
  depositsCad: number;
  downPaymentCad: number;
  /** Cash still due at closing for the down payment — deposits already paid are inside it, never double-counted. */
  downPaymentBalanceCad: number;
  landTransferTaxCad: number;
  rentMonthlyCad: number;
  cashFlowMonthlyCad: number;
  grossYieldPct: number;
  breakEvenRentCad: number;
  equityYear5Cad: number;
}

export function intlNumbers(priceCad: number, toronto = true): IntlNumbers {
  const depositsCad = priceCad * 0.1;
  const downPaymentCad = priceCad * 0.2;
  const landTransferTaxCad = ontarioLtt(priceCad) * (toronto ? 2 : 1);
  const rentMonthlyCad = Math.round(priceCad * 0.00415);
  const costsMonthlyCad = Math.round(priceCad * 0.0052);
  const cashFlowMonthlyCad = rentMonthlyCad - costsMonthlyCad;
  const mortgageCad = priceCad - downPaymentCad;
  const valueYear5Cad = priceCad * Math.pow(1.03, 5);
  return {
    priceCad,
    depositsCad,
    downPaymentCad,
    downPaymentBalanceCad: downPaymentCad - depositsCad,
    landTransferTaxCad,
    rentMonthlyCad,
    cashFlowMonthlyCad,
    grossYieldPct: (rentMonthlyCad * 12 * 100) / priceCad,
    breakEvenRentCad: costsMonthlyCad,
    equityYear5Cad: valueYear5Cad - mortgageCad * 0.92,
  };
}

export interface IntlEligibilityInput {
  citizenship: string;
  immigrationStatus: string;
  residenceCountry: string;
  taxResidency: string;
}

/**
 * Preliminary result only. Citizenship, immigration status, country of
 * residence and tax residency are separate inputs. While the proposed
 * exemption is pending, every non-Canadian-status case is manual review —
 * the AI assistant can never override this.
 */
export function intlEligibility(input: IntlEligibilityInput): {
  result: 'manual_review' | 'standard_path';
  headline: string;
  body: string;
} {
  const canadian =
    input.immigrationStatus === 'Canadian citizen' ||
    input.immigrationStatus === 'Permanent resident';
  if (canadian) {
    return {
      result: 'standard_path',
      headline: 'Standard path — still reviewed',
      body: 'Canadian citizens and permanent residents follow the standard buying path. Findle still confirms your details with a person before any reservation.',
    };
  }
  return {
    result: 'manual_review',
    headline: 'Manual review',
    body: 'The proposed new-home exemption is not final law yet, so a person checks your case before any reservation or deposit. Nothing is promised here.',
  };
}

export const INTL_SCREENS = [
  'Landing',
  'Country & currency',
  'Buyer onboarding',
  'Eligibility checker',
  'Property search',
  'Property cards',
  'Investment detail',
  'Investment calculator',
  'Tax breakdown',
  'Compare 3 homes',
  'Mortgage consultation',
  'Virtual appointment',
  'Investor waitlist',
  'Ask Findle (multilingual)',
  'Investor dashboard',
  'Channel partner portal',
  'Regulatory updates',
  'Admin policy dashboard',
  'SensAI CRM pipeline',
  'Analytics',
] as const;
