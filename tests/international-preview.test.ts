import { describe, expect, it } from 'vitest';
import {
  formatIntl,
  intlEligibility,
  intlNumbers,
  ontarioLtt,
} from '../lib/international-preview';

describe('Findle International preview logic', () => {
  it('keeps CAD as the calculation currency and labels sample FX', () => {
    expect(formatIntl(589_900, 'CAD')).toBe('$589,900');
    expect(formatIntl(100_000, 'INR')).toBe('₹6,100,000');
    expect(formatIntl(-1_000, 'USD')).toBe('−US$720');
  });

  it('never double-counts deposits inside the down payment', () => {
    const n = intlNumbers(589_900);
    expect(n.depositsCad).toBeCloseTo(58_990);
    expect(n.downPaymentCad).toBeCloseTo(117_980);
    expect(n.downPaymentBalanceCad).toBeCloseTo(58_990);
  });

  it('computes tiered Ontario LTT and doubles it for Toronto MLTT', () => {
    expect(ontarioLtt(400_000)).toBeCloseTo(275 + 1_950 + 2_250);
    const toronto = intlNumbers(400_000, true);
    const ontarioOnly = intlNumbers(400_000, false);
    expect(toronto.landTransferTaxCad).toBeCloseTo(ontarioOnly.landTransferTaxCad * 2);
  });

  it('defaults uncertain eligibility to manual review while exemption is pending', () => {
    const r = intlEligibility({
      citizenship: 'India',
      immigrationStatus: 'No Canadian status',
      residenceCountry: 'UAE',
      taxResidency: 'UAE',
    });
    expect(r.result).toBe('manual_review');
    expect(r.body).toContain('not final law');
  });

  it('separates citizenship from immigration status', () => {
    const r = intlEligibility({
      citizenship: 'India',
      immigrationStatus: 'Permanent resident',
      residenceCountry: 'Canada',
      taxResidency: 'Canada',
    });
    expect(r.result).toBe('standard_path');
  });
});
