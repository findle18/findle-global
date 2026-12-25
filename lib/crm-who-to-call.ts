// Who to call today (Sam Dec 22, 2026, approved for production):
// deterministic daily call ranking over rows already loaded in the CRM
// (RLS in useCrmData scopes who sees what — Sam/owner all,
// Nidhi/broker finance only, agents own/unassigned realty). Recomputed
// on open, so it is ready each morning with no cron. No I/O, no sends:
// Call / WhatsApp / Email are links Sam taps himself, and leads with
// no consent on file are phone-only (Call only, no WhatsApp/Email).
import { consentState, hiddenReason } from './crm-command';
import { crmStageOf, phoneDigits, type CrmConsent, type CrmContact } from './crm-phase2';

export type WhoToCallInput = {
  contact: CrmContact;
  consents?: CrmConsent[];
  /** Pursuit score 0-100 from lib/crm-phase1-ai pursuitScore. */
  pursuit: number;
  replyWaiting?: boolean;
  /** Earliest open-task due date (YYYY-MM-DD, Toronto), or null. */
  earliestDueDate?: string | null;
  liveNow?: boolean;
  /** Past stage SLA (staleInfo non-null). */
  stale?: boolean;
  lastTouchIso?: string | null;
};

export type WhoToCallRow = {
  contact: CrmContact;
  rank: number;
  callScore: number;
  pursuit: number;
  window: 'Now — reply waiting' | 'Today' | 'This week';
  reasons: string[];
  nextAction: string;
  consentGranted: boolean;
  phoneOnly: boolean;
  earliestDueDate: string | null;
};

const DAY = 86_400_000;
const torontoDay = (v: string | number) =>
  new Date(v).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });

/** Hard-excluded, never ranked. */
export function whoToCallExcluded(input: WhoToCallInput): boolean {
  const c = input.contact;
  // test / do-not-contact (incl. standing DNC emails) / consent
  // withdrawn or opted out / internal / spam-like.
  if (hiddenReason(c, input.consents || [])) return true;
  const stage = crmStageOf(c.stage);
  if (stage === 'Closed' || stage === 'Lost') return true;
  // No callable phone.
  if (phoneDigits((c.phones || [])[0]).length < 10) return true;
  return false;
}

/**
 * Score = 60% pursuit + reply waiting 15 + overdue follow-up 15
 * (due today 12) + fresh inquiry <=2d 12 (<=7d 6) + on site now 8
 * + stale past SLA 6 + consent on file 5 / no consent -5 (phone-only)
 * - Nurture 10 - touched today 20.
 * Tie-break: pursuit, earliest due date, newest inquiry, name.
 * No lead-stated best-time field exists in CRM, so the window is
 * derived (reply / due / fresh), never invented.
 */
export function rankWhoToCall(
  inputs: WhoToCallInput[],
  now: number,
  limit = 25,
): WhoToCallRow[] {
  const todayStr = torontoDay(now);
  const scored = inputs
    .filter((input) => !whoToCallExcluded(input))
    .map((input) => {
      const c = input.contact;
      const consent = consentState(input.consents || []);
      const due = input.earliestDueDate || null;
      const overdue = !!due && due < todayStr;
      const dueToday = due === todayStr;
      const createdMs = Date.parse(c.created_at);
      const ageDays = Number.isFinite(createdMs)
        ? Math.max(0, Math.floor((now - createdMs) / DAY)) : null;
      const fresh2 = ageDays !== null && ageDays <= 2;
      const fresh7 = ageDays !== null && ageDays <= 7;
      const touchedToday = !!input.lastTouchIso &&
        torontoDay(input.lastTouchIso) === todayStr;
      const nurture = crmStageOf(c.stage) === 'Nurture';

      const parts: { points: number; reason: string }[] = [
        { points: Math.round(input.pursuit * 0.6), reason: `Pursuit ${input.pursuit}` },
      ];
      if (input.replyWaiting) parts.push({ points: 15, reason: 'Replied — waiting on Findle' });
      // Owner Console seller intent (Dec 25): tags set only from real
      // signals (timeline/opt-in). Hot sellers surface first.
      const tags = c.tags || [];
      if (tags.includes('seller:hot')) parts.push({ points: 25, reason: 'Hot seller — Owner Console intent' });
      else if (tags.includes('seller:0-3mo')) parts.push({ points: 18, reason: 'Selling in 0-3 months (Owner Console)' });
      else if (tags.includes('seller:3-6mo')) parts.push({ points: 10, reason: 'Selling in 3-6 months (Owner Console)' });
      else if (tags.includes('owner:monthly-report')) parts.push({ points: 5, reason: 'Monthly home report owner' });
      if (overdue) parts.push({ points: 15, reason: `Follow-up overdue (due ${due})` });
      else if (dueToday) parts.push({ points: 12, reason: 'Follow-up due today' });
      if (fresh2) parts.push({ points: 12, reason: 'Fresh inquiry (last 2 days)' });
      else if (fresh7) parts.push({ points: 6, reason: 'New inquiry this week' });
      if (input.liveNow) parts.push({ points: 8, reason: 'On the site now' });
      if (input.stale) parts.push({ points: 6, reason: 'Stale past SLA' });
      if (consent.granted) parts.push({ points: 5, reason: 'Consent on file' });
      else parts.push({ points: -5, reason: 'No consent on file — phone only' });
      if (nurture) parts.push({ points: -10, reason: 'Nurture stage' });
      if (touchedToday) parts.push({ points: -20, reason: 'Already touched today' });

      const callScore = parts.reduce((s, p) => s + p.points, 0);
      const reasons = [...parts]
        .sort((a, b) => b.points - a.points)
        .slice(0, 3)
        .map((p) => p.reason);
      const window: WhoToCallRow['window'] = input.replyWaiting
        ? 'Now — reply waiting'
        : (overdue || dueToday || fresh2 || input.liveNow) ? 'Today' : 'This week';
      const nextAction = input.replyWaiting
        ? 'Reply first, then call — this lead is waiting.'
        : input.liveNow
          ? 'Call while they are browsing.'
          : overdue || dueToday
            ? 'Call today — follow-up is due.'
            : fresh2
              ? 'First contact — confirm budget, area, timeframe.'
              : 'Call and log the outcome.';
      return {
        contact: c, callScore, pursuit: input.pursuit, window, reasons,
        nextAction, consentGranted: consent.granted,
        phoneOnly: !consent.granted, earliestDueDate: due,
        createdMs: Number.isFinite(createdMs) ? createdMs : 0,
      };
    })
    .sort((a, b) =>
      b.callScore - a.callScore ||
      b.pursuit - a.pursuit ||
      (a.earliestDueDate || '9999-12-31').localeCompare(b.earliestDueDate || '9999-12-31') ||
      b.createdMs - a.createdMs ||
      (a.contact.name || '').localeCompare(b.contact.name || ''),
    )
    .slice(0, Math.max(0, limit));

  return scored.map(({ createdMs: _createdMs, ...row }, i) => ({ ...row, rank: i + 1 }));
}
