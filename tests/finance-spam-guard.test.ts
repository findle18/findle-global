// Finance intro/readiness spam guard (Dec 13, 2026 bot submissions).
// Pure unit tests only — no live DB rows, no sends.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  evaluateFinanceSpam,
  evaluateRepeatThrottle,
  gibberishNameScore,
  FINANCE_SPAM_GENERIC_ERROR,
  FINANCE_SPAM_MIN_FILL_MS,
} from '../lib/finance-spam-guard';

const NOW = 1_797_000_000_000;
const aged = {
  formStartedAt: NOW - 30_000,
  formToken: '123e4567-e89b-12d3-a456-426614174000',
  now: NOW,
};
const base = {
  ...aged,
  honeypot: '',
  contactEmail: 'buyer@example.com',
  contactPhone: '905-555-0100',
};

describe('finance spam guard — bot patterns blocked', () => {
  const spamNames = ['Zswtdfmm Gxqvggupa', 'Bxspux Axmyjdxm', 'Absgofe Pbhbotnju'];

  it.each(spamNames)('blocks %s with a missing form token', (contactName) => {
    const v = evaluateFinanceSpam({
      contactName,
      contactEmail: base.contactEmail,
      now: NOW,
    });
    expect(v.blocked).toBe(true);
    expect(v.reasons).toContain('missing_form_token');
  });

  it.each(spamNames)('blocks %s submitted too fast', (contactName) => {
    const v = evaluateFinanceSpam({
      ...base,
      contactName,
      formStartedAt: NOW - 300,
    });
    expect(v.blocked).toBe(true);
    expect(v.reasons).toContain('too_fast');
  });

  it('blocks a filled honeypot even with a real name and aged token', () => {
    const v = evaluateFinanceSpam({ ...base, contactName: 'Sam Sharma', honeypot: 'https://spam.example' });
    expect(v.blocked).toBe(true);
    expect(v.reasons).toEqual(['honeypot']);
  });

  it('extreme gibberish blocks even with an aged token', () => {
    expect(gibberishNameScore('Zswtdfmm Gxqvggupa')).toBeGreaterThanOrEqual(8);
    expect(evaluateFinanceSpam({ ...base, contactName: 'Zswtdfmm Gxqvggupa' }).blocked).toBe(true);
  });

  it('repeat throttle blocks bursts, allows corrections', () => {
    expect(evaluateRepeatThrottle({ lastHour: 2, lastDay: 2 }).blocked).toBe(true);
    expect(evaluateRepeatThrottle({ lastHour: 0, lastDay: 3 }).blocked).toBe(true);
    expect(evaluateRepeatThrottle({ lastHour: 1, lastDay: 2 }).blocked).toBe(false);
    expect(evaluateRepeatThrottle({ lastHour: 0, lastDay: 0 }).blocked).toBe(false);
  });
});

describe('finance spam guard — real people pass', () => {
  const realNames = [
    'Sam Sharma',
    'Nidhi Sharma',
    'Hardev Grewal',
    'Nguyen Van Anh',
    "Mary-Jane O'Connor",
    'José García',
    'Li Wei',
    'Aisha Khan',
    'Krzysztof Schmidt',
  ];

  it.each(realNames)('passes %s with a normal aged form', (contactName) => {
    expect(evaluateFinanceSpam({ ...base, contactName }).blocked).toBe(false);
  });

  it('a single weak signal never blocks', () => {
    // Gibberish-looking surname alone, aged token: passes.
    expect(evaluateFinanceSpam({ ...base, contactName: 'John Schmidt' }).blocked).toBe(false);
    // Missing token alone, real name: passes (old cached page safety).
    expect(
      evaluateFinanceSpam({ contactName: 'Sam Sharma', contactEmail: base.contactEmail, now: NOW }).blocked,
    ).toBe(false);
    // Fast autofill alone, real name: passes.
    expect(
      evaluateFinanceSpam({ ...base, contactName: 'Sam Sharma', formStartedAt: NOW - 800 }).blocked,
    ).toBe(false);
  });

  it('minimum fill threshold is autofill-safe', () => {
    expect(FINANCE_SPAM_MIN_FILL_MS).toBeLessThanOrEqual(3_000);
    expect(
      evaluateFinanceSpam({ ...base, contactName: 'Sam Sharma', formStartedAt: NOW - FINANCE_SPAM_MIN_FILL_MS }).blocked,
    ).toBe(false);
  });

  it('generic error reveals no rule and offers a contact path', () => {
    expect(FINANCE_SPAM_GENERIC_ERROR).toContain('connect@findle.global');
    expect(FINANCE_SPAM_GENERIC_ERROR.toLowerCase()).not.toContain('spam');
    expect(FINANCE_SPAM_GENERIC_ERROR.toLowerCase()).not.toContain('honeypot');
    expect(FINANCE_SPAM_GENERIC_ERROR.toLowerCase()).not.toContain('gibberish');
  });
});

describe('finance spam guard — wiring', () => {
  const read = (p: string) => readFileSync(p, 'utf8');

  it('both writers enforce the shared guard + repeat throttle before insert', () => {
    for (const route of [
      'app/api/finance/intro-requests/route.ts',
      'app/api/finance/readiness/route.ts',
    ]) {
      const src = read(route);
      expect(src).toContain('evaluateFinanceSpam');
      expect(src).toContain('checkFinanceRepeatThrottle');
      expect(src).toContain('FINANCE_SPAM_GENERIC_ERROR');
      // Consent enforcement remains in both routes.
      expect(src).toContain('contactConsent !== true');
      // Guard runs before the intro insert.
      expect(src.indexOf('evaluateFinanceSpam')).toBeLessThan(
        src.indexOf(".from('finance_intro_requests')\n    .insert"),
      );
    }
  });

  it('both forms send honeypot + form-age token, honeypot unfocusable', () => {
    for (const form of [
      'app/components/finance/IntroductionRequestForm.tsx',
      'app/finance/readiness/ReadinessForm.tsx',
    ]) {
      const src = read(form);
      expect(src).toContain('name="website"');
      expect(src).toContain('tabIndex={-1}');
      expect(src).toContain('aria-hidden="true"');
      expect(src).toContain('formStartedAt');
      expect(src).toContain('formToken');
      expect(src.toLowerCase()).not.toContain('broker commission');
      expect(src.toLowerCase()).not.toContain('co-op');
    }
  });

  it('Nidhi phone unchanged in provider config', () => {
    const src = read('lib/finance-provider.ts');
    expect(src).toContain('437-580-0999');
    expect(src).not.toContain('438-580-0999');
  });
});
