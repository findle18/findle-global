'use client';
// GA4 + Consent Mode v2 + web-vitals (PR1 perf/compliance).
//
// Before this PR, @next/third-parties GoogleAnalytics loaded gtag.js
// (~197 KB) for every visitor whenever NEXT_PUBLIC_GA_ID was set —
// including visitors who clicked Decline, contradicting the banner.
// Now:
// - No consent / Decline: gtag.js is NEVER loaded, so zero _ga/_gid
//   cookies and zero requests to google-analytics.com /
//   googletagmanager.com.
// - Accept: Consent Mode v2 defaults are set to denied first, then
//   updated to granted, then gtag.js loads lazily (idle) via
//   next/script strategy="lazyOnload" equivalent dynamic injection
//   (script must only exist after consent, so it cannot be a static
//   <Script> in the layout).
// - web-vitals (LCP/INP/CLS via next/web-vitals, no new dependency)
//   report to GA4 only when consent is granted.
import { useEffect, useRef } from 'react';
import { useReportWebVitals } from 'next/web-vitals';
import { CONSENT_EVENT, readConsent } from '../../lib/consent';

type GtagWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};
const gw = () => window as GtagWindow;

const GA_ID = process.env.NEXT_PUBLIC_GA_ID;

function loadGtag() {
  if (!GA_ID || gw().gtag) return;
  gw().dataLayer = gw().dataLayer || [];
  gw().gtag = function gtag(...args: unknown[]) {
    gw().dataLayer!.push(args);
  };
  // Consent Mode v2: default denied, then granted (user accepted).
  gw().gtag!('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
  });
  gw().gtag!('consent', 'update', {
    ad_storage: 'granted',
    ad_user_data: 'granted',
    ad_personalization: 'granted',
    analytics_storage: 'granted',
  });
  gw().gtag!('js', new Date());
  gw().gtag!('config', GA_ID);
  const inject = () => {
    const s = document.createElement('script');
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
    document.head.appendChild(s);
  };
  // lazyOnload equivalent: idle time, never blocking LCP/TBT.
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: object) => void }).requestIdleCallback;
  if (idle) idle(inject, { timeout: 4000 });
  else window.setTimeout(inject, 2000);
}

export default function ConsentAnalytics() {
  const grantedRef = useRef(false);

  useEffect(() => {
    if (readConsent() === 'granted') {
      grantedRef.current = true;
      loadGtag();
    }
    const onChange = (e: Event) => {
      if ((e as CustomEvent).detail === 'granted') {
        grantedRef.current = true;
        loadGtag();
      }
    };
    window.addEventListener(CONSENT_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_EVENT, onChange);
  }, []);

  useReportWebVitals((metric) => {
    if (!grantedRef.current || !GA_ID) return;
    if (!['LCP', 'INP', 'CLS'].includes(metric.name)) return;
    gw().gtag?.('event', metric.name, {
      value: Math.round(metric.name === 'CLS' ? metric.value * 1000 : metric.value),
      metric_id: metric.id,
      metric_rating: metric.rating,
      navigation_type: metric.navigationType,
      non_interaction: true,
    });
  });

  return null;
}
