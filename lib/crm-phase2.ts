// lib/crm-phase2.ts — Findle CRM Phase 2 (Core CRM, Dec 3, 2026).
// Pure logic shared by /crm screens, the site-events ingest route and tests:
// stage mapping (legacy admin-CRM stages -> Phase 2 pipeline), lead scoring
// per the build brief, Call-now queue ordering, next-best-action, search.
// No I/O here — callers fetch rows (RLS governs who sees what).

// A3 (Dec 15 audit): ONE stage vocabulary everywhere — same list as
// lib/crm-unified.ts PIPELINE_STAGES, incl. Nurture + Lost columns.
export const CRM_STAGES = [
  'New', 'Contacted', 'Qualified', 'Showing', 'Offer', 'Firm', 'Closed', 'Nurture', 'Lost',
] as const;
export type CrmStage = (typeof CRM_STAGES)[number];

// Legacy stage (leads.stage / crm_contacts.stage as seeded in Phase 1)
// -> Phase 2 pipeline stage. Nurture / unknown park in New's column only
// for display grouping when unmapped? No: Nurture maps to Contacted is
// wrong. Unmapped values (Nurture, Contact requested handled below) are
// kept visible via `legacyStage` on the card and grouped under the
// nearest honest column; dragging writes the Phase 2 label to
// crm_contacts.stage only (leads.stage untouched, admin CRM unaffected).
const STAGE_MAP: Record<string, CrmStage> = {
  New: 'New', 'Contact requested': 'New', Contacted: 'Contacted',
  Nurture: 'Nurture', Lost: 'Lost',
  'Consultation scheduled': 'Showing', Presentation: 'Showing', Showing: 'Showing',
  Qualified: 'Qualified', 'Actively searching': 'Qualified',
  'Offer preparation': 'Offer', Worksheet: 'Offer', Offer: 'Offer',
  'Under contract': 'Firm', 'Signed (APS)': 'Firm', Firm: 'Firm',
  Closed: 'Closed',
};

export function crmStageOf(stage: string | null | undefined): CrmStage {
  if (!stage) return 'New';
  return STAGE_MAP[stage] ?? 'New';
}

export type CrmContact = {
  id: string;
  team_id: string | null;
  lead_id: string | null;
  mortgage_client_id: string | null;
  owner_id: string | null;
  vertical: string | null;
  name: string | null;
  emails: string[] | null;
  phones: string[] | null;
  contact_type: string | null;
  budget_min_cents: number | null;
  budget_max_cents: number | null;
  timeframe: string | null;
  home_types: string[] | null;
  areas: string[] | null;
  mortgage_status: string | null;
  pre_approved: boolean | null;
  first_time_buyer: boolean | null;
  hst_relief_eligible: boolean | null;
  renewal_date: string | null;
  source: string | null;
  campaign: string | null;
  score: number | null;
  stage: string | null;
  tags: string[] | null;
  is_test: boolean | null;
  created_at: string;
  updated_at: string;
};

export type CrmSiteEvent = {
  id: string;
  visitor_id: string | null;
  contact_id: string | null;
  event: string;
  project_slug: string | null;
  page: string | null;
  metadata: Record<string, unknown> | null;
  occurred_at: string;
};

export type CrmActivity = {
  id: string;
  contact_id: string | null;
  kind: string | null;
  direction: string | null;
  body: string | null;
  outcome: string | null;
  occurred_at: string;
};

export type CrmConsent = {
  id: string;
  contact_id: string | null;
  channel: string | null;
  granted_at: string | null;
  method: string | null;
  form_version: string | null;
  withdrawn_at: string | null;
};

// Standing do-not-contact (Sam's rule, on file): excluded from every
// queue/count that drives outreach, score forced to 0.
export const DO_NOT_CONTACT_EMAILS = new Set([
  'sumerarana683@hotmail.ca',
  'seema7526@yahoo.com',
]);

export function isDoNotContact(c: Pick<CrmContact, 'emails' | 'tags'>): boolean {
  if ((c.tags || []).some((t) => /do[- ]not[- ]contact|unsubscribed|not interested/i.test(t))) return true;
  return (c.emails || []).some((e) => DO_NOT_CONTACT_EMAILS.has(e.trim().toLowerCase()));
}

export type ScorePoints = {
  vipOrCallback: number;
  timeframe0to3: number;
  timeframe3to6: number;
  budgetMatchesProject: number;
  preApproved: number;
  downloadEach: number;
  downloadMax: number;
  depositViewsDay: number;
  calculatorRun: number;
  backThreeDays: number;
  replied: number;
  video75: number;
  inactive14: number;
  inactiveWeek: number;
};

export const DEFAULT_SCORE_POINTS: ScorePoints = {
  vipOrCallback: 25,
  timeframe0to3: 15,
  timeframe3to6: 8,
  budgetMatchesProject: 10,
  preApproved: 10,
  downloadEach: 8,
  downloadMax: 16,
  depositViewsDay: 10,
  calculatorRun: 6,
  backThreeDays: 10,
  replied: 10,
  video75: 6,
  inactive14: -10,
  inactiveWeek: -5,
};

export type ScoreLine = { label: string; points: number };
export type ScoreResult = { score: number; band: 'Hot' | 'Warm' | 'Cool'; lines: ScoreLine[] };

function timeframeBucket(tf: string | null | undefined): '0-3' | '3-6' | null {
  const s = (tf || '').toLowerCase();
  if (!s) return null;
  if (/0\s*[-–]\s*3|under 3|within 3|1 month|2 month|3 month|immediate|asap|now/.test(s)) return '0-3';
  if (/3\s*[-–]\s*6|4 month|5 month|6 month/.test(s)) return '3-6';
  return null;
}

const DAY = 86_400_000;

/**
 * Score 0–100 per the brief's table. `budgetMatchesProject` is decided by
 * the caller (needs project prices); everything else derives from the
 * contact + its site events + activities + consents. Unsubscribed /
 * not-interested / do-not-contact => 0.
 */
export function scoreContact(
  c: CrmContact,
  events: CrmSiteEvent[],
  activities: CrmActivity[],
  consents: CrmConsent[],
  opts: { now?: number; points?: ScorePoints; budgetMatchesProject?: boolean } = {},
): ScoreResult {
  const now = opts.now ?? Date.now();
  const p = opts.points ?? DEFAULT_SCORE_POINTS;
  const withdrawn = consents.some((x) => x.withdrawn_at);
  if (withdrawn || isDoNotContact(c)) {
    return { score: 0, band: 'Cool', lines: [{ label: 'Unsubscribed / do not contact', points: 0 }] };
  }
  const lines: ScoreLine[] = [];
  const add = (label: string, points: number) => { if (points !== 0) lines.push({ label, points }); };

  const src = `${c.source || ''} ${c.campaign || ''}`.toLowerCase();
  if (/vip|callback|call.?back|talk_to_sam|contact requested/.test(src) || c.stage === 'Contact requested') {
    add('VIP registration / callback request', p.vipOrCallback);
  }
  const bucket = timeframeBucket(c.timeframe);
  if (bucket === '0-3') add('Timeframe 0–3 months', p.timeframe0to3);
  else if (bucket === '3-6') add('Timeframe 3–6 months', p.timeframe3to6);

  if (opts.budgetMatchesProject) add('Budget matches a listed project', p.budgetMatchesProject);
  if (c.pre_approved || /pre.?approved/i.test(c.mortgage_status || '')) add('Mortgage pre-approved', p.preApproved);

  const downloads = events.filter((e) => e.event === 'download' || e.event === 'price_list_download' || e.event === 'floor_plan_download').length;
  if (downloads > 0) add(`Price list / floor plan downloads (${downloads})`, Math.min(downloads * p.downloadEach, p.downloadMax));

  const depositByDay = new Map<string, number>();
  for (const e of events) {
    if (e.event === 'deposit_view') {
      const d = e.occurred_at.slice(0, 10);
      depositByDay.set(d, (depositByDay.get(d) || 0) + 1);
    }
  }
  let depositBurst = false; for (const n of depositByDay.values()) if (n >= 3) { depositBurst = true; break; }
  if (depositBurst) add('Deposit section viewed 3+ times in a day', p.depositViewsDay);

  if (events.some((e) => e.event === 'calculator_run')) add('Mortgage calculator run', p.calculatorRun);

  const activeDays = new Set(events.map((e) => e.occurred_at.slice(0, 10)));
  const dayStr = (t: number) => new Date(t).toISOString().slice(0, 10);
  if (activeDays.has(dayStr(now)) && activeDays.has(dayStr(now - DAY)) && activeDays.has(dayStr(now - 2 * DAY))) {
    add('Back on site 3 days in a row', p.backThreeDays);
  }

  if (activities.some((a) => a.direction === 'inbound' && /sms|whatsapp|email/i.test(a.kind || ''))) {
    add('Replied to SMS / WhatsApp / email', p.replied);
  }
  if (events.some((e) => e.event === 'video_progress' && Number((e.metadata || {}).percent ?? 0) >= 75)) {
    add('Watched 75%+ of a video', p.video75);
  }

  // Loop max: spreading unbounded event/activity arrays stack-overflows.
  let lastActivity = Date.parse(c.created_at) || now;
  for (const e of events) { const t = Date.parse(e.occurred_at) || 0; if (t > lastActivity) lastActivity = t; }
  for (const a of activities) { const t = Date.parse(a.occurred_at) || 0; if (t > lastActivity) lastActivity = t; }
  const idleDays = Math.floor((now - lastActivity) / DAY);
  if (idleDays >= 14) {
    const extraWeeks = Math.floor((idleDays - 14) / 7);
    add(`No activity for ${idleDays} days`, p.inactive14 + extraWeeks * p.inactiveWeek);
  }

  const raw = lines.reduce((s, l) => s + l.points, 0);
  const score = Math.max(0, Math.min(100, raw));
  return { score, band: score >= 80 ? 'Hot' : score >= 60 ? 'Warm' : 'Cool', lines };
}

export function lastContactAt(c: CrmContact, activities: CrmActivity[]): number {
  let latest = 0;
  for (const a of activities) {
    if (!(a.direction === 'outbound' || /call|sms|whatsapp|email/i.test(a.kind || ''))) continue;
    const t = Date.parse(a.occurred_at) || 0; if (t > latest) latest = t;
  }
  return latest;
}

export type QueueEntry = {
  contact: CrmContact;
  score: ScoreResult;
  liveNow: boolean;
  lastContact: number;
};

/** Call-now order: score desc, live-on-site first, longest since contact. */
export function sortCallQueue(entries: QueueEntry[]): QueueEntry[] {
  return [...entries].sort((a, b) =>
    b.score.score - a.score.score ||
    Number(b.liveNow) - Number(a.liveNow) ||
    a.lastContact - b.lastContact,
  );
}

export function isLiveNow(events: CrmSiteEvent[], now = Date.now(), windowMs = 5 * 60_000): boolean {
  return events.some((e) => now - (Date.parse(e.occurred_at) || 0) <= windowMs);
}

export function nextBestAction(
  c: CrmContact,
  score: ScoreResult,
  events: CrmSiteEvent[],
  activities: CrmActivity[],
  now = Date.now(),
): string {
  if (isDoNotContact(c)) return 'Do not contact.';
  const stage = crmStageOf(c.stage);
  if (stage === 'Closed') return 'Ask for a referral / anniversary touch.';
  if (isLiveNow(events, now)) return 'On the site now — call while they are browsing.';
  const last = lastContactAt(c, activities);
  if (!last) return 'First contact — call within 5 minutes of the lead landing.';
  const idleDays = Math.floor((now - last) / DAY);
  if (score.band === 'Hot' && idleDays >= 1) return `Hot lead, ${idleDays}d since contact — call today.`;
  if (events.some((e) => e.event === 'deposit_view')) return 'Viewed deposits — walk through the deposit schedule.';
  if (stage === 'New') return 'Introduce Findle and confirm budget, area, timeframe.';
  if (stage === 'Qualified') return 'Book a presentation / site visit.';
  if (stage === 'Showing') return 'Send worksheet options for their shortlist.';
  if (stage === 'Offer') return 'Follow up on the worksheet with the builder.';
  if (stage === 'Firm') return 'Confirm deposit schedule and next deadline.';
  return 'Follow up and log the outcome.';
}

export function matchesSearch(c: CrmContact, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  const hay = [
    c.name, ...(c.emails || []), ...(c.phones || []), c.source, c.campaign,
    c.stage, ...(c.areas || []), c.timeframe, c.vertical,
  ].filter(Boolean).join(' ').toLowerCase();
  return needle.split(/\s+/).every((w) => hay.includes(w));
}

/** Normalize a stored phone to international digits for tel:/wa.me. */
export function phoneDigits(phone: string | null | undefined): string {
  const d = (phone || '').replace(/\D/g, '');
  if (d.length === 10) return `1${d}`;
  return d;
}

export const SITE_EVENT_TYPES = [
  'page_view', 'project_view', 'download', 'price_list_download',
  'floor_plan_download', 'deposit_view', 'calculator_run', 'project_saved',
  'vip_registration', 'form_submit', 'video_play', 'video_progress',
  'digest_open', 'digest_click', 'journal_read', 'presence', 'search',
  'finance_view', 'finance_cta_click', 'readiness_start', 'readiness_complete',
  'finance_intro', 'finance_booked_click',
] as const;

/** Strip anything that must never be stored (passwords, payment data). */
export function sanitizeEventMetadata(meta: unknown): Record<string, unknown> {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta as Record<string, unknown>)) {
    if (/pass|card|cvv|sin|account|token|secret|income|debt|down|rate|price|deposit|email|phone|credit/i.test(k)) continue;
    if (typeof v === 'string') out[k] = v.slice(0, 300);
    else if (typeof v === 'number' || typeof v === 'boolean') out[k] = v;
  }
  return out;
}
