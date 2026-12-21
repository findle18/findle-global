// lib/mortgage-crm.ts — Mortgage CRM (Phase 1, preview only) server
// data-access helpers.
//
// Server use ONLY: these run on the service-role client (which bypasses
// RLS), so every function scopes its queries by the brokerId argument
// it is given — a caller must have already established that the user
// owns that broker id (getBrokerForUser). Client files are broker-only:
// the admin (Sam) gets counts only, via mortgage_admin_counts(), never
// file contents — see getAdminMortgageCounts and the migration
// supabase/migrations/20261127_mortgage_crm.sql.
//
// Patterns follow lib/crm-dashboard.ts (Toronto calendar dates, one
// canonical count) and lib/supabase.ts (isAdmin on app_metadata,
// serviceRoleClient). No broker-compensation wording anywhere.

import { serviceRoleClient, isAdmin } from './supabase';
import { torontoDateOf, addDays } from './crm-dashboard';

export const MORTGAGE_STAGES = [
  'lead',
  'application',
  'submitted',
  'conditions',
  'approval',
  'funded',
] as const;
export type MortgageStage = (typeof MORTGAGE_STAGES)[number];

/** Stages counted as an in-flight file (not a raw lead, not funded). */
export const ACTIVE_MORTGAGE_STAGES: readonly string[] = [
  'application',
  'submitted',
  'conditions',
  'approval',
];

export interface MortgageBroker {
  brokerId: string;
  displayName: string;
}

export interface MortgageClientRow {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  stage: string;
  source: string | null;
  tags: string[];
  propertyPriceCents: number | null;
  downPaymentCents: number | null;
  contractRateBps: number | null;
  amortizationYears: number | null;
  annualIncomeCents: number | null;
  monthlyDebtsCents: number | null;
  isFirstTimeBuyer: boolean;
  isSelfEmployed: boolean;
  // Intake-sheet fields (2026-11-28): filled by the broker or by the
  // client through the shared intake link. All nullable.
  addressText: string | null;
  city: string | null;
  dateOfBirth: string | null;
  employmentType: string | null;
  employer: string | null;
  jobTitle: string | null;
  propertyType: string | null;
  scoreJson: Record<string, unknown>;
  closingDate: string | null;
  rateHoldExpiry: string | null;
  // Follow-up + renewal engine, Phase 1 (2026-12-01): renewal input
  // is entered by the broker (or the client via intake in Phase 2) —
  // never invented. marketing_consent gates every marketing touch.
  renewalDate: string | null;
  mortgageTermYears: number | null;
  lenderName: string | null;
  marketingConsent: boolean;
  marketingConsentAt: string | null;
  reviewAskedAt: string | null;
  // Follow-up + renewal engine, Phase 2 (2026-12-01): funded_at drives
  // the review-ask timing (7 days after funding); review_skipped lets
  // the broker opt a file out of the review ask. Both nullable/absent
  // until the Phase 2 migration lands — the mapper defaults them.
  fundedAt: string | null;
  reviewSkipped: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MortgageDocumentRow {
  id: string;
  clientId: string;
  category: string;
  checklistKey: string;
  fileName: string | null;
  storagePath: string | null;
  extractedText: string | null;
  status: string;
  createdAt: string;
}

export interface MortgageTaskRow {
  id: string;
  clientId: string;
  title: string;
  kind: string;
  dueDate: string | null;
  done: boolean;
  createdAt: string;
}

export interface MortgageNoteRow {
  id: string;
  clientId: string;
  authorId: string | null;
  body: string;
  createdAt: string;
}

export interface MortgageCommissionRow {
  id: string;
  clientId: string;
  lender: string;
  mortgageAmountCents: number;
  rateBps: number | null;
  amountCents: number | null;
  status: string;
  fundedDate: string | null;
  paidDate: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MortgageCommissionTotals {
  expectedTotalCents: number;
  paidTotalCents: number;
  clawbackTotalCents: number;
  count: number;
}

export interface MortgageClientDetail extends MortgageClientRow {
  documents: MortgageDocumentRow[];
  tasks: MortgageTaskRow[];
  notes: MortgageNoteRow[];
  commissions: MortgageCommissionRow[];
}

export interface MortgageTotals {
  totalClients: number;
  activeFiles: number;
  conditionsDue: number;
  fundedVolumeCents: number;
}

export interface MortgageDashboard {
  totals: MortgageTotals;
  byStage: { stage: string; count: number }[];
  last30Days: { date: string; count: number }[];
  commissions: MortgageCommissionTotals;
  conditionsDue: {
    id: string;
    clientId: string;
    clientName: string;
    title: string;
    dueDate: string;
  }[];
}

export interface MortgageAdminCounts {
  totals: MortgageTotals;
  commissions: MortgageCommissionTotals;
  byStage: { stage: string; count: number }[];
  last30Days: { date: string; count: number }[];
}

function serviceClient() {
  const sb = serviceRoleClient();
  if (!sb) {
    throw new Error(
      'Mortgage CRM: SUPABASE_SERVICE_ROLE_KEY is not configured — server data access is unavailable.',
    );
  }
  return sb;
}

function mapCommissionRow(row: Record<string, unknown>): MortgageCommissionRow {
  return {
    id: String(row.id),
    clientId: String(row.client_id),
    lender: String(row.lender ?? ''),
    mortgageAmountCents: (row.mortgage_amount_cents as number) ?? 0,
    rateBps: (row.rate_bps as number | null) ?? null,
    amountCents: (row.amount_cents as number | null) ?? null,
    status: String(row.status ?? 'expected'),
    fundedDate: (row.funded_date as string | null) ?? null,
    paidDate: (row.paid_date as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

function sumCommissionTotals(rows: MortgageCommissionRow[]): MortgageCommissionTotals {
  let expectedTotalCents = 0;
  let paidTotalCents = 0;
  let clawbackTotalCents = 0;
  for (const row of rows) {
    if (row.amountCents === null) continue;
    if (row.status === 'expected') expectedTotalCents += row.amountCents;
    else if (row.status === 'paid') paidTotalCents += row.amountCents;
    else if (row.status === 'clawback') clawbackTotalCents += row.amountCents;
  }
  return { expectedTotalCents, paidTotalCents, clawbackTotalCents, count: rows.length };
}

/**
 * All commission rows for one broker, newest first. The caller must
 * already have established broker ownership (getBrokerForUser).
 */
export async function listMortgageCommissions(
  brokerId: string,
): Promise<MortgageCommissionRow[]> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_commissions')
    .select('*')
    .eq('broker_id', brokerId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(`Mortgage CRM: commission list failed: ${error.message}`);
  return ((data ?? []) as Record<string, unknown>[]).map(mapCommissionRow);
}

/**
 * Commission totals for one broker, summed in code from that broker's
 * own rows (void rows carry no total; null amounts are skipped).
 */
export async function getBrokerCommissionTotals(
  brokerId: string,
): Promise<MortgageCommissionTotals> {
  const rows = await listMortgageCommissions(brokerId);
  return sumCommissionTotals(rows);
}

/**
 * Commission rows on one client file, newest first, for the owning
 * broker (or [] when the file belongs to another broker).
 */
export async function getMortgageCommissionsForClient(
  brokerId: string,
  clientId: string,
): Promise<MortgageCommissionRow[]> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_commissions')
    .select('*')
    .eq('broker_id', brokerId)
    .eq('client_id', clientId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(`Mortgage CRM: commission read failed: ${error.message}`);
  return ((data ?? []) as Record<string, unknown>[]).map(mapCommissionRow);
}

function clientName(first: string | null, last: string | null): string {
  return [first, last].filter(Boolean).join(' ') || '(No name recorded)';
}

function mapClientRow(row: Record<string, unknown>): MortgageClientRow {
  return {
    id: String(row.id),
    firstName: (row.first_name as string | null) ?? null,
    lastName: (row.last_name as string | null) ?? null,
    email: (row.email as string | null) ?? null,
    phone: (row.phone as string | null) ?? null,
    stage: String(row.stage ?? 'lead'),
    source: (row.source as string | null) ?? null,
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    propertyPriceCents: (row.property_price_cents as number | null) ?? null,
    downPaymentCents: (row.down_payment_cents as number | null) ?? null,
    contractRateBps: (row.contract_rate_bps as number | null) ?? null,
    amortizationYears: (row.amortization_years as number | null) ?? null,
    annualIncomeCents: (row.annual_income_cents as number | null) ?? null,
    monthlyDebtsCents: (row.monthly_debts_cents as number | null) ?? null,
    isFirstTimeBuyer: row.is_first_time_buyer === true,
    isSelfEmployed: row.is_self_employed === true,
    addressText: (row.address_text as string | null) ?? null,
    city: (row.city as string | null) ?? null,
    dateOfBirth: (row.date_of_birth as string | null) ?? null,
    employmentType: (row.employment_type as string | null) ?? null,
    employer: (row.employer as string | null) ?? null,
    jobTitle: (row.job_title as string | null) ?? null,
    propertyType: (row.property_type as string | null) ?? null,
    scoreJson:
      row.score_json !== null && typeof row.score_json === 'object'
        ? (row.score_json as Record<string, unknown>)
        : {},
    closingDate: (row.closing_date as string | null) ?? null,
    rateHoldExpiry: (row.rate_hold_expiry as string | null) ?? null,
    renewalDate: (row.renewal_date as string | null) ?? null,
    mortgageTermYears: (row.mortgage_term_years as number | null) ?? null,
    lenderName: (row.lender_name as string | null) ?? null,
    marketingConsent: row.marketing_consent === true,
    marketingConsentAt: (row.marketing_consent_at as string | null) ?? null,
    reviewAskedAt: (row.review_asked_at as string | null) ?? null,
    fundedAt: (row.funded_at as string | null) ?? null,
    reviewSkipped: row.review_skipped === true,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}

/**
 * The broker row for an auth user, or null when the user is not a
 * broker (Nidhi has NO Findle account yet, so this returns null for
 * her until Sam creates her account + broker row — never create auth
 * users from here).
 */
export async function getBrokerForUser(
  userId: string,
): Promise<{ brokerId: string; displayName: string } | null> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_brokers')
    .select('id, display_name')
    .eq('user_id', userId)
    .eq('status', 'active')
    .maybeSingle();
  if (error) throw new Error(`Mortgage CRM: broker lookup failed: ${error.message}`);
  if (!data) return null;
  return { brokerId: String(data.id), displayName: String(data.display_name ?? '') };
}

/**
 * True when the auth user carries the admin role in app_metadata
 * (the repo's existing admin check — lib/supabase.ts isAdmin; never
 * user_metadata, which is user-editable). Admin = Sam
 * (connect@findle.global).
 */
export async function isFindleAdmin(userId: string): Promise<boolean> {
  const sb = serviceClient();
  const { data, error } = await sb.auth.admin.getUserById(userId);
  if (error || !data?.user) return false;
  return isAdmin(data.user);
}

// --- Shared dashboard computation ------------------------------------------
// getBrokerDashboard and getAdminMortgageCounts share these definitions
// so a broker's dashboard and the admin counts can never disagree on
// what a number means (lib/crm-dashboard.ts: one canonical count).

function emptyByStage(): { stage: string; count: number }[] {
  return MORTGAGE_STAGES.map((stage) => ({ stage, count: 0 }));
}

function last30DaysSeries(
  rows: { created_at: string }[],
  today: string,
): { date: string; count: number }[] {
  const byDay = new Map<string, number>();
  for (const row of rows) {
    const d = torontoDateOf(row.created_at);
    byDay.set(d, (byDay.get(d) || 0) + 1);
  }
  const out: { date: string; count: number }[] = [];
  for (let i = 29; i >= 0; i -= 1) {
    const date = addDays(today, -i);
    out.push({ date, count: byDay.get(date) || 0 });
  }
  return out;
}

/**
 * Broker dashboard: totals, by-stage counts, last-30-days arrivals,
 * and the conditions-due list (undone condition tasks due now or
 * overdue, with the client name for the broker's own files only).
 */
export async function getBrokerDashboard(brokerId: string): Promise<{
  totals: { totalClients: number; activeFiles: number; conditionsDue: number; fundedVolumeCents: number };
  byStage: { stage: string; count: number }[];
  last30Days: { date: string; count: number }[];
  commissions: MortgageCommissionTotals;
  conditionsDue: { id: string; clientId: string; clientName: string; title: string; dueDate: string }[];
}> {
  const sb = serviceClient();
  const today = torontoDateOf(new Date().toISOString());
  const nowIso = new Date().toISOString();

  const [commissionTotals, { data: clients, error }] = await Promise.all([
    getBrokerCommissionTotals(brokerId),
    sb
      .from('mortgage_clients')
      .select('id, first_name, last_name, stage, property_price_cents, created_at')
      .eq('broker_id', brokerId),
  ]);
  if (error) throw new Error(`Mortgage CRM: dashboard client read failed: ${error.message}`);
  const rows = (clients ?? []) as Record<string, unknown>[];

  const byStage = emptyByStage();
  let activeFiles = 0;
  let fundedVolumeCents = 0;
  for (const row of rows) {
    const stage = String(row.stage ?? 'lead');
    const bucket = byStage.find((b) => b.stage === stage);
    if (bucket) bucket.count += 1;
    if (ACTIVE_MORTGAGE_STAGES.includes(stage)) activeFiles += 1;
    if (stage === 'funded' && typeof row.property_price_cents === 'number') {
      fundedVolumeCents += row.property_price_cents;
    }
  }

  const { data: tasks, error: taskError } = await sb
    .from('mortgage_tasks')
    .select('id, client_id, title, due_date')
    .eq('broker_id', brokerId)
    .eq('kind', 'condition')
    .eq('done', false)
    .not('due_date', 'is', null)
    .lte('due_date', nowIso)
    .order('due_date', { ascending: true });
  if (taskError) throw new Error(`Mortgage CRM: dashboard task read failed: ${taskError.message}`);
  const taskRows = (tasks ?? []) as Record<string, unknown>[];
  const nameById = new Map<string, string>();
  for (const row of rows) {
    nameById.set(
      String(row.id),
      clientName(row.first_name as string | null, row.last_name as string | null),
    );
  }
  const conditionsDue = taskRows.map((t) => ({
    id: String(t.id),
    clientId: String(t.client_id),
    clientName: nameById.get(String(t.client_id)) ?? '(No name recorded)',
    title: String(t.title ?? ''),
    dueDate: String(t.due_date ?? ''),
  }));

  return {
    totals: {
      totalClients: rows.length,
      activeFiles,
      conditionsDue: conditionsDue.length,
      fundedVolumeCents,
    },
    byStage,
    last30Days: last30DaysSeries(
      rows as { created_at: string }[],
      today,
    ),
    commissions: commissionTotals,
    conditionsDue,
  };
}

/**
 * Admin counts (Sam only): totals + by-stage + last-30-days, served by
 * the SECURITY DEFINER function mortgage_admin_counts() — NO client
 * names or PII, ever. The function itself enforces the admin role; a
 * non-admin call returns { error } and this throws.
 */
export async function getAdminMortgageCounts(): Promise<{
  totals: { totalClients: number; activeFiles: number; conditionsDue: number; fundedVolumeCents: number };
  commissions: MortgageCommissionTotals;
  byStage: { stage: string; count: number }[];
  last30Days: { date: string; count: number }[];
}> {
  const sb = serviceClient();
  const { data, error } = await sb.rpc('mortgage_admin_counts');
  if (error) {
    throw new Error(`Mortgage CRM: admin counts failed: ${error.message}`);
  }
  const result = data as {
    error?: string;
    totals?: MortgageTotals;
    commissions?: MortgageCommissionTotals;
    byStage?: { stage: string; count: number }[];
    last30Days?: { date: string; count: number }[];
  } | null;
  if (!result || result.error) {
    throw new Error(
      `Mortgage CRM: admin counts unavailable: ${result?.error ?? 'empty result'}`,
    );
  }
  const byStage = emptyByStage();
  for (const row of result.byStage ?? []) {
    const bucket = byStage.find((b) => b.stage === row.stage);
    if (bucket) bucket.count = row.count;
  }
  return {
    totals: result.totals ?? {
      totalClients: 0,
      activeFiles: 0,
      conditionsDue: 0,
      fundedVolumeCents: 0,
    },
    // Older deployments of mortgage_admin_counts() predate the
    // commissions aggregate — default to zeros, never to a guess.
    commissions: result.commissions ?? {
      expectedTotalCents: 0,
      paidTotalCents: 0,
      clawbackTotalCents: 0,
      count: 0,
    },
    byStage,
    last30Days: result.last30Days ?? [],
  };
}

/**
 * Client list rows for the broker's people-list table, newest first.
 */
export async function listMortgageClients(
  brokerId: string,
): Promise<MortgageClientRow[]> {
  const sb = serviceClient();
  const { data, error } = await sb
    .from('mortgage_clients')
    .select('*')
    .eq('broker_id', brokerId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(`Mortgage CRM: client list failed: ${error.message}`);
  return ((data ?? []) as Record<string, unknown>[]).map(mapClientRow);
}

/**
 * One full client record (client + documents + tasks + notes) for the
 * owning broker, or null when the client does not exist or belongs to
 * another broker. Notes newest first; tasks undone first, then by due
 * date; documents grouped by category in checklist order.
 */
export async function getMortgageClient(
  brokerId: string,
  clientId: string,
): Promise<MortgageClientDetail | null> {
  const sb = serviceClient();
  const { data: client, error } = await sb
    .from('mortgage_clients')
    .select('*')
    .eq('broker_id', brokerId)
    .eq('id', clientId)
    .maybeSingle();
  if (error) throw new Error(`Mortgage CRM: client read failed: ${error.message}`);
  if (!client) return null;
  const base = mapClientRow(client as Record<string, unknown>);

  const [docs, tasks, notes, commissions] = await Promise.all([
    sb
      .from('mortgage_documents')
      .select('*')
      .eq('broker_id', brokerId)
      .eq('client_id', clientId)
      .order('category', { ascending: true })
      .order('created_at', { ascending: true }),
    sb
      .from('mortgage_tasks')
      .select('*')
      .eq('broker_id', brokerId)
      .eq('client_id', clientId)
      .order('done', { ascending: true })
      .order('due_date', { ascending: true, nullsFirst: false }),
    sb
      .from('mortgage_notes')
      .select('*')
      .eq('broker_id', brokerId)
      .eq('client_id', clientId)
      .order('created_at', { ascending: false }),
    sb
      .from('mortgage_commissions')
      .select('*')
      .eq('broker_id', brokerId)
      .eq('client_id', clientId)
      .order('created_at', { ascending: false }),
  ]);
  if (docs.error) throw new Error(`Mortgage CRM: document read failed: ${docs.error.message}`);
  if (tasks.error) throw new Error(`Mortgage CRM: task read failed: ${tasks.error.message}`);
  if (notes.error) throw new Error(`Mortgage CRM: note read failed: ${notes.error.message}`);
  if (commissions.error) throw new Error(`Mortgage CRM: commission read failed: ${commissions.error.message}`);

  return {
    ...base,
    documents: ((docs.data ?? []) as Record<string, unknown>[]).map((d) => ({
      id: String(d.id),
      clientId: String(d.client_id),
      category: String(d.category ?? ''),
      checklistKey: String(d.checklist_key ?? ''),
      fileName: (d.file_name as string | null) ?? null,
      storagePath: (d.storage_path as string | null) ?? null,
      extractedText: (d.extracted_text as string | null) ?? null,
      status: String(d.status ?? 'missing'),
      createdAt: String(d.created_at ?? ''),
    })),
    tasks: ((tasks.data ?? []) as Record<string, unknown>[]).map((t) => ({
      id: String(t.id),
      clientId: String(t.client_id),
      title: String(t.title ?? ''),
      kind: String(t.kind ?? 'follow_up'),
      dueDate: (t.due_date as string | null) ?? null,
      done: t.done === true,
      createdAt: String(t.created_at ?? ''),
    })),
    notes: ((notes.data ?? []) as Record<string, unknown>[]).map((n) => ({
      id: String(n.id),
      clientId: String(n.client_id),
      authorId: (n.author_id as string | null) ?? null,
      body: String(n.body ?? ''),
      createdAt: String(n.created_at ?? ''),
    })),
    commissions: ((commissions.data ?? []) as Record<string, unknown>[]).map(mapCommissionRow),
  };
}

// --- Renewal board (follow-up + renewal engine, Phase 1) -------------------

export interface RenewalBoardClient {
  id: string;
  clientName: string;
  renewalDate: string;
  daysOut: number;
  lenderName: string | null;
  mortgageTermYears: number | null;
  stage: string;
  openFollowUps: string[];
  draftKinds: string[];
}

export interface RenewalBoard {
  /** Renewals due within 120 / 90 / 60 / 30 days, plus overdue and later. */
  buckets: {
    '120': RenewalBoardClient[];
    '90': RenewalBoardClient[];
    '60': RenewalBoardClient[];
    '30': RenewalBoardClient[];
    overdue: RenewalBoardClient[];
    later: RenewalBoardClient[];
  };
  /** Funded + active files carrying no renewal date — the broker fills these in. */
  noRenewalDateCount: number;
  totalDated: number;
}

/**
 * Renewal board: every client file carrying a renewal_date, bucketed
 * by days until renewal (Toronto dates). Buckets mirror BrokerFlo's
 * 120 / 90 / 60 queues, plus 30 days and overdue. Per client: the
 * open follow-up tasks and the renewal drafts already waiting, so the
 * broker sees the next action without opening the file. Files with no
 * renewal date are counted, never placed in a bucket — a renewal date
 * is never guessed.
 */
export async function getRenewalBoard(brokerId: string): Promise<RenewalBoard> {
  const sb = serviceClient();
  const today = torontoDateOf(new Date().toISOString());
  const { data, error } = await sb
    .from('mortgage_clients')
    .select(
      'id, first_name, last_name, stage, renewal_date, lender_name, mortgage_term_years',
    )
    .eq('broker_id', brokerId)
    .order('renewal_date', { ascending: true, nullsFirst: false });
  if (error) throw new Error(`Mortgage CRM: renewal board read failed: ${error.message}`);
  const rows = (data ?? []) as Record<string, unknown>[];

  const dated = rows.filter((r) => typeof r.renewal_date === 'string' && r.renewal_date);
  const noRenewalDateCount = rows.length - dated.length;

  const ids = dated.map((r) => String(r.id));
  const [tasksRes, draftsRes] = await Promise.all([
    ids.length > 0
      ? sb
          .from('mortgage_tasks')
          .select('client_id, title')
          .eq('broker_id', brokerId)
          .in('client_id', ids)
          .eq('kind', 'follow_up')
          .eq('done', false)
      : Promise.resolve({ data: [] as Record<string, unknown>[], error: null }),
    ids.length > 0
      ? sb
          .from('mortgage_messages')
          .select('client_id, kind')
          .eq('broker_id', brokerId)
          .in('client_id', ids)
          .eq('status', 'draft')
      : Promise.resolve({ data: [] as Record<string, unknown>[], error: null }),
  ]);
  if (tasksRes.error) throw new Error(`Mortgage CRM: renewal task read failed: ${tasksRes.error.message}`);
  if (draftsRes.error) throw new Error(`Mortgage CRM: renewal draft read failed: ${draftsRes.error.message}`);
  const followUps = new Map<string, string[]>();
  for (const t of (tasksRes.data ?? []) as Record<string, unknown>[]) {
    const key = String(t.client_id);
    const list = followUps.get(key) ?? [];
    list.push(String(t.title ?? ''));
    followUps.set(key, list);
  }
  const drafts = new Map<string, string[]>();
  for (const d of (draftsRes.data ?? []) as Record<string, unknown>[]) {
    const key = String(d.client_id);
    const list = drafts.get(key) ?? [];
    list.push(String(d.kind ?? ''));
    drafts.set(key, list);
  }

  const dayMs = 24 * 60 * 60 * 1000;
  const board: RenewalBoard = {
    buckets: { '120': [], '90': [], '60': [], '30': [], overdue: [], later: [] },
    noRenewalDateCount,
    totalDated: dated.length,
  };
  for (const row of dated) {
    const renewalDate = String(row.renewal_date);
    const daysOut = Math.round(
      (new Date(`${renewalDate}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / dayMs,
    );
    const entry: RenewalBoardClient = {
      id: String(row.id),
      clientName: clientName(row.first_name as string | null, row.last_name as string | null),
      renewalDate,
      daysOut,
      lenderName: (row.lender_name as string | null) ?? null,
      mortgageTermYears: (row.mortgage_term_years as number | null) ?? null,
      stage: String(row.stage ?? 'lead'),
      openFollowUps: followUps.get(String(row.id)) ?? [],
      draftKinds: drafts.get(String(row.id)) ?? [],
    };
    if (daysOut < 0) board.buckets.overdue.push(entry);
    else if (daysOut <= 30) board.buckets['30'].push(entry);
    else if (daysOut <= 60) board.buckets['60'].push(entry);
    else if (daysOut <= 90) board.buckets['90'].push(entry);
    else if (daysOut <= 120) board.buckets['120'].push(entry);
    else board.buckets.later.push(entry);
  }
  return board;
}
