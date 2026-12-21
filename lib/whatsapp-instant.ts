// lib/whatsapp-instant.ts — instant WhatsApp auto-reply decision engine.
// Pure logic, no I/O. Sam approved instant auto-reply using APPROVED
// templates only (Dec 15, 2026). Ships DRY-RUN: the server engine never
// sends unless WA_INSTANT_ENABLED=true AND WA_INSTANT_DRY_RUN=false.
//
// Rules, in order (first match wins):
//  1. Spam/gibberish        -> silent (no reply, no alert, audit only)
//  2. Duplicate             -> skip (same wa_message_id already handled,
//                              or an auto-reply went out in the cooldown)
//  3. DNC / suppression     -> skip (absolute, incl. standing DNC names)
//  4. Consent withdrawn     -> skip; STOP/opt-out words -> skip + suppress
//  5. Has own agent         -> draft + alert Sam, no auto-send
//  6. No consent on file    -> inbound-initiated reply is service consent
//                              inside the 24h window only; outside window
//                              with no marketing consent -> draft + alert
//  7. Outside 24h window    -> draft + alert Sam, no send (template could
//                              legally go, but Sam's rule: outside = draft)
//  8. Inside window         -> instant approved-template reply
import { isDoNotContact, type CrmContact, type CrmConsent } from './crm-phase2';
import { consentVerdict } from './crm-phase3';
import { isSuppressed, type Suppression } from './crm-marketing';

export const WA_INSTANT_TEMPLATES = [
  'findle_reactivation',
  'findle_qualify',
  'findle_qualify_v2',
  'findle_hot_touchbase_v1',
] as const;
export type WaInstantTemplate = (typeof WA_INSTANT_TEMPLATES)[number];

export function isApprovedWaTemplate(name: string): name is WaInstantTemplate {
  return (WA_INSTANT_TEMPLATES as readonly string[]).includes(name);
}

/** Intent -> approved template. Never returns anything off the allowlist. */
export function pickTemplate(body: string | null, opts?: { returning?: boolean }): WaInstantTemplate {
  const t = (body || '').toLowerCase();
  if (/\b(call me|ready|book|showing|visit|today|asap|urgent|buy now|offer)\b/.test(t)) return 'findle_hot_touchbase_v1';
  if (opts?.returning || /\b(still|again|update|any news|follow ?up)\b/.test(t)) return 'findle_reactivation';
  if (/\b(price|budget|deposit|bed|bath|town|condo|detached|area|city|timeline|when)\b/.test(t)) return 'findle_qualify_v2';
  return 'findle_qualify';
}

const STOP_WORDS = /^\s*(stop|arret|arrêt|unsubscribe|cancel|opt ?out|remove me|do not contact|dnc)\b/i;
const HAS_AGENT = /\b(have|has|with|working with|my)\b[^.]{0,30}\b(agent|realtor|broker)\b|\balready (have|represented)\b/i;

/** Conservative spam/gibberish: links to unknown domains with no housing
 *  words, crypto/loan bait, or keyboard-mash. Spam is SILENT (Sam rule). */
export function looksLikeSpam(body: string | null): boolean {
  const t = (body || '').trim();
  if (!t) return true;
  if (/\b(crypto|bitcoin|forex|casino|viagra|lottery|winner|claim your|free money|work from home|seo service|backlink)\b/i.test(t)) return true;
  const hasLink = /https?:\/\/|www\./i.test(t);
  const housing = /\b(home|house|condo|town|bed|price|rent|buy|sell|project|brampton|mississauga|toronto|caledon|oakville|findle)\b/i.test(t);
  if (hasLink && !housing) return true;
  const letters = t.replace(/[^a-z]/gi, '');
  if (letters.length >= 12 && !/[aeiou]/i.test(letters)) return true; // keyboard mash
  if (/(.)\1{7,}/.test(t)) return true;
  return false;
}

export type WaInstantAction = 'reply' | 'draft_alert' | 'skip' | 'silent';
// Sam flow (Dec 15): greeting -> contact_capture -> qualify -> info.
// NO listings/info before name + phone confirm + consent (email optional).
export type WaFlowStage = 'greeting' | 'contact_capture' | 'qualify' | 'info';
export type WaCaptured = { name?: string | null; phoneConfirmed?: boolean; email?: string | null; consent?: boolean };
export type WaFlowState = { stage?: WaFlowStage; captured?: WaCaptured; qualify?: { city?: string; budget?: string; beds?: string } };
export type WaInstantDecision = {
  action: WaInstantAction;
  template: WaInstantTemplate | null;
  reason: string;
  suppress: boolean;
  stage: WaFlowStage;
  nextStage: WaFlowStage;
  captured: WaCaptured;
  infoAllowed: boolean; // listings/info may be sent only when true
  prompt: string | null; // exact next ask (simulator/draft; live = approved template)
};

const REFUSAL = /\b(don'?t want|do not want|won'?t share|not sharing|no thanks|skip|just send (the )?(listings|info) without|no contact|leave me)\b/i;
export function parseContactReply(body: string, prev: WaCaptured = {}): WaCaptured {
  const t = (body || '').trim(); const out: WaCaptured = { ...prev };
  const email = t.match(/[\w.+-]+@[\w-]+\.[\w.]+/); if (email) out.email = email[0];
  const name = t.match(/(?:my name is|i am|i'm|name[:\s]+)\s*([A-Za-z][A-Za-z' -]{1,40})/i);
  if (name && !/looking|interested|buying|renting/i.test(name[1])) out.name = name[1].trim().replace(/\s+(and|email|phone).*$/i, '');
  if (/\b(yes|yeah|yep|confirm(ed)?|correct|agree|consent|ok(ay)?|sure|that'?s (my|the) (number|phone)|this number is (fine|best|good)|you can contact|contact me)\b/i.test(t)) {
    out.phoneConfirmed = true; out.consent = true;
  }
  // Bare name reply ("Sam", "Sam yes") while name still missing.
  if (!out.name && !/^\s*(hi+|hello|hey)[!., ]*$/i.test(t)) {
    const words = t.replace(/[.,!]/g, '').split(/\s+/).filter((w) => !/^(yes|yeah|yep|ok|okay|sure|hi|hello|hey|thanks|please)$/i.test(w));
    if (words.length >= 1 && words.length <= 3 && words.every((w) => /^[A-Za-z][A-Za-z'-]*$/.test(w))) {
      out.name = words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
    }
  }
  return out;
}
export function contactComplete(c: WaCaptured): boolean {
  return Boolean(c.name && c.phoneConfirmed && c.consent); // email optional
}
// Clean prompts, one question at a time (mirrors findle-whatsapp-bot/bot.py).
function contactPrompt(c: WaCaptured, greeted = false): string {
  const first = (c.name || '').split(' ')[0];
  if (!c.name) return greeted ? "Thanks. What's your name?" : "Hi, thanks for messaging Findle. What's your name?";
  return `Thanks, ${first}. Is this WhatsApp number the best one to reach you? Reply YES to confirm, and to let Findle message you about homes.`;
}
function qualifyPrompt(c: WaCaptured, q: { city?: string; budget?: string; beds?: string }): string {
  const first = (c.name || '').split(' ')[0];
  if (!q.city) return `Thanks, ${first}. Which city are you looking in?`;
  if (!q.budget) return "Got it. What's your budget range?";
  return 'Thanks. How many bedrooms do you need?';
}
export function parseQualify(body: string, prev: { city?: string; budget?: string; beds?: string } = {}) {
  const q = { ...prev }; const t = body || '';
  const city = t.match(/\b(Brampton|Mississauga|Toronto|Caledon|Oakville|Milton|Vaughan|Markham|Hamilton|Burlington|Whitby|Oshawa|Ajax|Pickering|Kitchener|Waterloo|Cambridge|Guelph|London|Barrie|Woodstock)\b/i);
  if (city) q.city = city[1][0].toUpperCase() + city[1].slice(1).toLowerCase();
  const budget = t.match(/\$\s*[0-9][0-9,]*(?:\.[0-9]+)?\s*(?:k|m|million)?/i) || t.match(/\b[0-9]{3,4}\s*k\b/i);
  if (budget) q.budget = budget[0].trim();
  const beds = t.match(/\b([1-9])\s*(?:bed|bedroom|br)\b/i);
  if (beds) q.beds = beds[1];
  return q;
}

export type WaInstantInput = {
  body: string | null;
  waTimestamp: string; // ISO of inbound message
  now?: number;
  contact: Pick<CrmContact, 'emails' | 'tags' | 'is_test' | 'name' | 'phones'> | null;
  consents: CrmConsent[];
  leadConsent?: { contact_consent?: boolean | null; marketing_consent?: boolean | null } | null;
  suppressions?: Suppression[];
  alreadyHandled: boolean;      // idempotency: audit row exists for wa_message_id
  lastAutoReplyAt?: string | null; // cooldown / duplicate conversation guard
  cooldownMinutes?: number;
  returning?: boolean;
  flow?: WaFlowState;
  lastAutoReplyStage?: WaFlowStage | null;
};

export function decideWaInstant(input: WaInstantInput): WaInstantDecision {
  const now = input.now ?? Date.now();
  const body = input.body || '';

  if (looksLikeSpam(body)) return { action: 'silent', template: null, reason: 'Spam/gibberish — silent, no reply or alert', stage: 'greeting', nextStage: 'greeting', captured: {}, infoAllowed: false, prompt: null, suppress: false };
  if (input.alreadyHandled) return { action: 'skip', template: null, reason: 'Duplicate webhook delivery — already handled (idempotent)', stage: 'greeting', nextStage: 'greeting', captured: {}, infoAllowed: false, prompt: null, suppress: false };
  const cooldown = (input.cooldownMinutes ?? 60) * 60_000;
  if (input.lastAutoReplyAt && now - Date.parse(input.lastAutoReplyAt) < cooldown && !['contact_capture','greeting','qualify'].includes(input.lastAutoReplyStage || '')) {
    return { action: 'skip', template: null, reason: 'Duplicate guard — auto-reply already sent within cooldown', stage: 'greeting', nextStage: 'greeting', captured: {}, infoAllowed: false, prompt: null, suppress: false };
  }
  if (STOP_WORDS.test(body)) return { action: 'skip', template: null, reason: 'Opt-out/STOP — no reply, suppression recorded', stage: 'greeting', nextStage: 'greeting', captured: {}, infoAllowed: false, prompt: null, suppress: true };

  const c = input.contact;
  if (c && isDoNotContact(c)) return { action: 'skip', template: null, reason: 'Do-not-contact (absolute)', stage: 'greeting', nextStage: 'greeting', captured: {}, infoAllowed: false, prompt: null, suppress: false };
  if (c && isSuppressed({ name: c.name, emails: c.emails, phones: c.phones, tags: c.tags }, input.suppressions || [])) {
    return { action: 'skip', template: null, reason: 'Suppressed (absolute)', stage: 'greeting', nextStage: 'greeting', captured: {}, infoAllowed: false, prompt: null, suppress: false };
  }
  const verdict = c ? consentVerdict(c, input.consents, input.leadConsent) : null;
  if (verdict?.excluded && !c?.is_test) return { action: 'skip', template: null, reason: verdict.reason, stage: 'greeting', nextStage: 'greeting', captured: {}, infoAllowed: false, prompt: null, suppress: false };

  const template = pickTemplate(body, { returning: input.returning });
  const inboundAt = Date.parse(input.waTimestamp) || now;
  const windowOpen = now - inboundAt <= 24 * 3600_000;
  const prevCaptured: WaCaptured = {
    name: input.flow?.captured?.name ?? (c?.name && !/synthetic|test/i.test(c.name) ? c.name : null),
    email: input.flow?.captured?.email ?? c?.emails?.[0] ?? null,
    phoneConfirmed: input.flow?.captured?.phoneConfirmed ?? false,
    consent: input.flow?.captured?.consent ?? Boolean(input.leadConsent?.contact_consent) ?? false,
  };
  const captured = parseContactReply(body, prevCaptured);
  const stage: WaFlowStage = input.flow?.stage ?? 'greeting';
  const base = { suppress: false, stage, captured, infoAllowed: false, prompt: null as string | null };

  if (HAS_AGENT.test(body) || (c?.tags || []).some((t) => /has[- ]agent|represented/i.test(t))) {
    return { ...base, action: 'draft_alert', template, nextStage: stage, reason: 'Lead has own agent — draft + alert Sam, no auto-send, no info' };
  }
  if (!windowOpen) {
    return { ...base, action: 'draft_alert', template, nextStage: stage, reason: 'Outside 24h window — draft + alert Sam, no send' };
  }
  if (!contactComplete(captured)) {
    if (REFUSAL.test(body)) {
      return { ...base, action: 'draft_alert', template: 'findle_qualify', nextStage: 'contact_capture', prompt: contactPrompt(captured), reason: 'Refused contact capture — draft + alert Sam, no listings/info sent' };
    }
    return { ...base, action: 'reply', template: 'findle_qualify', nextStage: 'contact_capture', prompt: contactPrompt(captured), reason: 'Contact capture first (name + phone confirm + consent, email optional) — no listings/info yet' };
  }
  const qualify = parseQualify(body, input.flow?.qualify || {});
  if (!(qualify.city && qualify.budget && qualify.beds)) {
    return { ...base, action: 'reply', template: 'findle_qualify_v2', nextStage: 'qualify', prompt: qualifyPrompt(captured, qualify), reason: 'Contact + consent captured — qualify before info' };
  }
  return { ...base, action: 'reply', template, nextStage: 'info', infoAllowed: true, prompt: `Thanks, ${captured.name?.split(' ')[0] || ''}. I have everything I need. You can browse verified options anytime at findle.global, and our team will follow up here with matches. Prices and incentives can change, so please confirm with the builder.`, reason: 'Contact + consent + qualify captured — info allowed (verified Findle link only, no invented listings/prices)' };
}

export type WaInstantGates = { enabled: boolean; dryRun: boolean; live: boolean };
export function waInstantGates(env: Record<string, string | undefined> = process.env): WaInstantGates {
  const enabled = env.WA_INSTANT_ENABLED === 'true';
  const dryRun = env.WA_INSTANT_DRY_RUN !== 'false'; // default dry-run
  return { enabled, dryRun, live: enabled && !dryRun };
}
