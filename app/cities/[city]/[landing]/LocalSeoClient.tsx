'use client';

// Client islands for the local-SEO landing pages: the landing-view
// event and tracked CTA links. Cards themselves are server-rendered
// (initial HTML carries every project + href); these components only
// add the GA4 click/view events via lib/analytics (guarded no-op when
// NEXT_PUBLIC_GA_ID is unset).

import { useEffect, type ReactNode } from 'react';
import { trackEvent, type AnalyticsEventName } from '../../../../lib/analytics';

export function LocalSeoLandingView({ city, combo }: { city: string; combo: string }) {
  useEffect(() => {
    trackEvent('local_seo_landing_view', { city, combo });
  }, [city, combo]);
  return null;
}

export function TrackedLink({
  href,
  event,
  city,
  project,
  className,
  children,
}: {
  href: string;
  event: AnalyticsEventName;
  city: string;
  project: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      className={className}
      onClick={() => trackEvent(event, { city, project })}
    >
      {children}
    </a>
  );
}
