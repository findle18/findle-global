// lib/mortgage-intake.ts — shareable client intake sheet (Nov 28, 2026).
//
// A broker (Nidhi) shares a link per client file; the client opens it on
// their phone, fills in their details, sends them back. Details ONLY —
// there is NO acknowledgment/consent step anywhere (Sam, Nov 28, 2026).
// Phase 2 (Dec 20, 2026, Sam approved consent capture incl. mortgage
// intake): two unticked boxes added — service contact about the file
// (required) + marketing (optional) — flags stored on mortgage_clients.
// Flagged for Sam in the Phase 2 preview report against the Nov 28 note.
//
// Access model: the token IS the credential for exactly one client file.
//   * token: 43 URL-safe characters from crypto.randomBytes(32).
//   * single use: submitting sets submitted_at; a submitted token cannot
//     be used again. Regenerating deletes the old token row.
//   * 30-day expiry from creation.
// The public page and submit route run on the service-role client, which
// bypasses RLS, AFTER validating the token row themselves — the token
// lookup is always scoped to that one row, and the client update is
// always scoped to the token's broker_id + client_id, so a token can
// never touch another file. Brokers manage their own tokens through
// the RLS policies (broker_id = own broker id).
//
// Nothing here invents client data: the form prefills from the file's
// stored values only, and the client edits them. Money is integer cents;
// a missing value is null and shows as blank, never $0. employment_type
// 'self-employed' keeps is_self_employed in step (the document
// checklist keys off it).

import { randomBytes } from 'crypto';
import { serviceRoleClient } from './supabase';
import { consentLedgerFields, isMissingColumnError, stripConsentLedger } from './consent-capture';

/** Intake links live 30 days from creation. */
export const INTAKE_TOKEN_TTL_DAYS = 30;

/** Employment answers with fixed options — rendered as a dropdown. */
export const EMPLOYMENT_TYPES = ['employed', 'self-employed', 'retired', 'other'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  employed: 'Employed',
  'self-employed': 'Self-employed',
  retired: 'Retired',
  other: 'Other',
};
export function isEmploymentType(v: unknown): v is EmploymentType {
  return typeof v === 'string' && (EMPLOYMENT_TYPES as readonly string[]).includes(v);
}

/** Property answers with fixed options — rendered as a dropdown. */
export const PROPERTY_TYPES = [
  'detached',
  'semi-detached',
  'townhouse',
  'condo_apartment',
  'condo_townhouse',
] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];
export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  detached: 'Detached',
  'semi-detached': 'Semi-detached',
  townhouse: 'Townhouse',
  condo_apartment: 'Condo apartment',
  condo_townhouse: 'Condo townhouse',
};
export function isPropertyType(v: unknown): v is PropertyType {
  return typeof v === 'string' && (PROPERTY_TYPES as readonly string[]).includes(v);
}

/** First-time-buyer answer — rendered as a dropdown, never a bare checkbox. */
export const FIRST_TIME_BUYER_OPTIONS = ['yes', 'no'] as const;
export type FirstTimeBuyerOption = (typeof FIRST_TIME_BUYER_OPTIONS)[number];

/* ------------------------------------------------------------ tokens */

export interface MortgageIntakeTokenRow {
  id: string;
  brokerId: string;
  clientId: string;
  token: string;
  expiresAt: string;
  submittedAt: string | null;
  createdAt: string;
}

export type IntakeTokenState = 'none' | 'sent' | 'expired' | 'submitted';

/** The broker-facing state of a link: none / sent / expired / submitted. */
export function intakeTokenState(
  row: MortgageIntakeTokenRow | null,
  now: Date = new Date(),
): IntakeTokenState {
  if (!row) return 'none';
  if (row.submittedAt) return 'submitted';
  if (new Date(row.expiresAt).getTime() <= now.getTime()) return 'expired';
  return 'sent';
}

/**
 * A fresh bearer token: 32 random bytes, URL-safe base64, 43 chars.
 * Never derived from a client id, name, or timestamp.
 */
export function generateIntakeToken(): string {
  return randomBytes(32).toString('base64url');
}

function serviceClient() {
  const sb = serviceRoleClient();
  if (!sb) {
    throw new Error(
      'Mortgage intake: SUPABASE_SERVICE_ROLE_KEY is not configured — server data access is unavailable.',
    );
  }
  return sb;
}

function mapTokenRow(row: Record<string, unknown>): MortgageIntakeTokenRow {
  return {
    id: String(row.id),
    brokerId: String(row.broker_id),
    clientId: String(row.client_id),
    token: String(row.token ?? ''),
    expiresAt: String(row.expires_at ?? ''),
    submittedAt: (row.submitted_at as string | null) ?? null,
    createdAt: String(row.created_at ?? ''),
  };
}

/**
 * The broker's current link for one file (newest), or null when no link
 * was ever created. The caller must already have established broker
 * ownership (getBrokerForUser).
 */
export async function getMortgageIntakeStatus(
  brokerId: string,
  clientId: string,
): Promise<MortgageIntakeTokenRow | null> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_intake_tokens')
    .select('*')
    .eq('broker_id', brokerId)
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Mortgage intake: link read failed: ${error.message}`);
  if (!data) return null;
  return mapTokenRow(data as Record<string, unknown>);
}

/**
 * Create (or regenerate) the intake link for one file. Regenerating
 * deletes every previous token for the file, so an old link stops
 * working the moment the new one exists. Throws when the file does not
 * belong to the broker.
 */
export async function createMortgageIntakeToken(
  brokerId: string,
  clientId: string,
): Promise<MortgageIntakeTokenRow> {
  const sb = serviceClient();
  const { data: client, error: clientError } = await sb
    .from('mortgage_clients')
    .select('id')
    .eq('broker_id', brokerId)
    .eq('id', clientId)
    .maybeSingle();
  if (clientError) throw new Error(`Mortgage intake: file read failed: ${clientError.message}`);
  if (!client) throw new Error('Client file not found.');

  const { error: deleteError } = await sb
    .from('mortgage_intake_tokens')
    .delete()
    .eq('broker_id', brokerId)
    .eq('client_id', clientId);
  if (deleteError) throw new Error(`Mortgage intake: old link removal failed: ${deleteError.message}`);

  const expiresAt = new Date(Date.now() + INTAKE_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
  // A token collision is astronomically unlikely; retry with a fresh
  // token rather than failing the broker's click.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const token = generateIntakeToken();
    const { data, error } = await sb
      .from('mortgage_intake_tokens')
      .insert({ broker_id: brokerId, client_id: clientId, token, expires_at: expiresAt })
      .select('*')
      .single();
    if (!error && data) return mapTokenRow(data as Record<string, unknown>);
    if (error && error.code !== '23505') {
      throw new Error(`Mortgage intake: link creation failed: ${error.message}`);
    }
  }
  throw new Error('Mortgage intake: link creation failed — please try again.');
}

/* ------------------------------------------- public token resolution */

export interface PublicIntakeFile {
  clientId: string;
  brokerName: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  addressText: string | null;
  city: string | null;
  dateOfBirth: string | null;
  employmentType: EmploymentType | null;
  employer: string | null;
  jobTitle: string | null;
  propertyType: PropertyType | null;
  propertyPriceCents: number | null;
  downPaymentCents: number | null;
  annualIncomeCents: number | null;
  monthlyDebtsCents: number | null;
  isFirstTimeBuyer: boolean;
  closingDate: string | null;
  renewalDate: string | null;
}

/**
 * Resolve a public token to its file, or null when the token does not
 * exist. Expiry / submitted state is decided by the caller with
 * intakeTokenState — the token row itself is returned so the page can
 * show the right state without leaking whether a token ever existed.
 */
export async function getPublicIntake(
  token: string,
): Promise<{ tokenRow: MortgageIntakeTokenRow; file: PublicIntakeFile } | null> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_intake_tokens')
    .select('*')
    .eq('token', token)
    .maybeSingle();
  if (error) throw new Error(`Mortgage intake: link lookup failed: ${error.message}`);
  if (!data) return null;
  const tokenRow = mapTokenRow(data as Record<string, unknown>);

  const [clientRes, brokerRes] = await Promise.all([
    sb
      .from('mortgage_clients')
      .select('*')
      .eq('broker_id', tokenRow.brokerId)
      .eq('id', tokenRow.clientId)
      .maybeSingle(),
    sb
      .from('mortgage_brokers')
      .select('display_name')
      .eq('id', tokenRow.brokerId)
      .maybeSingle(),
  ]);
  if (clientRes.error) throw new Error(`Mortgage intake: file read failed: ${clientRes.error.message}`);
  if (!clientRes.data) return null;
  const c = clientRes.data as Record<string, unknown>;
  return {
    tokenRow,
    file: {
      clientId: String(c.id),
      brokerName: String(
        (brokerRes.data as Record<string, unknown> | null)?.display_name ?? 'your mortgage broker',
      ),
      firstName: (c.first_name as string | null) ?? null,
      lastName: (c.last_name as string | null) ?? null,
      email: (c.email as string | null) ?? null,
      phone: (c.phone as string | null) ?? null,
      addressText: (c.address_text as string | null) ?? null,
      city: (c.city as string | null) ?? null,
      dateOfBirth: (c.date_of_birth as string | null) ?? null,
      employmentType: isEmploymentType(c.employment_type) ? (c.employment_type as EmploymentType) : null,
      employer: (c.employer as string | null) ?? null,
      jobTitle: (c.job_title as string | null) ?? null,
      propertyType: isPropertyType(c.property_type) ? (c.property_type as PropertyType) : null,
      propertyPriceCents: (c.property_price_cents as number | null) ?? null,
      downPaymentCents: (c.down_payment_cents as number | null) ?? null,
      annualIncomeCents: (c.annual_income_cents as number | null) ?? null,
      monthlyDebtsCents: (c.monthly_debts_cents as number | null) ?? null,
      isFirstTimeBuyer: c.is_first_time_buyer === true,
      closingDate: (c.closing_date as string | null) ?? null,
      // Phase 2: the client's current mortgage renewal date, optional.
      // The column already exists (Phase 1); the intake sheet is the
      // second source for it (spec §4). Never invented.
      renewalDate: (c.renewal_date as string | null) ?? null,
    },
  };
}

/* --------------------------------------------- payload validation */

/**
 * The validated intake payload, mapped 1:1 onto mortgage_clients
 * columns. Every field the form sends is present: the form prefills
 * from the file, so a submitted value IS the client's current answer —
 * an empty optional field clears the stored value (null), it never
 * silently keeps a stale one.
 */
export interface IntakeClientPatch {
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  address_text: string | null;
  city: string | null;
  date_of_birth: string | null;
  employment_type: EmploymentType | null;
  employer: string | null;
  job_title: string | null;
  property_type: PropertyType | null;
  property_price_cents: number | null;
  down_payment_cents: number | null;
  annual_income_cents: number | null;
  monthly_debts_cents: number | null;
  is_first_time_buyer: boolean;
  is_self_employed: boolean;
  closing_date: string | null;
  renewal_date: string | null;
  // Phase 2 consent flags (mortgage_clients columns; contact_consent /
  // consent_at / ledger arrive with the Phase 2 migration — the submit
  // path strips them pre-migration, marketing flags already exist).
  contact_consent: boolean;
  marketing_consent: boolean;
  consent_at: string;
  marketing_consent_at: string | null;
  consent_source: string;
  consent_text_version: string;
  consent_channels: string[];
  implied_consent_until: string | null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Dollars (string or number from the form) → integer cents. */
export function parseDollarsToCents(v: unknown): number | null | undefined {
  if (v === null || v === undefined || v === '') return null;
  const cleaned = typeof v === 'string' ? v.replace(/[$,\s]/g, '') : v;
  const n = typeof cleaned === 'number' ? cleaned : Number(cleaned);
  if (!Number.isFinite(n) || n < 0 || n >= 100_000_000) return undefined;
  return Math.round(n * 100);
}

/** Strict YYYY-MM-DD calendar date, or null when empty. */
export function parseIntakeDate(v: unknown): string | null | undefined {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v !== 'string' || !DATE_RE.test(v)) return undefined;
  const [y, m, d] = v.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return undefined;
  }
  return v;
}

function optString(v: unknown, maxLen: number): string | null | undefined {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  if (t.length === 0) return null;
  if (t.length > maxLen) return undefined;
  return t;
}

/**
 * Validate the raw JSON body of an intake submission. Returns the
 * client patch on success, or the list of field errors (shown to the
 * client, in plain language) on failure. Nothing is written here.
 */
export function validateIntakePayload(
  body: unknown,
): { ok: true; patch: IntakeClientPatch } | { ok: false; errors: string[] } {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, errors: ['The form could not be read. Please try again.'] };
  }
  const b = body as Record<string, unknown>;
  const errors: string[] = [];

  const firstName = optString(b.firstName, 80);
  if (firstName === undefined || firstName === null) errors.push('First name is required.');
  const lastName = optString(b.lastName, 80);
  if (lastName === undefined || lastName === null) errors.push('Last name is required.');
  const email = optString(b.email, 120);
  if (email === undefined) errors.push('Email address does not look right.');
  else if (email !== null && !EMAIL_RE.test(email)) errors.push('Email address does not look right.');
  const phone = optString(b.phone, 40);
  if (phone === undefined) errors.push('Phone number is too long.');
  const addressText = optString(b.address, 200);
  if (addressText === undefined) errors.push('Address is too long.');
  const city = optString(b.city, 100);
  if (city === undefined) errors.push('City is too long.');
  const employer = optString(b.employer, 120);
  if (employer === undefined) errors.push('Employer name is too long.');
  const jobTitle = optString(b.jobTitle, 120);
  if (jobTitle === undefined) errors.push('Job title is too long.');

  const dateOfBirth = parseIntakeDate(b.dateOfBirth);
  if (dateOfBirth === undefined) {
    errors.push('Date of birth must be a valid date.');
  } else if (dateOfBirth !== null) {
    const [y] = dateOfBirth.split('-').map(Number);
    const today = new Date().toISOString().slice(0, 10);
    if (dateOfBirth > today) errors.push('Date of birth cannot be in the future.');
    else if (y < 1900) errors.push('Date of birth does not look right.');
  }
  const closingDate = parseIntakeDate(b.closingDate);
  if (closingDate === undefined) errors.push('Closing date must be a valid date.');
  const renewalDate = parseIntakeDate(b.renewalDate);
  if (renewalDate === undefined) errors.push('Renewal date must be a valid date.');

  let employmentType: EmploymentType | null = null;
  if (b.employmentType !== null && b.employmentType !== undefined && b.employmentType !== '') {
    if (isEmploymentType(b.employmentType)) employmentType = b.employmentType;
    else errors.push('Employment type is not a valid option.');
  }
  let propertyType: PropertyType | null = null;
  if (b.propertyType !== null && b.propertyType !== undefined && b.propertyType !== '') {
    if (isPropertyType(b.propertyType)) propertyType = b.propertyType;
    else errors.push('Property type is not a valid option.');
  }

  const moneyFields: [unknown, string][] = [
    [b.propertyPrice, 'Property price'],
    [b.downPayment, 'Down payment'],
    [b.annualIncome, 'Annual income'],
    [b.monthlyDebts, 'Monthly debts'],
  ];
  const cents: (number | null)[] = [];
  for (const [v, label] of moneyFields) {
    const parsed = parseDollarsToCents(v);
    if (parsed === undefined) errors.push(`${label} must be a number, zero or more.`);
    else cents.push(parsed);
  }

  // Phase 2: service consent required, marketing optional, strict true.
  const contactConsent = b.contactConsent === true;
  const marketingConsent = b.marketingConsent === true;
  if (!contactConsent) {
    errors.push('Please tick the required box so your mortgage broker may contact you about your mortgage file.');
  }

  let isFirstTimeBuyer = false;
  if (b.firstTimeBuyer === 'yes' || b.firstTimeBuyer === true) isFirstTimeBuyer = true;
  else if (b.firstTimeBuyer === 'no' || b.firstTimeBuyer === false) isFirstTimeBuyer = false;
  else errors.push('First-time buyer must be Yes or No.');

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    patch: {
      first_name: firstName as string,
      last_name: lastName as string,
      email: email ?? null,
      phone: phone ?? null,
      address_text: addressText ?? null,
      city: city ?? null,
      date_of_birth: dateOfBirth ?? null,
      employment_type: employmentType,
      employer: employer ?? null,
      job_title: jobTitle ?? null,
      property_type: propertyType,
      property_price_cents: cents[0] ?? null,
      down_payment_cents: cents[1] ?? null,
      annual_income_cents: cents[2] ?? null,
      monthly_debts_cents: cents[3] ?? null,
      is_first_time_buyer: isFirstTimeBuyer,
      // employment_type is the source of truth; is_self_employed stays
      // in step so the document checklist does not go stale.
      is_self_employed: employmentType === 'self-employed',
      closing_date: closingDate ?? null,
      renewal_date: renewalDate ?? null,
      contact_consent: contactConsent,
      marketing_consent: marketingConsent,
      consent_at: new Date().toISOString(),
      ...consentLedgerFields({
        source: 'mortgage_intake',
        contactConsent,
        marketingConsent,
        hasPhone: Boolean(phone),
      }),
    },
  };
}

/* -------------------------------------------------- submit (public) */

/**
 * Apply a validated intake submission for one token. The token is
 * re-checked here (valid + unexpired + not yet submitted) so a stale
 * form cannot write twice. Writes, in order: the client row (scoped to
 * the token's broker + client), submitted_at on the token, and a
 * timeline note on the file so the broker sees what came back and when.
 */
export async function submitMortgageIntake(
  token: string,
  body: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_intake_tokens')
    .select('*')
    .eq('token', token)
    .maybeSingle();
  if (error) return { ok: false, error: 'The form could not be read. Please try again.' };
  if (!data) return { ok: false, error: 'This link is not valid. Please ask your mortgage broker for a new one.' };
  const tokenRow = mapTokenRow(data as Record<string, unknown>);
  const state = intakeTokenState(tokenRow);
  if (state === 'submitted') {
    return { ok: false, error: 'Your details were already sent for this link. If anything changed, please ask your mortgage broker for a new link.' };
  }
  if (state === 'expired') {
    return { ok: false, error: 'This link has expired. Please ask your mortgage broker for a new one.' };
  }

  const validated = validateIntakePayload(body);
  if (!validated.ok) return { ok: false, error: validated.errors.join(' ') };

  const patch = { ...validated.patch, updated_at: new Date().toISOString() };
  const runUpdate = (row: Record<string, unknown>) =>
    sb.from('mortgage_clients').update(row).eq('broker_id', tokenRow.brokerId).eq('id', tokenRow.clientId);
  let { error: updateError } = await runUpdate(patch as unknown as Record<string, unknown>);
  if (updateError && isMissingColumnError(updateError)) {
    // Phase 2 migration not applied yet: contact_consent / consent_at /
    // ledger columns may not exist. Retry without them — marketing
    // flags (existing columns) and the details still save.
    const stripped = stripConsentLedger(patch as unknown as Record<string, unknown>);
    delete stripped.contact_consent;
    ({ error: updateError } = await runUpdate(stripped));
  }
  if (updateError) return { ok: false, error: 'Your details could not be saved. Please try again.' };

  const { error: markError } = await sb
    .from('mortgage_intake_tokens')
    .update({ submitted_at: new Date().toISOString() })
    .eq('id', tokenRow.id)
    .is('submitted_at', null);
  if (markError) return { ok: false, error: 'Your details could not be saved. Please try again.' };

  const { error: noteError } = await sb.from('mortgage_notes').insert({
    broker_id: tokenRow.brokerId,
    client_id: tokenRow.clientId,
    author_id: null,
    body: 'Client submitted intake details via shared link.',
  });
  if (noteError) return { ok: false, error: 'Your details could not be saved. Please try again.' };

  return { ok: true };
}
