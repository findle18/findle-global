// lib/crm-integrations-server.ts — server-only Google/Zoom OAuth + API.
// Tokens are AES-256-GCM encrypted at rest in crm_integration_tokens
// (RLS owner-only; service role writes). Key: INTEGRATIONS_TOKEN_KEY
// (32-byte hex/base64) or derived from SUPABASE_SERVICE_ROLE_KEY.
// Without provider env credentials every call fails honestly as gated.
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';
import { providerGate, redirectUri, type ProviderId } from './crm-integrations';

type Env = Record<string, string | undefined>;

function key(env: Env): Buffer {
  const raw = env.INTEGRATIONS_TOKEN_KEY?.trim();
  if (raw) {
    const b = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
    if (b.length === 32) return b;
  }
  return createHash('sha256').update(env.SUPABASE_SERVICE_ROLE_KEY || 'findle-integrations-dev-only').digest();
}
export function encryptToken(env: Env, plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(env), iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), ct].map((b) => b.toString('base64url')).join('.');
}
export function decryptToken(env: Env, stored: string): string | null {
  try {
    const [iv, tag, ct] = stored.split('.').map((s) => Buffer.from(s, 'base64url'));
    const d = createDecipheriv('aes-256-gcm', key(env), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
  } catch { return null; }
}

// Signed OAuth state (CSRF + binds flow to the team member).
export function signState(env: Env, userId: string, provider: ProviderId): string {
  const body = Buffer.from(JSON.stringify({ u: userId, p: provider, exp: Date.now() + 10 * 60_000 })).toString('base64url');
  const sig = createHmac('sha256', key(env)).update(body).digest('base64url');
  return `${body}.${sig}`;
}
export function verifyState(env: Env, state: string): { userId: string; provider: ProviderId } | null {
  const [body, sig] = (state || '').split('.');
  if (!body || !sig) return null;
  const expect = createHmac('sha256', key(env)).update(body).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(expect);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!p.u || Date.now() > p.exp) return null;
    return { userId: p.u, provider: p.p };
  } catch { return null; }
}

export interface TokenSet { accessToken: string; refreshToken?: string; expiresAt: number; accountEmail?: string; }
export class GatedError extends Error { constructor(public missing: string[]) { super(`Integration gated, missing: ${missing.join(', ')}`); } }

export async function exchangeCode(env: Env, provider: ProviderId, code: string, fetchImpl: typeof fetch = fetch): Promise<TokenSet> {
  const gate = providerGate(env, provider);
  if (!gate.configured) throw new GatedError(gate.missing);
  if (provider === 'google') {
    const res = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, redirect_uri: redirectUri('google'), grant_type: 'authorization_code' }),
    });
    if (!res.ok) throw new Error(`Google token exchange failed (${res.status})`);
    const j: any = await res.json();
    return { accessToken: j.access_token, refreshToken: j.refresh_token, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000 };
  }
  const basic = Buffer.from(`${env.ZOOM_CLIENT_ID}:${env.ZOOM_CLIENT_SECRET}`).toString('base64');
  const res = await fetchImpl('https://zoom.us/oauth/token', {
    method: 'POST', headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: redirectUri('zoom') }),
  });
  if (!res.ok) throw new Error(`Zoom token exchange failed (${res.status})`);
  const j: any = await res.json();
  return { accessToken: j.access_token, refreshToken: j.refresh_token, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000 };
}

export async function refreshTokens(env: Env, provider: ProviderId, refreshToken: string, fetchImpl: typeof fetch = fetch): Promise<TokenSet> {
  const gate = providerGate(env, provider);
  if (!gate.configured) throw new GatedError(gate.missing);
  if (provider === 'google') {
    const res = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ refresh_token: refreshToken, client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, grant_type: 'refresh_token' }),
    });
    if (!res.ok) throw new Error(`Google refresh failed (${res.status}) — reconnect required`);
    const j: any = await res.json();
    return { accessToken: j.access_token, refreshToken, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000 };
  }
  const basic = Buffer.from(`${env.ZOOM_CLIENT_ID}:${env.ZOOM_CLIENT_SECRET}`).toString('base64');
  const res = await fetchImpl('https://zoom.us/oauth/token', {
    method: 'POST', headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }),
  });
  if (!res.ok) throw new Error(`Zoom refresh failed (${res.status}) — reconnect required`);
  const j: any = await res.json();
  return { accessToken: j.access_token, refreshToken: j.refresh_token || refreshToken, expiresAt: Date.now() + (j.expires_in ?? 3600) * 1000 };
}

/** Revoke at provider (best effort) — caller deletes stored row regardless. */
export async function revokeTokens(env: Env, provider: ProviderId, token: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  try {
    if (provider === 'google') {
      await fetchImpl('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }) });
    } else if (env.ZOOM_CLIENT_ID && env.ZOOM_CLIENT_SECRET) {
      const basic = Buffer.from(`${env.ZOOM_CLIENT_ID}:${env.ZOOM_CLIENT_SECRET}`).toString('base64');
      await fetchImpl('https://zoom.us/oauth/revoke', { method: 'POST', headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }) });
    }
  } catch { /* row deletion still disconnects locally */ }
}

// ------------------------------------------------------------ API calls
async function api(fetchImpl: typeof fetch, url: string, accessToken: string, init: RequestInit = {}) {
  const res = await fetchImpl(url, { ...init, headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
  if (!res.ok) throw new Error(`Provider API ${res.status} on ${new URL(url).pathname}`);
  return res.json();
}
export const gmailListThreads = (t: string, q: string, f: typeof fetch = fetch) =>
  api(f, `https://gmail.googleapis.com/gmail/v1/users/me/threads?maxResults=20&q=${encodeURIComponent(q)}`, t);
export const gmailSend = (t: string, raw: string, f: typeof fetch = fetch) =>
  api(f, 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send', t, { method: 'POST', body: JSON.stringify({ raw }) });
export const calendarListEvents = (t: string, timeMin: string, timeMax: string, f: typeof fetch = fetch) =>
  api(f, `https://www.googleapis.com/calendar/v3/calendars/primary/events?singleEvents=true&orderBy=startTime&timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}`, t);
export const calendarCreateEvent = (t: string, payload: unknown, f: typeof fetch = fetch) =>
  api(f, 'https://www.googleapis.com/calendar/v3/calendars/primary/events', t, { method: 'POST', body: JSON.stringify(payload) });
export const calendarFreeBusy = (t: string, timeMin: string, timeMax: string, f: typeof fetch = fetch) =>
  api(f, 'https://www.googleapis.com/calendar/v3/freeBusy', t, { method: 'POST', body: JSON.stringify({ timeMin, timeMax, items: [{ id: 'primary' }] }) });
export const zoomCreateMeeting = (t: string, payload: unknown, f: typeof fetch = fetch) =>
  api(f, 'https://api.zoom.us/v2/users/me/meetings', t, { method: 'POST', body: JSON.stringify(payload) });
