'use client';
// Emits one coarse finance_view funnel event per mount (Dec 12, 2026).
// SiteTracker owns consent/visitor identity and drops the event when
// cookies are not accepted. Metadata is labels only — never financial
// values or contact details.
import { useEffect, useRef } from 'react';
import { trackSiteEvent } from '../trackSiteEvent';

export default function FinanceViewTracker({
  surface,
  source,
  projectSlug,
  city,
  realtor,
}: {
  surface: string;
  source?: string;
  projectSlug?: string;
  city?: string;
  realtor?: string;
}) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const metadata: Record<string, string> = { surface, source: source || surface };
    if (projectSlug) metadata.project_slug = projectSlug;
    if (city) metadata.city = city;
    if (realtor) metadata.realtor = realtor;
    trackSiteEvent({
      event: 'finance_view',
      project_slug: projectSlug,
      metadata,
    });
  }, [surface, source, projectSlug, city, realtor]);
  return null;
}
