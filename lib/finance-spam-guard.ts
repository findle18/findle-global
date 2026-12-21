// lib/finance-spam-guard.ts — layered, $0 spam guard for Findle Finance
// introduction + readiness submissions (Dec 13, 2026: three gibberish-name
// bot submissions in one day). No CAPTCHA key, secret, schema change or
// paid service is required.
//
// Design, deliberately conservative to avoid false positives:
// - Honeypot filled = hard block (humans never see/focus the field).
// - Form-age token: clients send the mount timestamp + an opaque nonce.
//   It is NOT cryptographic (no secret is available without env changes);
//   it catches naive instant/missing-token bots as one signal among many.
//   Minimum human fill time is 2.5s — short enough for autofill + consent
//   tick, long enough to catch scripted instant posts.
// - Gibberish-name score is only a signal. It blocks alone only when
//   extreme; otherwise it must combine with a timing/token signal.
//   Short name tokens are exempt and accents/apostrophes/hyphens are
//   normalized, so diverse real names pass.
// - Repeat throttling is evaluated by the routes against existing rows
//   (same email/phone, recent window) — see evaluateRepeatThrottle.
// Blocked submissions create NO row, so the delivery sweep can never
// email them. Responses stay generic; reason codes are for server logs
// only and never carry PII.

export const FINANCE_SPAM_MIN_FILL_MS = 2_500;
export const FINANCE_SPAM_MAX_FORM_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const FINANCE_SPAM_GENERIC_ERROR =
  'We could not record that request. Please check your details and try again, or email connect@findle.global for help.';

export type FinanceSpamReason =
  | 'honeypot'
  | 'missing_form_token'
  | 'too_fast'
  | 'stale_or_future_form_token'
  | 'gibberish_name'
  | 'extreme_gibberish_name'
  | 'repeat_submission'
  | 'implausible_contact';

export interface FinanceSpamInput {
  honeypot?: unknown;
  formStartedAt?: unknown;
  formToken?: unknown;
  contactName?: unknown;
  contactEmail?: unknown;
  contactPhone?: unknown;
  now?: number;
}

export interface FinanceSpamVerdict {
  blocked: boolean;
  reasons: FinanceSpamReason[];
  /** Internal score for tests/logs. Never returned to the client. */
  score: number;
  gibberishScore: number;
}

const VOWELS = new Set('aeiouyàáâäèéêëìíîïòóôöùúûüýÿæœ');

function normalizeToken(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

/**
 * Conservative gibberish score for a display name. Per token of 6+ letters:
 * very low vowel ratio and long consonant clusters add points. Tokens
 * under 6 letters (Li, Wei, Anh, Van…) are exempt. Accents are folded
 * (José → jose) and apostrophes/hyphens split tokens (O'Connor, Mary-Jane).
 */
export function gibberishNameScore(name: unknown): number {
  if (typeof name !== 'string') return 0;
  const tokens = name.split(/[\s'’.-]+/).map(normalizeToken).filter(Boolean);
  let score = 0;
  for (const token of tokens) {
    if (token.length < 6) continue;
    let vowels = 0;
    let cluster = 0;
    let maxCluster = 0;
    for (const ch of token) {
      if (VOWELS.has(ch)) {
        vowels += 1;
        cluster = 0;
      } else {
        cluster += 1;
        maxCluster = Math.max(maxCluster, cluster);
      }
    }
    const vowelRatio = vowels / token.length;
    if (vowels === 0) score += 4;
    else if (vowelRatio <= 0.24) score += 2;
    if (maxCluster >= 5) score += 3;
    else if (maxCluster === 4) score += 2;
  }
  return score;
}

function contactImplausible(email: unknown, phone: unknown): boolean {
  if (typeof email === 'string') {
    const e = email.trim().toLowerCase();
    const [local, domain] = e.split('@');
    if (!local || !domain || local.startsWith('.') || local.endsWith('.')) return true;
    if (e.includes('..')) return true;
    const tld = domain.split('.').pop() || '';
    if (tld.length < 2) return true;
  }
  if (typeof phone === 'string' && phone.trim()) {
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) return true;
    if (/[a-z]/i.test(phone)) return true;
  }
  return false;
}

export function evaluateFinanceSpam(input: FinanceSpamInput): FinanceSpamVerdict {
  const reasons: FinanceSpamReason[] = [];
  let score = 0;

  if (typeof input.honeypot === 'string' && input.honeypot.trim()) {
    return { blocked: true, reasons: ['honeypot'], score: 100, gibberishScore: 0 };
  }

  const now = input.now ?? Date.now();
  const startedAt =
    typeof input.formStartedAt === 'number' && Number.isFinite(input.formStartedAt)
      ? input.formStartedAt
      : null;
  const tokenOk =
    typeof input.formToken === 'string' && /^[a-z0-9-]{8,80}$/i.test(input.formToken.trim());

  if (startedAt === null || !tokenOk) {
    reasons.push('missing_form_token');
    score += 2;
  } else {
    const age = now - startedAt;
    if (age < 0 && age > -5 * 60_000) {
      // Small client clock skew: treat as just-mounted, not a signal.
    } else if (age < FINANCE_SPAM_MIN_FILL_MS) {
      reasons.push('too_fast');
      score += 2;
    } else if (age > FINANCE_SPAM_MAX_FORM_AGE_MS || age < -5 * 60_000) {
      reasons.push('stale_or_future_form_token');
      score += 2;
    }
  }

  const gibberish = gibberishNameScore(input.contactName);
  if (gibberish >= 8) {
    reasons.push('extreme_gibberish_name');
    score += 4;
  } else if (gibberish >= 4) {
    reasons.push('gibberish_name');
    score += 2;
  }

  if (contactImplausible(input.contactEmail, input.contactPhone)) {
    reasons.push('implausible_contact');
    score += 2;
  }

  // Block only on combined signals (score >= 4): e.g. gibberish name +
  // missing/too-fast token, or extreme gibberish alone. A single weak
  // signal never blocks a real person.
  return { blocked: score >= 4, reasons, score, gibberishScore: gibberish };
}

/**
 * Repeat-submission throttle over existing finance_intro_requests rows.
 * Routes pass counts of recent rows for the same normalized email/phone
 * (excluding the current submission_id). Thresholds allow a real person
 * to correct and resubmit, but stop bot bursts.
 */
export function evaluateRepeatThrottle(counts: {
  lastHour: number;
  lastDay: number;
}): FinanceSpamVerdict {
  const blocked = counts.lastHour >= 2 || counts.lastDay >= 3;
  return {
    blocked,
    reasons: blocked ? ['repeat_submission'] : [],
    score: blocked ? 4 : 0,
    gibberishScore: 0,
  };
}

/** Client helper: opaque per-mount form token (not a secret). */
export function createFinanceFormToken(): { formStartedAt: number; formToken: string } {
  const nonce =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return { formStartedAt: Date.now(), formToken: nonce };
}
