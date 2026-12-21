// Findle Security Phase 2 — consent capture (Dec 20, 2026, Sam approved;
// footer subscribe DROPPED). Shared consent wording + ledger fields.
//
// Wording reuses the already-good forms verbatim where possible
// (VIP modal / Talk to Sales / Contact two-box pattern):
//   Required: "I agree Sam Sharma Realty (Century 21 Property Zone
//   Realty Inc.) may contact me about this request."
//   Optional: "send me market updates and new listings by email. You
//   can unsubscribe anytime. … You may withdraw consent at any time."
// Surfaces that are not a brokerage service request (waitlist, tools,
// account sign-up) swap only the subject of the required sentence;
// the optional marketing sentence is kept identical. All wording is
// listed for Sam in the Phase 2 preview report before any deploy.
//
// Ledger columns (consent_source / consent_text_version /
// consent_channels / implied_consent_until, plus consent_at on
// service_requests) arrive with migration
// supabase/migrations/20261220_security_phase2_consent.sql, which is
// NOT applied without Sam's go. Until then every insert below retries
// once without the ledger columns (insertWithConsentFallback), so
// preview/production code never breaks on a missing column — flags
// that already exist (contact_consent / marketing_consent /
// consent_at / marketing_consent_at on leads) are always written.

export const CONSENT_TEXT_VERSION = '2026-12-20.v1';

/** Exact required-box sentence from Talk to Sales / Contact. */
export const SERVICE_CONSENT_TEXT =
  'I agree Sam Sharma Realty (Century 21 Property Zone Realty Inc.) may contact me about this request.';

/** Exact optional-box sentence from Talk to Sales / VIP modal. */
export const MARKETING_CONSENT_TEXT =
  'send me market updates and new listings by email. You can unsubscribe anytime. You may withdraw consent at any time.';

export interface ConsentChoice {
  contactConsent: boolean;
  marketingConsent: boolean;
}

/** Strict parse: only literal `true` counts. Marketing is NEVER
 *  inferred from service consent or from a legacy combined box. */
export function parseConsent(body: Record<string, unknown> | null | undefined): ConsentChoice {
  return {
    contactConsent: body?.contactConsent === true,
    marketingConsent: body?.marketingConsent === true,
  };
}

/** +6 calendar months (UTC), clamped to the target month's last day. */
export function impliedConsentUntil(from: Date): string {
  const d = new Date(from.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 6);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d.toISOString();
}

export interface ConsentLedgerFields {
  consent_source: string;
  consent_text_version: string;
  consent_channels: string[];
  marketing_consent_at: string | null;
  implied_consent_until: string | null;
}

/**
 * Ledger fields for one captured consent.
 * - marketing_consent_at is set ONLY when marketing was ticked.
 * - implied_consent_until = consent time + 6 months, set only when
 *   service contact was ticked. COUNSEL-CONFIRM: the +6-month implied
 *   consent window (CASL inquiry basis) must be confirmed by counsel
 *   before anything relies on it to send; Phase 2 only records it.
 * - channels: what the ticked wording actually covers — email always
 *   (marketing wording is email-only); phone only when a phone number
 *   was supplied for the service contact.
 */
export function consentLedgerFields(opts: {
  source: string;
  contactConsent: boolean;
  marketingConsent: boolean;
  hasPhone?: boolean;
  now?: Date;
}): ConsentLedgerFields {
  const now = opts.now ?? new Date();
  const channels: string[] = [];
  if (opts.contactConsent || opts.marketingConsent) channels.push('email');
  if (opts.contactConsent && opts.hasPhone) channels.push('phone');
  return {
    consent_source: opts.source,
    consent_text_version: CONSENT_TEXT_VERSION,
    consent_channels: channels,
    marketing_consent_at: opts.marketingConsent ? now.toISOString() : null,
    implied_consent_until: opts.contactConsent ? impliedConsentUntil(now) : null,
  };
}

/** Columns that may not exist until the Phase 2 migration is applied.
 *  consent_at / marketing_consent_at exist on leads already but not on
 *  service_requests / mortgage_clients, so they are strippable too —
 *  the retry only happens after a missing-column error, so on tables
 *  where they exist they are always written. */
export const CONSENT_LEDGER_COLUMNS = [
  'consent_source',
  'consent_text_version',
  'consent_channels',
  'implied_consent_until',
  'consent_at',
  'marketing_consent_at',
] as const;
// contact_consent / marketing_consent are NOT strippable here: they
// already exist on leads + service_requests and must always be
// written. mortgage_clients lacks contact_consent pre-migration; its
// update path strips that one column itself (lib/mortgage-intake.ts).

export function isMissingColumnError(error: unknown): boolean {
  const e = error as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code === 'PGRST204' || e.code === '42703' || e.code === '42P01') return true;
  const msg = String(e.message || '');
  return /column .* does not exist|schema cache|could not find the .* column|relation .* does not exist/i.test(msg);
}

export function stripConsentLedger<T extends Record<string, unknown>>(row: T): Record<string, unknown> {
  const out: Record<string, unknown> = { ...row };
  for (const col of CONSENT_LEDGER_COLUMNS) delete out[col];
  return out;
}

/**
 * Run an insert; if it fails only because Phase 2 ledger columns do
 * not exist yet (migration not applied), retry once without them.
 * Any other error is returned untouched. `usedFallback` tells the
 * caller the ledger fields were dropped. contact_consent /
 * marketing_consent stay in the row — they exist pre-migration on
 * leads + service_requests and are always written.
 */
export async function insertWithConsentFallback<R extends { error: unknown }>(
  row: Record<string, unknown>,
  insert: (row: Record<string, unknown>) => Promise<R>,
): Promise<R & { usedFallback: boolean }> {
  const first = await insert(row);
  if (!first.error || !isMissingColumnError(first.error)) {
    return { ...first, usedFallback: false };
  }
  const retry = await insert(stripConsentLedger(row));
  return { ...retry, usedFallback: true };
}
