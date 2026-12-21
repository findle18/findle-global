// lib/search-tracking.ts — search capture + live-visitor alert logic
// (Sam, Dec 3, 2026: "Add search tracking + live visitor alerts").
//
// Privacy split, deliberate:
//   * Homepage search bar + directory: exact query + filters are stored
//     (that is what Sam asked to see), consent-gated by SiteTracker and
//     redacted for email/phone patterns server-side.
//   * FindleGPT (homepage pill, /ask, guided bot, chat): category +
//     structured filters only — never the exact free-text question.
// Pure logic only; SiteTracker/route/CRM feed call into here.

export type SearchSurface =
  | 'homepage_search'
  | 'homepage_findlegpt'
  | 'directory'
  | 'ask_findlegpt'
  | 'findlegpt_guided'
  | 'chat';

export type SearchCategory =
  | 'project_search'
  | 'rental_search'
  | 'resale_search'
  | 'commercial_search'
  | 'finance_question'
  | 'general_question';

export type SearchMetadata = Record<string, string | number | boolean>;

/** Classify a FindleGPT question without storing the question itself. */
export function classifyFindleGPTQuery(query: string): SearchCategory {
  const q = ` ${query.toLowerCase()} `;
  if (/\b(mortgage|down ?payment|cash needed|how much cash|land transfer|closing cost|monthly payment|interest rate|pre.?approv|hst|deposit structure|afford)\b/.test(q)) {
    return 'finance_question';
  }
  if (/\b(rent|rental|rentals|lease|leasing|tenant)\b/.test(q)) return 'rental_search';
  if (/\b(commercial|retail|office space|industrial|warehouse|franchise)\b/.test(q)) return 'commercial_search';
  if (/\b(resale|re-sale|sold price|sold history|sell for|sold for|existing home|move-in ready resale)\b/.test(q)) return 'resale_search';
  if (/\b(condo|town|townhome|detached|semi|stacked|bed|bedroom|project|new build|pre.?con|under \$|in brampton|in mississauga|in toronto|in milton|in oakville|in vaughan|in caledon)\b/.test(q)) {
    return 'project_search';
  }
  return 'general_question';
}

/** Redact contact details a visitor may paste into a search box. */
export function redactSearchQuery(query: string): string {
  return query
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/(?:\+?1[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b/g, '[phone]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

const SEARCH_METADATA_KEYS = new Set([
  'surface', 'category', 'query', 'tab', 'destination', 'city', 'type',
  'beds', 'baths', 'min_price', 'max_price', 'status', 'developer',
  'sort', 'budget', 'type_beds', 'timeline', 'pre_approval',
  'suggestion_kind', 'result_count', 'query_length',
]);

/**
 * Whitelist + clean search metadata at ingest. FindleGPT surfaces lose
 * any exact query even if a client sends one (defence in depth — the
 * client already omits it).
 */
export function sanitizeSearchMetadata(meta: unknown): SearchMetadata {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return {};
  const raw = meta as Record<string, unknown>;
  const surface = typeof raw.surface === 'string' ? raw.surface : '';
  const isFindleGPT = /findlegpt|ask_|chat/.test(surface);
  const out: SearchMetadata = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!SEARCH_METADATA_KEYS.has(k)) continue;
    if (k === 'query' && isFindleGPT) continue;
    if (typeof v === 'string') {
      const clean = k === 'query' ? redactSearchQuery(v) : v.replace(/\s+/g, ' ').trim().slice(0, 160);
      if (clean) out[k] = clean;
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = v;
    } else if (typeof v === 'boolean') {
      out[k] = v;
    }
  }
  return out;
}

type FeedEvent = {
  event: string;
  project_slug?: string | null;
  page?: string | null;
  metadata?: Record<string, unknown> | null;
};

function metaText(meta: Record<string, unknown>, key: string): string {
  const v = meta[key];
  return typeof v === 'string' || typeof v === 'number' ? String(v) : '';
}

/** One-line CRM live-feed label, e.g. Search · "towns in Brampton" · directory · beds 3 · max $900,000. */
export function formatSiteEventLabel(e: FeedEvent): string {
  const meta = (e.metadata || {}) as Record<string, unknown>;
  if (e.event === 'search') {
    const parts: string[] = ['Search'];
    const query = metaText(meta, 'query');
    const category = metaText(meta, 'category');
    if (query) parts.push(`“${query}”`);
    else if (category) parts.push(category.replace(/_/g, ' '));
    const surface = metaText(meta, 'surface');
    if (surface) parts.push(surface.replace(/_/g, ' '));
    const city = metaText(meta, 'city');
    if (city) parts.push(city);
    const type = metaText(meta, 'type') || metaText(meta, 'type_beds');
    if (type) parts.push(type);
    const beds = metaText(meta, 'beds');
    if (beds) parts.push(`${beds}+ beds`);
    const maxPrice = Number(meta.max_price || 0);
    if (maxPrice > 0) parts.push(`max $${maxPrice.toLocaleString('en-CA')}`);
    const budget = metaText(meta, 'budget');
    if (budget) parts.push(budget);
    const status = metaText(meta, 'status');
    if (status) parts.push(status);
    return parts.join(' · ');
  }
  const base = e.event.replace(/_/g, ' ');
  return e.project_slug ? `${base} · ${e.project_slug}` : base;
}

// --- Live-visitor alerts -------------------------------------------------

export const LIVE_VISITOR_ALERT_KIND = 'live_visitor_alert';
export const LIVE_VISITOR_ALERT_COOLDOWN_MS = 4 * 60 * 60_000;

// Sam/team inboxes never alert Sam about themselves.
export const ALERT_EXCLUDED_EMAILS = new Set([
  'connect@findle.global',
  'realty@samsharma.homes',
  'finance@findle.global',
]);

const ALERT_EVENT_PRIORITY: Record<string, number> = {
  search: 50,
  download: 40,
  price_list_download: 40,
  floor_plan_download: 40,
  project_saved: 35,
  project_view: 30,
  deposit_view: 25,
  calculator_run: 20,
  page_view: 10,
  journal_read: 5,
};

export type AlertCandidateEvent = FeedEvent & { occurred_at?: string };

/** Highest-intent event in a batch, or null if nothing alert-worthy. */
export function pickAlertEvent(events: AlertCandidateEvent[]): AlertCandidateEvent | null {
  let best: AlertCandidateEvent | null = null;
  let bestScore = 0;
  for (const e of events) {
    const score = ALERT_EVENT_PRIORITY[e.event] || 0;
    if (score > bestScore) { best = e; bestScore = score; }
  }
  return best;
}

export function isAlertCooldownActive(
  lastAlertAt: string | null | undefined,
  now = Date.now(),
  cooldownMs = LIVE_VISITOR_ALERT_COOLDOWN_MS,
): boolean {
  if (!lastAlertAt) return false;
  const t = Date.parse(lastAlertAt);
  return Number.isFinite(t) && now - t < cooldownMs;
}

export function shouldQueueLiveVisitorAlert(opts: {
  contact: { is_test?: boolean | null; emails?: string[] | null } | null;
  doNotContact: boolean;
  lastAlertAt?: string | null;
  events: AlertCandidateEvent[];
  now?: number;
}): { queue: boolean; reason: string; event: AlertCandidateEvent | null } {
  const event = pickAlertEvent(opts.events);
  if (!opts.contact) return { queue: false, reason: 'anonymous', event };
  if (opts.contact.is_test) return { queue: false, reason: 'test_contact', event };
  if (opts.doNotContact) return { queue: false, reason: 'do_not_contact', event };
  const emails = (opts.contact.emails || []).map((e) => e.trim().toLowerCase());
  if (emails.some((e) => ALERT_EXCLUDED_EMAILS.has(e))) {
    return { queue: false, reason: 'team_contact', event };
  }
  if (!event) return { queue: false, reason: 'no_alert_event', event };
  if (isAlertCooldownActive(opts.lastAlertAt, opts.now)) {
    return { queue: false, reason: 'cooldown', event };
  }
  return { queue: true, reason: 'known_lead_active', event };
}

/** Alert activity body — also the email body the VM sender delivers. */
export function buildLiveVisitorAlertBody(opts: {
  contactName: string | null;
  contactId: string;
  event: AlertCandidateEvent;
  atIso: string;
}): string {
  const name = (opts.contactName || 'Known lead').trim() || 'Known lead';
  const label = formatSiteEventLabel(opts.event);
  const page = opts.event.page ? `\nPage: ${opts.event.page}` : '';
  return [
    `${name} is on findle.global now.`,
    `Activity: ${label}${page}`,
    `At: ${opts.atIso}`,
    `CRM: https://www.findle.global/crm/leads/${opts.contactId}`,
  ].join('\n');
}

export function buildLiveVisitorAlertSubject(contactName: string | null): string {
  const name = (contactName || 'Known lead').trim() || 'Known lead';
  return `Live on Findle: ${name}`;
}
