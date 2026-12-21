// lib/crm-marketing.ts — Findle CRM Marketing Suite (Dec 11, 2026).
// Pure logic: consent/suppression, segments, merge fields, pre-send
// checklist, journey dry-run, form consent, RSVP, surveys, analytics.
// DRY-RUN LOCKED: nothing here sends. SMS/WhatsApp steps are gated.
// No commission/co-op content anywhere in marketing surfaces.
import type { CrmContact, CrmConsent } from './crm-phase2';
import { isDoNotContact, DO_NOT_CONTACT_EMAILS } from './crm-phase2';

export const MKT_MARKER = 'crm-marketing-suite-2026-12-11';

// Absolute do-not-contact (Sam's standing rule). Names + emails.
export const DO_NOT_CONTACT_NAMES = ['Sumera Rana', 'Seema Singh'];
export const SEED_SUPPRESSIONS = [
  { email: 'sumerarana683@hotmail.ca', name: 'Sumera Rana', reason: 'Do not contact — standing rule' },
  { email: 'seema7526@yahoo.com', name: 'Seema Singh', reason: 'Do not contact — standing rule' },
];

export type Suppression = { email?: string | null; phone?: string | null; name?: string | null; reason?: string };
const norm = (s?: string | null) => (s || '').trim().toLowerCase();
const digits = (s?: string | null) => (s || '').replace(/\D/g, '').slice(-10);

export function isSuppressed(
  c: Pick<CrmContact, 'emails' | 'phones' | 'name' | 'tags'>,
  suppressions: Suppression[] = [],
): boolean {
  if (isDoNotContact(c)) return true;
  if (DO_NOT_CONTACT_NAMES.some((n) => norm(c.name) === norm(n))) return true;
  const emails = (c.emails || []).map(norm);
  const phones = (c.phones || []).map(digits).filter(Boolean);
  return suppressions.some((s) =>
    (s.email && emails.includes(norm(s.email))) ||
    (s.phone && phones.includes(digits(s.phone))) ||
    (s.name && norm(c.name) === norm(s.name)));
}

/** Marketing consent = an active (not withdrawn) consent row whose
 *  channel/method indicates marketing. Legacy contacts without a row
 *  are NOT marketing-consented (honest CASL position). */
export function hasMarketingConsent(consents: CrmConsent[]): boolean {
  return consents.some((x) => !x.withdrawn_at && !!x.granted_at &&
    /marketing|email|newsletter|express|implied/i.test(`${x.channel || ''} ${x.method || ''}`));
}
export function consentBasis(consents: CrmConsent[]): string {
  const active = consents.filter((x) => !x.withdrawn_at && x.granted_at);
  if (!active.length) return 'none';
  const m = active.find((x) => /express/i.test(`${x.channel} ${x.method}`));
  if (m) return 'express';
  if (active.some((x) => /implied/i.test(`${x.channel} ${x.method}`))) return 'implied';
  return 'recorded';
}

export type SegmentRules = {
  consent?: 'marketing' | 'any' | 'none';
  basis?: string; city?: string; project?: string;
  budgetMin?: number; budgetMax?: number; beds?: string; homeType?: string;
  stage?: string; source?: string; ownerId?: string;
  financeInterest?: boolean; engagement?: 'hot' | 'warm' | 'cool' | '';
  lastContactDays?: number; vertical?: string;
};
export type SegmentContext = {
  consentsByContact: Map<string, CrmConsent[]>;
  suppressions?: Suppression[];
  scoreOf?: (c: CrmContact) => { score: number; band: string };
  lastActivityByContact?: Map<string, string>;
  projectByContact?: Map<string, string[]>;
  now?: number;
};

export function contactMatchesSegment(c: CrmContact, r: SegmentRules, ctx: SegmentContext): boolean {
  if (c.is_test) return false;
  if (isSuppressed(c, ctx.suppressions)) return false; // absolute
  const consents = ctx.consentsByContact.get(c.id) || [];
  if (r.consent === 'marketing' && !hasMarketingConsent(consents)) return false;
  if (r.consent === 'none' && hasMarketingConsent(consents)) return false;
  if (r.basis && consentBasis(consents) !== r.basis) return false;
  if (r.city && !(c.areas || []).some((a) => norm(a).includes(norm(r.city)))) return false;
  if (r.project) {
    const projects = ctx.projectByContact?.get(c.id) || [];
    const hay = `${c.campaign || ''} ${projects.join(' ')}`.toLowerCase();
    if (!hay.includes(norm(r.project))) return false;
  }
  if (r.budgetMin != null && (c.budget_max_cents == null || c.budget_max_cents < r.budgetMin * 100)) return false;
  if (r.budgetMax != null && (c.budget_min_cents == null || c.budget_min_cents > r.budgetMax * 100)) return false;
  if (r.homeType && !(c.home_types || []).some((t) => norm(t).includes(norm(r.homeType)))) return false;
  if (r.beds && !(c.tags || []).some((t) => norm(t).includes(`${r.beds} bed`)) &&
      !(c.home_types || []).some((t) => norm(t).includes(`${r.beds} bed`))) return false;
  if (r.stage && norm(c.stage) !== norm(r.stage)) return false;
  if (r.source && !norm(c.source).includes(norm(r.source))) return false;
  if (r.ownerId && c.owner_id !== r.ownerId) return false;
  if (r.vertical && norm(c.vertical || 'realty') !== norm(r.vertical)) return false;
  if (r.financeInterest && !(c.mortgage_status || c.pre_approved || norm(c.vertical) === 'finance' ||
      (c.tags || []).some((t) => /mortgage|finance|pre-?approv/i.test(t)))) return false;
  if (r.engagement && ctx.scoreOf) {
    if (norm(ctx.scoreOf(c).band) !== norm(r.engagement)) return false;
  }
  if (r.lastContactDays != null) {
    const last = ctx.lastActivityByContact?.get(c.id) || c.updated_at;
    const ageDays = ((ctx.now ?? Date.now()) - new Date(last).getTime()) / 86_400_000;
    if (ageDays > r.lastContactDays) return false;
  }
  return true;
}

export function segmentCounts(contacts: CrmContact[], r: SegmentRules, ctx: SegmentContext) {
  const eligible = contacts.filter((c) => !c.is_test);
  const suppressed = eligible.filter((c) => isSuppressed(c, ctx.suppressions)).length;
  const matched = eligible.filter((c) => contactMatchesSegment(c, r, ctx));
  const sendable = matched.filter((c) => hasMarketingConsent(ctx.consentsByContact.get(c.id) || []));
  return { total: eligible.length, suppressed, matched: matched.length, sendable: sendable.length, matchedIds: matched.map((c) => c.id) };
}

// ---- Merge fields -------------------------------------------------------
export function renderMerge(text: string, vars: Record<string, string | null | undefined>): string {
  return (text || '').replace(/\{\{\s*(\w+)(?:\|([^}]*))?\}\}/g, (_m, key, fallback) => {
    const v = vars[key];
    if (v && String(v).trim()) return String(v);
    if (fallback != null) return fallback;
    return { first_name: 'there', name: 'there', city: 'your area', area: 'your area',
      timeline: 'your timeline', preferred_time: 'your preferred time',
      project: 'this project', agent: 'your Findle expert' }[key as string] || '';
  });
}
export const MERGE_FIELDS = ['first_name', 'name', 'city', 'area', 'timeline', 'preferred_time', 'project', 'agent', 'budget', 'stage', 'unsubscribe_url', 'preferences_url'];

// ---- Templates ----------------------------------------------------------
export type MktTemplate = { id: string; name: string; category: string; brand: 'Findle' | 'SSR' | 'Finance'; subject: string; preheader: string; body: string; cta: string };
const T = (id: string, name: string, category: string, brand: MktTemplate['brand'], subject: string, preheader: string, body: string, cta: string): MktTemplate =>
  ({ id, name, category, brand, subject, preheader, body, cta });
export const TEMPLATE_LIBRARY: MktTemplate[] = [
  T('new-launch', 'New launch announcement', 'Launch', 'Findle', '{{project|New launch}} is now selling in {{city|the GTA}}', 'Early details inside — pricing, plans and deposit structure.', 'Hi {{first_name|there}},\n\n{{project|Our newest launch}} in {{city|the GTA}} is now selling. See verified pricing, floor plans and the deposit structure on Findle before the public release widens.\n\nQuestions? Reply and {{agent|your Findle expert}} will walk you through it.', 'View the project'),
  T('vip-early-access', 'VIP early access', 'Launch', 'Findle', 'VIP early access: {{project|a new release}}', 'You are on the early list — book your spot first.', 'Hi {{first_name|there}},\n\nYou asked for early access, so here it is: {{project|this release}} opens to our VIP list first. Review the plans and tell us your preferred layout — allocations move fast at launch.', 'Get early access'),
  T('price-drop', 'Price drop / incentive update', 'Incentive', 'Findle', 'Update on {{project|your saved project}}: new incentive', 'Builder incentive changed — see what it means for your numbers.', 'Hi {{first_name|there}},\n\nThe builder updated incentives on {{project|your saved project}} in {{city|the GTA}}. We updated the verified details on Findle so your numbers stay honest — no inflated savings claims.', 'See updated details'),
  T('open-house', 'Open house / event invite', 'Event', 'Findle', 'You are invited: {{project|open house}} in {{city|the GTA}}', 'Tour it in person — RSVP to hold your spot.', 'Hi {{first_name|there}},\n\nJoin us for an in-person look at {{project|this project}}. Walk the layouts, meet the team, and get straight answers on pricing and timelines. RSVP so we can hold your spot.', 'RSVP now'),
  T('project-spotlight', 'Project spotlight', 'Spotlight', 'Findle', 'Spotlight: {{project|a project worth a look}}', 'Why buyers are watching this one.', 'Hi {{first_name|there}},\n\nThis week we are spotlighting {{project|a project}} in {{city|the GTA}} — location, layouts and where it sits against nearby launches. Full verified details are on Findle.', 'Read the spotlight'),
  T('city-roundup', 'City roundup', 'Roundup', 'Findle', '{{city|GTA}} new-build roundup', 'The launches and price moves that matter this month.', 'Hi {{first_name|there}},\n\nYour {{city|GTA}} roundup: new launches, price moves and the projects buyers asked about most. Every figure links back to its verified Findle record.', 'See the roundup'),
  T('nurture-education', 'Buyer education nurture', 'Nurture', 'Findle', 'Buying pre-construction: the deposit timeline, explained', 'What you actually pay, and when.', 'Hi {{first_name|there}},\n\nPre-construction deposits are staged — you do not pay it all at once. This short guide walks through a typical schedule and how it differs from your mortgage down payment.', 'Read the guide'),
  T('reactivation', 'Reactivation', 'Nurture', 'Findle', 'Still looking in {{city|the GTA}}, {{first_name|there}}?', 'Fresh matches since we last spoke.', 'Hi {{first_name|there}},\n\nIt has been a while. New projects have launched in {{city|your area}} since we last spoke, and a few match the budget you shared. Want a fresh shortlist?', 'Send my shortlist'),
  T('buyer-update', 'Buyer update', 'Buyer', 'SSR', 'Your {{city|GTA}} home search update', 'New matches for your criteria.', 'Hi {{first_name|there}},\n\nNew options matching your criteria just hit the market in {{city|the GTA}}. {{agent|I}} can arrange showings this week — reply with times that work.', 'Book a showing'),
  T('seller-update', 'Seller update', 'Seller', 'SSR', 'What homes near you sold for', 'Your neighbourhood market snapshot.', 'Hi {{first_name|there}},\n\nHere is what sold near you in {{city|your neighbourhood}} and what it means for your home value. Want a full valuation with comparable sales? Reply and we will prepare it.', 'Get my valuation'),
  T('agent-recruiting', 'Agent recruiting', 'Recruiting', 'Findle', 'Grow with Findle: leads, CRM and launches in one place', 'For agents who want a system, not more spreadsheets.', 'Hi {{first_name|there}},\n\nFindle gives agents a real CRM, launch inventory across Ontario and lead follow-up that does not fall through the cracks. See how the founding-agent pilot works.', 'See the pilot'),
  T('builder-partner', 'Builder partner update', 'Partner', 'Findle', 'Your projects on Findle: verified and current', 'Price and plan currency your buyers can trust.', 'Hi {{first_name|there}},\n\nYour projects on Findle carry verified pricing, plans and deposit details with sources and dates. Keep them current and buyers arrive informed — here is your latest listing health summary.', 'Review my listings'),
  T('mortgage-nidhi', 'Mortgage check-in (Nidhi)', 'Finance', 'Finance', 'Your mortgage readiness check', 'Know your numbers before you fall for a floor plan.', 'Hi {{first_name|there}},\n\nBefore you reserve, know your real numbers: down payment, closing costs and what you qualify for. Nidhi Sharma Mortgages (Mortgage Alliance, FSRA Brokerage Licence #10530) can run a readiness check with you — no obligation.', 'Check my readiness'),
  T('review-ask', 'Review ask', 'Social proof', 'Findle', 'How did we do, {{first_name|there}}?', 'A 30-second review helps other buyers.', 'Hi {{first_name|there}},\n\nThanks for working with us. If we earned it, a short Google review helps other buyers find honest guidance. It takes about 30 seconds.', 'Leave a review'),
  T('survey-invite', 'Survey invite', 'Survey', 'Findle', 'Tell us what you are looking for', 'Two minutes — better matches for you.', 'Hi {{first_name|there}},\n\nTwo quick minutes: tell us your city, budget and timeline, and we will only send projects that actually fit. No spam, ever.', 'Take the survey'),
];

// ---- Campaign pre-send checklist ---------------------------------------
export type CampaignDraft = {
  name: string; subject: string; preheader?: string; subjectB?: string;
  body: string; senderName: string; senderEmail: string; replyTo?: string;
  ctaUrl?: string; utmSource?: string; utmMedium?: string; utmCampaign?: string;
  caslAddress?: string; unsubscribeUrl?: string; segmentId?: string | null;
};
export function buildUtmUrl(url: string, c: Pick<CampaignDraft, 'utmSource' | 'utmMedium' | 'utmCampaign'>): string {
  if (!url) return url;
  try {
    const u = new URL(url);
    if (c.utmSource) u.searchParams.set('utm_source', c.utmSource);
    if (c.utmMedium) u.searchParams.set('utm_medium', c.utmMedium);
    if (c.utmCampaign) u.searchParams.set('utm_campaign', c.utmCampaign);
    return u.toString();
  } catch { return url; }
}
export function preSendChecklist(c: CampaignDraft, counts: { sendable: number; suppressed: number }) {
  const body = `${c.subject} ${c.body}`;
  const items = [
    { key: 'subject', label: 'Subject line set', ok: !!c.subject.trim(), detail: c.subject || 'Missing' },
    { key: 'preheader', label: 'Preheader set', ok: !!c.preheader?.trim(), detail: c.preheader || 'Missing' },
    { key: 'ab', label: 'A/B subject (optional)', ok: true, detail: c.subjectB ? `B: ${c.subjectB}` : 'Single subject' },
    { key: 'consent', label: 'Marketing-consented recipients', ok: counts.sendable > 0, detail: `${counts.sendable} sendable (consent-true only)` },
    { key: 'suppression', label: 'Suppression applied (incl. do-not-contact)', ok: true, detail: `${counts.suppressed} suppressed/excluded` },
    { key: 'sender', label: 'Sender identity', ok: !!c.senderName.trim() && /.+@.+\..+/.test(c.senderEmail), detail: `${c.senderName} <${c.senderEmail}>` },
    { key: 'links', label: 'CTA link valid', ok: !c.ctaUrl || /^https:\/\//.test(c.ctaUrl), detail: c.ctaUrl ? buildUtmUrl(c.ctaUrl, c) : 'No CTA link' },
    { key: 'utm', label: 'UTM tracking', ok: !!(c.utmSource && c.utmMedium && c.utmCampaign), detail: [c.utmSource, c.utmMedium, c.utmCampaign].filter(Boolean).join(' / ') || 'Missing' },
    { key: 'casl', label: 'CASL footer: mailing address', ok: !!c.caslAddress?.trim(), detail: c.caslAddress || 'Missing — required' },
    { key: 'unsub', label: 'CASL footer: unsubscribe link', ok: !!c.unsubscribeUrl?.trim(), detail: c.unsubscribeUrl || 'Missing — required' },
    { key: 'clean', label: 'No commission/co-op wording', ok: !/commission|co-?op\b/i.test(body), detail: 'Marketing surfaces never carry commission terms' },
  ];
  return { items, ready: items.every((i) => i.ok) };
}

// ---- Journeys (dry-run) -------------------------------------------------
export const JOURNEY_TRIGGERS = ['new_lead', 'saved_home', 'price_alert', 'launch_alert', 'stage_change', 'rsvp', 'survey_response', 'finance_readiness', 'renewal_review'] as const;
export type JourneyStep = { kind: 'email' | 'whatsapp' | 'sms' | 'task' | 'wait' | 'condition'; label: string; waitDays?: number; condition?: string };
export type SimContact = {
  name?: string | null; consented: boolean; suppressed: boolean;
  replied?: boolean; booked?: boolean; unsubscribed?: boolean;
  hasRealtor?: boolean; stage?: string | null;
  /** Simulate an exit (reply/booking/…) after this many queued emails:
   *  remaining steps must not queue. */
  exitAfterEmails?: number; exitReason?: string;
};
export function simulateJourney(steps: JourneyStep[], contact: SimContact, opts: { killSwitch?: boolean } = {}) {
  const log: { step: string; outcome: string; gated?: boolean }[] = [];
  if (opts.killSwitch) return { log: [{ step: 'kill switch', outcome: 'Journey halted — kill switch ON. Nothing queued.' }], queued: 0 };
  const entryExit =
    contact.suppressed ? 'contact is suppressed / do-not-contact'
    : contact.unsubscribed ? 'contact unsubscribed'
    : contact.replied ? 'contact replied — human takes over'
    : contact.booked ? 'contact booked — human takes over'
    : contact.hasRealtor ? 'contact has a realtor'
    : ['contacted', 'qualified', 'closed'].includes((contact.stage || '').trim().toLowerCase())
      ? `stage = ${(contact.stage || '').trim().toLowerCase()}` : null;
  if (entryExit) return { log: [{ step: 'entry', outcome: `Exited at entry — ${entryExit}.` }], queued: 0 };
  let queued = 0; let day = 0;
  for (const s of steps) {
    if (contact.exitAfterEmails != null && queued >= contact.exitAfterEmails && s.kind !== 'wait') {
      log.push({ step: 'exit', outcome: `Exited mid-journey — ${contact.exitReason || 'replied — human takes over'}. Remaining steps stopped.` });
      break;
    }
    if (s.kind === 'wait') { day += s.waitDays || 1; log.push({ step: s.label, outcome: `Wait ${s.waitDays || 1}d (day ${day})` }); continue; }
    if (s.kind === 'condition') { log.push({ step: s.label, outcome: `Condition checked (dry-run): ${s.condition || '—'}` }); continue; }
    if (s.kind === 'sms') { log.push({ step: s.label, outcome: 'GATED — SMS blocked (Twilio last). Draft only, never sent.', gated: true }); continue; }
    if (s.kind === 'whatsapp') { log.push({ step: s.label, outcome: 'GATED — WhatsApp supervised draft only, 24h window. Never auto-sent.', gated: true }); continue; }
    if (s.kind === 'email' && !contact.consented) { log.push({ step: s.label, outcome: 'Skipped — no marketing consent on file (CASL).' }); continue; }
    queued += 1;
    log.push({ step: s.label, outcome: `Dry-run queued ${s.kind} for day ${day} — awaiting approval inbox. Nothing sent.` });
  }
  return { log, queued };
}

// ---- Forms / landing ----------------------------------------------------
export function validateFormSubmission(input: {
  name?: string; email?: string; phone?: string;
  serviceConsent?: boolean; marketingConsent?: boolean; honeypot?: string;
}) {
  if (input.honeypot) return { ok: false, error: 'spam' as const };
  if (!input.email || !/.+@.+\..+/.test(input.email)) return { ok: false, error: 'valid email required' as const };
  if (!input.serviceConsent) return { ok: false, error: 'service consent required — no lead created' as const };
  return { ok: true as const, marketingConsent: !!input.marketingConsent };
}
const hits = new Map<string, number[]>();
export function rateLimited(key: string, limit = 5, windowMs = 60_000, now = Date.now()): boolean {
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now); hits.set(key, arr);
  return arr.length > limit;
}

// ---- Events / surveys ---------------------------------------------------
export function rsvpOutcome(capacity: number, confirmed: number, partySize = 1) {
  if (capacity <= 0) return { status: 'confirmed' as const, spotsLeft: null };
  if (confirmed + partySize <= capacity) return { status: 'confirmed' as const, spotsLeft: capacity - confirmed - partySize };
  return { status: 'waitlist' as const, spotsLeft: 0 };
}
export type SurveyQuestion = { id: string; kind: 'rating' | 'choice' | 'text'; label: string; options?: string[] };
export function aggregateSurvey(questions: SurveyQuestion[], responses: Record<string, unknown>[]) {
  return questions.map((q) => {
    const vals = responses.map((r) => r[q.id]).filter((v) => v != null && v !== '');
    if (q.kind === 'rating') {
      const nums = vals.map(Number).filter((n) => !Number.isNaN(n));
      return { id: q.id, label: q.label, kind: q.kind, count: nums.length, average: nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10 : null };
    }
    if (q.kind === 'choice') {
      const counts: Record<string, number> = {};
      for (const v of vals) counts[String(v)] = (counts[String(v)] || 0) + 1;
      return { id: q.id, label: q.label, kind: q.kind, count: vals.length, counts };
    }
    return { id: q.id, label: q.label, kind: q.kind, count: vals.length, texts: vals.map(String).slice(0, 20) };
  });
}

// ---- Analytics ----------------------------------------------------------
export function funnel(rows: { queued?: number; sent?: number; opens?: number; clicks?: number; conversions?: number }) {
  const q = rows.queued || 0, s = rows.sent || 0, o = rows.opens || 0, cl = rows.clicks || 0, cv = rows.conversions || 0;
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
  return [
    { stage: 'Queued (dry-run)', value: q, rate: null as number | null },
    { stage: 'Sent', value: s, rate: pct(s, q) },
    { stage: 'Opens', value: o, rate: pct(o, s) },
    { stage: 'Clicks', value: cl, rate: pct(cl, s) },
    { stage: 'Conversions', value: cv, rate: pct(cv, cl) },
  ];
}

export { DO_NOT_CONTACT_EMAILS };
