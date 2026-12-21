// lib/mortgage-sms.ts — Twilio SMS helpers for Nidhi's mortgage CRM
// (follow-up + renewal engine, Phase 2, preview only; spec §3 Option B).
//
// PURE functions: no database, no network. The delivery script
// (mortgage_message_delivery.py) does the actual Twilio POST; the
// inbound webhook (app/api/sms/inbound/route.ts) does the storing.
// Nothing here sends anything.
//
// Configuration: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and
// TWILIO_FROM_NUMBER. The OTP route (app/api/otp/send/route.ts) reads
// the sender number as TWILIO_PHONE_NUMBER instead — this lib accepts
// either name so the two paths agree, preferring TWILIO_FROM_NUMBER.
// All three values are missing today (verified 2026-12-01: no
// TWILIO_* vars in env) — twilioConfigFromEnv() returns null and
// every SMS path fails honestly (503 / SMS-BLOCKED) until Sam
// supplies the Auth Token via the secure flow. NEVER invent values.

import { createHmac, timingSafeEqual } from 'node:crypto';

export interface TwilioConfig {
  accountSid: string;
  authToken: string;
  fromNumber: string;
}

/** Read the Twilio config from env. Null when anything is missing. */
export function twilioConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): TwilioConfig | null {
  const accountSid = (env.TWILIO_ACCOUNT_SID ?? '').trim();
  const authToken = (env.TWILIO_AUTH_TOKEN ?? '').trim();
  // TWILIO_FROM_NUMBER is the name this engine uses; TWILIO_PHONE_NUMBER
  // is what the OTP route already reads — accept either, prefer the new one.
  const fromNumber = (env.TWILIO_FROM_NUMBER ?? env.TWILIO_PHONE_NUMBER ?? '').trim();
  if (!accountSid || !authToken || !fromNumber) return null;
  return { accountSid, authToken, fromNumber };
}

/** The Twilio Messages endpoint for one account. */
export function twilioMessagesUrl(accountSid: string): string {
  return `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
}

export interface TwilioSendPayload {
  /** Form fields for the Twilio Messages POST (To / From / Body). */
  form: { To: string; From: string; Body: string };
  /** URL-encoded body, ready to POST as application/x-www-form-urlencoded. */
  formBody: string;
}

/**
 * Build the POST payload for one outbound SMS. Pure — no SID is
 * needed here; the caller composes the URL from twilioMessagesUrl()
 * and the Basic-auth header from the config. The `to` number is
 * passed through as given (the delivery script normalises to digits
 * with a leading + first).
 */
export function buildTwilioSendPayload(
  from: string,
  to: string,
  body: string,
): TwilioSendPayload {
  const form = { To: to, From: from, Body: body };
  const formBody = new URLSearchParams(form).toString();
  return { form, formBody };
}

/**
 * Verify Twilio's X-Twilio-Signature (Twilio's scheme: HMAC-SHA1,
 * base64, over the full request URL with the POST parameters sorted
 * by key and appended as key+value, in order). Returns false on any
 * malformed input — never throws.
 */
export function verifyTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
  signature: string,
): boolean {
  try {
    if (!authToken || !url || !signature) return false;
    const data = Object.keys(params)
      .sort()
      .reduce((acc, k) => acc + k + params[k], url);
    const expected = createHmac('sha1', authToken).update(data, 'utf8').digest('base64');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export interface InboundSms {
  from: string;
  body: string;
  sid: string | null;
}

/**
 * Parse a Twilio inbound webhook body (form-encoded From / Body /
 * MessageSid). Accepts a URLSearchParams or a plain record. Returns
 * null when there is no usable From number — a webhook with no
 * sender cannot be matched to a client file or stored meaningfully.
 * An empty Body is a real (empty) reply, not a missing one.
 */
export function parseInboundSms(
  form: URLSearchParams | Record<string, string | null | undefined>,
): InboundSms | null {
  const get = (key: string): string | null => {
    if (form instanceof URLSearchParams) return form.get(key);
    const v = form[key];
    return typeof v === 'string' ? v : null;
  };
  const from = (get('From') ?? '').trim();
  if (!from) return null;
  const body = get('Body') ?? '';
  const sid = (get('MessageSid') ?? '').trim() || null;
  return { from, body, sid };
}
