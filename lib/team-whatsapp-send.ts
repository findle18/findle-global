/**
 * Supervised real-send validation (Sam's go Dec 15, 2026: "Enable real
 * sends — supervised, I approve each message"). Pure gate checks run
 * server-side before any Graph API call. No auto-send, no broadcast:
 * one human-approved message to one conversation per request.
 */
import { composeGate, type WaActor, type WaConversation } from './team-whatsapp';
import { WA_TEMPLATES, fillTemplate } from './team-whatsapp-templates';

export type SendPayload =
  | { kind: 'text'; body: string }
  | { kind: 'template'; template: string; variables: string[] };

export type SendDecision =
  | { ok: true; kind: 'text'; body: string }
  | { ok: true; kind: 'template'; template: string; variables: string[]; body: string }
  | { ok: false; status: number; error: string };

export function validateSend(
  actor: WaActor, c: WaConversation, p: SendPayload, now = new Date(),
): SendDecision {
  const gate = composeGate(actor, c, now);
  if (!gate.allowed) {
    return {
      ok: false, status: 403,
      error: gate.reason === 'opted_out' ? 'Contact opted out (STOP). Sending is blocked.'
        : gate.reason === 'spam' ? 'Spam conversation. No reply is sent.'
        : 'No access to this conversation.',
    };
  }
  if (gate.mode === 'free_text') {
    if (p.kind !== 'text') return { ok: false, status: 400, error: 'Window is open — send free text, not a template.' };
    const body = (p.body || '').trim();
    if (!body) return { ok: false, status: 400, error: 'Message is empty.' };
    if (body.length > 4096) return { ok: false, status: 400, error: 'Message too long (4096 max).' };
    return { ok: true, kind: 'text', body };
  }
  // Closed 24h window: Meta-approved template only.
  if (p.kind !== 'template') {
    return { ok: false, status: 400, error: '24-hour window closed — approved template only.' };
  }
  const t = WA_TEMPLATES.find((x) => x.name === p.template);
  if (!t) return { ok: false, status: 400, error: 'Unknown template.' };
  if (t.consentRequired && !c.consent) {
    return { ok: false, status: 403, error: 'Marketing template requires recorded consent.' };
  }
  const vars = (p.variables || []).map((v) => String(v ?? '').trim());
  const filled = fillTemplate(t, vars);
  if (filled.missing.length) {
    return { ok: false, status: 400, error: `Fill template variables: ${filled.missing.join(', ')}.` };
  }
  return { ok: true, kind: 'template', template: t.name, variables: vars, body: filled.text };
}

/** Env names the send route needs (values never logged or returned). */
export const WA_SEND_ENV = ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'] as const;
export function sendConfigured(env: Record<string, string | undefined>): boolean {
  return WA_SEND_ENV.every((k) => !!env[k]);
}
