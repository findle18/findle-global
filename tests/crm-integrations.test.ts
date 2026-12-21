import { describe, it, expect } from 'vitest';
import {
  INTEGRATION_CARDS, providerGate, googleAuthUrl, zoomAuthUrl, redirectUri,
  matchThreadToContact, threadTimelineEntry, gmailSendPayload, isBusyAt,
  calendarEventPayload, zoomMeetingPayload, zoomWebhookGate,
} from '../lib/crm-integrations';
import { encryptToken, decryptToken, signState, verifyState, exchangeCode, GatedError } from '../lib/crm-integrations-server';

describe('catalog', () => {
  it('maps all 9 NovaCRM integrations + google/zoom', () => {
    const ids = INTEGRATION_CARDS.map((c) => c.id);
    for (const id of ['google','zoom','mailchimp','zapier','manychat','proton','facebook','instagram','voip'])
      expect(ids).toContain(id);
  });
  it('FB/IG gated by Meta stop, VoIP later, natives link inside CRM', () => {
    const by = Object.fromEntries(INTEGRATION_CARDS.map((c) => [c.id, c]));
    expect(by.facebook.status).toBe('gated');
    expect(by.instagram.status).toBe('gated');
    expect(by.voip.status).toBe('later');
    expect(by.mailchimp.href).toBe('/crm/marketing');
  });
});

describe('gates + OAuth URLs', () => {
  it('gated without env, no fake URL', () => {
    expect(providerGate({}, 'google')).toEqual({ configured: false, missing: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'] });
    expect(googleAuthUrl({}, 's')).toBeNull();
    expect(zoomAuthUrl({}, 's')).toBeNull();
    expect(zoomWebhookGate({}).configured).toBe(false);
  });
  it('builds URLs with exact redirect URIs when configured', () => {
    const env = { GOOGLE_CLIENT_ID: 'g', GOOGLE_CLIENT_SECRET: 'x', ZOOM_CLIENT_ID: 'z', ZOOM_CLIENT_SECRET: 'y' };
    expect(googleAuthUrl(env, 'st')).toContain(encodeURIComponent(redirectUri('google')));
    expect(googleAuthUrl(env, 'st')).toContain('access_type=offline');
    expect(zoomAuthUrl(env, 'st')).toContain(encodeURIComponent(redirectUri('zoom')));
    expect(redirectUri('google')).toBe('https://www.findle.global/api/crm/integrations/google/callback');
    expect(redirectUri('zoom')).toBe('https://www.findle.global/api/crm/integrations/zoom/callback');
  });
  it('exchangeCode throws GatedError without env', async () => {
    await expect(exchangeCode({}, 'google', 'code')).rejects.toBeInstanceOf(GatedError);
  });
});

describe('token encryption + state', () => {
  const env = { SUPABASE_SERVICE_ROLE_KEY: 'test-key-material' };
  it('round-trips and ciphertext hides plaintext', () => {
    const enc = encryptToken(env, 'refresh-secret-123');
    expect(enc).not.toContain('refresh-secret');
    expect(decryptToken(env, enc)).toBe('refresh-secret-123');
    const tampered = enc.slice(0, -4) + (enc.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    expect(decryptToken(env, tampered)).toBeNull();
  });
  it('state binds user+provider, tamper rejected', () => {
    const s = signState(env, 'user-1', 'zoom');
    expect(verifyState(env, s)).toEqual({ userId: 'user-1', provider: 'zoom' });
    expect(verifyState(env, s.replace(/.$/, 'x'))).toBeNull();
  });
});

describe('gmail + calendar + zoom payloads', () => {
  it('matches thread to contact, ignores self', () => {
    const contacts = [{ id: 'c1', email: 'lead@example.com' }];
    const thread = { id: 't1', subject: 'Hi', snippet: 'hello', from: 'Lead <lead@example.com>', to: ['me@findle.global'], date: '2026-12-13T00:00:00Z' };
    expect(matchThreadToContact(thread, contacts, 'me@findle.global')?.id).toBe('c1');
    expect(matchThreadToContact({ ...thread, from: 'x@other.com' }, contacts, 'me@findle.global')).toBeNull();
    expect(threadTimelineEntry(thread).externalId).toBe('gmail:t1');
  });
  it('gmail send payload is base64url RFC2822', () => {
    const { raw } = gmailSendPayload('a@b.com', 'Subject', 'Body');
    expect(Buffer.from(raw, 'base64url').toString()).toContain('To: a@b.com');
  });
  it('busy check overlaps, fail-closed on bad input', () => {
    const blocks = [{ start: '2026-12-13T15:00:00Z', end: '2026-12-13T16:00:00Z' }];
    expect(isBusyAt(blocks, '2026-12-13T15:30:00Z', '2026-12-13T16:30:00Z')).toBe(true);
    expect(isBusyAt(blocks, '2026-12-13T16:00:00Z', '2026-12-13T17:00:00Z')).toBe(false);
    expect(isBusyAt(blocks, 'bad', '2026-12-13T17:00:00Z')).toBe(true);
  });
  it('calendar + zoom payloads carry Toronto tz, no auto-record', () => {
    expect(calendarEventPayload({ title: 'Call', startIso: 'a', endIso: 'b' }).start.timeZone).toBe('America/Toronto');
    const z = zoomMeetingPayload({ topic: 'Tour', startIso: '2026-12-14T15:00:00Z' });
    expect(z.type).toBe(2);
    expect(z.settings.auto_recording).toBe('none');
  });
});
