// lib/crm-phase4.ts — Findle CRM Phase 4 (Calling and messaging, Dec 3, 2026).
// Pure logic: dialer queue, talking points, objection prompts, WhatsApp
// 24h-window verdict, channel status. No I/O, no sends.
//
// Gates (Sam, Dec 3 2026): Twilio setup LAST — no browser calling,
// recording, transcription or AI call notes until then; the dialer is a
// session queue + tel: one-tap + manual disposition/notes logging.
// WhatsApp is supervised draft-only (no send path exists in Phase 4).
// Instagram automation stays stopped (Sep 22, 2026) — gated shell only.
// Prompts here are rule-based and labelled as such; the only AI path is
// the existing provider in lib/ai.ts (server-side, grounded in the
// agent's own manual notes), used for note summaries only.
import {
  isDoNotContact, isLiveNow, lastContactAt, phoneDigits, sortCallQueue,
  type CrmActivity, type CrmConsent, type CrmContact, type CrmSiteEvent, type ScoreResult,
} from './crm-phase2';
import { smsStatus } from './crm-phase3';

export const PHASE4_MARKER = 'crm-phase4-calling-messaging-v1';
export const VIDEO_BUCKET = 'crm-video-messages';

// --- Dialer queue -------------------------------------------------------------
export type DialerEntry = {
  contact: CrmContact;
  score: ScoreResult;
  liveNow: boolean;
  lastContact: number;
  phone: string;
};

/** Session queue: score desc → live-on-site → longest since contact.
 *  Do-not-contact, withdrawn-consent, test and no-phone contacts are out. */
export function buildDialerQueue(input: {
  contacts: CrmContact[];
  scoreOf: (c: CrmContact) => ScoreResult;
  eventsByContact: Map<string, CrmSiteEvent[]>;
  activitiesByContact: Map<string, CrmActivity[]>;
  consentsByContact: Map<string, CrmConsent[]>;
  now?: number;
}): DialerEntry[] {
  const now = input.now ?? Date.now();
  const entries: DialerEntry[] = [];
  for (const c of input.contacts) {
    if (c.is_test || isDoNotContact(c)) continue;
    if ((input.consentsByContact.get(c.id) || []).some((x) => x.withdrawn_at)) continue;
    const phone = phoneDigits((c.phones || [])[0]);
    if (phone.length < 10) continue;
    const events = input.eventsByContact.get(c.id) || [];
    entries.push({
      contact: c,
      score: input.scoreOf(c),
      liveNow: isLiveNow(events, now),
      lastContact: lastContactAt(c, input.activitiesByContact.get(c.id) || []),
      phone,
    });
  }
  return sortCallQueue(entries) as DialerEntry[];
}

export const CALL_DISPOSITIONS = [
  'connected', 'no_answer', 'voicemail', 'wrong_number', 'not_interested', 'booked',
] as const;
export type CallDisposition = (typeof CALL_DISPOSITIONS)[number];
export const DISPOSITION_LABELS: Record<CallDisposition, string> = {
  connected: 'Connected',
  no_answer: 'No answer',
  voicemail: 'Voicemail',
  wrong_number: 'Wrong number',
  not_interested: 'Not interested',
  booked: 'Booked',
};
export function isDisposition(v: unknown): v is CallDisposition {
  return typeof v === 'string' && (CALL_DISPOSITIONS as readonly string[]).includes(v);
}

// --- Talking points + objection prompts (rule-based, labelled) ----------------
export type Prompt = { label: string; text: string; source: 'rule-based' };

/** Grounded only in this lead's real profile/site activity/matching
 *  projects. No prices, deposits or availability are ever stated here. */
export function talkingPoints(input: {
  contact: CrmContact;
  events: CrmSiteEvent[];
  activities: CrmActivity[];
  matchingProjectTitles: string[];
  projectInterest?: string | null;
}): Prompt[] {
  const { contact: c, events, activities } = input;
  const out: Prompt[] = [];
  const add = (label: string, text: string) => out.push({ label, text, source: 'rule-based' });
  const first = (c.name || 'there').split(' ')[0];
  add('Open', `Hi ${first}, this is Findle following up on your inquiry${input.projectInterest ? ` about ${input.projectInterest}` : ''}. Is now an okay time for two minutes?`);
  const viewed = [...new Set(events.filter((e) => e.project_slug).map((e) => e.project_slug as string))].slice(0, 3);
  if (viewed.length) add('Site activity', `They viewed: ${viewed.join(', ')}. Ask what stood out and what is missing.`);
  if (events.some((e) => e.event === 'deposit_view')) add('Deposits', 'They viewed a deposit section — offer to walk through the builder-confirmed schedule for the home type they want. Do not estimate figures.');
  if (events.some((e) => /download/.test(e.event))) add('Downloads', 'They downloaded a price list / floor plan — ask which layout fits and confirm pricing with the builder before quoting.');
  if (events.some((e) => e.event === 'calculator_run')) add('Calculator', 'They ran the mortgage calculator — offer a numbers check with assumptions shown.');
  if (c.areas?.length) add('Areas', `Areas on file: ${c.areas.join(', ')}. Confirm these are still right.`);
  if (c.timeframe) add('Timeframe', `Timeframe on file: ${c.timeframe}. Confirm it still holds.`);
  if (c.budget_max_cents) add('Budget', `Budget on file up to $${Math.round(c.budget_max_cents / 100).toLocaleString()}. Confirm range before sending options.`);
  if (input.matchingProjectTitles.length) add('Matching projects', `Area/budget matches on file: ${input.matchingProjectTitles.slice(0, 3).join(', ')}. Availability and pricing confirmed with builder before quoting.`);
  const lastInbound = activities.filter((a) => a.direction === 'inbound').sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))[0];
  if (lastInbound?.body) add('Last reply', `Their last message: "${lastInbound.body.slice(0, 160)}" — pick up from there.`);
  add('Close', 'Agree one next step before hanging up: price list, site visit, or a follow-up call date — then log it below.');
  return out;
}

export const OBJECTION_PROMPTS: Prompt[] = [
  { label: '“Just browsing”', text: 'Totally fine — what would make a project worth a closer look: area, budget, or timing? I will only send matches.', source: 'rule-based' },
  { label: '“Prices are too high”', text: 'Understood. Pricing is confirmed with the builder before quoting — want me to check current incentives and the deposit schedule for the home type you like?', source: 'rule-based' },
  { label: '“Waiting for rates to drop”', text: 'Makes sense. Want a numbers check with today’s assumptions shown, so you can see what a rate move would actually change?', source: 'rule-based' },
  { label: '“Send me information”', text: 'Happy to. Which home type and area should I tailor it to, so you do not get a generic pack?', source: 'rule-based' },
  { label: '“Already have an agent”', text: 'No problem at all — I will close the loop on my side. If anything changes, Findle is here.', source: 'rule-based' },
  { label: '“Not now”', text: 'When would be better — a month, or after a specific date? I will set one follow-up and leave it there.', source: 'rule-based' },
];

// --- WhatsApp 24-hour window ---------------------------------------------------
export type WaMessage = {
  id: string;
  direction: 'in' | 'out' | string;
  wa_id: string;
  contact_name: string | null;
  lead_id: string | null;
  body: string | null;
  message_type: string | null;
  status: string | null;
  wa_timestamp: string | null;
  created_at: string;
};

export type WaWindow = {
  state: 'open' | 'closed' | 'never';
  lastInboundAt: string | null;
  detail: string;
};

/** Free-form WhatsApp is deliverable only inside 24h of the lead's last
 *  inbound message on the business number. Outside: approved template
 *  required, or the lead messages the business number first. */
export function whatsappWindow(messages: WaMessage[], now = Date.now()): WaWindow {
  const inbound = messages
    .filter((m) => m.direction === 'in')
    .map((m) => Date.parse(m.wa_timestamp || m.created_at) || 0)
    .filter(Boolean);
  if (!inbound.length) {
    return {
      state: 'never', lastInboundAt: null,
      detail: 'No inbound WhatsApp from this lead on the business number — free-form cannot be delivered. An approved template is required to start, or ask the lead to message the business number first.',
    };
  }
  const last = Math.max(...inbound);
  const lastInboundAt = new Date(last).toISOString();
  if (now - last <= 24 * 3600_000) {
    return {
      state: 'open', lastInboundAt,
      detail: `24h window open (last inbound ${lastInboundAt}). Free-form draft is allowed; sending stays supervised and draft-only in Phase 4.`,
    };
  }
  return {
    state: 'closed', lastInboundAt,
    detail: `24h window closed (last inbound ${lastInboundAt}). Free-form would not be delivered — an approved template is required, or the lead messages the business number first to reopen the window.`,
  };
}

/** Match whatsapp_messages rows to a CRM contact by lead_id or phone digits. */
export function waMessagesForContact(c: Pick<CrmContact, 'lead_id' | 'phones'>, messages: WaMessage[]): WaMessage[] {
  const phones = new Set((c.phones || []).map((p) => phoneDigits(p)).filter(Boolean));
  return messages
    .filter((m) => (c.lead_id && m.lead_id === c.lead_id) || phones.has(phoneDigits(m.wa_id)))
    .sort((a, b) => String(a.wa_timestamp || a.created_at).localeCompare(String(b.wa_timestamp || b.created_at)));
}

// The only Meta-approved WhatsApp template verifiable in this codebase
// (lib/mortgage-drafts.ts renderReactivationTemplate + mortgage message
// routes). No other approved template name exists in code/records checked
// Dec 3, 2026 — do not invent template names.
export const APPROVED_WA_TEMPLATES = [
  {
    name: 'findle_reactivation',
    label: 'Approved template: findle_reactivation',
    source: 'lib/mortgage-drafts.ts (Meta-locked body; parameters: first name + hook)',
    render: (firstName: string, hook: string) =>
      `Hi ${firstName || 'there'}, this is Findle. You had reached out about ${hook || 'your inquiry'}. Quick update: rates have come down, prices have softened, and a few options that fit your budget just opened up. Want us to send you the top picks? Just tap below.`,
  },
] as const;

// --- Channel status board -------------------------------------------------------
export type ChannelStatus = { channel: string; state: string; detail: string };

export function channelStatus(env: Record<string, string | undefined> = process.env): ChannelStatus[] {
  const sms = smsStatus(env);
  return [
    { channel: 'Email', state: 'Dry-run draft only', detail: 'Compose logs a draft (Phase 3 lock). No live email sends from the CRM yet.' },
    { channel: 'SMS / Twilio calling', state: sms.state === 'SMS-BLOCKED' ? 'SMS-BLOCKED — Twilio setup last' : 'Twilio env present — sends still locked', detail: 'Sam directed Twilio setup last (Dec 3, 2026). No browser calling, SMS sending, recording or transcription until that setup phase.' },
    { channel: 'Call recording / transcripts / AI call notes', state: 'Gated — unlocks with Twilio setup (last)', detail: 'When enabled: announce recording at call start and get consent before recording; transcripts and AI notes derive only from consented recordings.' },
    { channel: 'WhatsApp', state: 'Supervised draft-only', detail: 'Threads from the business number (+1 437-432-0003, API-only — never sign it into a WhatsApp app). Drafts are saved/logged; no send path exists in Phase 4. 24h window rules apply.' },
    { channel: 'Instagram', state: 'Stopped — gated off', detail: 'Meta automation stopped Sep 22, 2026 and stays stopped. No account connection, scraping or sending. Shell only.' },
    { channel: 'Video messages', state: 'Draft only', detail: 'Record/upload to private storage, attach as a draft to a lead, preview with signed access. Nothing is sent to leads in Phase 4.' },
  ];
}

export const RECORDING_GATE_COPY =
  'Recording, transcripts and AI call notes unlock with Twilio setup (last). When that lands: announce “this call may be recorded” at the start, get the lead’s consent before recording, and stop recording on request. Until then, log manual notes below — nothing is recorded.';

// --- Video watch progress --------------------------------------------------------
export function videoProgress(events: CrmSiteEvent[], videoPath?: string): { plays: number; maxPercent: number } {
  const rel = events.filter((e) =>
    (e.event === 'video_play' || e.event === 'video_progress') &&
    (!videoPath || (e.metadata || {}).video_path === videoPath));
  return {
    plays: rel.filter((e) => e.event === 'video_play').length,
    maxPercent: rel.reduce((m, e) => Math.max(m, Number((e.metadata || {}).percent ?? 0) || 0), 0),
  };
}
