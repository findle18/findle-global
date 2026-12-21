// lib/mortgage-messages.ts — follow-up Outbox + thread data access
// (Phase 1, preview only; Phases 2 + 3 added 2026-12-01: review /
// birthday / annual kinds and the SMS half of the thread).
// Server use ONLY: service-role client,
// every function scoped by the brokerId argument — the caller must
// have already established broker ownership (getBrokerForUser).
//
// THE APPROVAL GATE, enforced here and in the delivery script:
// - A message row is born 'draft'. It can be edited while draft.
// - approveMessage() flips draft -> approved (and only draft ->
//   approved). No other transition approves.
// - NOTHING in the web app sends a message. There is no send code
//   path in the app at all — the delivery script
//   (mortgage_message_delivery.py) is the only sender, and it only
//   ever acts on rows whose status is 'approved'.
// - A sent row is written back by the delivery script only
//   (status 'sent' + sent_at + wa_message_id), never by the UI.
//
// Thread history comes from public.whatsapp_messages (the webhook
// inbox, in + out rows matched by phone last-10) PLUS
// public.mortgage_sms_messages (the Twilio webhook inbox + delivery
// backfill, same last-10 match) — the two channels merge into one
// thread in getMortgageThread. Drafts live only in
// mortgage_messages and never appear in the thread until sent.

import { serviceRoleClient } from './supabase';
import { phoneKey } from './whatsapp-webhook';

export type MortgageMessageChannel = 'whatsapp' | 'sms';
export type MortgageMessageKind =
  | 'first_reply'
  | 'qualification'
  | 'renewal_120'
  | 'renewal_90'
  | 'renewal_60'
  | 'renewal_30'
  | 'manual'
  | 'template'
  | 'review'
  | 'birthday'
  | 'annual';
export type MortgageMessageStatus = 'draft' | 'approved' | 'sent' | 'failed' | 'superseded';

export interface MortgageMessageRow {
  id: string;
  clientId: string;
  channel: MortgageMessageChannel;
  kind: MortgageMessageKind;
  body: string;
  status: MortgageMessageStatus;
  templateName: string | null;
  templateHook: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  sentAt: string | null;
  waMessageId: string | null;
  deliveryError: string | null;
  createdAt: string;
}

export interface ThreadMessageRow {
  id: string;
  channel: 'whatsapp' | 'sms';
  direction: 'in' | 'out';
  body: string | null;
  messageType: string;
  status: string;
  at: string;
}

/** Marketing-touch kinds (spec §6 cadence rule): review, birthday, annual. */
export const MARKETING_TOUCH_KINDS: readonly string[] = ['review', 'birthday', 'annual'];

/**
 * Cadence rule (spec §6), pure: max one marketing touch per client
 * per calendar month. True when any live (draft / approved / sent)
 * marketing-touch row for the client was created in the same
 * YYYY-MM as `now`. The Python reactivation generator mirrors this
 * (touched_this_month) — keep the two in step.
 */
export function hasMarketingTouchThisMonth(
  rows: { kind: string; status: string; createdAt: string }[],
  now: Date = new Date(),
): boolean {
  const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  return rows.some(
    (r) =>
      MARKETING_TOUCH_KINDS.includes(r.kind) &&
      (r.status === 'draft' || r.status === 'approved' || r.status === 'sent') &&
      typeof r.createdAt === 'string' &&
      r.createdAt.slice(0, 7) === month,
  );
}

export interface BrokerSettings {
  brokerId: string;
  displayName: string;
  bookingUrl: string | null;
}

function serviceClient() {
  const sb = serviceRoleClient();
  if (!sb) {
    throw new Error(
      'Mortgage messages: SUPABASE_SERVICE_ROLE_KEY is not configured — server data access is unavailable.',
    );
  }
  return sb;
}

function mapMessageRow(row: Record<string, unknown>): MortgageMessageRow {
  return {
    id: String(row.id),
    clientId: String(row.client_id),
    channel: (row.channel as MortgageMessageChannel) ?? 'whatsapp',
    kind: (row.kind as MortgageMessageKind) ?? 'manual',
    body: String(row.body ?? ''),
    status: (row.status as MortgageMessageStatus) ?? 'draft',
    templateName: (row.template_name as string | null) ?? null,
    templateHook: (row.template_hook as string | null) ?? null,
    approvedBy: (row.approved_by as string | null) ?? null,
    approvedAt: (row.approved_at as string | null) ?? null,
    sentAt: (row.sent_at as string | null) ?? null,
    waMessageId: (row.wa_message_id as string | null) ?? null,
    deliveryError: (row.delivery_error as string | null) ?? null,
    createdAt: String(row.created_at ?? ''),
  };
}

const MESSAGE_COLUMNS =
  'id, client_id, channel, kind, body, status, template_name, template_hook, approved_by, approved_at, sent_at, wa_message_id, delivery_error, created_at';

/**
 * The broker's Outbox: drafts + approved rows awaiting the delivery
 * run, newest first. Sent/failed/superseded rows are the send log,
 * not the Outbox.
 */
export async function listOutbox(brokerId: string): Promise<MortgageMessageRow[]> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_messages')
    .select(MESSAGE_COLUMNS)
    .eq('broker_id', brokerId)
    .in('status', ['draft', 'approved'])
    .order('created_at', { ascending: false });
  if (error) throw new Error(`Mortgage messages: outbox read failed: ${error.message}`);
  return ((data ?? []) as Record<string, unknown>[]).map(mapMessageRow);
}

/** Recent send log for the broker: sent + failed rows, newest first. */
export async function listSendLog(brokerId: string, limit = 50): Promise<MortgageMessageRow[]> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_messages')
    .select(MESSAGE_COLUMNS)
    .eq('broker_id', brokerId)
    .in('status', ['sent', 'failed'])
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Mortgage messages: send-log read failed: ${error.message}`);
  return ((data ?? []) as Record<string, unknown>[]).map(mapMessageRow);
}

/** Every message row on one client file, newest first. */
export async function listMessagesForClient(
  brokerId: string,
  clientId: string,
): Promise<MortgageMessageRow[]> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_messages')
    .select(MESSAGE_COLUMNS)
    .eq('broker_id', brokerId)
    .eq('client_id', clientId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(`Mortgage messages: client message read failed: ${error.message}`);
  return ((data ?? []) as Record<string, unknown>[]).map(mapMessageRow);
}

/** One message row for the owning broker, or null. */
export async function getMortgageMessage(
  brokerId: string,
  messageId: string,
): Promise<MortgageMessageRow | null> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_messages')
    .select(MESSAGE_COLUMNS)
    .eq('broker_id', brokerId)
    .eq('id', messageId)
    .maybeSingle();
  if (error) throw new Error(`Mortgage messages: message read failed: ${error.message}`);
  if (!data) return null;
  return mapMessageRow(data as Record<string, unknown>);
}

/**
 * Create a DRAFT. Drafts never send on creation — status is always
 * 'draft' here, whatever the caller passes.
 */
export async function createDraft(
  brokerId: string,
  clientId: string,
  input: {
    channel: MortgageMessageChannel;
    kind: MortgageMessageKind;
    body: string;
    templateName?: string | null;
    templateHook?: string | null;
  },
): Promise<MortgageMessageRow> {
  const sb = serviceClient();
  const body = input.body.trim();
  if (!body) throw new Error('Draft body must not be empty.');
  if (body.length > 4000) throw new Error('Draft body is too long (max 4000 characters).');
  const { data, error } = await sb
    .from('mortgage_messages')
    .insert({
      broker_id: brokerId,
      client_id: clientId,
      channel: input.channel,
      kind: input.kind,
      body,
      status: 'draft',
      template_name: input.templateName ?? null,
      template_hook: input.templateHook ?? null,
    })
    .select(MESSAGE_COLUMNS)
    .single();
  if (error || !data) throw new Error(`Mortgage messages: draft create failed: ${error?.message ?? 'no row'}`);
  return mapMessageRow(data as Record<string, unknown>);
}

/** Edit a draft's body. Only drafts can be edited — approved, sent, failed and superseded rows are frozen. */
export async function updateDraftBody(
  brokerId: string,
  messageId: string,
  body: string,
): Promise<MortgageMessageRow | null> {
  const sb = serviceClient();
  const trimmed = body.trim();
  if (!trimmed) throw new Error('Draft body must not be empty.');
  if (trimmed.length > 4000) throw new Error('Draft body is too long (max 4000 characters).');
  const { data, error } = await sb
    .from('mortgage_messages')
    .update({ body: trimmed })
    .eq('broker_id', brokerId)
    .eq('id', messageId)
    .eq('status', 'draft')
    .select(MESSAGE_COLUMNS)
    .maybeSingle();
  if (error) throw new Error(`Mortgage messages: draft edit failed: ${error.message}`);
  if (!data) return null;
  return mapMessageRow(data as Record<string, unknown>);
}

/**
 * Approve a draft — the ONLY approval transition (draft -> approved).
 * Returns null when the row is not a draft owned by this broker, so a
 * second approval, or approval of a sent/failed row, is refused.
 */
export async function approveDraft(
  brokerId: string,
  messageId: string,
  approverUserId: string,
): Promise<MortgageMessageRow | null> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_messages')
    .update({
      status: 'approved',
      approved_by: approverUserId,
      approved_at: new Date().toISOString(),
    })
    .eq('broker_id', brokerId)
    .eq('id', messageId)
    .eq('status', 'draft')
    .select(MESSAGE_COLUMNS)
    .maybeSingle();
  if (error) throw new Error(`Mortgage messages: approve failed: ${error.message}`);
  if (!data) return null;
  return mapMessageRow(data as Record<string, unknown>);
}

/** Take over a draft or approved row: mark it superseded so it can never send. The broker then writes their own message. */
export async function supersedeDraft(
  brokerId: string,
  messageId: string,
): Promise<MortgageMessageRow | null> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_messages')
    .update({ status: 'superseded' })
    .eq('broker_id', brokerId)
    .eq('id', messageId)
    .in('status', ['draft', 'approved'])
    .select(MESSAGE_COLUMNS)
    .maybeSingle();
  if (error) throw new Error(`Mortgage messages: supersede failed: ${error.message}`);
  if (!data) return null;
  return mapMessageRow(data as Record<string, unknown>);
}

/** The broker's booking link + display name (mortgage_brokers row). */
export async function getBrokerSettings(brokerId: string): Promise<BrokerSettings> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_brokers')
    .select('id, display_name, booking_url')
    .eq('id', brokerId)
    .maybeSingle();
  if (error) throw new Error(`Mortgage messages: broker settings read failed: ${error.message}`);
  if (!data) throw new Error('Mortgage messages: broker row not found.');
  return {
    brokerId: String((data as Record<string, unknown>).id),
    displayName: String((data as Record<string, unknown>).display_name ?? ''),
    bookingUrl: ((data as Record<string, unknown>).booking_url as string | null) ?? null,
  };
}

/**
 * Set the broker's booking link (their own row only). A blank value
 * clears it. The value must be an http(s) URL when present — the
 * draft engine puts it verbatim into follow-up copy.
 */
export async function updateBrokerBookingUrl(
  brokerId: string,
  url: string | null,
): Promise<BrokerSettings> {
  const sb = serviceClient();
  const cleaned = (url ?? '').trim() || null;
  if (cleaned !== null && !/^https?:\/\/\S+$/.test(cleaned)) {
    throw new Error('Booking link must be a full http(s) URL.');
  }
  const { data, error } = await sb
    .from('mortgage_brokers')
    .update({ booking_url: cleaned })
    .eq('id', brokerId)
    .select('id, display_name, booking_url')
    .maybeSingle();
  if (error || !data) throw new Error(`Mortgage messages: booking link save failed: ${error?.message ?? 'no row'}`);
  return {
    brokerId: String((data as Record<string, unknown>).id),
    displayName: String((data as Record<string, unknown>).display_name ?? ''),
    bookingUrl: ((data as Record<string, unknown>).booking_url as string | null) ?? null,
  };
}

/**
 * Thread history for one client: WhatsApp inbox rows (in + out)
 * whose wa_id matches the client's phone by last-10 digits, PLUS
 * SMS rows from mortgage_sms_messages matched the same way (Phase 2,
 * spec §8) — oldest first, both channels merged by time. The match
 * is by the broker's own client's phone number, so a broker can only
 * ever see threads for their own files. Reactions and bare
 * acknowledgements stay in the store but read as their stored body
 * text — the UI labels the type.
 */
export async function getMortgageThread(
  brokerId: string,
  clientId: string,
): Promise<{ phone: string | null; messages: ThreadMessageRow[] }> {
  const sb = serviceClient();
  const { data: client, error: clientError } = await sb
    .from('mortgage_clients')
    .select('phone')
    .eq('broker_id', brokerId)
    .eq('id', clientId)
    .maybeSingle();
  if (clientError) throw new Error(`Mortgage messages: thread client read failed: ${clientError.message}`);
  const phone = (client as Record<string, unknown> | null)?.phone as string | null;
  const key = phoneKey(phone);
  if (!key) return { phone: phone ?? null, messages: [] };
  const { data, error } = await sb
    .from('whatsapp_messages')
    .select('wa_message_id, direction, body, message_type, status, wa_timestamp, wa_id')
    .eq('direction', 'in')
    .order('wa_timestamp', { ascending: true })
    .limit(500);
  if (error) throw new Error(`Mortgage messages: thread read failed: ${error.message}`);
  const rows = ((data ?? []) as Record<string, unknown>[]).filter(
    (r) => phoneKey(String(r.wa_id ?? '')) === key,
  );
  // Outbound rows the delivery script backfilled for this client land
  // in the same table with direction 'out' — fetch them too so the
  // thread shows both sides. (Filtered by the same phone key.)
  const { data: outData, error: outError } = await sb
    .from('whatsapp_messages')
    .select('wa_message_id, direction, body, message_type, status, wa_timestamp, wa_id')
    .eq('direction', 'out')
    .order('wa_timestamp', { ascending: true })
    .limit(500);
  if (outError) throw new Error(`Mortgage messages: thread outbox read failed: ${outError.message}`);
  const outRows = ((outData ?? []) as Record<string, unknown>[]).filter(
    (r) => phoneKey(String(r.wa_id ?? '')) === key,
  );
  // SMS half of the thread (Phase 2): inbound rows from the Twilio
  // webhook + outbound rows the delivery script backfilled, matched
  // by the same last-10 phone key, both directions.
  const { data: smsData, error: smsError } = await sb
    .from('mortgage_sms_messages')
    .select('id, direction, body, twilio_sid, received_at, phone')
    .order('received_at', { ascending: true })
    .limit(500);
  if (smsError) throw new Error(`Mortgage messages: thread SMS read failed: ${smsError.message}`);
  const smsRows = ((smsData ?? []) as Record<string, unknown>[]).filter(
    (r) => phoneKey(String(r.phone ?? '')) === key,
  );
  const waRows: ThreadMessageRow[] = [...rows, ...outRows].map((r) => ({
    id: String(r.wa_message_id ?? ''),
    channel: 'whatsapp' as const,
    direction: (r.direction === 'out' ? 'out' : 'in') as 'in' | 'out',
    body: (r.body as string | null) ?? null,
    messageType: String(r.message_type ?? 'unknown'),
    status: String(r.status ?? ''),
    at: String(r.wa_timestamp ?? ''),
  }));
  const smsThreadRows: ThreadMessageRow[] = smsRows.map((r) => ({
    id: String(r.id ?? ''),
    channel: 'sms' as const,
    direction: (r.direction === 'out' ? 'out' : 'in') as 'in' | 'out',
    body: (r.body as string | null) ?? null,
    messageType: 'sms',
    status: (r.twilio_sid as string | null) ? 'sent' : '',
    at: String(r.received_at ?? ''),
  }));
  const merged: ThreadMessageRow[] = [...waRows, ...smsThreadRows].sort((a, b) =>
    a.at < b.at ? -1 : a.at > b.at ? 1 : 0,
  );
  return { phone: phone ?? null, messages: merged };
}

/** True when the client has an inbound WhatsApp message in the last 24h — the free-form window is open. */
export function threadWindowOpen(messages: ThreadMessageRow[], now: Date = new Date()): boolean {
  const cutoff = now.getTime() - 24 * 60 * 60 * 1000;
  return messages.some((m) => m.direction === 'in' && new Date(m.at).getTime() >= cutoff);
}
