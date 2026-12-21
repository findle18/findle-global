// tests/mortgage-commission.test.ts — mortgage CRM commission
// computation (2026-11-28).
//
//   npx vitest run tests/mortgage-commission.test.ts
//
// Rules verified (see lib/mortgage-commission.ts header):
//   * amount = mortgage_amount_cents * rate_bps / 10000, integer cents.
//   * null rate → null amount (shown as "Not set", never $0).
//   * no invented default rate anywhere.
import { describe, expect, it } from 'vitest';
import {
  MORTGAGE_COMMISSION_STATUSES,
  computeCommissionCents,
  formatCommissionCents,
  formatRateBps,
  isMortgageCommissionStatus,
} from '../lib/mortgage-commission';

describe('computeCommissionCents', () => {
  it('computes the seed case: $520,000 at 80 bps = $4,160.00', () => {
    expect(computeCommissionCents(52_000_000, 80)).toBe(416_000);
  });

  it('returns null when the rate is null (no rate, no amount — never $0)', () => {
    expect(computeCommissionCents(52_000_000, null)).toBeNull();
  });

  it('returns null when the mortgage amount is null', () => {
    expect(computeCommissionCents(null, 80)).toBeNull();
  });

  it('returns 0 for a 0 bps rate (an entered zero, not a missing rate)', () => {
    expect(computeCommissionCents(52_000_000, 0)).toBe(0);
  });

  it('rounds half-up to the nearest cent', () => {
    // 100001 cents * 33 bps / 10000 = 330.0033 cents → 330.
    expect(computeCommissionCents(100_001, 33)).toBe(330);
    // 150 cents * 333 bps / 10000 = 4.995 cents → 5.
    expect(computeCommissionCents(150, 333)).toBe(5);
  });

  it('returns null for negative or non-finite inputs', () => {
    expect(computeCommissionCents(-100, 80)).toBeNull();
    expect(computeCommissionCents(52_000_000, -1)).toBeNull();
    expect(computeCommissionCents(Number.NaN, 80)).toBeNull();
    expect(computeCommissionCents(52_000_000, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('formatters', () => {
  it('formats a rate in bps as a percent', () => {
    expect(formatRateBps(80)).toBe('0.80%');
    expect(formatRateBps(125)).toBe('1.25%');
  });

  it('shows "Not set" for a null rate or amount', () => {
    expect(formatRateBps(null)).toBe('Not set');
    expect(formatCommissionCents(null)).toBe('Not set');
  });

  it('formats cents as whole dollars, en-CA grouped', () => {
    expect(formatCommissionCents(416_000)).toBe('$4,160');
    expect(formatCommissionCents(0)).toBe('$0');
  });
});

describe('status list', () => {
  it('accepts exactly expected / paid / clawback / void', () => {
    expect([...MORTGAGE_COMMISSION_STATUSES]).toEqual([
      'expected',
      'paid',
      'clawback',
      'void',
    ]);
    for (const s of ['expected', 'paid', 'clawback', 'void']) {
      expect(isMortgageCommissionStatus(s)).toBe(true);
    }
    expect(isMortgageCommissionStatus('pending')).toBe(false);
    expect(isMortgageCommissionStatus(null)).toBe(false);
  });
});
