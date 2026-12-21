// lib/unsubscribe.ts — Findle Security Phase 3 (Dec 20, 2026).
// Unified unsubscribe / opt-out core. Server-only (node:crypto + service
// role DB passed in by callers). Nothing here sends anything.
//
// One signed token, one public door: /unsubscribe?token=… (GET human
// click + POST RFC 8058 one-click). The token format is the EXISTING
// CRM marketing token ({kind:'unsub', email} HMAC) so links already in
// inboxes keep working; lib/crm-marketing-server re-exports sign/verify
// from here and now mints /unsubscribe URLs.
//
// Recording an opt-out (recordOptOut):
//   1. email_suppressions row (migration 20261220_security_phase3_
//      unsubscribe.sql — NOT applied by the preview build). If the
//      table does not exist yet the write is skipped and reported as
//      pendingMigration; steps 2–4 still run, so the opt-out is
//      honoured before the migration lands.
//   2. Mirror into crm_mkt_suppressions — the table every existing
//      send gate already checks (worker, MLS alerts, WhatsApp).
//   3. Marketing consent = false on every table that carries it for
//      that email (leads, service_requests, mortgage_clients,
//      mortgage_drip_audience, consent_records). Service consent is
//      NOT touched: unsubscribing from marketing must not cancel a
//      request the person made.
//   4. Log: unsubscribe_log (new, migration) + crm_mkt_consent_ledger
//      withdrawn row + crm_mkt_audit_log + delivery event — the
//      existing audit surfaces keep working pre-migration.
//
// Scope discipline: a per-agent digest opt-out and a per-alert MLS
// opt-out are recorded with their scope and do NOT globally suppress
// the email or flip global consent. Only a global unsubscribe (or
// STOP) does that.
import { createHmac, timingSafeEqual } from 'node:crypto';

// ------------------------------------------------------------ signed tokens
function secret(env: Record<string, string | undefined>): string {
  return env.MKT_TOKEN_SECRET || env.SUPABASE_SERVICE_ROLE_KEY || 'findle-mkt-dev-only';
}
const b64url = (b: Buffer) => b.toString('base64url');
export function signToken(env: Record<string, string | undefined>, payload: Record<string, any>): string {
  const body = b64url(Buffer.from(JSON.stringify(payload)));
  const sig = b64url(createHmac('sha256', secret(env)).update(body).digest());
  return `${body}.${sig}`;
}
export function verifyToken(env: Record<string, string | undefined>, token: string): Record<string, any> | null {
  const [body, sig] = (token || '').split('.');
  if (!body || !sig) return null;
  const expect = b64url(createHmac('sha256', secret(env)).update(body).digest());
  const a = Buffer.from(sig), b = Buffer.from(expect);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (p.exp && Date.now() > p.exp) return null;
    return p;
  } catch { return null; }
}

/** The one public unsubscribe URL for an email (Phase 3). */
export function unsubscribeUrlFor(
  env: Record<string, string | undefined>,
  email: string,
  siteUrl = 'https://www.findle.global',
): string {
  return `${siteUrl.replace(/\/$/, '')}/unsubscribe?token=${signToken(env, { kind: 'unsub', email: email.trim().toLowerCase() })}`;
}

/** RFC 8058 one-click headers for Resend commercial mail. */
export function listUnsubscribeHeaders(unsubscribeUrl: string) {
  return {
    'List-Unsubscribe': `<${unsubscribeUrl}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

// ------------------------------------------------------------ opt-out words
const stripAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Normalise an inbound message for keyword matching: lowercase, no
 *  accents (ARRÊT → arret), no surrounding punctuation/space. */
export function normalizeOptOutText(text?: string | null): string {
  return stripAccents((text || '').trim().toLowerCase())
    .replace(/^[\s.!¡¿]+|[\s.!]+$/g, '')
    .replace(/\s+/g, ' ');
}

// SMS keywords (Phase 3 spec): STOP / ARRET / UNSUBSCRIBE / CANCEL.
// END / QUIT are the other carrier-standard words already honoured by
// isStopMessage — kept so an opt-out is never missed. Exact-message
// match only: "please cancel my showing" is a conversation, not an
// opt-out, and must reach a human.
export const SMS_OPT_OUT_WORDS = ['stop', 'arret', 'unsubscribe', 'cancel', 'end', 'quit'] as const;
export function isSmsOptOut(text?: string | null): boolean {
  return (SMS_OPT_OUT_WORDS as readonly string[]).includes(normalizeOptOutText(text));
}

// WhatsApp: STOP is the spec word; the existing bot also honours the
// clear opt-out phrases below at message start. Kept as-is (Phase 3
// adds the suppression recording, it does not narrow the words).
const WHATSAPP_OPT_OUT = /^(stop|unsubscribe|opt ?out|remove me|do not contact|dnc)\b/;
export function isWhatsAppOptOut(text?: string | null): boolean {
  return WHATSAPP_OPT_OUT.test(normalizeOptOutText(text));
}

export const normalizeEmail = (email?: string | null) =>
  (email || '').trim().toLowerCase() || null;

/** Phone identity = last 10 digits (house convention, whatsapp-webhook). */
export function phoneKeyOf(phone?: string | null): string | null {
  const digits = (phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : null;
}

// ------------------------------------------------------------ recording
export type OptOutChannel = 'email' | 'sms' | 'whatsapp' | 'agent_digest' | 'mls_alerts' | 'finance';
export interface OptOutInput {
  email?: string | null;
  phone?: string | null;
  channel: OptOutChannel;
  /** 'global' (default) suppresses everywhere; 'agent:<uuid>' /
   *  'alert:<uuid>' records a scoped opt-out only. */
  scope?: string;
  reason: string;
  source: string;
  followerUserId?: string | null;
  agentId?: string | null;
}
export interface OptOutResult {
  recorded: boolean;          // honoured by at least the existing gates
  pendingMigration: boolean;  // email_suppressions / log table absent
  consentWithdrawn: string[]; // tables flipped to marketing_consent=false
}

type Db = any; // Supabase service-role client (server only)

const isMissingTable = (err: any) =>
  !!err && /does not exist|schema cache|Could not find the table/i.test(String(err.message || err));

async function safe(p: Promise<any>): Promise<any> {
  try { return await p; } catch (e) { return { error: e }; }
}

/** Consent tables keyed by email. mortgage_clients /
 *  mortgage_drip_audience carry marketing_consent_at / consent_at;
 *  the rest just flip the flag (withdrawal time lives in the log). */
const CONSENT_TABLES: { table: string; patch: (at: string) => Record<string, any> }[] = [
  { table: 'leads', patch: () => ({ marketing_consent: false }) },
  { table: 'service_requests', patch: () => ({ marketing_consent: false }) },
  { table: 'mortgage_clients', patch: (at) => ({ marketing_consent: false, marketing_consent_at: at }) },
  { table: 'mortgage_drip_audience', patch: (at) => ({ marketing_consent: false, consent_at: at }) },
  { table: 'consent_records', patch: () => ({ marketing_consent: false }) },
];

export async function recordOptOut(db: Db, input: OptOutInput): Promise<OptOutResult> {
  const email = normalizeEmail(input.email);
  const phone = (input.phone || '').trim() || null;
  const scope = input.scope || 'global';
  const global = scope === 'global';
  const at = new Date().toISOString();
  let pendingMigration = false;
  let recorded = false;
  const consentWithdrawn: string[] = [];

  // 1) Unified suppression table (migration-gated, safe before apply).
  const sup = await safe(db.from('email_suppressions').upsert(
    {
      email, phone, channel: input.channel, scope,
      reason: input.reason, source: input.source,
      follower_user_id: input.followerUserId || null,
      agent_id: input.agentId || null,
    },
    { onConflict: 'channel,scope,email,phone,follower_user_id,agent_id', ignoreDuplicates: true },
  ));
  if (sup?.error) { if (isMissingTable(sup.error)) pendingMigration = true; }
  else recorded = true;

  // 2) Mirror into the existing gate table — global opt-outs only.
  //    Scoped opt-outs (one agent / one alert) must not block all mail.
  if (global && (email || phone)) {
    const match = email ? { email } : { phone };
    const { data: existing } = await safe(db.from('crm_mkt_suppressions').select('id')
      .contains('payload', match).eq('status', 'active').limit(1));
    if (!existing?.length) {
      const ins = await safe(db.from('crm_mkt_suppressions').insert({
        name: email || phone, status: 'active',
        payload: { email, phone, reason: input.reason, source: input.source, channel: input.channel, at },
      }));
      if (!ins?.error) recorded = true;
    } else recorded = true;
  }

  // 3) Marketing consent = false everywhere it is carried (global only).
  if (global && email) {
    for (const { table, patch } of CONSENT_TABLES) {
      const res = await safe(db.from(table).update(patch(at)).ilike('email', email));
      if (!res?.error) consentWithdrawn.push(table);
      else if (isMissingTable(res.error)) pendingMigration = true;
    }
    // Consent ledger withdrawal — the worker's send-time check reads it.
    await safe(db.from('crm_mkt_consent_ledger').insert({
      name: email, status: 'withdrawn',
      payload: { email, basis: 'withdrawn', source: input.source, withdrawnAt: at },
    }));
  }

  // 4) Log — new table when present, existing audit surfaces always.
  const log = await safe(db.from('unsubscribe_log').insert({
    email, phone, channel: input.channel, scope,
    reason: input.reason, source: input.source,
    follower_user_id: input.followerUserId || null,
    agent_id: input.agentId || null,
  }));
  if (log?.error && isMissingTable(log.error)) pendingMigration = true;
  await safe(db.from('crm_mkt_audit_log').insert({
    name: 'unsubscribe', status: 'recorded',
    payload: {
      action: 'unsubscribe', at, source: input.source,
      detail: `${email || phone || input.followerUserId || 'unknown'} — ${input.reason} (${input.channel}/${scope})`,
    },
  }));
  await safe(db.from('crm_mkt_delivery_events').insert({
    name: 'unsubscribed', status: 'unsubscribed', vertical: 'realty',
    payload: { kind: 'unsubscribed', email, phone, channel: input.channel, scope, reason: input.reason, source: input.source, at },
  }));

  return { recorded, pendingMigration, consentWithdrawn };
}
