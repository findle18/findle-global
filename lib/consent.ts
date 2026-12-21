// Cookie consent (PR1 perf/compliance, Dec 19, 2026).
// One consent value drives: first-party activity tracking
// (SiteTracker), GA4 loading + Consent Mode v2, and web-vitals
// reporting. Stored in BOTH localStorage (existing SiteTracker key)
// and a first-party cookie so the server-rendered banner can be
// hidden before paint on return visits (inline script in layout).
export const CONSENT_KEY = 'findle-cookie-consent';
export const CONSENT_COOKIE = 'findle-cookie-consent';
export const CONSENT_EVENT = 'findle-consent-change';
export type ConsentValue = 'granted' | 'declined';

export function readConsent(): ConsentValue | null {
  try {
    const ls = window.localStorage.getItem(CONSENT_KEY);
    if (ls === 'granted' || ls === 'declined') return ls;
  } catch { /* ignore */ }
  const m = document.cookie.match(/(?:^|;\s*)findle-cookie-consent=(granted|declined)/);
  return m ? (m[1] as ConsentValue) : null;
}

export function writeConsent(v: ConsentValue) {
  try { window.localStorage.setItem(CONSENT_KEY, v); } catch { /* ignore */ }
  document.cookie = `${CONSENT_COOKIE}=${v}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax`;
  document.documentElement.dataset.consent = v;
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: v }));
}
