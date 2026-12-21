// Findle Experts — Push notification send path, Capacitor milestone 4
// (2026-11-26). Code path only: NO live push exists yet.
//
// CREDENTIAL GAP — READ FIRST:
//   There is NO push infrastructure today: no FCM project, no
//   google-services.json, no APNs key, no service-account JSON. The
//   send path below DETECTS that gap and FAILS LOUDLY: it logs a clear
//   error, returns { ok: false, reason: 'not-configured' }, and never
//   pretends a notification was sent. It never invents keys, tokens,
//   or credentials, and it never swallows the failure silently.
//   To close the gap (Sam's steps, with the store accounts):
//     1. Create a Firebase / FCM project for com.findle.global.
//     2. Add google-services.json (Android) — and, for iOS, an APNs key
//        + GoogleService-Info.plist.
//     3. Store the FCM service-account JSON in the server env as
//        FCM_SERVICE_ACCOUNT_JSON (or FCM_PROJECT_ID + a service
//        account) — never commit it to the repo.
//   Until then every assignment's push outcome is recorded as
//   'not-configured' in the routing run result, loudly.
//
// Payload hygiene: the notification carries NO lead PII — no name,
// phone, or email. Only the lead id, the project name (already public
// on findle.global), and a deep link to /app/queue. The agent opens
// the app to see the contact details, behind auth.
//
// This module is server-only (uses node:crypto + server fetch).
// The pure parts (payload builder, config detection, trigger logic)
// are unit-tested with synthetic data in tests/push-notifications.test.ts;
// no live FCM call and no live DB row is ever touched by the tests.
import { createSign } from 'node:crypto';

export type PushPlatform = 'android' | 'ios';

/** What the routing trigger hands the push layer per assignment. */
export type LeadAssignedPush = {
  lead_id: string;
  agent_profile_id: string;
  agent_handle: string;
  /** Project name from the lead's target_property — public data only. */
  target_property: string | null;
};

/** The FCM message payload for one device token. */
export type PushMessage = {
  token: string;
  title: string;
  body: string;
  data: { type: string; leadId: string; url: string };
};

export type PushConfig =
  | { configured: true; projectId: string; serviceAccountJson: string }
  | { configured: false; missing: string[] };

export type PushDeliveryResult =
  | { ok: true; sent: number; failed: number }
  | { ok: false; reason: 'not-configured' | 'no-devices' | 'delivery-failed'; error: string; sent: number; failed: number };

export type PushNotifyResult =
  | { attempted: true; tokens: number; delivery: PushDeliveryResult }
  | { attempted: false; reason: 'no-devices' | 'not-configured'; error: string };

/**
 * Detect the FCM configuration from the server env. Requires BOTH:
 *   FCM_PROJECT_ID — the Firebase project id, and
 *   FCM_SERVICE_ACCOUNT_JSON — the service-account JSON (whole file
 *     contents, stored as a secret env var, never in the repo).
 * Returns { configured: false } with the missing names when either is
 * absent — the send path then fails loudly instead of attempting a
 * call it cannot authenticate.
 */
export function getPushConfig(env: Record<string, string | undefined> = process.env): PushConfig {
  const missing: string[] = [];
  if (!env.FCM_PROJECT_ID) missing.push('FCM_PROJECT_ID');
  if (!env.FCM_SERVICE_ACCOUNT_JSON) missing.push('FCM_SERVICE_ACCOUNT_JSON');
  if (missing.length > 0) return { configured: false, missing };
  return {
    configured: true,
    projectId: env.FCM_PROJECT_ID as string,
    serviceAccountJson: env.FCM_SERVICE_ACCOUNT_JSON as string,
  };
}

/**
 * Build the notification for one device token. Title/body carry no
 * lead PII: the agent opens /app/queue (authed) to see the lead.
 */
export function buildLeadAssignedMessage(token: string, assignment: LeadAssignedPush): PushMessage {
  const project = assignment.target_property?.trim();
  return {
    token,
    title: 'New lead assigned',
    body: project
      ? `A new lead for ${project} is on your call list.`
      : 'A new lead is on your call list.',
    data: { type: 'lead-assigned', leadId: assignment.lead_id, url: '/app/queue' },
  };
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

/**
 * Mint a Google OAuth2 access token from a service-account JSON
 * (RS256 JWT grant). Pure crypto + two HTTPS calls; no google-auth
 * dependency. Throws with a clear message when the JSON is invalid.
 */
async function mintAccessToken(serviceAccountJson: string, fetchFn: FetchFn): Promise<string> {
  let sa: { client_email?: string; private_key?: string };
  try {
    sa = JSON.parse(serviceAccountJson) as { client_email?: string; private_key?: string };
  } catch {
    throw new Error('FCM_SERVICE_ACCOUNT_JSON is not valid JSON.');
  }
  if (!sa.client_email || !sa.private_key) {
    throw new Error('FCM_SERVICE_ACCOUNT_JSON is missing client_email or private_key.');
  }
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now,
    }),
  );
  const unsigned = `${header}.${claims}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const signature = signer.sign(sa.private_key, 'base64url');
  const res = await fetchFn('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }).toString(),
  });
  if (!res.ok) {
    throw new Error(`Could not mint an FCM access token (HTTP ${res.status}).`);
  }
  const body = (await res.json()) as { access_token?: string };
  if (!body.access_token) throw new Error('FCM token exchange returned no access_token.');
  return body.access_token;
}

/**
 * Deliver one batch of messages via FCM HTTP v1. When the FCM config
 * is missing this FAILS LOUDLY — console.error + a not-configured
 * result — and makes NO network call at all (verified by test: the
 * injected fetch is never invoked). It never returns a fake success.
 */
export async function deliverViaFcm(
  tokens: string[],
  assignment: LeadAssignedPush,
  opts: { config?: PushConfig; fetchFn?: FetchFn } = {},
): Promise<PushDeliveryResult> {
  const config = opts.config ?? getPushConfig();
  if (!config.configured) {
    const error =
      `PUSH NOT CONFIGURED — cannot send a routed-lead notification. ` +
      `Missing server env: ${config.missing.join(', ')}. ` +
      `Create an FCM project for com.findle.global and set FCM_PROJECT_ID + ` +
      `FCM_SERVICE_ACCOUNT_JSON (see lib/push-send.ts header). No notification was sent.`;
    // Loud by design: a silent swallow here would let Sam believe
    // agents are being pinged when nothing leaves the server.
    console.error(`[push] ${error}`);
    return { ok: false, reason: 'not-configured', error, sent: 0, failed: tokens.length };
  }
  if (tokens.length === 0) {
    return { ok: false, reason: 'no-devices', error: 'Agent has no registered push devices.', sent: 0, failed: 0 };
  }
  const fetchFn: FetchFn = opts.fetchFn ?? fetch;
  let accessToken: string;
  try {
    accessToken = await mintAccessToken(config.serviceAccountJson, fetchFn);
  } catch (err) {
    const error = `FCM send failed before any message: ${err instanceof Error ? err.message : 'Unknown error.'}`;
    console.error(`[push] ${error}`);
    return { ok: false, reason: 'delivery-failed', error, sent: 0, failed: tokens.length };
  }
  let sent = 0;
  let failed = 0;
  const failures: string[] = [];
  for (const token of tokens) {
    const message = buildLeadAssignedMessage(token, assignment);
    try {
      const res = await fetchFn(
        `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/messages:send`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              token: message.token,
              notification: { title: message.title, body: message.body },
              data: message.data,
              android: { priority: 'HIGH' },
              apns: { payload: { aps: { sound: 'default' } } },
            },
          }),
        },
      );
      if (res.ok) sent += 1;
      else {
        failed += 1;
        failures.push(`HTTP ${res.status}`);
      }
    } catch (err) {
      failed += 1;
      failures.push(err instanceof Error ? err.message : 'Unknown error.');
    }
  }
  if (failed > 0) {
    const error = `FCM delivery partially failed for lead ${assignment.lead_id}: ${sent} sent, ${failed} failed (${failures.join('; ')}).`;
    console.error(`[push] ${error}`);
    return { ok: false, reason: 'delivery-failed', error, sent, failed };
  }
  return { ok: true, sent, failed: 0 };
}

export type PushPorts = {
  /** Device tokens registered for the agent (push_subscriptions). */
  fetchTokens: (agentProfileId: string) => Promise<string[]>;
  /** The delivery implementation (defaults to deliverViaFcm). */
  deliver: (tokens: string[], assignment: LeadAssignedPush) => Promise<PushDeliveryResult>;
};

/**
 * THE ROUTING TRIGGER HOOK. Called by the routing runner after a lead
 * is assigned to an agent (live runs only — never dry-run). It resolves
 * the agent's registered device tokens and attempts the push send.
 *
 * Failure contract (loud, never silent, never fatal to the assignment):
 *   * no devices registered -> { attempted: false, reason: 'no-devices' }
 *   * FCM not configured    -> { attempted: true, delivery: not-configured }
 *     (deliverViaFcm logs the full error; the runner records it in the
 *     run result so it is visible, not swallowed).
 *   * delivery failure      -> { attempted: true, delivery: delivery-failed }
 * The assignment itself is never rolled back because push failed — the
 * lead is still assigned and still on the agent's queue; only the ping
 * is missing, and the run result says so.
 */
export async function notifyLeadAssigned(
  assignment: LeadAssignedPush,
  ports: PushPorts,
): Promise<PushNotifyResult> {
  const tokens = await ports.fetchTokens(assignment.agent_profile_id);
  if (tokens.length === 0) {
    const error =
      `No push devices registered for agent ${assignment.agent_handle} ` +
      `(${assignment.agent_profile_id}) — lead ${assignment.lead_id} was assigned ` +
      `but no notification could be sent. The agent needs the Findle app ` +
      `installed with push enabled.`;
    console.error(`[push] ${error}`);
    return { attempted: false, reason: 'no-devices', error };
  }
  const delivery = await ports.deliver(tokens, assignment);
  return { attempted: true, tokens: tokens.length, delivery };
}
