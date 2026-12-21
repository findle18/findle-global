// lib/mortgage-newsletter.ts — newsletter + realtor nurture helpers
// for Nidhi's mortgage CRM (follow-up + renewal engine, Phase 3,
// preview only; spec §6 newsletter, §7 nurture).
//
// Two halves:
// - PURE helpers (no I/O): buildNewsletterBody, the HMAC unsubscribe
//   token (make/verify, same construction as lib/digest.ts and
//   weekly_digest.py — domain-separated key derivation, base64url
//   token — with its own domain so a digest token can never
//   unsubscribe a mortgage client and vice versa), unsubscribeUrl.
//   mortgage_newsletter.py and mortgage_nurture_drip.py mirror the
//   token construction in Python — the shared test vector in
//   tests/mortgage-newsletter.test.py pins it.
// - SERVER functions (service-role, broker-scoped): the recipient
//   lists the send scripts and the approve/send API share. Consent is
//   enforced here: only marketing_consent = true rows with an email
//   are ever returned. Nothing here sends anything — sending is the
//   script's job, and only for editions the broker approved.

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { serviceRoleClient } from './supabase';

export const SITE_URL = 'https://www.findle.global';
export const MORTGAGE_UNSUBSCRIBE_DOMAIN = 'findle-mortgage-unsubscribe-v1';

export interface NewsletterEditionInput {
  subject: string;
  marketNote: string;
  launchRef: string | null;
  body: string;
}

/** Derive the HMAC key from the service-role key (domain-separated). */
export function deriveMortgageUnsubscribeKey(serviceRoleKey: string): string {
  return createHash('sha256')
    .update(`${MORTGAGE_UNSUBSCRIBE_DOMAIN}:${serviceRoleKey}`)
    .digest('hex');
}

/**
 * Build the unsubscribe token for one (client, edition) pair. The
 * token authorizes exactly one action: recording that client as
 * unsubscribed from mortgage marketing. It reveals nothing else.
 */
export function makeUnsubscribeToken(
  serviceKey: string,
  clientId: string,
  editionId: string,
): string {
  const derived = deriveMortgageUnsubscribeKey(serviceKey);
  const sig = createHmac('sha256', derived)
    .update(`${clientId}:${editionId}`)
    .digest('hex');
  const raw = `${clientId}:${editionId}:${sig}`;
  return Buffer.from(raw, 'utf8').toString('base64url');
}

/** Verify a token. Returns the (clientId, editionId) pair, or null. */
export function verifyUnsubscribeToken(
  serviceKey: string,
  token: string,
): { clientId: string; editionId: string } | null {
  let raw: string;
  try {
    raw = Buffer.from(token, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  const parts = raw.split(':');
  if (parts.length !== 3) return null;
  const [clientId, editionId, sig] = parts;
  if (!clientId || !editionId || sig.length !== 64) return null;
  // Hex-only check, so a garbage signature fails before the compare.
  if (!/^[0-9a-f]{64}$/.test(sig)) return null;
  const derived = deriveMortgageUnsubscribeKey(serviceKey);
  const expected = createHmac('sha256', derived)
    .update(`${clientId}:${editionId}`)
    .digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(sig, 'utf8');
  // Both are 64 hex chars (validated above), so lengths always match.
  if (!timingSafeEqual(a, b)) return null;
  return { clientId, editionId };
}

/** The one-click unsubscribe link carried by every marketing email. */
export function unsubscribeUrl(token: string): string {
  return `${SITE_URL}/finance/unsubscribe?token=${token}`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Render one newsletter edition as plain text + HTML. Content comes
 * ONLY from the edition row (subject, market note, launch reference,
 * body) — nothing is invented here. The unsubscribe link is appended
 * only when the caller passes one; senders MUST pass a per-recipient
 * token URL — a send without it is a bug, not a default.
 */
export function buildNewsletterBody(
  edition: NewsletterEditionInput,
  unsubscribeLink?: string | null,
): { text: string; html: string } {
  const subject = edition.subject.trim();
  const marketNote = edition.marketNote.trim();
  const launchRef = (edition.launchRef ?? '').trim();
  const body = edition.body.trim();

  const textLines = [subject, '', marketNote, ''];
  if (launchRef) textLines.push(`From Findle this month: ${launchRef}`, '');
  textLines.push(body);
  if (unsubscribeLink) {
    textLines.push('', '---', `Unsubscribe from Findle Finance emails: ${unsubscribeLink}`);
  }
  textLines.push('', 'Nidhi Sharma, Findle Finance — findle.global/finance');
  const text = textLines.join('\n');

  const launchHtml = launchRef
    ? `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#33415C;">From Findle this month: ${escapeHtml(launchRef)}</p>`
    : '';
  const unsubHtml = unsubscribeLink
    ? `<p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#8A94B8;"><a href="${escapeHtml(unsubscribeLink)}" style="color:#0B63CE;">Unsubscribe from Findle Finance emails</a></p>`
    : '';
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" />
<title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#F2F4F8;font-family:system-ui,-apple-system,sans-serif;">
<div style="max-width:600px;margin:0 auto;background:#ffffff;">
<div style="background:#060D36;padding:24px 28px;">
<div style="color:#42E5F7;font-weight:800;font-size:22px;letter-spacing:0.04em;">Findle Finance</div>
<div style="color:#8A94B8;font-size:13px;margin-top:4px;">Nidhi Sharma &middot; Mortgage Agent Level 2, Mortgage Alliance</div>
</div>
<div style="padding:28px;">
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.4;color:#0B1233;">${escapeHtml(subject)}</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#0B1233;">${escapeHtml(marketNote).replace(/\n/g, '<br />')}</p>
${launchHtml}<p style="margin:0;font-size:15px;line-height:1.6;color:#0B1233;">${escapeHtml(body).replace(/\n/g, '<br />')}</p>
${unsubHtml}
</div>
<div style="padding:20px 28px;border-top:1px solid #E6EAF2;font-size:13px;line-height:1.6;color:#8A94B8;">
<p style="margin:0;">Nidhi Sharma, Findle Finance &middot; <a href="${SITE_URL}/finance" style="color:#0B63CE;">findle.global/finance</a></p>
</div>
</div>
</body>
</html>`;

  return { text, html };
}

export interface NewsletterRecipient {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
}

export interface NurtureRecipient {
  id: string;
  name: string;
  email: string;
  phone: string | null;
}

function serviceClient() {
  const sb = serviceRoleClient();
  if (!sb) {
    throw new Error(
      'Mortgage newsletter: SUPABASE_SERVICE_ROLE_KEY is not configured — server data access is unavailable.',
    );
  }
  return sb;
}

/**
 * Newsletter recipients for one broker: clients with
 * marketing_consent = true and an email on file. Consent is the
 * gate — a client without it is never returned, so no send path
 * built on this list can market to them.
 */
export async function listNewsletterRecipients(brokerId: string): Promise<NewsletterRecipient[]> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_clients')
    .select('id, first_name, last_name, email')
    .eq('broker_id', brokerId)
    .eq('marketing_consent', true)
    .not('email', 'is', null)
    .order('created_at', { ascending: true });
  if (error) throw new Error(`Mortgage newsletter: recipient read failed: ${error.message}`);
  return ((data ?? []) as Record<string, unknown>[])
    .filter((r) => typeof r.email === 'string' && (r.email as string).includes('@'))
    .map((r) => ({
      id: String(r.id),
      firstName: (r.first_name as string | null) ?? null,
      lastName: (r.last_name as string | null) ?? null,
      email: String(r.email),
    }));
}

/**
 * Realtor nurture recipients for one broker: drip-audience rows with
 * marketing_consent = true and an email on file. The audience starts
 * EMPTY — this returns [] until Sam's picks are enrolled.
 */
export async function listNurtureRecipients(brokerId: string): Promise<NurtureRecipient[]> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_drip_audience')
    .select('id, name, email, phone')
    .eq('broker_id', brokerId)
    .eq('marketing_consent', true)
    .not('email', 'is', null)
    .order('created_at', { ascending: true });
  if (error) throw new Error(`Mortgage newsletter: nurture recipient read failed: ${error.message}`);
  return ((data ?? []) as Record<string, unknown>[])
    .filter((r) => typeof r.email === 'string' && (r.email as string).includes('@'))
    .map((r) => ({
      id: String(r.id),
      name: String(r.name ?? ''),
      email: String(r.email),
      phone: (r.phone as string | null) ?? null,
    }));
}
