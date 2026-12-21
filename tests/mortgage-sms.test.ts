// tests/mortgage-sms.test.ts — Twilio SMS helpers (Phase 2):
// config, send payload, signature verification, inbound parsing,
// and the inbound webhook's 503 when Twilio is not configured.
// Pure functions — no network, no database. The route test calls
// the real POST handler with Twilio env unset, which is the state
// until Sam supplies the Auth Token.
import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  buildTwilioSendPayload,
  parseInboundSms,
  twilioConfigFromEnv,
  twilioMessagesUrl,
  verifyTwilioSignature,
} from '../lib/mortgage-sms';
import { POST as smsInboundPost } from '../app/api/sms/inbound/route';

describe('twilioConfigFromEnv', () => {
  it('returns the config when all three vars are set', () => {
    const cfg = twilioConfigFromEnv({
      TWILIO_ACCOUNT_SID: 'AC123',
      TWILIO_AUTH_TOKEN: 'tok',
      TWILIO_FROM_NUMBER: '+17372508034',
    });
    expect(cfg).toEqual({ accountSid: 'AC123', authToken: 'tok', fromNumber: '+17372508034' });
  });
  it('returns null when anything is missing', () => {
    expect(twilioConfigFromEnv({})).toBeNull();
    expect(
      twilioConfigFromEnv({ TWILIO_ACCOUNT_SID: 'AC123', TWILIO_AUTH_TOKEN: 'tok' }),
    ).toBeNull();
    expect(
      twilioConfigFromEnv({ TWILIO_ACCOUNT_SID: 'AC123', TWILIO_FROM_NUMBER: '+17372508034' }),
    ).toBeNull();
    expect(
      twilioConfigFromEnv({ TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM_NUMBER: '+17372508034' }),
    ).toBeNull();
  });
  it('accepts TWILIO_PHONE_NUMBER as the from-number fallback (OTP route name)', () => {
    const cfg = twilioConfigFromEnv({
      TWILIO_ACCOUNT_SID: 'AC123',
      TWILIO_AUTH_TOKEN: 'tok',
      TWILIO_PHONE_NUMBER: '+17372508034',
    });
    expect(cfg?.fromNumber).toBe('+17372508034');
  });
  it('prefers TWILIO_FROM_NUMBER over TWILIO_PHONE_NUMBER', () => {
    const cfg = twilioConfigFromEnv({
      TWILIO_ACCOUNT_SID: 'AC123',
      TWILIO_AUTH_TOKEN: 'tok',
      TWILIO_FROM_NUMBER: '+11111111111',
      TWILIO_PHONE_NUMBER: '+12222222222',
    });
    expect(cfg?.fromNumber).toBe('+11111111111');
  });
});

describe('buildTwilioSendPayload', () => {
  it('builds To/From/Body form fields', () => {
    const payload = buildTwilioSendPayload('+17372508034', '+16475550100', 'Hi Test');
    expect(payload.form).toEqual({ To: '+16475550100', From: '+17372508034', Body: 'Hi Test' });
    const params = new URLSearchParams(payload.formBody);
    expect(params.get('To')).toBe('+16475550100');
    expect(params.get('From')).toBe('+17372508034');
    expect(params.get('Body')).toBe('Hi Test');
  });
  it('URL-encodes the body', () => {
    const payload = buildTwilioSendPayload('+17372508034', '+16475550100', 'Hi & bye? 100%');
    expect(new URLSearchParams(payload.formBody).get('Body')).toBe('Hi & bye? 100%');
  });
});

describe('twilioMessagesUrl', () => {
  it('points at the Twilio Messages endpoint for the account', () => {
    expect(twilioMessagesUrl('AC123')).toBe(
      'https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json',
    );
  });
});

describe('verifyTwilioSignature', () => {
  const TOKEN = 'test-auth-token';
  const URL = 'https://www.findle.global/api/sms/inbound';
  const PARAMS = { Body: 'Hello', From: '+16475550100', MessageSid: 'SM123' };
  function sign(token: string, url: string, params: Record<string, string>): string {
    const data = Object.keys(params)
      .sort()
      .reduce((acc, k) => acc + k + params[k], url);
    return createHmac('sha1', token).update(data, 'utf8').digest('base64');
  }
  it('accepts a correct signature', () => {
    expect(verifyTwilioSignature(TOKEN, URL, PARAMS, sign(TOKEN, URL, PARAMS))).toBe(true);
  });
  it('rejects a wrong token, a tampered param, and a garbage signature', () => {
    const good = sign(TOKEN, URL, PARAMS);
    expect(verifyTwilioSignature('other-token', URL, PARAMS, good)).toBe(false);
    expect(
      verifyTwilioSignature(TOKEN, URL, { ...PARAMS, Body: 'Goodbye' }, good),
    ).toBe(false);
    expect(verifyTwilioSignature(TOKEN, URL, PARAMS, 'garbage')).toBe(false);
    expect(verifyTwilioSignature(TOKEN, URL, PARAMS, '')).toBe(false);
    expect(verifyTwilioSignature('', URL, PARAMS, good)).toBe(false);
  });
});

describe('parseInboundSms', () => {
  it('parses From/Body/MessageSid from a URLSearchParams', () => {
    const form = new URLSearchParams({
      From: '+16475550100',
      Body: 'Yes please',
      MessageSid: 'SM123',
    });
    expect(parseInboundSms(form)).toEqual({
      from: '+16475550100',
      body: 'Yes please',
      sid: 'SM123',
    });
  });
  it('parses a plain record and tolerates a missing sid', () => {
    expect(parseInboundSms({ From: '+16475550100', Body: 'Hi' })).toEqual({
      from: '+16475550100',
      body: 'Hi',
      sid: null,
    });
  });
  it('keeps an empty body (a real empty reply, not a missing one)', () => {
    expect(parseInboundSms({ From: '+16475550100', Body: '' })).toEqual({
      from: '+16475550100',
      body: '',
      sid: null,
    });
  });
  it('returns null with no usable From number', () => {
    expect(parseInboundSms({ Body: 'Hi', MessageSid: 'SM123' })).toBeNull();
    expect(parseInboundSms({ From: '   ', Body: 'Hi' })).toBeNull();
    expect(parseInboundSms({})).toBeNull();
  });
});

describe('POST /api/sms/inbound (not configured)', () => {
  it('answers 503 "SMS inbound not configured" when TWILIO_AUTH_TOKEN is unset', async () => {
    const prev = process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_AUTH_TOKEN;
    try {
      const form = new URLSearchParams({
        From: '+16475550100',
        Body: 'Hello',
        MessageSid: 'SM123',
      });
      const req = new Request('https://www.findle.global/api/sms/inbound', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      const res = await smsInboundPost(req);
      expect(res.status).toBe(503);
      const json = (await res.json()) as { error?: string };
      expect(json.error).toBe('SMS inbound not configured');
    } finally {
      if (prev !== undefined) process.env.TWILIO_AUTH_TOKEN = prev;
    }
  });
});
