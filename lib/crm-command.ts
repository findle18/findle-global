// Style 1 Command Centre (Dec 17, 2026 preview): pure logic for the
// Clean Today queue, smart lists, consent state and report breakdowns.
// No I/O, no sends — one-tap actions are tel:/wa.me/mailto links Sam
// taps himself; Phase 2 conversation-first plugs into the same shapes.
import { crmStageOf, isDoNotContact, type CrmConsent, type CrmContact } from './crm-phase2';
import { spamLike } from './crm-unified';

const INTERNAL_DOMAINS = ['findle.global', 'samsharma.homes'];
const INTERNAL_EMAILS = new Set(['connect@findle.global', 'realty@samsharma.homes']);

export function isInternalContact(c: Pick<CrmContact, 'emails'>): boolean {
  return (c.emails || []).some((e) => {
    const v = e.trim().toLowerCase();
    return INTERNAL_EMAILS.has(v) || INTERNAL_DOMAINS.some((d) => v.endsWith(`@${d}`));
  });
}

/** Why a contact is hidden from Today, or null when workable. */
export function hiddenReason(
  c: CrmContact,
  consents: CrmConsent[] = [],
): 'test' | 'do-not-contact' | 'spam' | 'internal' | 'opted-out' | null {
  if (c.is_test) return 'test';
  if (isDoNotContact(c)) return 'do-not-contact';
  if (consents.some((x) => x.withdrawn_at)) return 'opted-out';
  if (isInternalContact(c)) return 'internal';
  if ((c.emails || []).some((e) => spamLike(c.name, e)) || spamLike(c.name, null)) return 'spam';
  return null;
}

export function isWorkable(c: CrmContact, consents: CrmConsent[] = []): boolean {
  return hiddenReason(c, consents) === null && crmStageOf(c.stage) !== 'Closed' && crmStageOf(c.stage) !== 'Lost';
}

export type ConsentState = { label: string; granted: boolean; withdrawn: boolean; channels: string[] };

export function consentState(consents: CrmConsent[] = []): ConsentState {
  const withdrawn = consents.some((x) => x.withdrawn_at);
  const live = consents.filter((x) => x.granted_at && !x.withdrawn_at);
  const channels = [...new Set(live.map((x) => (x.channel || 'contact').toLowerCase()))];
  if (withdrawn) return { label: 'Consent withdrawn', granted: false, withdrawn: true, channels };
  if (live.length) return { label: `Consent: ${channels.join(', ')}`, granted: true, withdrawn: false, channels };
  return { label: 'No consent on file', granted: false, withdrawn: false, channels };
}

export function breakdown(values: (string | null | undefined)[], top = 6): { label: string; n: number }[] {
  const counts = new Map<string, number>();
  for (const v of values) {
    const label = (v || '').trim() || 'Unknown';
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts.entries()].map(([label, n]) => ({ label, n }))
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).slice(0, top);
}

/** Honest funnel conversion: reached Qualified or beyond / workable. */
export function qualifiedRate(contacts: CrmContact[]): { qualified: number; total: number; pct: number } {
  const beyond = new Set(['Qualified', 'Showing', 'Offer', 'Firm', 'Closed']);
  const qualified = contacts.filter((c) => beyond.has(crmStageOf(c.stage))).length;
  const total = contacts.length;
  return { qualified, total, pct: total ? Math.round((qualified / total) * 100) : 0 };
}

export const GATED_OFF = [
  { label: 'Automation sends', note: 'Off — needs Sam go' },
  { label: 'Dialer / Twilio', note: 'Off — last' },
  { label: 'E-sign', note: 'Off — provider not connected' },
  { label: 'Google / Zoom', note: 'Off — needs app keys' },
  { label: 'Meta sync', note: 'Off — needs access' },
  { label: 'Stripe checkout', note: 'Off — waitlist only' },
] as const;
