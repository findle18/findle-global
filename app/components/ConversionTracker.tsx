'use client';
// Delegated GA4 conversion clicks (Principal SEO Batch 3, Dec 21, 2026).
//
// One capture-phase listener classifies clicks on links/buttons into
// the unified taxonomy in lib/analytics.ts (WhatsApp, call, pricing,
// floor plans, availability, cash estimate, calculator, save, compare,
// four-doors CTAs) instead of wiring every component. Consent-gated
// twice: this listener checks readConsent() and trackEvent() checks
// again, so declined/undecided visitors send nothing and gtag.js is
// never loaded for them (ConsentAnalytics owns loading). Params are
// coarse surface/path/label only — no query strings, no PII (labels
// with emails/phone-like digit runs are dropped by the classifier).
// CRM/admin/auth surfaces are never tracked. First-party equivalents
// keep flowing through SiteTracker under the mapped names.
import { useEffect } from 'react';
import { classifyConversion, trackEvent } from '../../lib/analytics';
import { readConsent } from '../../lib/consent';

export default function ConversionTracker() {
  useEffect(() => {
    const onClick = (ev: MouseEvent) => {
      try {
        if (readConsent() !== 'granted') return;
        const el = (ev.target as HTMLElement | null)?.closest?.(
          'a,button,[data-conversion]',
        ) as HTMLElement | null;
        if (!el || el.closest('[data-no-track]')) return;
        const hit = classifyConversion({
          href: el.getAttribute('href') || '',
          label: el.getAttribute('aria-label') || el.textContent || '',
          pathname: window.location.pathname,
        });
        if (hit) trackEvent(hit.name, hit.params);
      } catch {
        // Analytics must never break a click.
      }
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);
  return null;
}
