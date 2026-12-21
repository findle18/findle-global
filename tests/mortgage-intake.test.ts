// tests/mortgage-intake.test.ts — shareable client intake sheet
// (2026-11-28).
//
//   npx vitest run tests/mortgage-intake.test.ts
//
// Rules verified (see lib/mortgage-intake.ts header):
//   * Tokens are 43 URL-safe characters from crypto.randomBytes(32),
//     never derived from a client id, name, or timestamp.
//   * Token state: none / sent / expired / submitted (submitted wins
//     over expired — a used link stays used).
//   * Money parses dollars → integer cents; empty is null (blank,
//     never $0); negative or non-numeric is an error, never a guess.
//   * Dates are strict YYYY-MM-DD calendar dates.
//   * A full valid payload maps onto the client patch, with
//     employment_type 'self-employed' keeping is_self_employed in step.
//   * Missing names, bad email, bad enums, future DOB, and a bad
//     first-time-buyer answer are all errors.
import { describe, expect, it } from 'vitest';

// lib/mortgage-intake pulls in lib/supabase, whose module-level client
// needs a URL/key at import time — so dummy values are set first and
// the module is loaded with a dynamic import (the app-shell.test.ts
// pattern). These are never real creds.
process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test-anon-key';

const {
  generateIntakeToken,
  intakeTokenState,
  parseDollarsToCents,
  parseIntakeDate,
  validateIntakePayload,
} = await import('../lib/mortgage-intake');
import type { MortgageIntakeTokenRow } from '../lib/mortgage-intake';

function tokenRow(overrides: Partial<MortgageIntakeTokenRow>): MortgageIntakeTokenRow {
  return {
    id: '00000000-0000-4000-8000-000000000010',
    brokerId: '00000000-0000-4000-8000-000000000001',
    clientId: '00000000-0000-4000-8000-000000000002',
    token: generateIntakeToken(),
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    submittedAt: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function validBody(): Record<string, unknown> {
  return {
    firstName: 'Test',
    lastName: 'Client',
    email: 'test.client@example.invalid',
    phone: '555-010-0000',
    address: '123 Sample Street',
    city: 'Brampton',
    dateOfBirth: '1990-05-14',
    employmentType: 'employed',
    employer: 'Sample Employer Inc.',
    jobTitle: 'Analyst',
    propertyType: 'townhouse',
    propertyPrice: '650000',
    downPayment: '130000',
    annualIncome: '160000',
    monthlyDebts: '200',
    firstTimeBuyer: 'yes',
    closingDate: '2027-02-15',
    contactConsent: true, // Phase 2 required service box
    marketingConsent: false,
  };
}

describe('generateIntakeToken', () => {
  it('produces 43 URL-safe characters', () => {
    const token = generateIntakeToken();
    expect(token).toHaveLength(43);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('is unique across 100 generations', () => {
    const tokens = new Set(Array.from({ length: 100 }, () => generateIntakeToken()));
    expect(tokens.size).toBe(100);
  });
});

describe('intakeTokenState', () => {
  it('is none without a token row', () => {
    expect(intakeTokenState(null)).toBe('none');
  });

  it('is sent for a live token', () => {
    expect(intakeTokenState(tokenRow({}))).toBe('sent');
  });

  it('is expired past expires_at', () => {
    expect(
      intakeTokenState(tokenRow({ expiresAt: new Date(Date.now() - 1000).toISOString() })),
    ).toBe('expired');
  });

  it('is submitted when submitted_at is set — even past expiry', () => {
    expect(
      intakeTokenState(
        tokenRow({
          expiresAt: new Date(Date.now() - 1000).toISOString(),
          submittedAt: new Date().toISOString(),
        }),
      ),
    ).toBe('submitted');
  });
});

describe('parseDollarsToCents', () => {
  it('parses dollars to integer cents', () => {
    expect(parseDollarsToCents('650000')).toBe(65_000_000);
    expect(parseDollarsToCents('130000.50')).toBe(13_000_050);
    expect(parseDollarsToCents(200)).toBe(20_000);
    expect(parseDollarsToCents('$1,250.75')).toBe(125_075);
  });

  it('returns null for empty input (blank, never $0)', () => {
    expect(parseDollarsToCents('')).toBeNull();
    expect(parseDollarsToCents(null)).toBeNull();
    expect(parseDollarsToCents(undefined)).toBeNull();
  });

  it('returns undefined for negative, non-numeric, or absurd input', () => {
    expect(parseDollarsToCents('-5')).toBeUndefined();
    expect(parseDollarsToCents('abc')).toBeUndefined();
    expect(parseDollarsToCents('100000000')).toBeUndefined();
    expect(parseDollarsToCents(Number.NaN)).toBeUndefined();
  });
});

describe('parseIntakeDate', () => {
  it('accepts a real calendar date', () => {
    expect(parseIntakeDate('1990-05-14')).toBe('1990-05-14');
  });

  it('returns null for empty input', () => {
    expect(parseIntakeDate('')).toBeNull();
    expect(parseIntakeDate(null)).toBeNull();
  });

  it('rejects impossible dates and wrong formats', () => {
    expect(parseIntakeDate('2026-02-30')).toBeUndefined();
    expect(parseIntakeDate('14/05/1990')).toBeUndefined();
    expect(parseIntakeDate('1990-13-01')).toBeUndefined();
    expect(parseIntakeDate(19900514)).toBeUndefined();
  });
});

describe('validateIntakePayload', () => {
  it('maps a full valid payload onto the client patch', () => {
    const result = validateIntakePayload(validBody());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.patch.first_name).toBe('Test');
    expect(result.patch.last_name).toBe('Client');
    expect(result.patch.email).toBe('test.client@example.invalid');
    expect(result.patch.property_price_cents).toBe(65_000_000);
    expect(result.patch.down_payment_cents).toBe(13_000_000);
    expect(result.patch.annual_income_cents).toBe(16_000_000);
    expect(result.patch.monthly_debts_cents).toBe(20_000);
    expect(result.patch.employment_type).toBe('employed');
    expect(result.patch.is_self_employed).toBe(false);
    expect(result.patch.is_first_time_buyer).toBe(true);
    expect(result.patch.property_type).toBe('townhouse');
    expect(result.patch.date_of_birth).toBe('1990-05-14');
    expect(result.patch.closing_date).toBe('2027-02-15');
  });

  it('keeps is_self_employed in step with self-employed', () => {
    const result = validateIntakePayload({ ...validBody(), employmentType: 'self-employed' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.patch.employment_type).toBe('self-employed');
    expect(result.patch.is_self_employed).toBe(true);
  });

  it('turns empty optional fields into null (clear, never stale)', () => {
    const result = validateIntakePayload({
      ...validBody(),
      email: '',
      employer: '',
      jobTitle: '',
      dateOfBirth: '',
      closingDate: '',
      employmentType: '',
      propertyType: '',
      annualIncome: '',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.patch.email).toBeNull();
    expect(result.patch.employer).toBeNull();
    expect(result.patch.employment_type).toBeNull();
    expect(result.patch.is_self_employed).toBe(false);
    expect(result.patch.property_type).toBeNull();
    expect(result.patch.annual_income_cents).toBeNull();
    expect(result.patch.date_of_birth).toBeNull();
  });

  it('rejects missing names', () => {
    const missingFirst = validateIntakePayload({ ...validBody(), firstName: '  ' });
    expect(missingFirst.ok).toBe(false);
    if (missingFirst.ok) return;
    expect(missingFirst.errors.join(' ')).toContain('First name is required.');
    const missingLast = validateIntakePayload({ ...validBody(), lastName: '' });
    expect(missingLast.ok).toBe(false);
  });

  it('rejects a bad email and bad enums', () => {
    const badEmail = validateIntakePayload({ ...validBody(), email: 'not-an-email' });
    expect(badEmail.ok).toBe(false);
    const badEmployment = validateIntakePayload({ ...validBody(), employmentType: 'student' });
    expect(badEmployment.ok).toBe(false);
    const badProperty = validateIntakePayload({ ...validBody(), propertyType: 'castle' });
    expect(badProperty.ok).toBe(false);
    const badFirstTime = validateIntakePayload({ ...validBody(), firstTimeBuyer: 'maybe' });
    expect(badFirstTime.ok).toBe(false);
  });

  it('rejects negative money and a future date of birth', () => {
    const badMoney = validateIntakePayload({ ...validBody(), monthlyDebts: '-50' });
    expect(badMoney.ok).toBe(false);
    const futureDob = validateIntakePayload({ ...validBody(), dateOfBirth: '2030-01-01' });
    expect(futureDob.ok).toBe(false);
  });

  it('rejects a non-object body', () => {
    expect(validateIntakePayload(null).ok).toBe(false);
    expect(validateIntakePayload('nope').ok).toBe(false);
    expect(validateIntakePayload([]).ok).toBe(false);
  });
});
