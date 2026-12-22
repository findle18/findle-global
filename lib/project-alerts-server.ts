// lib/project-alerts-server.ts — gated Resend sender (server only).
// Refuses to send unless every gate is on; test sends go ONLY to the
// hardcoded Sam address and are labelled TEST.
import { projectAlertGateStatus, type ComposedEmail } from './project-alerts';

export const TEST_RECIPIENT = 'realty@samsharma.homes';

export async function sendAlertEmail(opts: {
  to: string; mail: ComposedEmail; idempotencyKey: string;
  env?: Record<string, string | undefined>; fetchImpl?: typeof fetch; testOnly?: boolean;
}): Promise<{ sent: boolean; reason?: string }> {
  const env = opts.env ?? process.env;
  if (opts.testOnly && opts.to !== TEST_RECIPIENT)
    return { sent: false, reason: 'test sends only go to Sam' };
  const gates = projectAlertGateStatus(env);
  if (!gates.sendingEnabled && !opts.testOnly)
    return { sent: false, reason: gates.blockers.join('; ') };
  if (!env.RESEND_API_KEY) return { sent: false, reason: 'RESEND_API_KEY not configured' };
  const fetchImpl = opts.fetchImpl ?? fetch;
  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': opts.idempotencyKey.slice(0, 256),
    },
    body: JSON.stringify({
      from: 'Findle <connect@findle.global>', reply_to: 'connect@findle.global',
      to: [opts.to], subject: opts.mail.subject, text: opts.mail.text, headers: opts.mail.headers,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) return { sent: false, reason: `Resend responded ${res.status}` };
  return { sent: true };
}
