// Phase 2 (Dec 3, 2026): shared form email validation.
// Blocks malformed addresses, obvious provider typos, disposable domains,
// and synthetic test domains before a lead row (or any transactional email)
// is created. Team testing uses real inboxes or a Resend test address.
const TYPO_DOMAINS = new Set([
  'gmial.com', 'gamil.com', 'gmai.com', 'gmail.co', 'gmail.con',
  'hotmial.com', 'hotmal.com', 'hotmail.co', 'outlok.com', 'outlook.co',
  'yahooo.com', 'yaho.com', 'yahoo.co', 'iclod.com', 'icloud.co',
  'live.co', 'msn.co', 'aol.co',
]);

const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', '10minutemail.com',
  'tempmail.com', 'temp-mail.org', 'throwawaymail.com', 'yopmail.com',
  'getnada.com', 'sharklasers.com', 'trashmail.com', 'maildrop.cc',
  'dispostable.com', 'fakeinbox.com', 'mintemail.com', 'mohmal.com',
]);

const SYNTHETIC_DOMAINS = new Set([
  'example.com', 'example.invalid', 'example.net', 'example.org',
  'test.invalid', 'localhost',
]);

// Internal/test inboxes: rows are flagged is_test (no alerts, excluded
// from CRM counts) instead of polluting real lead numbers.
export const INTERNAL_TEST_EMAILS = new Set([
  'connect2sushant@gmail.com', 'spotifydsam@gmail.com',
  'conncr2sushant@gmail.com', 'namangola179@gmail.com',
]);

export function isInternalTestEmail(email: string): boolean {
  return INTERNAL_TEST_EMAILS.has(email.trim().toLowerCase());
}

export function validateEmail(raw: unknown): { ok: boolean; email: string; error?: string } {
  const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, email, error: 'Please provide a valid email.' };
  }
  const domain = email.split('@').pop() ?? '';
  if (TYPO_DOMAINS.has(domain)) {
    return { ok: false, email, error: 'That email domain looks like a typo — please check it.' };
  }
  if (DISPOSABLE_DOMAINS.has(domain) || SYNTHETIC_DOMAINS.has(domain)) {
    return { ok: false, email, error: 'Please use a real email address we can reach you at.' };
  }
  return { ok: true, email };
}
