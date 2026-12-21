// lib/auto-ack.ts — supervised-safe auto-reply acknowledgement (Stream C,
// Dec 3, 2026). PREVIEW / DRAFT: default OFF, zero live behaviour change.
//
// Why this shape:
//   * The existing VIP confirmation does NOT send from the Next.js API.
//     lead-notify.py (VM cron, every 15 min) emails each new lead via the
//     Gmail CLI (`hatch_gws_cli gmail +send`); the finance/digest/alert
//     scripts pin that send to the connect@findle.global mailbox account.
//     That CLI exists only on Sam's VM — a Vercel route cannot call it,
//     and production holds no email-provider key (see the env note in
//     app/api/service-request/route.ts). Inventing a new vendor/key here
//     would be an unapproved send path, so this module does not.
//   * Instead: acknowledgement ONLY (no marketing, no prices, no floor
//     plans, no promises), plain text, from/reply-to pinned to
//     connect@findle.global, sent only when BOTH are true:
//       1. FINDLE_AUTO_ACK=1            (exact value; anything else = off)
//       2. FINDLE_AUTO_ACK_ENDPOINT set (Sam-controlled relay URL that
//          performs the actual send, e.g. a VM endpoint invoking the
//          same Gmail CLI as lead-notify.py)
//     Flag on but no endpoint = no send, reason 'no_transport' — never a
//     silent pretend-send. Optional FINDLE_AUTO_ACK_SECRET is sent as a
//     Bearer header to the relay when set.
//   * Duplicate-send warning: lead-notify.py already confirms every new
//     lead by email. Enabling this without retiring/adjusting that
//     confirmation would double-email leads. Sam decides; default off
//     keeps today's behaviour byte-identical.
//   * Never throws and never changes the lead API response: a failed ack
//     must not fail a saved lead. Callers await it after the insert.

import { validateEmail } from './email-validation';

export const AUTO_ACK_FROM = 'connect@findle.global';

export interface AutoAckMessage {
  from: string;
  replyTo: string;
  to: string;
  subject: string;
  text: string;
}

export type AutoAckSender = (message: AutoAckMessage) => Promise<void>;

export type AutoAckResult =
  | { sent: true }
  | { sent: false; reason: 'disabled' | 'invalid_email' | 'no_transport' | 'send_failed' };

type EnvLike = Record<string, string | undefined>;

export function isAutoAckEnabled(env: EnvLike = process.env): boolean {
  return env.FINDLE_AUTO_ACK === '1';
}

function firstName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? '';
  // Keep the greeting plain: letters/hyphens/apostrophes only, capped.
  const clean = first.replace(/[^\p{L}'-]/gu, '').slice(0, 40);
  return clean || 'there';
}

function cleanContext(context: string): string {
  // One line, capped — context is a project/request label, never free
  // marketing copy and never a price.
  return context.replace(/\s+/g, ' ').trim().slice(0, 120);
}

export function buildAutoAck(opts: {
  name: string;
  email: string;
  context: string;
}): AutoAckMessage {
  const context = cleanContext(opts.context);
  const subject = context
    ? `We received your Findle request — ${context}`
    : 'We received your Findle request';
  const text = [
    `Hi ${firstName(opts.name)},`,
    '',
    context
      ? `Thanks — we received your request about ${context} on findle.global.`
      : 'Thanks — we received your request on findle.global.',
    'A member of Sam Sharma Realty will follow up using the contact details you provided.',
    '',
    'This is an acknowledgement only — no action is needed. If you did not make this request, please reply to this email and let us know.',
    '',
    'Findle Global',
    AUTO_ACK_FROM,
    'Sam Sharma Realty · Century 21 Property Zone Realty Inc., Brokerage',
  ].join('\n');
  return {
    from: AUTO_ACK_FROM,
    replyTo: AUTO_ACK_FROM,
    to: opts.email.trim().toLowerCase(),
    subject,
    text,
  };
}

// Default transport: POST the plain-text message as JSON to Sam's relay.
// The relay owns the actual mailbox send (Gmail CLI on the VM, pinned to
// connect@findle.global) — this route never holds mailbox credentials.
function relaySender(env: EnvLike): AutoAckSender | null {
  const endpoint = env.FINDLE_AUTO_ACK_ENDPOINT?.trim();
  if (!endpoint) return null;
  const secret = env.FINDLE_AUTO_ACK_SECRET?.trim();
  return async (message) => {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(secret ? { Authorization: `Bearer ${secret}` } : {}),
      },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`auto-ack relay responded ${res.status}`);
  };
}

export async function maybeSendAutoAck(
  opts: { name: string; email: string; context: string },
  deps: { env?: EnvLike; sender?: AutoAckSender } = {},
): Promise<AutoAckResult> {
  const env = deps.env ?? process.env;
  if (!isAutoAckEnabled(env)) return { sent: false, reason: 'disabled' };
  if (!validateEmail(opts.email).ok) return { sent: false, reason: 'invalid_email' };
  const sender = deps.sender ?? relaySender(env);
  if (!sender) {
    console.warn(
      '[auto-ack] FINDLE_AUTO_ACK=1 but FINDLE_AUTO_ACK_ENDPOINT is not set — acknowledgement NOT sent.',
    );
    return { sent: false, reason: 'no_transport' };
  }
  try {
    await sender(buildAutoAck(opts));
    return { sent: true };
  } catch (e) {
    console.error('[auto-ack] send failed:', e instanceof Error ? e.message : e);
    return { sent: false, reason: 'send_failed' };
  }
}
