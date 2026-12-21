// lib/send-gate.ts — Findle Security Phase 4 (Dec 20, 2026).
// ONE send gate for every commercial send: campaigns, automations,
// drips, alerts, digests, CRM gmail-send, lead-notify.py VIP package.
//
// Rules (CASL):
//  - marketing: express marketing consent OR unexpired implied consent,
//    AND no global suppression on that channel, AND not DNC/test/synthetic.
//  - transactional (1:1 service: package they requested, booking,
//    introduction, alert they set up): service/contact consent required;
//    a marketing unsubscribe does NOT block it (Phase 3 wording), but
//    hard-bounce / complaint / DNC suppressions DO. Footer still appended
//    by callers (transactionalFooter below).
//  - scoped suppressions (agent:<id> / alert:<id>) never block global mail.
// Pure core (canSend) + DB loader (checkSendGate) so scripts/tests share
// one decision. Blocked sends are logged by callers via gateLogRow().

export type SendChannel = 'email' | 'sms' | 'whatsapp';
export type SendKind = 'marketing' | 'transactional';

export interface GateLead {
  email?: string | null;
  phone?: string | null;
  marketingConsent?: boolean | null;
  contactConsent?: boolean | null;
  impliedConsentUntil?: string | null;
  doNotContact?: boolean | null;
  isTest?: boolean | null;
}

export interface GateSuppression {
  email?: string | null;
  phone?: string | null;
  channel?: string | null;   // email|sms|whatsapp|agent_digest|mls_alerts|finance
  scope?: string | null;     // 'global' default; agent:/alert: scoped
  reason?: string | null;
}

export interface GateDecision { ok: boolean; reason: string; kind: SendKind; channel: SendChannel }

const SYNTHETIC = /@(example\.(com|invalid|net|org)|test\.invalid|localhost)$/i;
export const normEmail = (e?: string | null) => (e || '').trim().toLowerCase() || null;
export const phoneKey = (p?: string | null) => {
  const d = (p || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : null;
};
// Suppressions that block even transactional mail.
const HARD_REASON = /bounce|complaint|spam|do.?not.?contact|dnc|invalid/i;

function matchingSuppressions(lead: GateLead, channel: SendChannel, sups: GateSuppression[]) {
  const email = normEmail(lead.email);
  const phone = phoneKey(lead.phone);
  return sups.filter((s) => {
    if ((s.scope || 'global') !== 'global') return false; // scoped never blocks global
    const ch = (s.channel || 'email').toLowerCase();
    // finance-channel opt-out is a global email opt-out (Phase 3).
    const channelMatch = ch === channel || (channel === 'email' && ch === 'finance');
    if (!channelMatch) return false;
    if (email && normEmail(s.email) === email) return true;
    if (phone && phoneKey(s.phone) === phone) return true;
    return false;
  });
}

export function canSend(
  lead: GateLead,
  channel: SendChannel,
  kind: SendKind,
  suppressions: GateSuppression[] = [],
  now: Date = new Date(),
): GateDecision {
  const deny = (reason: string): GateDecision => ({ ok: false, reason, kind, channel });
  if (lead.isTest) return deny('test contact — never sent');
  if (lead.doNotContact) return deny('do-not-contact');
  if (channel === 'email') {
    if (!lead.email || !/.+@.+\..+/.test(lead.email.trim())) return deny('no valid email');
    if (SYNTHETIC.test(lead.email.trim())) return deny('synthetic address — never sent');
  } else if (!phoneKey(lead.phone)) {
    return deny('no phone on file');
  }
  const matched = matchingSuppressions(lead, channel, suppressions);
  if (kind === 'marketing') {
    if (matched.length) return deny('suppressed / unsubscribed (global)');
    const implied = !!lead.impliedConsentUntil && new Date(lead.impliedConsentUntil) > now;
    if (!lead.marketingConsent && !implied) return deny('no marketing consent (CASL)');
  } else {
    if (matched.some((s) => HARD_REASON.test(s.reason || ''))) {
      return deny('suppressed (hard bounce / complaint / DNC)');
    }
    if (!lead.contactConsent && !lead.marketingConsent) {
      return deny('no service/contact consent for transactional send');
    }
  }
  return { ok: true, reason: 'ok', kind, channel };
}

/** Back-compat name from the Phase 4 spec. */
export const canSendMarketing = (
  lead: GateLead, channel: SendChannel, suppressions: GateSuppression[] = [], now?: Date,
) => canSend(lead, channel, 'marketing', suppressions, now);

/** Dry-run counts by reason over a candidate list (no sends). */
export function dryRunCounts(
  leads: GateLead[], channel: SendChannel, kind: SendKind,
  suppressions: GateSuppression[] = [], now: Date = new Date(),
): { total: number; allowed: number; blocked: Record<string, number> } {
  const blocked: Record<string, number> = {};
  let allowed = 0;
  for (const l of leads) {
    const d = canSend(l, channel, kind, suppressions, now);
    if (d.ok) allowed += 1;
    else blocked[d.reason] = (blocked[d.reason] || 0) + 1;
  }
  return { total: leads.length, allowed, blocked };
}

/** Row for the blocked-send log (crm_mkt_audit_log payload shape). */
export function gateLogRow(d: GateDecision, lead: GateLead, source: string) {
  return {
    name: 'send_gate_blocked', status: 'blocked',
    payload: {
      source, channel: d.channel, kind: d.kind, reason: d.reason,
      email: normEmail(lead.email), phone: phoneKey(lead.phone),
      at: new Date().toISOString(),
    },
  };
}

/** Footer every transactional 1:1 still carries (Phase 4 spec). */
export function transactionalFooter(unsubscribeUrl?: string | null): string {
  const lines = [
    '—',
    'Findle · Century 21 Property Zone Realty Inc., Brokerage',
    '5 Montpelier Street, Unit 313, Brampton, ON L6Y 6H4',
    'You are receiving this because you asked Findle for this update.',
  ];
  if (unsubscribeUrl) lines.push(`Unsubscribe from marketing: ${unsubscribeUrl}`);
  return lines.join('\n');
}

/**
 * DB-backed check: loads global suppressions (email_suppressions +
 * crm_mkt_suppressions mirror) and the lead's consent flags, then runs
 * the pure gate. Best-effort table reads: a missing table reads empty,
 * consent flags still gate. `db` is a service-role Supabase client.
 */
export async function checkSendGate(
  db: any, lead: GateLead, channel: SendChannel, kind: SendKind,
): Promise<GateDecision> {
  const email = normEmail(lead.email);
  const sups: GateSuppression[] = [];
  const safe = async (q: any) => { try { return (await q)?.data || []; } catch { return []; } };
  if (email) {
    sups.push(...await safe(db.from('email_suppressions')
      .select('email,phone,channel,scope,reason').eq('scope', 'global')
      .ilike('email', email).limit(50)));
  }
  const phone = phoneKey(lead.phone);
  if (phone) {
    const rows = await safe(db.from('email_suppressions')
      .select('email,phone,channel,scope,reason').eq('scope', 'global')
      .not('phone', 'is', null).limit(1000));
    sups.push(...rows.filter((r: any) => phoneKey(r.phone) === phone));
  }
  const mirror = await safe(db.from('crm_mkt_suppressions')
    .select('payload').eq('status', 'active').limit(1000));
  for (const r of mirror) {
    sups.push({
      email: r.payload?.email, phone: r.payload?.phone,
      channel: r.payload?.channel || (r.payload?.email ? 'email' : 'sms'),
      scope: 'global', reason: r.payload?.reason,
    });
  }
  // Consent flags from the lead row when caller did not supply them.
  let enriched = { ...lead };
  if (email && lead.marketingConsent == null && lead.contactConsent == null) {
    const rows = await safe(db.from('leads')
      .select('marketing_consent,contact_consent,implied_consent_until,is_test')
      .ilike('email', email).order('created_at', { ascending: false }).limit(1));
    if (rows[0]) {
      enriched = {
        ...enriched,
        marketingConsent: rows[0].marketing_consent,
        contactConsent: rows[0].contact_consent,
        impliedConsentUntil: rows[0].implied_consent_until,
        isTest: lead.isTest ?? rows[0].is_test,
      };
    }
  }
  return canSend(enriched, channel, kind, sups);
}

/** Log a blocked send (best-effort; never throws into the send path). */
export async function logGateBlock(db: any, d: GateDecision, lead: GateLead, source: string) {
  try { await db.from('crm_mkt_audit_log').insert(gateLogRow(d, lead, source)); } catch { /* log only */ }
}
