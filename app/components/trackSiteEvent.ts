'use client';
// Client dispatch for search tracking. SiteTracker owns consent,
// visitor identity and batching — this only hands it an event. If the
// visitor has not accepted cookies, SiteTracker drops it.
import type { SearchMetadata } from '../../lib/search-tracking';

export const TRACK_EVENT_NAME = 'findle:track-site-event';

export type ClientTrackEvent = {
  event: string;
  project_slug?: string;
  page?: string;
  metadata?: SearchMetadata | Record<string, string>;
};

export function trackSiteEvent(event: ClientTrackEvent): void {
  try {
    window.dispatchEvent(new CustomEvent<ClientTrackEvent>(TRACK_EVENT_NAME, { detail: event }));
  } catch { /* tracking must never break search */ }
}

export function trackSearch(metadata: SearchMetadata): void {
  trackSiteEvent({ event: 'search', metadata });
}
