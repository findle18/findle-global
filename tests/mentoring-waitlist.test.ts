import { describe, expect, it } from 'vitest';
import { validateMentoringWaitlist } from '../lib/mentoring';

describe('validateMentoringWaitlist', () => {
  it('accepts a valid signup with required consent only', () => {
    const v = validateMentoringWaitlist({
      name: 'Test Agent',
      email: 'Agent@Example.com',
      track: 'pre-con-pro',
      brokerage: 'Example Realty',
      contactConsent: true,
    });
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.spam).toBe(false);
      expect(v.email).toBe('agent@example.com');
      expect(v.track).toBe('pre-con-pro');
      expect(v.marketingConsent).toBe(false); // never defaulted
    }
  });

  it('requires the service-contact box', () => {
    const v = validateMentoringWaitlist({ name: 'A', email: 'a@example.com' });
    expect(v.ok).toBe(false);
  });

  it('rejects bad email and missing name', () => {
    expect(
      validateMentoringWaitlist({ name: 'A', email: 'nope', contactConsent: true }).ok,
    ).toBe(false);
    expect(
      validateMentoringWaitlist({ email: 'a@example.com', contactConsent: true }).ok,
    ).toBe(false);
  });

  it('honeypot is silent spam', () => {
    const v = validateMentoringWaitlist({
      name: 'Bot',
      email: 'bot@example.com',
      website: 'http://spam.example',
      contactConsent: true,
    });
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.spam).toBe(true);
  });

  it('unknown track falls back to new-agent', () => {
    const v = validateMentoringWaitlist({
      name: 'A',
      email: 'a@example.com',
      track: 'bogus',
      contactConsent: true,
    });
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.track).toBe('new-agent');
  });
});
