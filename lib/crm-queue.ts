// lib/crm-queue.ts — Findle CRM next-action queue ("Work your untouched
// leads first", Nov 25, 2026).
//
// Pure computations behind /admin/crm/queue. The queue lists ONLY leads
// with no next action (lib/crm-dashboard hasNoNextAction: an active stage
// and an empty next action, column-first with the legacy notes fallback),
// ordered never-touched oldest first, then the remaining no-next-action
// leads oldest first. Do-not-contact and opted-out contacts are excluded.
//
// Definitions (labelled in the UI, same as the dashboard where they exist):
// - Touched = a lead_activity row OR a WhatsApp message linked to the
//   lead (buildTouchIndex). Calls and emails are not logged in Findle yet.
// - Never-touched = stage New / Contact requested + arrived >24h ago +
//   no touch evidence (isUntouched).
// - Opted out = the contact's LATEST inbound WhatsApp message is an
//   opt-out ("Not now", "Stop", "Not interested…", "Unsubscribe", …).
//   A later inbound reply re-includes them — the Pankaj case (tapped
//   "Not now", then replied "In Brampton") stays IN the queue.
// - Do-not-contact = the standing DNC list (Sumera Rana, Seema Singh).
//   Both are in Nurture today, so the stage rule already excludes them;
//   the explicit check is defence in depth and is reported as such.
//
// Nothing here sends or messages a lead. The next action is text guidance
// only; acting on it happens in the CRM (setting a next action there
// removes the lead from this queue on refresh).

import {
  ACTIVE_STAGES,
  UNTOUCHED_STAGES,
  buildTouchIndex,
  hasNoNextAction,
  isUntouched,
  torontoDateOf,
  daysBetween,
  type DashContext,
  type DashLead,
  type TouchIndex,
} from './crm-dashboard';
import { fieldValue, stageOf, type LeadRecord } from './crm-notes';

export type QueueLead = DashLead & LeadRecord & {
  phone: string | null;
  target_property: string | null;
  buyer_type: string | null;
  intent: string | null;
  timeline: string | null;
};

/** Standing do-not-contact list (Sam, Nov 2026). Never message these. */
export const DNC_EMAILS: readonly string[] = [
  'sumerarana683@hotmail.ca',
  'seema7526@yahoo.com',
];

/** Digits only, for phone matching. */
export function phoneDigits(phone: string | null | undefined): string {
  return (phone || '').replace(/\D/g, '');
}

/** Last 10 digits — matches a 10-digit stored phone to an 11-digit wa_id. */
export function last10Digits(phone: string | null | undefined): string {
  return phoneDigits(phone).slice(-10);
}

/** Normalised message body for opt-out matching. */
export function normalizeBody(body: string | null | undefined): string {
  return (body || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * True when an inbound message body is an opt-out. Matches the bodies
 * observed live in public.whatsapp_messages (Nov 25, 2026): "Not now",
 * "Stop", "Not interested" (+ variants), "Unsubscribe", "Remove me",
 * "Opt out", "Do not contact". Kept in sync with the SQL verification in
 * workspace/.jarvis/idea-executions/<activation>/scratch/queue-counts.sql.
 */
export function isOptOutBody(body: string | null | undefined): boolean {
  const n = normalizeBody(body);
  if (!n) return false;
  if (
    n === 'not now' ||
    n === 'stop' ||
    n === 'unsubscribe' ||
    n === 'not interested' ||
    n === 'remove me'
  ) {
    return true;
  }
  return (
    n.startsWith('not interested') ||
    n.includes('not interested') ||
    n.includes('unsubscribe') ||
    n.includes('opt out') ||
    n.includes('opt-out') ||
    n.includes('remove me') ||
    n.includes('do not contact') ||
    n.includes("don't contact") ||
    n.includes('dont contact')
  );
}

export type WaMessageLite = {
  lead_id: string | null;
  wa_id: string;
  direction: string;
  body: string | null;
  created_at: string;
};

export type OptOutSet = {
  /** Lead ids whose own linked messages end in an opt-out. */
  optedOutLeadIds: Set<string>;
  /** Last-10-digits of phones whose latest inbound is an opt-out. */
  optedOutPhone10: Set<string>;
};

/**
 * Build the opt-out set from WhatsApp messages: per wa_id, only the
 * LATEST inbound message counts (a later reply re-includes the contact).
 * Outbound messages never change opt-out state.
 */
export function buildOptOutSet(messages: WaMessageLite[]): OptOutSet {
  const latestByWa = new Map<string, WaMessageLite>();
  for (const m of messages) {
    if (m.direction !== 'in') continue;
    const prev = latestByWa.get(m.wa_id);
    // Strictly later wins; on an exact timestamp tie the first row seen
    // wins, so the result is deterministic for a given fetch order.
    if (!prev || m.created_at > prev.created_at) {
      latestByWa.set(m.wa_id, m);
    }
  }
  const optedOutLeadIds = new Set<string>();
  const optedOutPhone10 = new Set<string>();
  for (const [waId, m] of latestByWa) {
    if (!isOptOutBody(m.body)) continue;
    optedOutPhone10.add(waId.slice(-10));
    if (m.lead_id) optedOutLeadIds.add(m.lead_id);
  }
  return { optedOutLeadIds, optedOutPhone10 };
}

export function isDnc(lead: { email: string | null | undefined }): boolean {
  const e = (lead.email || '').trim().toLowerCase();
  return e !== '' && (DNC_EMAILS as readonly string[]).includes(e);
}

export function isOptedOut(lead: QueueLead, optOut: OptOutSet): boolean {
  if (optOut.optedOutLeadIds.has(lead.id)) return true;
  const d10 = last10Digits(lead.phone);
  return d10.length >= 10 && optOut.optedOutPhone10.has(d10);
}

/** What the lead is looking for, in one line, from the record only. */
export function lookingFor(lead: QueueLead): string {
  const parts = [
    lead.target_property,
    lead.intent,
    fieldValue(lead, 'areas', 'Areas'),
    fieldValue(lead, 'budget', 'Budget')
      ? `Budget ${fieldValue(lead, 'budget', 'Budget')}`
      : '',
    lead.timeline,
  ].filter(Boolean);
  return parts.join(' · ') || 'General enquiry';
}

/**
 * One concrete next action, derived ONLY from the lead's own record
 * (stage, what they're looking for, whether anything is on file).
 * Never invented contact, never a send — the action is guidance text.
 */
export function suggestNextAction(
  lead: QueueLead,
  touched: boolean,
  lastTouchIso: string | null,
): string {
  const stage = stageOf(lead.stage);
  const target = (lead.target_property || '').trim();
  const hasBudget = fieldValue(lead, 'budget', 'Budget') !== '';
  const hasAreas = fieldValue(lead, 'areas', 'Areas') !== '';
  const daysSince =
    lastTouchIso != null
      ? Math.max(0, daysBetween(torontoDateOf(lastTouchIso), torontoDateOf(new Date().toISOString())))
      : null;

  if (!touched) {
    if (stage === 'Contact requested') {
      return target
        ? `First call — they asked to be contacted about ${target}; confirm city + budget`
        : 'First call — they asked to be contacted; confirm city + budget';
    }
    return target
      ? `First touch — send verified picks for ${target}; ask budget + timeline`
      : 'First touch — introduce Sam; ask city + budget';
  }

  switch (stage) {
    case 'Offer preparation':
    case 'Under contract':
      return 'Open the deal file and confirm the next step with the client';
    case 'Consultation scheduled':
      return 'Confirm the consultation — call or message ahead of the meeting';
    case 'Qualified':
    case 'Actively searching':
      return target
        ? `Check in — share the newest update on ${target} and ask to book a call`
        : 'Check in — share a newest matching launch and ask to book a call';
    case 'Contact requested':
      return target
        ? `Follow up on their contact request about ${target} — call to confirm the next step`
        : 'Follow up on their contact request — call to confirm the next step';
    case 'Contacted':
      if (!hasBudget || !hasAreas) {
        return 'Follow up — ask city + budget, then send picks';
      }
      return target
        ? `Follow up — send picks for ${target}`
        : 'Follow up — send picks for what they asked about';
    default: {
      // Still New, but they replied at least once.
      const when = daysSince !== null && daysSince > 0 ? ` (${daysSince}d since last contact)` : '';
      return target
        ? `Follow up — they replied once${when}; ask city + budget and send picks for ${target}`
        : `Follow up — they replied once${when}; ask city + budget and send picks`;
    }
  }
}

export type QueueEntry = {
  lead: QueueLead;
  /** True when the lead was never contacted (dashboard isUntouched). */
  neverTouched: boolean;
  touched: boolean;
  lastTouchIso: string | null;
  /** Days since last touch, or since arrival when never touched. */
  daysWaiting: number;
  nextAction: string;
};

export type QueueCounts = {
  totalLeads: number;
  candidates: number;
  excludedDnc: number;
  excludedOptOut: number;
  queueTotal: number;
  neverTouched: number;
  touchedNoNext: number;
};

export type QueueResult = {
  entries: QueueEntry[];
  counts: QueueCounts;
};

/**
 * Build the ordered queue. Additive filter only — callers pass the same
 * leads array the CRM renders, so the queue can never disagree with the
 * dashboard about what "no next action" means.
 */
export function buildQueue(
  leads: QueueLead[],
  touch: TouchIndex,
  optOut: OptOutSet,
  ctx: DashContext,
): QueueResult {
  let excludedDnc = 0;
  let excludedOptOut = 0;
  let candidates = 0;
  const entries: QueueEntry[] = [];

  for (const lead of leads) {
    if (!hasNoNextAction(lead)) continue;
    candidates += 1;
    if (isDnc(lead)) {
      excludedDnc += 1;
      continue;
    }
    if (isOptedOut(lead, optOut)) {
      excludedOptOut += 1;
      continue;
    }
    const touched = touch.touchedIds.has(lead.id);
    const lastTouchIso = touch.lastTouchByLead.get(lead.id) ?? null;
    const neverTouched = isUntouched(lead, ctx);
    const waitingFrom = lastTouchIso
      ? torontoDateOf(lastTouchIso)
      : torontoDateOf(lead.created_at);
    const daysWaiting = Math.max(0, daysBetween(waitingFrom, ctx.today));
    entries.push({
      lead,
      neverTouched,
      touched,
      lastTouchIso,
      daysWaiting,
      nextAction: suggestNextAction(lead, touched, lastTouchIso),
    });
  }

  // Never-touched oldest first, then the rest oldest first. created_at
  // ties break by id so the order is stable across renders.
  const byArrival = (a: QueueEntry, b: QueueEntry) =>
    a.lead.created_at.localeCompare(b.lead.created_at) ||
    a.lead.id.localeCompare(b.lead.id);
  const neverTouchedEntries = entries.filter((e) => e.neverTouched).sort(byArrival);
  const rest = entries.filter((e) => !e.neverTouched).sort(byArrival);

  return {
    entries: [...neverTouchedEntries, ...rest],
    counts: {
      totalLeads: leads.length,
      candidates,
      excludedDnc,
      excludedOptOut,
      queueTotal: entries.length,
      neverTouched: neverTouchedEntries.length,
      touchedNoNext: rest.length,
    },
  };
}

/** Re-export the shared touch builder for queue callers. */
export { buildTouchIndex, ACTIVE_STAGES, UNTOUCHED_STAGES };
