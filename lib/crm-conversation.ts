// CRM Phase 2 conversation-first (Sam Dec 17, 2026 preview): pure logic
// merging WhatsApp messages + email/call/note activities into ONE thread
// per lead inside Lead 360. No I/O, no sends — suggested drafts are
// copy-only and Sam approves each message; Send stays Off honestly.
// Every lead is important: complaint / unsure / has-agent / STOP signals
// flag a warm handoff alert instead of an auto-reply.
import { isDoNotContact, type CrmActivity, type CrmConsent, type CrmContact } from './crm-phase2';
import type { WaMessage } from './crm-phase4';
import { consentState } from './crm-command';

export type ThreadChannel = 'whatsapp' | 'email' | 'call' | 'sms' | 'note';
export type ThreadItem = {
  id: string;
  channel: ThreadChannel;
  direction: 'in' | 'out' | 'system';
  body: string;
  at: string;
};

const channelOf = (kind: string | null): ThreadChannel => {
  const k = (kind || '').toLowerCase();
  if (/whatsapp/.test(k)) return 'whatsapp';
  if (/email|mail/.test(k)) return 'email';
  if (/call|phone|dial/.test(k)) return 'call';
  if (/sms|text/.test(k)) return 'sms';
  return 'note';
};
const directionOf = (d: string | null): ThreadItem['direction'] =>
  /^(in|inbound|received)$/i.test(d || '') ? 'in'
  : /^(out|outbound|sent)$/i.test(d || '') ? 'out' : 'system';

/** One chronological thread: WhatsApp + email/call/sms/note activities. */
export function unifiedThread(wa: WaMessage[], activities: CrmActivity[]): ThreadItem[] {
  const items: ThreadItem[] = [
    ...wa.map((m) => ({
      id: `wa-${m.id}`, channel: 'whatsapp' as const,
      direction: directionOf(m.direction),
      body: m.body || m.message_type || 'WhatsApp message',
      at: m.wa_timestamp || m.created_at,
    })),
    ...activities.map((a) => ({
      id: `ac-${a.id}`, channel: channelOf(a.kind),
      direction: directionOf(a.direction),
      body: a.body || a.outcome || a.kind || 'Activity',
      at: a.occurred_at,
    })),
  ];
  return items.sort((x, y) => String(x.at).localeCompare(String(y.at)));
}

/** Lead wrote last and nobody answered yet — answer this lead first. */
export function needsReply(thread: ThreadItem[]): boolean {
  const msgs = thread.filter((t) => t.direction !== 'system' && t.channel !== 'note');
  return msgs.length > 0 && msgs[msgs.length - 1].direction === 'in';
}

const HANDOFF = /\b(stop|unsubscribe|complaint|complain|angry|upset|frustrat\w*|scam|spam|already (have|working with) (an? )?agent|my agent|not interested|leave me alone|wrong number|who is this|how did you get)\b/i;

/** Warm handoff: unsure/complaint/has-agent/STOP — alert Sam, never auto-reply. */
export function handoffAlert(thread: ThreadItem[]): string | null {
  const lastIn = [...thread].reverse().find((t) => t.direction === 'in');
  if (!lastIn || !HANDOFF.test(lastIn.body)) return null;
  return 'Warm handoff — this lead needs a human reply from Sales. Do not auto-reply; read the thread first.';
}

export type DraftGuard = { blocked: boolean; note: string };

/** Consent / DNC guard for drafting: blocked = no draft, no copy. */
export function draftGuard(c: CrmContact, consents: CrmConsent[] = []): DraftGuard {
  if (isDoNotContact(c)) return { blocked: true, note: 'Do not contact — drafting blocked for this lead.' };
  const consent = consentState(consents);
  if (consent.withdrawn) return { blocked: true, note: 'Consent withdrawn — drafting blocked for this lead.' };
  if (!consent.granted) return { blocked: false, note: 'No consent on file — service reply only, ask permission before any marketing.' };
  return { blocked: false, note: `${consent.label} — draft is copy-only, Sam approves before anything sends.` };
}

/** Suggested drafts (template-based, honest label): warm, natural, one question. */
export function suggestedDrafts(c: CrmContact, thread: ThreadItem[]): { label: string; text: string }[] {
  const first = (c.name || '').trim().split(/\s+/)[0] || 'there';
  const area = (c.areas || [])[0];
  const replying = needsReply(thread);
  return [
    {
      label: replying ? 'Warm reply' : 'Warm check-in',
      text: replying
        ? `Hi ${first}, thanks for getting back to me — appreciate it. ${area ? `Are you still looking around ${area}, ` : 'Are you still looking, '}or has your plan changed a bit?`
        : `Hi ${first}, just checking in${area ? ` on ${area}` : ''} — are you still looking, or is now not the right time? Either way is fine, just let me know.`,
    },
    {
      label: 'Send top picks',
      text: `Hi ${first}, I can send you a few options that fit${area ? ` in ${area}` : ''} with prices and deposit details, so you can compare calmly. Want me to send the top picks here?`,
    },
    {
      label: 'Book a call',
      text: `Hi ${first}, easier to talk it through for 10 minutes? I can walk you through the best options and next steps. What time works for you today or tomorrow?`,
    },
  ];
}
