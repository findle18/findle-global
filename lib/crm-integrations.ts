// lib/crm-integrations.ts — Google (Gmail+Calendar) + Zoom integrations
// for Findle CRM (Dec 13, 2026). Pure logic: catalog, gate state, OAuth
// URL builders, Gmail contact matching, calendar busy check, Zoom meeting
// payload. No network, no secrets — server calls live in
// crm-integrations-server.ts. Without env credentials every provider is
// honestly gated; nothing fakes a connection.

export type ProviderId = 'google' | 'zoom';
export type IntegrationStatus =
  | 'native'        // Findle already does this natively
  | 'connectable'   // OAuth build ready, waiting on Sam's app credentials
  | 'gated'         // blocked by a standing Sam decision
  | 'later';        // explicitly deferred (Twilio last)

export interface IntegrationCard {
  id: string;
  name: string;
  blurb: string;
  status: IntegrationStatus;
  statusLabel: string;
  href?: string;          // native surface inside CRM
  provider?: ProviderId;  // OAuth provider when connectable
  tintIndex: number;
}

// NovaCRM's 9 integrations (checked Dec 13, 2026) mapped to Findle, plus
// Google/Zoom as the two connectable builds Sam approved.
export const INTEGRATION_CARDS: IntegrationCard[] = [
  { id: 'google', name: 'Google — Gmail + Calendar', provider: 'google', status: 'connectable',
    statusLabel: 'Connect when credentials are set',
    blurb: 'Sync Gmail threads onto lead timelines, send from CRM as you, create/list calendar events, check busy before booking.', tintIndex: 6 },
  { id: 'zoom', name: 'Zoom', provider: 'zoom', status: 'connectable',
    statusLabel: 'Connect when credentials are set',
    blurb: 'Schedule a Zoom meeting from a lead or appointment; join link saved to the timeline. Recording-ready webhook gated.', tintIndex: 0 },
  { id: 'mailchimp', name: 'Mailchimp', status: 'native', statusLabel: 'Native — Marketing suite',
    href: '/crm/marketing', blurb: 'Campaigns, segments, journeys and automation already live in Findle. No Mailchimp fee.', tintIndex: 4 },
  { id: 'zapier', name: 'Zapier lead import', status: 'native', statusLabel: 'Native — lead intake',
    href: '/crm/leads', blurb: 'Meta lead sheets sync to CRM every 5 minutes, deduped. Generic webhook intake available for other sources.', tintIndex: 3 },
  { id: 'manychat', name: 'ManyChat chatbots', status: 'native', statusLabel: 'Native — FindleGPT + WhatsApp engine',
    href: '/crm/marketing/automation', blurb: 'FindleGPT qualifies on site; WhatsApp engine built, gated on consent + quality. No ManyChat fee.', tintIndex: 1 },
  { id: 'proton', name: 'Proton send-as', status: 'native', statusLabel: 'Native — Resend sending',
    href: '/crm/marketing/automation', blurb: 'Email sends live from connect@findle.global with DKIM/SPF/DMARC verified.', tintIndex: 2 },
  { id: 'facebook', name: 'Facebook scheduling', status: 'gated', statusLabel: 'Gated — Meta stop (Sep 22, 2026)',
    blurb: 'Buildable, but Sam stopped all Meta automation Sep 22, 2026. Stays off until Sam lifts it explicitly.', tintIndex: 6 },
  { id: 'instagram', name: 'Instagram scheduling', status: 'gated', statusLabel: 'Gated — Meta stop (Sep 22, 2026)',
    blurb: 'Same Meta stop. Drafts only; nothing publishes without Sam lifting the gate.', tintIndex: 5 },
  { id: 'voip', name: 'Virtual Number (VoIP)', status: 'later', statusLabel: 'Later — Twilio last',
    href: '/crm/dialer', blurb: 'Dedicated calling/messaging number via Twilio. Sam: leave Twilio for last; paid, needs spend consent.', tintIndex: 7 },
];

export interface ProviderGate { configured: boolean; missing: string[]; }
export function providerGate(env: Record<string, string | undefined>, provider: ProviderId): ProviderGate {
  const need = provider === 'google'
    ? ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']
    : ['ZOOM_CLIENT_ID', 'ZOOM_CLIENT_SECRET'];
  const missing = need.filter((k) => !env[k]?.trim());
  return { configured: missing.length === 0, missing };
}

export const SITE_URL = 'https://www.findle.global';
export const redirectUri = (provider: ProviderId) =>
  `${SITE_URL}/api/crm/integrations/${provider}/callback`;

// Least-privilege scopes: read+send Gmail (no delete), calendar events.
export const GOOGLE_SCOPES = [
  'openid', 'email',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.freebusy',
];
export const ZOOM_SCOPES = ['meeting:write', 'meeting:read', 'user:read'];

export function googleAuthUrl(env: Record<string, string | undefined>, state: string): string | null {
  if (!providerGate(env, 'google').configured) return null;
  const p = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri('google'),
    response_type: 'code', scope: GOOGLE_SCOPES.join(' '),
    access_type: 'offline', prompt: 'consent', state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}
export function zoomAuthUrl(env: Record<string, string | undefined>, state: string): string | null {
  if (!providerGate(env, 'zoom').configured) return null;
  const p = new URLSearchParams({
    response_type: 'code', client_id: env.ZOOM_CLIENT_ID!,
    redirect_uri: redirectUri('zoom'), state,
  });
  return `https://zoom.us/oauth/authorize?${p}`;
}

// ---------------------------------------------------------- Gmail matching
export interface GmailThreadLite {
  id: string; subject: string; snippet: string;
  from: string; to: string[]; date: string; // ISO
}
const emailOf = (s: string) => (s.match(/<([^>]+)>/)?.[1] || s).trim().toLowerCase();

/** Match a Gmail thread to a CRM contact by any participant email. */
export function matchThreadToContact<T extends { id: string; email?: string | null }>(
  thread: GmailThreadLite, contacts: T[], selfEmail: string,
): T | null {
  const self = selfEmail.toLowerCase();
  const parties = [thread.from, ...thread.to].map(emailOf).filter((e) => e && e !== self);
  const byEmail = new Map(contacts.filter((c) => c.email).map((c) => [c.email!.toLowerCase(), c]));
  for (const e of parties) { const hit = byEmail.get(e); if (hit) return hit; }
  return null;
}

export function threadTimelineEntry(thread: GmailThreadLite) {
  return {
    kind: 'email' as const,
    title: thread.subject || '(no subject)',
    body: thread.snippet.slice(0, 280),
    at: thread.date,
    externalId: `gmail:${thread.id}`,
  };
}

/** RFC 2822 message, base64url — Gmail API send payload. */
export function gmailSendPayload(to: string, subject: string, bodyText: string): { raw: string } {
  const msg = [`To: ${to}`, `Subject: ${subject}`, 'Content-Type: text/plain; charset=UTF-8', '', bodyText].join('\r\n');
  return { raw: Buffer.from(msg, 'utf8').toString('base64url') };
}

// ------------------------------------------------------------- Calendar
export interface BusyBlock { start: string; end: string; }
export function isBusyAt(blocks: BusyBlock[], startIso: string, endIso: string): boolean {
  const s = Date.parse(startIso), e = Date.parse(endIso);
  if (Number.isNaN(s) || Number.isNaN(e) || e <= s) return true; // fail closed
  return blocks.some((b) => Date.parse(b.start) < e && s < Date.parse(b.end));
}
export function calendarEventPayload(input: {
  title: string; startIso: string; endIso: string; attendeeEmail?: string; description?: string; timeZone?: string;
}) {
  return {
    summary: input.title,
    description: input.description || '',
    start: { dateTime: input.startIso, timeZone: input.timeZone || 'America/Toronto' },
    end: { dateTime: input.endIso, timeZone: input.timeZone || 'America/Toronto' },
    ...(input.attendeeEmail ? { attendees: [{ email: input.attendeeEmail }] } : {}),
  };
}

// ----------------------------------------------------------------- Zoom
export function zoomMeetingPayload(input: { topic: string; startIso: string; durationMin?: number; agenda?: string }) {
  return {
    topic: input.topic, type: 2, // scheduled
    start_time: input.startIso, duration: input.durationMin ?? 30,
    timezone: 'America/Toronto', agenda: input.agenda || '',
    settings: { join_before_host: false, waiting_room: true, auto_recording: 'none' },
  };
}
/** Recording-ready webhook stays gated until ZOOM_WEBHOOK_SECRET is set. */
export const zoomWebhookGate = (env: Record<string, string | undefined>) =>
  ({ configured: !!env.ZOOM_WEBHOOK_SECRET?.trim(), missing: env.ZOOM_WEBHOOK_SECRET ? [] : ['ZOOM_WEBHOOK_SECRET'] });
