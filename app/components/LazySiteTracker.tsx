'use client';
// Batch 1 (Dec 21, 2026): consent-gate the dynamic import itself, so
// declined / no-consent visitors never download the SiteTracker chunk
// (which pulls the Supabase client). Consent granted later (banner
// Accept) loads it then, via CONSENT_EVENT. Tracking behaviour for
// consenting visitors is unchanged.
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { CONSENT_EVENT, readConsent } from '../../lib/consent';
// Dec 23, 2026: tracker is optional — a lazy-chunk failure (deploy
// skew on ISR pages) must never blank the page. Render nothing instead.
const SiteTracker = dynamic(
  () =>
    import('./SiteTracker').catch(() => ({
      default: function SiteTrackerUnavailable() {
        return null;
      },
    })),
  { ssr: false },
);
export default function LazySiteTracker() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let idleId: number | undefined;
    let timer: number | undefined;
    const schedule = () => {
      const idle = (window as any).requestIdleCallback as ((cb: () => void, o?: object) => number) | undefined;
      if (idle) idleId = idle(() => setReady(true), { timeout: 4000 });
      else timer = window.setTimeout(() => setReady(true), 3000);
    };
    if (readConsent() === 'granted') schedule();
    const onConsent = (e: Event) => {
      if ((e as CustomEvent).detail === 'granted') schedule();
    };
    window.addEventListener(CONSENT_EVENT, onConsent);
    return () => {
      window.removeEventListener(CONSENT_EVENT, onConsent);
      if (idleId !== undefined) (window as any).cancelIdleCallback?.(idleId);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, []);
  return ready ? <SiteTracker /> : null;
}
