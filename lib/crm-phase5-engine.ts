// lib/crm-phase5-engine.ts — Findle CRM Phase 5 server engine (Dec 3, 2026).
// DRY-RUN / PENDING-REVIEW ONLY: there is deliberately no code path here
// that sends a message to a buyer or builder, sends a document for
// signature (e-sign gated OFF — no provider connected), or publishes a
// builder-submitted update to the public site. Release alerts and deposit
// reminders are logged as deduped crm_notifications records with consent
// state; builder updates land in crm_builder_updates as pending review.
// Commission rows are private CRM only (RLS + actor scoping below).
import { serviceRoleClient } from './supabase';
import type { CrmContact, CrmConsent } from './crm-phase2';
import {
  DEAL_DOCS_BUCKET, commissionAmountFromRate, depositReminderKey, isDocStatus,
  isDocType, isUnitStatus, isWorksheetStatus, normalizeUnitStatus,
  planReleaseAlerts, reminderWindow, validateBuilderUpdate, watcherContactIds,
  type AlertKind, type DealDeposit, type ProjectUnit, type SavedProject, type UnitWatch,
} from './crm-phase5';

type Svc = NonNullable<ReturnType<typeof serviceRoleClient>>;
type Err = { error: string; status: number };
export type Actor = { userId: string; role: string; vertical: string };
export type BuilderActor = { userId: string; builderId: string };

const err = (error: string, status: number): Err => ({ error, status });
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function svcOrErr(): Svc | Err {
  const svc = serviceRoleClient();
  return svc ?? err('CRM engine not configured.', 503);
}

/** Deal scoping mirrors RLS: owner all; broker finance only; agent own
 *  (contact owner self/unassigned) realty/both deals. */
export function canAccessDeal(
  actor: Actor,
  deal: { vertical?: string | null; contact_id?: string | null },
  contactOwnerId?: string | null,
): boolean {
  if (actor.role === 'owner') return true;
  const vertical = deal.vertical || 'realty';
  if (actor.role === 'broker') return vertical === 'finance';
  if (actor.role === 'agent') {
    if (vertical === 'finance') return false;
    return !deal.contact_id || contactOwnerId == null || contactOwnerId === actor.userId;
  }
  return false;
}

async function loadDeal(svc: Svc, actor: Actor, dealId: string) {
  const { data: deal } = await svc.from('deals').select('*').eq('id', dealId).maybeSingle();
  if (!deal) return null;
  let contact: CrmContact | null = null;
  if (deal.contact_id) {
    const { data } = await svc.from('crm_contacts').select('*').eq('id', deal.contact_id).maybeSingle();
    contact = (data as CrmContact) || null;
  }
  if (!canAccessDeal(actor, deal, contact?.owner_id ?? null)) return 'forbidden' as const;
  return { deal, contact };
}

async function consentsFor(svc: Svc, contacts: CrmContact[]) {
  const ids = contacts.map((c) => c.id);
  const { data: consents } = ids.length
    ? await svc.from('crm_consents').select('*').in('contact_id', ids)
    : { data: [] };
  const leadIds = contacts.map((c) => c.lead_id).filter(Boolean) as string[];
  const { data: leads } = leadIds.length
    ? await svc.from('leads').select('id, contact_consent, marketing_consent').in('id', leadIds)
    : { data: [] };
  const leadById = new Map((leads || []).map((l: any) => [l.id, l]));
  return contacts.map((contact) => ({
    contact,
    consents: ((consents || []) as CrmConsent[]).filter((x) => x.contact_id === contact.id),
    leadConsent: contact.lead_id ? leadById.get(contact.lead_id) || null : null,
  }));
}

/** Insert deduped dry-run notification records; returns created/deduped. */
async function insertNotifications(
  svc: Svc,
  rows: { team_id?: string | null; kind: string; contact_id: string | null; channel: string; dedupe_key: string; status: string; detail: Record<string, unknown> }[],
) {
  if (!rows.length) return { created: 0, deduped: 0 };
  const keys = rows.map((r) => r.dedupe_key);
  const { data: existing } = await svc.from('crm_notifications').select('dedupe_key').in('dedupe_key', keys);
  const have = new Set((existing || []).map((r: any) => r.dedupe_key));
  const fresh = rows.filter((r) => !have.has(r.dedupe_key));
  if (fresh.length) {
    const { error } = await svc.from('crm_notifications').insert(
      fresh.map((r) => ({ ...r, sent_at: null })),
    );
    if (error) throw new Error(error.message);
  }
  return { created: fresh.length, deduped: rows.length - fresh.length };
}

async function alertWatchers(svc: Svc, input: {
  kind: AlertKind; unit: ProjectUnit; eventKey: string; detail: Record<string, unknown>;
}) {
  const { data: listing } = input.unit.project_id
    ? await svc.from('c21_portal_listings').select('id, slug, title').eq('id', input.unit.project_id).maybeSingle()
    : { data: null };
  const slug = listing?.slug || null;
  const [{ data: watches }, { data: saved }] = await Promise.all([
    svc.from('crm_unit_watches').select('*').limit(1000),
    svc.from('crm_saved_projects').select('*').limit(1000),
  ]);
  const ids = watcherContactIds(input.unit, slug, (watches || []) as UnitWatch[], (saved || []) as SavedProject[]);
  if (!ids.length) return { watchers: 0, created: 0, deduped: 0, plans: [] as ReturnType<typeof planReleaseAlerts> };
  const { data: contacts } = await svc.from('crm_contacts').select('*').in('id', ids);
  const plans = planReleaseAlerts({
    kind: input.kind, unitId: input.unit.id, eventKey: input.eventKey,
    watchers: await consentsFor(svc, (contacts || []) as CrmContact[]),
  });
  const teamId = ((contacts || [])[0] as any)?.team_id ?? null;
  const res = await insertNotifications(svc, plans.map((p) => ({
    team_id: teamId, kind: p.kind, contact_id: p.contactId, channel: p.channel,
    dedupe_key: p.dedupeKey, status: p.status,
    detail: {
      ...input.detail, unit_id: input.unit.id, unit_label: input.unit.unit_label,
      project_slug: slug, project_title: listing?.title || null,
      reason: p.reason, dry_run: true, sent: false,
    },
  })));
  return { watchers: ids.length, ...res, plans };
}

// --- Allocation tracker ---------------------------------------------------------
export async function setUnitStatus(actor: Actor, input: { unitId: string; status: unknown }) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  if (actor.role === 'broker') return err('Broker role is finance-only — unit allocation is realty.', 403);
  if (!isUnitStatus(input.status)) return err('Valid unit status required.', 400);
  const { data: unit } = await svc.from('project_units').select('*').eq('id', input.unitId).maybeSingle();
  if (!unit) return err('Unit not found.', 404);
  const patch: Record<string, unknown> = { status: input.status, updated_at: new Date().toISOString() };
  if (input.status === 'available' && normalizeUnitStatus(unit.status) !== 'available') {
    patch.released_at = new Date().toISOString();
  }
  const { error } = await svc.from('project_units').update(patch).eq('id', input.unitId);
  if (error) return err(error.message, 500);
  return { ok: true as const, unit_id: input.unitId, status: input.status, released_at: patch.released_at ?? unit.released_at };
}

/** Release a unit and log dry-run alerts for matched watchers only.
 *  Replaying a release on an already-available unit reuses its
 *  released_at, so dedupe keys match and no second alert record is made. */
export async function releaseUnit(actor: Actor, input: { unitId: string }) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  if (actor.role === 'broker') return err('Broker role is finance-only — unit allocation is realty.', 403);
  const { data: unit } = await svc.from('project_units').select('*').eq('id', input.unitId).maybeSingle();
  if (!unit) return err('Unit not found.', 404);
  const already = normalizeUnitStatus(unit.status) === 'available' && unit.released_at;
  // Normalize to ISO-Z so a replay's dedupe keys match the first release
  // (Postgres returns +00:00, JS toISOString returns Z).
  const releasedAt = already
    ? new Date(unit.released_at).toISOString()
    : new Date().toISOString();
  if (!already) {
    const { error } = await svc.from('project_units')
      .update({ status: 'available', released_at: releasedAt, updated_at: new Date().toISOString() })
      .eq('id', input.unitId);
    if (error) return err(error.message, 500);
  }
  const alerts = await alertWatchers(svc, {
    kind: 'unit_release', unit: unit as ProjectUnit, eventKey: releasedAt,
    detail: { released_at: releasedAt, price_cents: unit.price_cents, price_basis: unit.price_basis },
  });
  return {
    ok: true as const, unit_id: input.unitId, status: 'available', released_at: releasedAt,
    replay: Boolean(already), watchers: alerts.watchers,
    alerts_created: alerts.created, alerts_deduped: alerts.deduped,
    alert_statuses: alerts.plans.map((p) => p.status), live_sends: false as const,
  };
}

/** Price change requires a source; alerts watchers dry-run only. */
export async function changeUnitPrice(actor: Actor, input: {
  unitId: string; newPriceCents: unknown; priceBasis?: string; source?: string;
}) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  if (actor.role === 'broker') return err('Broker role is finance-only — unit pricing is realty.', 403);
  const cents = typeof input.newPriceCents === 'number' ? Math.round(input.newPriceCents) : NaN;
  if (!Number.isFinite(cents) || cents <= 0) return err('New price (cents, > 0) required — prices are never invented.', 400);
  if (!(input.source || '').trim()) return err('Price source is required and recorded.', 400);
  const { data: unit } = await svc.from('project_units').select('*').eq('id', input.unitId).maybeSingle();
  if (!unit) return err('Unit not found.', 404);
  const old = unit.price_cents as number | null;
  const { error } = await svc.from('project_units').update({
    price_cents: cents,
    price_basis: (input.priceBasis || '').trim() || unit.price_basis,
    source: (input.source || '').trim().slice(0, 300),
    last_verified_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq('id', input.unitId);
  if (error) return err(error.message, 500);
  const alerts = await alertWatchers(svc, {
    kind: 'price_change', unit: unit as ProjectUnit, eventKey: `${old ?? 'none'}-${cents}`,
    detail: { old_price_cents: old, new_price_cents: cents, source: (input.source || '').trim() },
  });
  return {
    ok: true as const, unit_id: input.unitId, old_price_cents: old, new_price_cents: cents,
    watchers: alerts.watchers, alerts_created: alerts.created, alerts_deduped: alerts.deduped,
    live_sends: false as const,
  };
}

export async function addWatch(actor: Actor, input: { contactId: string; unitId?: string; projectSlug?: string }) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  const { data: contact } = await svc.from('crm_contacts').select('id, team_id, owner_id, vertical').eq('id', input.contactId).maybeSingle();
  if (!contact) return err('Contact not found.', 404);
  if (actor.role === 'agent' && contact.owner_id && contact.owner_id !== actor.userId) {
    return err('Agents can only add watches for their own/unassigned contacts.', 403);
  }
  if (actor.role === 'broker' && contact.vertical === 'realty') return err('Broker role is finance-only.', 403);
  if (!input.unitId && !(input.projectSlug || '').trim()) return err('Unit or project slug required.', 400);
  const { data, error } = await svc.from('crm_unit_watches').insert({
    team_id: contact.team_id, contact_id: input.contactId,
    unit_id: input.unitId || null, project_slug: (input.projectSlug || '').trim() || null,
  }).select('id').single();
  if (error) return err(error.message, 500);
  return { ok: true as const, watch_id: data.id };
}

// --- Deals, worksheets, documents -------------------------------------------------
export async function createDeal(actor: Actor, input: {
  contactId?: string; projectTitle: string; unit?: string; unitId?: string;
  builderId?: string; purchasePriceCents?: number; depositTotalCents?: number; vertical?: string;
}) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  if (!input.projectTitle.trim()) return err('Project title required.', 400);
  let contact: any = null;
  if (input.contactId) {
    const { data } = await svc.from('crm_contacts').select('*').eq('id', input.contactId).maybeSingle();
    if (!data) return err('Contact not found.', 404);
    contact = data;
  }
  const vertical = actor.role === 'broker' ? 'finance' : (input.vertical === 'finance' ? 'finance' : 'realty');
  if (actor.role === 'agent' && vertical === 'finance') return err('Agents cannot create finance deals.', 403);
  if (actor.role === 'agent' && contact?.owner_id && contact.owner_id !== actor.userId) {
    return err('Agents can only create deals for their own/unassigned contacts.', 403);
  }
  const { data, error } = await svc.from('deals').insert({
    team_id: contact?.team_id ?? null, contact_id: input.contactId || null,
    lead_id: contact?.lead_id ?? null, project_title: input.projectTitle.trim().slice(0, 200),
    unit: (input.unit || '').trim().slice(0, 120) || null,
    unit_id: input.unitId || null, builder_id: input.builderId || null,
    purchase_price_cents: input.purchasePriceCents ?? null,
    deposit_total_cents: input.depositTotalCents ?? null,
    vertical, status: 'Offer submitted', worksheet_status: 'not_started',
  }).select('id').single();
  if (error) return err(error.message, 500);
  return { ok: true as const, deal_id: data.id };
}

export async function setWorksheetStatus(actor: Actor, input: { dealId: string; status: unknown }) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  if (!isWorksheetStatus(input.status)) return err('Valid worksheet status required.', 400);
  const ctx = await loadDeal(svc, actor, input.dealId);
  if (!ctx) return err('Deal not found.', 404);
  if (ctx === 'forbidden') return err('Deal is outside your role/vertical scope.', 403);
  const { error } = await svc.from('deals')
    .update({ worksheet_status: input.status, updated_at: new Date().toISOString() })
    .eq('id', input.dealId);
  if (error) return err(error.message, 500);
  let taskId: string | null = null;
  if (input.status === 'submitted') {
    // Brief automation: track builder reply, follow-up task after 48h.
    const title = `Worksheet follow-up — ${ctx.deal.project_title}`;
    const { data: existing } = await svc.from('crm_tasks')
      .select('id').eq('deal_id', input.dealId).eq('title', title).eq('done', false).limit(1);
    if (!existing?.length) {
      const due = new Date(Date.now() + 48 * 3600_000);
      const { data: task } = await svc.from('crm_tasks').insert({
        team_id: ctx.deal.team_id, contact_id: ctx.deal.contact_id, lead_id: ctx.deal.lead_id,
        deal_id: input.dealId, title, due_date: due.toISOString().slice(0, 10),
        due_at: due.toISOString(), priority: 'Normal', done: false, auto_created: true,
      }).select('id').single();
      taskId = task?.id ?? null;
    }
  }
  return { ok: true as const, deal_id: input.dealId, worksheet_status: input.status, followup_task_id: taskId };
}

const DOC_MIME = /^(application\/pdf|image\/(png|jpeg|webp)|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/;
export async function uploadDealDocument(actor: Actor, input: {
  dealId: string; docType: unknown; fileName: string; bytes: ArrayBuffer; contentType: string;
}) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  if (!isDocType(input.docType)) return err('Document type must be worksheet, APS, amendment, referral or other.', 400);
  if (!DOC_MIME.test(input.contentType)) return err('Document must be PDF, PNG, JPG, WEBP or DOCX.', 400);
  if (input.bytes.byteLength === 0 || input.bytes.byteLength > 25 * 1024 * 1024) {
    return err('Document must be between 1 byte and 25 MB.', 400);
  }
  const ctx = await loadDeal(svc, actor, input.dealId);
  if (!ctx) return err('Deal not found.', 404);
  if (ctx === 'forbidden') return err('Deal is outside your role/vertical scope.', 403);
  const safe = (input.fileName || 'document').replace(/[^\w.-]+/g, '-').slice(0, 80);
  const path = `${input.dealId}/${Date.now()}-${crypto.randomUUID()}-${safe}`;
  const { error: upErr } = await svc.storage.from(DEAL_DOCS_BUCKET)
    .upload(path, input.bytes, { contentType: input.contentType, upsert: false });
  if (upErr) return err(`Upload failed: ${upErr.message}`, 502);
  const { data, error } = await svc.from('deal_documents').insert({
    team_id: ctx.deal.team_id, deal_id: input.dealId,
    name: (input.fileName || safe).slice(0, 200), storage_path: path,
    mime_type: input.contentType, size_bytes: input.bytes.byteLength,
    doc_type: input.docType, status: 'uploaded', esign_provider_id: null,
  }).select('id').single();
  if (error) {
    await svc.storage.from(DEAL_DOCS_BUCKET).remove([path]);
    return err(error.message, 500);
  }
  return {
    ok: true as const, document_id: data.id, storage_path: path, doc_type: input.docType,
    status: 'uploaded', esign: 'gated_off_no_provider' as const,
  };
}

export async function signedDocumentUrl(actor: Actor, input: { documentId: string }) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  const { data: doc } = await svc.from('deal_documents').select('*').eq('id', input.documentId).maybeSingle();
  if (!doc) return err('Document not found.', 404);
  const ctx = await loadDeal(svc, actor, doc.deal_id);
  if (!ctx || ctx === 'forbidden') return err('Document is outside your role/vertical scope.', 403);
  const { data, error } = await svc.storage.from(DEAL_DOCS_BUCKET).createSignedUrl(doc.storage_path, 3600);
  if (error || !data?.signedUrl) return err('Could not sign document URL.', 502);
  return { ok: true as const, signed_url: data.signedUrl, expires_in_seconds: 3600 };
}

export async function deleteDealDocument(actor: Actor, input: { documentId: string }) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  const { data: doc } = await svc.from('deal_documents').select('*').eq('id', input.documentId).maybeSingle();
  if (!doc) return err('Document not found.', 404);
  const ctx = await loadDeal(svc, actor, doc.deal_id);
  if (!ctx || ctx === 'forbidden') return err('Document is outside your role/vertical scope.', 403);
  await svc.storage.from(DEAL_DOCS_BUCKET).remove([doc.storage_path]);
  const { error } = await svc.from('deal_documents').delete().eq('id', input.documentId);
  if (error) return err(error.message, 500);
  return { ok: true as const, deleted: input.documentId };
}

export async function setDocumentStatus(actor: Actor, input: { documentId: string; status: unknown }) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  if (!isDocStatus(input.status)) return err('Valid document status required.', 400);
  const { data: doc } = await svc.from('deal_documents').select('*').eq('id', input.documentId).maybeSingle();
  if (!doc) return err('Document not found.', 404);
  const ctx = await loadDeal(svc, actor, doc.deal_id);
  if (!ctx || ctx === 'forbidden') return err('Document is outside your role/vertical scope.', 403);
  const { error } = await svc.from('deal_documents')
    .update({ status: input.status, updated_at: new Date().toISOString() }).eq('id', input.documentId);
  if (error) return err(error.message, 500);
  return { ok: true as const, document_id: input.documentId, status: input.status, esign: 'gated_off_no_provider' as const };
}

// --- Deposit schedules -------------------------------------------------------------
export async function addDeposit(actor: Actor, input: {
  dealId: string; label: string; dueDate: string; amountCents: unknown;
}) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  const cents = typeof input.amountCents === 'number' ? Math.round(input.amountCents) : NaN;
  if (!input.label.trim() || !DATE_RE.test(input.dueDate) || !Number.isFinite(cents) || cents < 0) {
    return err('Label, due date (YYYY-MM-DD) and amount (cents) required.', 400);
  }
  const ctx = await loadDeal(svc, actor, input.dealId);
  if (!ctx) return err('Deal not found.', 404);
  if (ctx === 'forbidden') return err('Deal is outside your role/vertical scope.', 403);
  const { data, error } = await svc.from('deal_deposits').insert({
    team_id: ctx.deal.team_id, deal_id: input.dealId, label: input.label.trim().slice(0, 120),
    due_date: input.dueDate, amount_cents: cents, reminder_status: null,
  }).select('id').single();
  if (error) return err(error.message, 500);
  return { ok: true as const, deposit_id: data.id };
}

export async function markDepositPaid(actor: Actor, input: {
  depositId: string; paidOn?: string; paidAmountCents?: number; unmark?: boolean;
}) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  const { data: dep } = await svc.from('deal_deposits').select('*').eq('id', input.depositId).maybeSingle();
  if (!dep) return err('Deposit not found.', 404);
  const ctx = await loadDeal(svc, actor, dep.deal_id);
  if (!ctx || ctx === 'forbidden') return err('Deposit is outside your role/vertical scope.', 403);
  const patch = input.unmark
    ? { paid_on: null, paid_amount_cents: null, reminder_status: null, updated_at: new Date().toISOString() }
    : {
        paid_on: DATE_RE.test(input.paidOn || '') ? input.paidOn : new Date().toISOString().slice(0, 10),
        paid_amount_cents: input.paidAmountCents ?? dep.amount_cents,
        reminder_status: 'paid', updated_at: new Date().toISOString(),
      };
  const { error } = await svc.from('deal_deposits').update(patch).eq('id', input.depositId);
  if (error) return err(error.message, 500);
  return { ok: true as const, deposit_id: input.depositId, ...patch };
}

/** Scan unpaid instalments in scope; log 7d/1d/late reminder records
 *  (dry-run, deduped, consent-gated). Nothing is sent to the buyer. */
export async function scanDepositReminders(actor: Actor, input: { asOf?: string } = {}) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  const asOf = input.asOf && DATE_RE.test(input.asOf) ? new Date(`${input.asOf}T12:00:00Z`) : new Date();
  const { data: deposits } = await svc.from('deal_deposits')
    .select('*').is('paid_on', null).order('due_date', { ascending: true }).limit(500);
  const rows: Parameters<typeof insertNotifications>[1] = [];
  let scanned = 0; let inWindow = 0;
  for (const dep of (deposits || []) as DealDeposit[]) {
    const window = reminderWindow(dep, asOf);
    if (!window) continue;
    const ctx = await loadDeal(svc, actor, dep.deal_id);
    if (!ctx || ctx === 'forbidden') continue;
    scanned += 1; inWindow += 1;
    let status = 'dry_run'; let channel = 'email_dry_run'; let reason = 'Dry-run reminder record — nothing sent in Phase 5';
    if (ctx.contact) {
      const [watcher] = await consentsFor(svc, [ctx.contact]);
      const [plan] = planReleaseAlerts({
        kind: 'unit_release', unitId: dep.id, eventKey: window, watchers: [watcher],
      });
      status = plan.status === 'dry_run' ? 'dry_run' : plan.status;
      channel = plan.channel; reason = plan.reason;
    } else {
      status = 'skipped_no_consent'; channel = 'none'; reason = 'No contact on deal — reminder would not be sent';
    }
    rows.push({
      team_id: ctx.deal.team_id, kind: 'deposit_reminder',
      contact_id: ctx.deal.contact_id, channel,
      dedupe_key: depositReminderKey(dep.id, window, dep.due_date), status,
      detail: {
        deposit_id: dep.id, deal_id: dep.deal_id, label: dep.label,
        due_date: dep.due_date, amount_cents: dep.amount_cents, window,
        late: window === 'late', reason, dry_run: true, sent: false,
      },
    });
    await svc.from('deal_deposits')
      .update({ reminder_status: `${status}_${window}`, updated_at: new Date().toISOString() })
      .eq('id', dep.id);
  }
  const res = await insertNotifications(svc, rows);
  return {
    ok: true as const, as_of: asOf.toISOString().slice(0, 10),
    in_window: inWindow, records_created: res.created, records_deduped: res.deduped,
    statuses: rows.map((r) => r.status), live_sends: false as const,
  };
}

// --- Builder portal (pending review only) -------------------------------------------
export async function submitBuilderUpdate(
  actor: Actor | BuilderActor, input: {
    builderId: string; listingId?: string; field: unknown;
    proposedValue: string; currentValue?: string; source: string; sourceDate: string;
  },
) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  const invalid = validateBuilderUpdate(input);
  if (invalid) return err(invalid, 400);
  const isBuilder = 'builderId' in actor && !('role' in actor);
  if (isBuilder && (actor as BuilderActor).builderId !== input.builderId) {
    return err('Builder users can only submit updates for their own builder record.', 403);
  }
  if (!isBuilder && (actor as Actor).role === 'broker') {
    return err('Broker role is finance-only — builder portal is realty.', 403);
  }
  const { data: builder } = await svc.from('builders').select('id, name, team_id').eq('id', input.builderId).maybeSingle();
  if (!builder) return err('Builder not found.', 404);
  let listing: any = null;
  if (input.listingId) {
    const { data } = await svc.from('c21_portal_listings')
      .select('id, title, slug, developer').eq('id', input.listingId).maybeSingle();
    if (!data) return err('Project not found.', 404);
    listing = data;
    // A builder may only propose updates for its own projects.
    if (isBuilder && (listing.developer || '').trim().toLowerCase() !== builder.name.trim().toLowerCase()) {
      return err('That project is not under your builder record.', 403);
    }
  }
  const { data, error } = await svc.from('crm_builder_updates').insert({
    team_id: builder.team_id, builder_id: input.builderId,
    listing_id: input.listingId || null, project_title: listing?.title || null,
    field: input.field, current_value: (input.currentValue || '').slice(0, 1000) || null,
    proposed_value: input.proposedValue.trim().slice(0, 2000),
    source: input.source.trim().slice(0, 300), source_date: input.sourceDate,
    status: 'pending', submitted_by: actor.userId,
    submitter_kind: isBuilder ? 'builder' : 'team_preview',
  }).select('id').single();
  if (error) return err(error.message, 500);
  return {
    ok: true as const, update_id: data.id, status: 'pending' as const,
    published: false as const,
    note: 'Pending Sam review — nothing was published to the public site.',
  };
}

/** Sam (owner) approves/rejects. Approval records the decision only;
 *  applying it to the public listing stays a separate manual step. */
export async function reviewBuilderUpdate(actor: Actor, input: {
  updateId: string; decision: unknown; note?: string;
}) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  if (actor.role !== 'owner') return err('Only the owner (Sam) reviews builder updates.', 403);
  if (input.decision !== 'approve' && input.decision !== 'reject') return err('Decision must be approve or reject.', 400);
  const { data: update } = await svc.from('crm_builder_updates').select('*').eq('id', input.updateId).maybeSingle();
  if (!update) return err('Builder update not found.', 404);
  if (update.status !== 'pending') return err(`Update already ${update.status}.`, 409);
  const status = input.decision === 'approve' ? 'approved_not_published' : 'rejected';
  const { error } = await svc.from('crm_builder_updates').update({
    status, reviewed_by: actor.userId, reviewed_at: new Date().toISOString(),
    review_note: (input.note || '').slice(0, 500) || null, updated_at: new Date().toISOString(),
  }).eq('id', input.updateId);
  if (error) return err(error.message, 500);
  return {
    ok: true as const, update_id: input.updateId, status, published: false as const,
    note: status === 'approved_not_published'
      ? 'Approved and recorded with source/date. Public listing unchanged — apply manually when ready.'
      : 'Rejected. Public listing unchanged.',
  };
}

// --- Commission tracker (private CRM only) -------------------------------------------
export async function addCommission(actor: Actor, input: {
  dealId: string; builderId?: string; rateBps?: number; amountCents?: number;
  schedule?: string; dueDate?: string;
}) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  const ctx = await loadDeal(svc, actor, input.dealId);
  if (!ctx) return err('Deal not found.', 404);
  if (ctx === 'forbidden') return err('Deal is outside your role/vertical scope.', 403);
  const vertical = ctx.deal.vertical || 'realty';
  if (actor.role === 'broker' && vertical !== 'finance') return err('Broker sees finance commission only.', 403);
  if (actor.role === 'agent' && vertical === 'finance') return err('Agents do not see finance commission.', 403);
  const rateBps = typeof input.rateBps === 'number' && input.rateBps > 0 ? Math.round(input.rateBps) : null;
  let amountCents = typeof input.amountCents === 'number' && input.amountCents > 0 ? Math.round(input.amountCents) : null;
  if (amountCents == null && rateBps != null && ctx.deal.purchase_price_cents) {
    amountCents = commissionAmountFromRate(ctx.deal.purchase_price_cents, rateBps);
  }
  if (rateBps == null && amountCents == null) {
    return err('Enter the rate or amount for this deal — commission is never prefilled or invented.', 400);
  }
  if (input.dueDate && !DATE_RE.test(input.dueDate)) return err('Due date must be YYYY-MM-DD.', 400);
  const { data, error } = await svc.from('crm_commissions').insert({
    team_id: ctx.deal.team_id, deal_id: input.dealId,
    builder_id: input.builderId || ctx.deal.builder_id || null,
    vertical, rate_bps: rateBps, amount_cents: amountCents,
    schedule: (input.schedule || '').trim().slice(0, 200) || null,
    due_date: input.dueDate || null, paid_date: null, overdue: false,
    agent_id: ctx.contact?.owner_id || (actor.role === 'agent' ? actor.userId : null),
  }).select('id').single();
  if (error) return err(error.message, 500);
  return { ok: true as const, commission_id: data.id, amount_cents: amountCents, rate_bps: rateBps, private_crm_only: true as const };
}

export async function markCommissionPaid(actor: Actor, input: {
  commissionId: string; paidDate?: string; paidAmountCents?: number;
}) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  const { data: row } = await svc.from('crm_commissions').select('*').eq('id', input.commissionId).maybeSingle();
  if (!row) return err('Commission not found.', 404);
  if (row.deal_id) {
    const ctx = await loadDeal(svc, actor, row.deal_id);
    if (!ctx || ctx === 'forbidden') return err('Commission is outside your role/vertical scope.', 403);
  } else if (actor.role !== 'owner') {
    return err('Commission is outside your role/vertical scope.', 403);
  }
  const { error } = await svc.from('crm_commissions').update({
    paid_date: DATE_RE.test(input.paidDate || '') ? input.paidDate : new Date().toISOString().slice(0, 10),
    paid_amount_cents: input.paidAmountCents ?? row.amount_cents,
    overdue: false, updated_at: new Date().toISOString(),
  }).eq('id', input.commissionId);
  if (error) return err(error.message, 500);
  return { ok: true as const, commission_id: input.commissionId, status: 'paid' as const };
}

/** Overdue scan: flag + task draft + drafted builder follow-up record.
 *  The draft is logged only — nothing is sent to the builder. */
export async function scanCommissionOverdue(actor: Actor, input: { asOf?: string } = {}) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  const today = input.asOf && DATE_RE.test(input.asOf) ? input.asOf : new Date().toISOString().slice(0, 10);
  const { data: rows } = await svc.from('crm_commissions')
    .select('*').is('paid_date', null).lt('due_date', today).limit(200);
  let flagged = 0; let tasksCreated = 0;
  const notifRows: Parameters<typeof insertNotifications>[1] = [];
  for (const row of rows || []) {
    let deal: any = null;
    if (row.deal_id) {
      const ctx = await loadDeal(svc, actor, row.deal_id);
      if (!ctx || ctx === 'forbidden') continue;
      deal = ctx.deal;
    } else if (actor.role !== 'owner') continue;
    flagged += 1;
    if (!row.overdue) {
      await svc.from('crm_commissions').update({ overdue: true, updated_at: new Date().toISOString() }).eq('id', row.id);
    }
    const title = `Commission overdue follow-up — ${deal?.project_title || 'deal'}`;
    const { data: existing } = await svc.from('crm_tasks')
      .select('id').eq('deal_id', row.deal_id).eq('title', title).eq('done', false).limit(1);
    if (!existing?.length && row.deal_id) {
      const { data: task } = await svc.from('crm_tasks').insert({
        team_id: row.team_id, contact_id: deal?.contact_id ?? null, lead_id: deal?.lead_id ?? null,
        deal_id: row.deal_id, title, due_date: today,
        due_at: new Date(`${today}T09:00:00Z`).toISOString(),
        priority: 'High', done: false, auto_created: true,
      }).select('id').single();
      if (task) tasksCreated += 1;
    }
    notifRows.push({
      team_id: row.team_id, kind: 'commission_overdue', contact_id: deal?.contact_id ?? null,
      channel: 'dry_run', dedupe_key: `commission_overdue:${row.id}:${row.due_date}`,
      status: 'draft_not_sent',
      detail: {
        commission_id: row.id, deal_id: row.deal_id, due_date: row.due_date,
        schedule: row.schedule,
        draft: `Draft follow-up (not sent): commission for ${deal?.project_title || 'this deal'} was due ${row.due_date}${row.schedule ? ` (${row.schedule})` : ''}. Please confirm payment timing.`,
        dry_run: true, sent: false,
      },
    });
  }
  const res = await insertNotifications(svc, notifRows);
  return {
    ok: true as const, as_of: today, overdue_flagged: flagged,
    tasks_created: tasksCreated, drafts_created: res.created, drafts_deduped: res.deduped,
    live_sends: false as const,
  };
}
