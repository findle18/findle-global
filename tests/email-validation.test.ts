import { describe, it, expect } from 'vitest';
import { validateEmail, isInternalTestEmail } from '../lib/email-validation';

describe('validateEmail (Phase 2 lead alerts)', () => {
  it('accepts real addresses', () => {
    expect(validateEmail('buyer@gmail.com').ok).toBe(true);
    expect(validateEmail('delivered@resend.dev').ok).toBe(true);
  });
  it('blocks malformed, typo, disposable and synthetic addresses', () => {
    expect(validateEmail('not-an-email').ok).toBe(false);
    expect(validateEmail('buyer@gmial.com').ok).toBe(false);
    expect(validateEmail('buyer@mailinator.com').ok).toBe(false);
    expect(validateEmail('buyer@example.invalid').ok).toBe(false);
  });
  it('flags internal test inboxes', () => {
    expect(isInternalTestEmail('connect2sushant@gmail.com')).toBe(true);
    expect(isInternalTestEmail('buyer@gmail.com')).toBe(false);
  });
});
