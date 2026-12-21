// lib/crm-phase5.ts — Findle CRM Phase 5 (Deals and builders, Dec 3, 2026).
// Pure logic: allocation statuses, worksheet flow, deposit math/reminders,
// release-alert matching, listing health, commission status, builder
// pending-update validation. No I/O, no sends.
//
// Gates (Sam, Dec 3 2026): preview only. Release alerts and deposit
// reminders are dry-run/draft records only — nothing is sent to buyers or
// builders. E-sign is gated OFF (no Dropbox Sign / DocuSign account
// connected); documents are uploaded/tracked privately, never sent for
// signature. Builder-submitted updates land as PENDING review and never
// auto-publish to the public site. Commission is private CRM only, rates
// entered per deal, never prefilled or invented.
import { isDoNotContact, type CrmContact, type CrmConsent } from './crm-phase2';
import { consentVerdict } from './crm-phase3';

export const PHASE5_MARKER = 'crm-phase5-deals-builders-v1';
export const DEAL_DOCS_BUCKET = 'deal-documents';

export const ESIGN_GATE_COPY =
  'E-sign is gated OFF — no Dropbox Sign or DocuSign account is connected. ' +
  'Worksheets, APS, amendments and referral forms can be uploaded and tracked ' +
  'privately here, but nothing is sent for signature from Findle CRM.';

export const ALERT_GATE_COPY =
  'Release alerts and deposit reminders are dry-run records only in Phase 5. ' +
  'Nothing is sent to buyers or builders; each record shows the consent and ' +
  'channel state it would use when live sends are unlocked in a future phase.';

// --- Allocation tracker -------------------------------------------------------
export const UNIT_STATUSES = ['available', 'held', 'worksheet_in', 'allocated', 'sold'] as const;
export type UnitStatus = (typeof UNIT_STATUSES)[number];
export const UNIT_STATUS_LABELS: Record<UnitStatus, string> = {
  available: 'Available', held: 'Held', worksheet_in: 'Worksheet in',
  allocated: 'Allocated', sold: 'Sold',
};
export function isUnitStatus(v: unknown): v is UnitStatus {
  return typeof v === 'string' && (UNIT_STATUSES as readonly string[]).includes(v);
}
/** Legacy/free-text unit statuses map onto the brief list; unknown stays null. */
export function normalizeUnitStatus(v: string | null | undefined): UnitStatus | null {
  const s = (v || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (isUnitStatus(s)) return s;
  if (s === 'worksheet' || s === 'worksheet_submitted') return 'worksheet_in';
  if (s === 'reserved') return 'held';
  if (s === 'firm' || s === 'closed') return 'sold';
  return null;
}

export type ProjectUnit = {
  id: string; project_id: string | null; unit_label: string | null;
  floor_plan_name: string | null; beds: number | null; baths: number | null;
  sqft_min: number | null; sqft_max: number | null;
  price_cents: number | null; price_basis: string | null;
  verification_state: string | null; status: string | null;
  source: string | null; last_verified_at: string | null;
  released_at: string | null; created_at: string; updated_at: string | null;
};

export type SavedProject = { id: string; contact_id: string | null; project_slug: string | null; created_at: string };
export type UnitWatch = {
  id: string; contact_id: string | null; project_slug: string | null;
  unit_id: string | null; created_at: string;
};

/** Buyers watching a unit: direct unit watches + saved/watched project slug.
 *  Test contacts are returned flagged by the caller via contact lookup;
 *  matching itself never widens beyond watchers/savers. */
export function watcherContactIds(
  unit: Pick<ProjectUnit, 'id'>, projectSlug: string | null,
  watches: UnitWatch[], saved: SavedProject[],
): string[] {
  const ids = new Set<string>();
  for (const w of watches) {
    if (!w.contact_id) continue;
    if (w.unit_id === unit.id) ids.add(w.contact_id);
    else if (!w.unit_id && projectSlug && w.project_slug === projectSlug) ids.add(w.contact_id);
  }
  if (projectSlug) {
    for (const s of saved) if (s.contact_id && s.project_slug === projectSlug) ids.add(s.contact_id);
  }
  return [...ids];
}

// --- Release / price-change alerts (dry-run records only) ---------------------
export type AlertKind = 'unit_release' | 'price_change';
export type AlertPlan = {
  contactId: string; kind: AlertKind; dedupeKey: string;
  status: 'dry_run' | 'skipped_no_consent' | 'skipped_excluded' | 'dry_run_test_proof';
  channel: string; reason: string;
};

/** One dry-run alert record per matched watcher. Consent gate: service
 *  consent required for a would-send; DNC/withdrawn excluded outright;
 *  is_test synthetics get a labelled proof record (nothing can send). */
export function planReleaseAlerts(input: {
  kind: AlertKind; unitId: string; eventKey: string;
  watchers: { contact: CrmContact; consents: CrmConsent[]; leadConsent?: { contact_consent?: boolean | null; marketing_consent?: boolean | null } | null }[];
}): AlertPlan[] {
  return input.watchers.map(({ contact: c, consents, leadConsent }) => {
    const dedupeKey = `${input.kind}:${input.unitId}:${input.eventKey}:${c.id}`;
    const verdict = consentVerdict(c, consents, leadConsent);
    if (isDoNotContact(c) || consents.some((x) => x.withdrawn_at)) {
      return { contactId: c.id, kind: input.kind, dedupeKey, status: 'skipped_excluded' as const, channel: 'none', reason: verdict.reason };
    }
    if (c.is_test) {
      return { contactId: c.id, kind: input.kind, dedupeKey, status: 'dry_run_test_proof' as const, channel: 'dry_run', reason: 'Test contact — labelled dry-run proof record only, excluded from live alerts' };
    }
    if (!verdict.service) {
      return { contactId: c.id, kind: input.kind, dedupeKey, status: 'skipped_no_consent' as const, channel: 'none', reason: 'No service consent on file — alert would not be sent' };
    }
    return { contactId: c.id, kind: input.kind, dedupeKey, status: 'dry_run' as const, channel: 'email_dry_run', reason: 'Service consent on file — dry-run record, nothing sent in Phase 5' };
  });
}

// --- Worksheets + documents -----------------------------------------------------
export const WORKSHEET_STATUSES = [
  'not_started', 'draft', 'submitted', 'builder_replied', 'allocated', 'declined',
] as const;
export type WorksheetStatus = (typeof WORKSHEET_STATUSES)[number];
export const WORKSHEET_LABELS: Record<WorksheetStatus, string> = {
  not_started: 'Not started', draft: 'Draft', submitted: 'Submitted',
  builder_replied: 'Builder replied', allocated: 'Allocated', declined: 'Declined',
};
export function isWorksheetStatus(v: unknown): v is WorksheetStatus {
  return typeof v === 'string' && (WORKSHEET_STATUSES as readonly string[]).includes(v);
}
export function normalizeWorksheetStatus(v: string | null | undefined): WorksheetStatus {
  const s = (v || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  return isWorksheetStatus(s) ? s : 'not_started';
}

export const DOC_TYPES = ['worksheet', 'aps', 'amendment', 'referral', 'other'] as const;
export type DocType = (typeof DOC_TYPES)[number];
export const DOC_TYPE_LABELS: Record<DocType, string> = {
  worksheet: 'Worksheet', aps: 'APS', amendment: 'Amendment',
  referral: 'Referral form', other: 'Other',
};
export function isDocType(v: unknown): v is DocType {
  return typeof v === 'string' && (DOC_TYPES as readonly string[]).includes(v);
}
export const DOC_STATUSES = ['uploaded', 'sent_for_review', 'signed', 'superseded'] as const;
export function isDocStatus(v: unknown): v is (typeof DOC_STATUSES)[number] {
  return typeof v === 'string' && (DOC_STATUSES as readonly string[]).includes(v);
}

// --- Deposit schedules ----------------------------------------------------------
export type DealDeposit = {
  id: string; deal_id: string; label: string; due_date: string;
  amount_cents: number; paid_on: string | null; paid_amount_cents: number | null;
  sort: number | null; reminder_status: string | null;
};

export type DepositSummary = {
  instalmentsCents: number; paidCents: number; outstandingCents: number;
  dealTotalCents: number | null;
  /** Exact cents comparison vs the deal's recorded deposit total. */
  matchesDealTotal: boolean | null; differenceCents: number | null;
  lateCount: number; dueSoonCount: number;
};

/** Sums are per deal, in cents, exact. Collections/options are never
 *  summed into a false total — this only adds this deal's instalments. */
export function depositSummary(
  deposits: DealDeposit[], dealTotalCents: number | null, asOf = new Date(),
): DepositSummary {
  const instalmentsCents = deposits.reduce((s, d) => s + (d.amount_cents || 0), 0);
  const paidCents = deposits.reduce(
    (s, d) => s + (d.paid_on ? (d.paid_amount_cents ?? d.amount_cents ?? 0) : 0), 0);
  const today = asOf.toISOString().slice(0, 10);
  const in7 = new Date(asOf.getTime() + 7 * 86400_000).toISOString().slice(0, 10);
  return {
    instalmentsCents, paidCents,
    outstandingCents: instalmentsCents - paidCents,
    dealTotalCents,
    matchesDealTotal: dealTotalCents == null ? null : instalmentsCents === dealTotalCents,
    differenceCents: dealTotalCents == null ? null : instalmentsCents - dealTotalCents,
    lateCount: deposits.filter((d) => !d.paid_on && d.due_date < today).length,
    dueSoonCount: deposits.filter((d) => !d.paid_on && d.due_date >= today && d.due_date <= in7).length,
  };
}

export type ReminderWindow = '7d' | '1d' | 'late';
/** Reminder window for an unpaid instalment as of a date: exactly the
 *  brief's 7-days-before, 1-day-before, and late flag. */
export function reminderWindow(d: Pick<DealDeposit, 'due_date' | 'paid_on'>, asOf = new Date()): ReminderWindow | null {
  if (d.paid_on) return null;
  const dayMs = 86400_000;
  const due = Date.parse(`${d.due_date}T00:00:00Z`);
  const today = Date.parse(`${asOf.toISOString().slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(due) || Number.isNaN(today)) return null;
  const days = Math.round((due - today) / dayMs);
  if (days < 0) return 'late';
  if (days <= 1) return '1d';
  if (days <= 7) return '7d';
  return null;
}
export function depositReminderKey(depositId: string, window: ReminderWindow, dueDate: string): string {
  return `deposit_reminder:${depositId}:${window}:${dueDate}`;
}

// --- Listing health (real data only) ---------------------------------------------
export type ListingLite = {
  id: string; slug: string | null; title: string | null; developer: string | null;
  city: string | null; price_text: string | null; price_basis: string | null;
  deposit_list: string[] | null; image_url: string | null;
  selling_status: string | null; created_at: string;
};
export type BuilderRow = {
  id: string; name: string; contact_name: string | null; email: string | null;
  phone: string | null; website: string | null; portal_url: string | null;
  projects_count: number | null; with_deposit_count: number | null;
  last_verified_at: string | null; created_at: string;
};

export function listingIssues(l: ListingLite): string[] {
  const issues: string[] = [];
  const price = (l.price_text || '').trim();
  if (!price || /tba|coming soon/i.test(price) || !/\d/.test(price)) issues.push('missing price');
  if (!l.deposit_list || l.deposit_list.length === 0) issues.push('missing deposit');
  if (!l.image_url) issues.push('missing image');
  if (!(l.selling_status || '').trim()) issues.push('missing status');
  return issues;
}

export type BuilderHealth = {
  builder: BuilderRow | null; developerName: string; projects: number;
  missingPrice: number; missingDeposit: number; missingImage: number;
  missingStatus: number; stale: boolean; staleReason: string;
  healthScore: number; // 0-100, share of projects with no issue (stale caps at 90)
};

/** Health per builder from real listing rows. Listings join builders by
 *  normalized developer name; unmatched developers surface with builder=null
 *  so nothing is hidden. Stale = no builder verification on file or >90 days. */
export function builderHealth(
  builders: BuilderRow[], listings: ListingLite[], asOf = new Date(),
): BuilderHealth[] {
  const norm = (s: string | null | undefined) => (s || '').trim().toLowerCase();
  const byDeveloper = new Map<string, ListingLite[]>();
  for (const l of listings) {
    const k = norm(l.developer) || '(no developer)';
    byDeveloper.set(k, [...(byDeveloper.get(k) || []), l]);
  }
  const seen = new Set<string>();
  const rows: BuilderHealth[] = [];
  const make = (builder: BuilderRow | null, name: string, projects: ListingLite[]): BuilderHealth => {
    const count = (issue: string) => projects.filter((l) => listingIssues(l).includes(issue)).length;
    const clean = projects.filter((l) => listingIssues(l).length === 0).length;
    const verifiedAt = builder?.last_verified_at ? Date.parse(builder.last_verified_at) : NaN;
    const stale = !builder || Number.isNaN(verifiedAt) || asOf.getTime() - verifiedAt > 90 * 86400_000;
    let score = projects.length ? Math.round((clean / projects.length) * 100) : 0;
    if (stale) score = Math.min(score, 90);
    return {
      builder, developerName: name, projects: projects.length,
      missingPrice: count('missing price'), missingDeposit: count('missing deposit'),
      missingImage: count('missing image'), missingStatus: count('missing status'),
      stale,
      staleReason: !builder ? 'No builder record for this developer name'
        : Number.isNaN(verifiedAt) ? 'No builder verification date on file'
        : stale ? 'Builder verification older than 90 days' : 'Verified within 90 days',
      healthScore: score,
    };
  };
  for (const b of builders) {
    const k = norm(b.name);
    seen.add(k);
    rows.push(make(b, b.name, byDeveloper.get(k) || []));
  }
  for (const [k, projects] of byDeveloper) {
    if (!seen.has(k)) rows.push(make(null, projects[0]?.developer || k, projects));
  }
  return rows.sort((a, b) => b.projects - a.projects || a.developerName.localeCompare(b.developerName));
}

// --- Builder portal pending updates ----------------------------------------------
export const BUILDER_UPDATE_FIELDS = ['price', 'deposits', 'incentives', 'files', 'status', 'other'] as const;
export type BuilderUpdateField = (typeof BUILDER_UPDATE_FIELDS)[number];
export function isBuilderUpdateField(v: unknown): v is BuilderUpdateField {
  return typeof v === 'string' && (BUILDER_UPDATE_FIELDS as readonly string[]).includes(v);
}

/** A builder update is only ever a pending proposal with source + date.
 *  Approval records Sam's decision; it never writes the public listing. */
export function validateBuilderUpdate(input: {
  field: unknown; proposedValue: string; source: string; sourceDate: string;
}): string | null {
  if (!isBuilderUpdateField(input.field)) return 'Choose what is being updated (price, deposits, incentives, files, status).';
  if (!input.proposedValue.trim()) return 'Proposed value is required — figures are never invented.';
  if (!input.source.trim()) return 'Source is required (builder sheet, portal, email) — recorded with the update.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.sourceDate)) return 'Source date (YYYY-MM-DD) is required.';
  return null;
}

// --- Commission tracker (private CRM only) ----------------------------------------
export type CommissionRow = {
  id: string; deal_id: string | null; builder_id: string | null;
  vertical: string | null; rate_bps: number | null; amount_cents: number | null;
  paid_amount_cents?: number | null; schedule: string | null;
  due_date: string | null; paid_date: string | null; overdue: boolean | null;
  agent_id?: string | null; created_at: string;
};
export type CommissionStatus = 'paid' | 'overdue' | 'due' | 'scheduled';
export function commissionStatus(c: CommissionRow, asOf = new Date()): CommissionStatus {
  if (c.paid_date) return 'paid';
  const today = asOf.toISOString().slice(0, 10);
  if (c.due_date && c.due_date < today) return 'overdue';
  if (c.due_date && c.due_date <= new Date(asOf.getTime() + 30 * 86400_000).toISOString().slice(0, 10)) return 'due';
  return 'scheduled';
}
export function commissionTotals(rows: CommissionRow[], asOf = new Date()) {
  const totals: Record<CommissionStatus, { count: number; cents: number }> = {
    paid: { count: 0, cents: 0 }, overdue: { count: 0, cents: 0 },
    due: { count: 0, cents: 0 }, scheduled: { count: 0, cents: 0 },
  };
  for (const r of rows) {
    const s = commissionStatus(r, asOf);
    totals[s].count += 1;
    totals[s].cents += r.amount_cents || 0;
  }
  return totals;
}
/** Amount from an entered rate × recorded deal price, exact cents rounding.
 *  Only ever computed from figures a person entered — never prefilled. */
export function commissionAmountFromRate(priceCents: number, rateBps: number): number {
  return Math.round((priceCents * rateBps) / 10000);
}
export function formatCents(cents: number | null | undefined): string {
  if (cents == null) return '—';
  return `$${(cents / 100).toLocaleString('en-CA', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
}
