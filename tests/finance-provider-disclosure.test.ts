// Finance compliance copy guards (Dec 12, 2026 preview, Dec 7 REMIC
// audit): relationship disclosure present, Sam-confirmed no-fee/no-benefit
// compensation statement exact, mortgage CTAs ring Nidhi only, no
// unlicensed-activity claims or public commission wording on Finance surfaces.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  FINANCE_CONSENT_VERSION,
  FINANCE_DISCLOSURE_VERSION,
  FINANCE_PROVIDER,
  NIDHI_BOOKING_URL,
  NIDHI_PHONE_TEL,
  PROVIDER_DISCLOSURE,
  REFERRAL_COMPENSATION_CONFIRMED,
  RELATIONSHIP_DISCLOSURE,
} from '../lib/finance-provider';

const read = (p: string) => readFileSync(p, 'utf8');

describe('provider disclosure', () => {
  it('discloses spouse relationship and exclusive introductions', () => {
    expect(RELATIONSHIP_DISCLOSURE).toContain('spouse');
    expect(RELATIONSHIP_DISCLOSURE).toContain('exclusively to Nidhi Sharma');
    expect(PROVIDER_DISCLOSURE).toContain(RELATIONSHIP_DISCLOSURE);
  });

  it('states Sam-confirmed no-fee/no-benefit compensation exactly', () => {
    expect(REFERRAL_COMPENSATION_CONFIRMED).toBe(true);
    expect(RELATIONSHIP_DISCLOSURE).toContain(
      'Findle and Sam Sharma Realty do not receive a referral fee or other benefit for these introductions.',
    );
    expect(RELATIONSHIP_DISCLOSURE).not.toContain('Preview placeholder');
    expect(FINANCE_CONSENT_VERSION).toBe('v3');
    expect(FINANCE_DISCLOSURE_VERSION).toBe('mortgage-alliance-v3');
  });

  it('labels #10530 as the brokerage licence and keeps Nidhi identity exact', () => {
    expect(PROVIDER_DISCLOSURE).toContain('FSRA Mortgage Brokerage Licence #10530');
    expect(FINANCE_PROVIDER.representativeRole).toBe('Mortgage Agent Level 2');
    expect(FINANCE_PROVIDER.phone).toBe('437-580-0999');
    expect(NIDHI_PHONE_TEL).toBe('tel:+14375800999');
    expect(NIDHI_BOOKING_URL).toBe(
      'https://calendly.com/mortgagebynidhi/one-on-one-meeting-with-nidhi',
    );
  });
});

describe('finance surfaces stay introduction-only', () => {
  const surfaces = [
    'app/finance/page.tsx',
    'app/finance/mortgages/page.tsx',
    'app/finance/mortgages/layout.tsx',
    'app/finance/nidhi/page.tsx',
    'app/components/finance/FinanceCtaRow.tsx',
    'app/components/finance/FinancePath.tsx',
    'public/llms.txt',
  ];
  const banned = [
    'We Shop the Market',
    'rate negotiation',
    '30+ lenders',
    'dozens of lenders',
    'findle-finance.vercel.app',
    '438-580-0999',
    '4385800999',
    'broker commission',
    'co-op',
    'Call 905-805-4955',
    'tel:+19058054955',
  ];

  it.each(surfaces)('%s has no banned claims, numbers or commission wording', (file) => {
    const src = read(file);
    for (const phrase of banned) {
      expect(src.toLowerCase()).not.toContain(phrase.toLowerCase());
    }
  });

  it('mortgages page carries disclosure and Nidhi CTAs', () => {
    const src = read('app/finance/mortgages/page.tsx');
    expect(src).toContain('PROVIDER_DISCLOSURE');
    expect(src).toContain('FinanceCtaRow');
    expect(src).toContain('does not shop, compare, negotiate or recommend');
  });
});
