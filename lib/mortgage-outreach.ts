// lib/mortgage-outreach.ts — FRONTEND data layer for the Phase 3
// newsletter + realtor nurture pages (spec §6/§7).
//
// Server use ONLY: service-role client, every function scoped by the
// brokerId argument — the caller must have already established broker
// ownership (getBrokerForUser).
//
// The backend agent owns lib/mortgage-newsletter.ts (recipient
// listing + the send scripts) and the migrations for
// mortgage_newsletter_editions / mortgage_drip_audience /
// mortgage_drip_editions. This file is the UI's read/write layer
// against those tables, written to the contract in the Phase 2/3
// task — at integration the backend lib can take over the recipient
// queries; the UI never sends anything (approve only flips
// draft -> approved; the send scripts are the only senders).
//
// Graceful degradation: until the Phase 2/3 migration lands, the
// tables do not exist. List reads then return [] (the pages render
// their empty states); writes fail honestly with a "not ready yet"
// error instead of inventing rows.

import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser } from './mortgage-crm';
import { serviceRoleClient } from './supabase';

/* ------------------------------------------------------------ auth */

export async function outreachBrokerFromCookies(): Promise<{ brokerId: string; displayName: string } | null> {
  const cookieStore = await cookies();
  const sb = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Swallow when cookies cannot be set from this handler.
          }
        },
      },
    },
  );
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return null;
  return getBrokerForUser(user.id);
}

function outreachClient() {
  const sb = serviceRoleClient();
  if (!sb) {
    throw new Error('Mortgage outreach: SUPABASE_SERVICE_ROLE_KEY is not configured — server data access is unavailable.');
  }
  return sb;
}

/** True when a Supabase error means the table is not there yet. */
export function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === '42P01' || /does not exist/i.test(error.message ?? '');
}

export const OUTREACH_NOT_READY =
  'Newsletter and nurture storage is not ready yet — the Phase 2/3 tables have not been created. Nothing was saved.';

/* ------------------------------------------------------- newsletter */

export interface NewsletterEditionRow {
  id: string;
  subject: string;
  marketNote: string | null;
  launchRef: string | null;
  body: string;
  status: 'draft' | 'approved' | 'sent';
  approvedBy: string | null;
  approvedAt: string | null;
  sentAt: string | null;
  recipientCount: number | null;
  createdAt: string;
}

function mapNewsletterEdition(row: Record<string, unknown>): NewsletterEditionRow {
  return {
    id: String(row.id),
    subject: String(row.subject ?? ''),
    marketNote: (row.market_note as string | null) ?? null,
    launchRef: (row.launch_ref as string | null) ?? null,
    body: String(row.body ?? ''),
    status: (row.status as NewsletterEditionRow['status']) ?? 'draft',
    approvedBy: (row.approved_by as string | null) ?? null,
    approvedAt: (row.approved_at as string | null) ?? null,
    sentAt: (row.sent_at as string | null) ?? null,
    recipientCount: (row.recipient_count as number | null) ?? null,
    createdAt: String(row.created_at ?? ''),
  };
}

const NEWSLETTER_COLUMNS =
  'id, broker_id, subject, market_note, launch_ref, body, status, approved_by, approved_at, sent_at, recipient_count, created_at';

export async function listNewsletterEditions(brokerId: string): Promise<NewsletterEditionRow[]> {
  const sb = outreachClient();
  const { data, error } = await sb
    .from('mortgage_newsletter_editions')
    .select(NEWSLETTER_COLUMNS)
    .eq('broker_id', brokerId)
    .order('created_at', { ascending: false });
  if (error) {
    if (isMissingTableError(error)) return [];
    throw new Error(`Mortgage newsletter: list failed: ${error.message}`);
  }
  return ((data ?? []) as Record<string, unknown>[]).map(mapNewsletterEdition);
}

export async function createNewsletterEdition(
  brokerId: string,
  input: { subject: string; marketNote: string | null; launchRef: string | null; body: string },
): Promise<NewsletterEditionRow> {
  const sb = outreachClient();
  const { data, error } = await sb
    .from('mortgage_newsletter_editions')
    .insert({
      broker_id: brokerId,
      subject: input.subject,
      market_note: input.marketNote,
      launch_ref: input.launchRef,
      body: input.body,
      status: 'draft',
    })
    .select(NEWSLETTER_COLUMNS)
    .single();
  if (error) {
    if (isMissingTableError(error)) throw new Error(OUTREACH_NOT_READY);
    throw new Error(`Mortgage newsletter: create failed: ${error.message}`);
  }
  return mapNewsletterEdition(data as Record<string, unknown>);
}

export async function approveNewsletterEdition(
  brokerId: string,
  editionId: string,
  approverId: string,
): Promise<NewsletterEditionRow | null> {
  const sb = outreachClient();
  const { data, error } = await sb
    .from('mortgage_newsletter_editions')
    .update({ status: 'approved', approved_by: approverId, approved_at: new Date().toISOString() })
    .eq('broker_id', brokerId)
    .eq('id', editionId)
    .eq('status', 'draft')
    .select(NEWSLETTER_COLUMNS)
    .maybeSingle();
  if (error) {
    if (isMissingTableError(error)) throw new Error(OUTREACH_NOT_READY);
    throw new Error(`Mortgage newsletter: approve failed: ${error.message}`);
  }
  if (!data) return null;
  return mapNewsletterEdition(data as Record<string, unknown>);
}

/* ---------------------------------------------------------- nurture */

export interface DripAudienceRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  kind: string;
  marketingConsent: boolean;
  consentAt: string | null;
  source: string | null;
  createdAt: string;
}

function mapDripAudience(row: Record<string, unknown>): DripAudienceRow {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    email: String(row.email ?? ''),
    phone: (row.phone as string | null) ?? null,
    kind: String(row.kind ?? 'realtor'),
    marketingConsent: row.marketing_consent === true,
    consentAt: (row.consent_at as string | null) ?? null,
    source: (row.source as string | null) ?? null,
    createdAt: String(row.created_at ?? ''),
  };
}

const AUDIENCE_COLUMNS = 'id, broker_id, name, email, phone, kind, marketing_consent, consent_at, source, created_at';

export async function listNurtureAudience(brokerId: string): Promise<DripAudienceRow[]> {
  const sb = outreachClient();
  const { data, error } = await sb
    .from('mortgage_drip_audience')
    .select(AUDIENCE_COLUMNS)
    .eq('broker_id', brokerId)
    .order('created_at', { ascending: false });
  if (error) {
    if (isMissingTableError(error)) return [];
    throw new Error(`Mortgage nurture: audience list failed: ${error.message}`);
  }
  return ((data ?? []) as Record<string, unknown>[]).map(mapDripAudience);
}

export async function addNurtureRealtor(
  brokerId: string,
  input: { name: string; email: string; phone: string | null },
): Promise<DripAudienceRow> {
  const sb = outreachClient();
  const { data, error } = await sb
    .from('mortgage_drip_audience')
    .insert({
      broker_id: brokerId,
      name: input.name,
      email: input.email,
      phone: input.phone,
      kind: 'realtor',
      // Consent is explicit and timestamped at enrolment — the route
      // rejects the call unless marketingConsent === true. Never
      // defaulted true anywhere.
      marketing_consent: true,
      consent_at: new Date().toISOString(),
      source: 'manual',
    })
    .select(AUDIENCE_COLUMNS)
    .single();
  if (error) {
    if (isMissingTableError(error)) throw new Error(OUTREACH_NOT_READY);
    throw new Error(`Mortgage nurture: add realtor failed: ${error.message}`);
  }
  return mapDripAudience(data as Record<string, unknown>);
}

export interface DripEditionRow {
  id: string;
  subject: string;
  body: string;
  status: 'draft' | 'approved' | 'sent';
  approvedBy: string | null;
  approvedAt: string | null;
  sentAt: string | null;
  recipientCount: number | null;
  createdAt: string;
}

function mapDripEdition(row: Record<string, unknown>): DripEditionRow {
  return {
    id: String(row.id),
    subject: String(row.subject ?? ''),
    body: String(row.body ?? ''),
    status: (row.status as DripEditionRow['status']) ?? 'draft',
    approvedBy: (row.approved_by as string | null) ?? null,
    approvedAt: (row.approved_at as string | null) ?? null,
    sentAt: (row.sent_at as string | null) ?? null,
    recipientCount: (row.recipient_count as number | null) ?? null,
    createdAt: String(row.created_at ?? ''),
  };
}

const DRIP_EDITION_COLUMNS =
  'id, broker_id, subject, body, status, approved_by, approved_at, sent_at, recipient_count, created_at';

export async function listNurtureEditions(brokerId: string): Promise<DripEditionRow[]> {
  const sb = outreachClient();
  const { data, error } = await sb
    .from('mortgage_drip_editions')
    .select(DRIP_EDITION_COLUMNS)
    .eq('broker_id', brokerId)
    .order('created_at', { ascending: false });
  if (error) {
    if (isMissingTableError(error)) return [];
    throw new Error(`Mortgage nurture: edition list failed: ${error.message}`);
  }
  return ((data ?? []) as Record<string, unknown>[]).map(mapDripEdition);
}

export async function createNurtureEdition(
  brokerId: string,
  input: { subject: string; body: string },
): Promise<DripEditionRow> {
  const sb = outreachClient();
  const { data, error } = await sb
    .from('mortgage_drip_editions')
    .insert({ broker_id: brokerId, subject: input.subject, body: input.body, status: 'draft' })
    .select(DRIP_EDITION_COLUMNS)
    .single();
  if (error) {
    if (isMissingTableError(error)) throw new Error(OUTREACH_NOT_READY);
    throw new Error(`Mortgage nurture: create failed: ${error.message}`);
  }
  return mapDripEdition(data as Record<string, unknown>);
}

export async function approveNurtureEdition(
  brokerId: string,
  editionId: string,
  approverId: string,
): Promise<DripEditionRow | null> {
  const sb = outreachClient();
  const { data, error } = await sb
    .from('mortgage_drip_editions')
    .update({ status: 'approved', approved_by: approverId, approved_at: new Date().toISOString() })
    .eq('broker_id', brokerId)
    .eq('id', editionId)
    .eq('status', 'draft')
    .select(DRIP_EDITION_COLUMNS)
    .maybeSingle();
  if (error) {
    if (isMissingTableError(error)) throw new Error(OUTREACH_NOT_READY);
    throw new Error(`Mortgage nurture: approve failed: ${error.message}`);
  }
  if (!data) return null;
  return mapDripEdition(data as Record<string, unknown>);
}
