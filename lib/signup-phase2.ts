// lib/signup-phase2.ts — Signup Phase 2 pure logic (Dec 22, 2026).
// No PII in analytics params; errors never reveal account existence.

export const ALERT_PROMISE =
  'Get price, deposit and launch updates for the projects you like. Free.';
// Honest variant used while alert sending gates are OFF (Phase 0:
// alerts were not being sent). Swap to ALERT_PROMISE only after the
// project-alerts cron is proven sending in production.
export const ALERT_PROMISE_HONEST =
  'Save the projects you like and set up price, deposit and launch alerts. Free — alert emails switch on soon, and we only email you about alerts you ask for.';

export function safeNext(raw: string | null | undefined, fallback = '/my-move'): string {
  if (!raw) return fallback;
  if (raw.startsWith('/') && !raw.startsWith('//') && !raw.includes('\\')) return raw;
  return fallback;
}

export type PageType = 'project' | 'directory' | 'calculator' | 'compare' | 'blog' | 'finance' | 'home' | 'other';
export function pageTypeForPath(pathname: string): PageType {
  if (/^\/projects\//.test(pathname)) return 'project';
  if (/^\/(directory|cities|pre-construction)/.test(pathname)) return 'directory';
  if (/calculator|cash-needed|deposit-schedule/.test(pathname)) return 'calculator';
  if (/compare|comparison/.test(pathname)) return 'compare';
  if (/^\/(blog|learn)/.test(pathname) || /hst/.test(pathname)) return 'blog';
  if (/^\/finance/.test(pathname)) return 'finance';
  if (pathname === '/') return 'home';
  return 'other';
}

/** Map raw auth errors to copy that never reveals whether an account exists. */
export function genericAuthError(raw: string | null | undefined, mode: 'signin' | 'signup' | 'link'): string {
  const m = (raw || '').toLowerCase();
  if (m.includes('rate') || m.includes('too many') || m.includes('429'))
    return 'Too many tries — please wait a minute and try again.';
  if (m.includes('captcha')) return 'Please complete the bot check and try again.';
  if (mode === 'signin') return "That email and password didn't match. Try again, or use a sign-in link below.";
  if (mode === 'link') return 'We could not send a link just now. Please wait a minute and try again.';
  return 'We could not finish that just now. Try signing in, or try again in a minute.';
}

export const PROMPT_SUPPRESS_MS = 30 * 24 * 3600 * 1000;
export function promptSuppressed(dismissedAt: number | null, now: number): boolean {
  return dismissedAt != null && now - dismissedAt < PROMPT_SUPPRESS_MS;
}
/** 3rd distinct project visit triggers; closed = suppressed 30d. */
export function shouldShowThirdVisitPrompt(visits: string[], dismissedAt: number | null, now: number): boolean {
  return new Set(visits).size >= 3 && !promptSuppressed(dismissedAt, now);
}

export interface AccountSource {
  landing: string; referrer: string; utm_source: string; utm_medium: string;
  utm_campaign: string; source: string;
}
const clean = (v: string | null | undefined, max = 120) =>
  (v || '').replace(/[^\w\-./:?=&%+ ]/g, '').slice(0, max);
export function parseAccountSource(url: string, referrer: string, src: string | null): AccountSource {
  let landing = '/', utm_source = '', utm_medium = '', utm_campaign = '';
  try {
    const u = new URL(url);
    landing = clean(u.pathname, 200) || '/';
    utm_source = clean(u.searchParams.get('utm_source'), 60);
    utm_medium = clean(u.searchParams.get('utm_medium'), 60);
    utm_campaign = clean(u.searchParams.get('utm_campaign'), 60);
  } catch { /* keep defaults */ }
  let ref = '';
  try { ref = referrer ? clean(new URL(referrer).hostname, 80) : ''; } catch { ref = ''; }
  return { landing, referrer: ref, utm_source, utm_medium, utm_campaign, source: clean(src, 40) || 'direct' };
}
