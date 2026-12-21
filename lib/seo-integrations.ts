// lib/seo-integrations.ts — Google Search Console + GA4 preparation
// (SEO indexing system, Dec 21, 2026).
//
// Honest disconnected state: no GSC/GA4 credentials are wired, so
// nothing here returns clicks, impressions, positions, CTR, indexed
// counts or conversions — eligible-for-indexing (our decision, from
// lib/project-indexability.ts) is never presented as actually-indexed
// by Google (only Search Console can say that).
//
// To connect (Sam/account-owner action, secrets never in chat):
// 1. Create/verify the findle.global property in Search Console and
//    the GA4 property; grant a Google service account read access to
//    both (GSC: restricted user; GA4: Viewer on the property).
// 2. Set server env vars in Vercel (Production + Preview):
//      GSC_SITE_URL=sc-domain:findle.global (or the URL-prefix form)
//      GA4_PROPERTY_ID=<numeric property id>
//      GOOGLE_SERVICE_ACCOUNT_JSON=<service-account key JSON, server-only>
//    Never prefix these NEXT_PUBLIC_ and never commit them.
// 3. Redeploy; seoIntegrationStatus() then reports configured=true and
//    the fetchers below can be completed against the official APIs:
//      GSC Search Analytics: POST https://www.googleapis.com/webmasters/v3/sites/{siteUrl}/searchAnalytics/query
//        scope https://www.googleapis.com/auth/webmasters.readonly
//      GSC URL Inspection: POST https://searchconsole.googleapis.com/v1/urlInspection/index:inspect
//      GA4 Data API: POST https://analyticsdata.googleapis.com/v1beta/properties/{id}:runReport
//        scope https://www.googleapis.com/auth/analytics.readonly
//    OAuth2 service-account JWT exchange is the only missing piece;
//    it must use the official endpoints above, no scraping.

export interface SeoIntegrationStatus {
  connected: boolean;
  configured: boolean;
  note: string;
  /** Env var NAMES required (values are never read into responses). */
  requiredEnv: string[];
  scopes: string[];
}

export interface GscPerformanceRow {
  keys: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface SeoPerformanceComparison {
  connected: boolean;
  current28Days: GscPerformanceRow[] | null;
  previous28Days: GscPerformanceRow[] | null;
  note: string;
}

function present(name: string): boolean {
  const v = process.env[name];
  return typeof v === 'string' && v.trim().length > 0;
}

export function gscStatus(): SeoIntegrationStatus {
  const configured =
    present('GSC_SITE_URL') && present('GOOGLE_SERVICE_ACCOUNT_JSON');
  return {
    connected: false,
    configured,
    requiredEnv: ['GSC_SITE_URL', 'GOOGLE_SERVICE_ACCOUNT_JSON'],
    scopes: ['https://www.googleapis.com/auth/webmasters.readonly'],
    note: configured
      ? 'Credentials configured but the API client is not yet enabled — no Search Console data is shown until the official API calls are verified live.'
      : 'Not connected — no Search Console API credentials. Indexed-by-Google status, queries, clicks, impressions, CTR and position are not shown and never estimated. Pages eligible for indexing (Findle decision) are reported separately from pages actually indexed by Google (unknown until GSC connects).',
  };
}

export function ga4Status(): SeoIntegrationStatus {
  const configured =
    present('GA4_PROPERTY_ID') && present('GOOGLE_SERVICE_ACCOUNT_JSON');
  return {
    connected: false,
    configured,
    requiredEnv: ['GA4_PROPERTY_ID', 'GOOGLE_SERVICE_ACCOUNT_JSON'],
    scopes: ['https://www.googleapis.com/auth/analytics.readonly'],
    note: configured
      ? 'Credentials configured but the GA4 Data API client is not yet enabled — no traffic/conversion data is shown until verified live.'
      : 'GA4 tag is consent-gated on the site; the GA4 Data API is not connected, so organic sessions, conversions and leads-by-landing-page are not shown and never estimated.',
  };
}

/**
 * 28-day vs previous-28-day Search Console performance. Returns the
 * honest disconnected shape until credentials + verified API client
 * exist — callers must render the note, not zeros.
 */
export async function fetchGscPerformanceComparison(): Promise<SeoPerformanceComparison> {
  const status = gscStatus();
  return {
    connected: false,
    current28Days: null,
    previous28Days: null,
    note: status.note,
  };
}

/** URL-inspection sample shape; null until GSC is connected. */
export async function inspectIndexedSample(
  urls: string[],
): Promise<{ connected: boolean; results: null; note: string }> {
  void urls;
  return { connected: false, results: null, note: gscStatus().note };
}
