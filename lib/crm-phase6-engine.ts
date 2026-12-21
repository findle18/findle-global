// lib/crm-phase6-engine.ts — Findle CRM Phase 6 server engine (Dec 3, 2026).
// GATED / DRY-RUN ONLY: no Meta/Google connection, no live lead sync, no
// ad spend, no offline-conversion upload, nothing sent to any contact.
// Spend + lead-source imports are owner-only, validated, deduped, consent
// fields required, test rows excluded. Scanner/referral actions create
// deduped dry-run notification drafts + tasks only. Financial data is
// scoped server-side: owner all, agent own/unassigned realty (no spend),
// broker finance only (no realty spend/commission).
import { serviceRoleClient } from './supabase';
import type { CrmActivity, CrmConsent, CrmContact, CrmSiteEvent } from './crm-phase2';
import type { CommissionRow } from './crm-phase5';
import {
  commissionForecast, conversionFunnel, leaderboard, parseCsv, referralQueue,
  scanReengagement, sourcePerformance, validateLeadRows, validateSpendRows,
  type DealLite, type SpendLite,
} from './crm-phase6';
import { aggregateFinanceFunnel } from './finance-conversion';

type Svc = NonNullable<ReturnType<typeof serviceRoleClient>>;
type Err = { error: string; status: number };
export type Actor = { userId: string; role: string; vertical: string };
const err = (error: string, status: number): Err => ({ error, status });
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function svcOrErr(): Svc | Err {
  const svc = serviceRoleClient();
  return svc ?? err('CRM engine not configured.', 503);
}
const isOwner = (a: Actor) => a.role === 'owner';

/** Contact scoping mirrors RLS: owner all; broker finance/both; agent
 *  own/unassigned realty/both. */
export function canSeeContact(actor: Actor, c: Pick<CrmContact, 'owner_id' | 'vertical'>): boolean {
  if (actor.role === 'owner') return true;
  const v = c.vertical || 'realty';
  if (actor.role === 'broker') return v === 'finance' || v === 'both';
  if (actor.role === 'agent') return (v === 'realty' || v === 'both') && (!c.owner_id || c.owner_id === actor.userId);
  return false;
}
function canSeeDeal(actor: Actor, d: DealLite, contact?: CrmContact): boolean {
  if (actor.role === 'owner') return true;
  const v = d.vertical || 'realty';
  if (actor.role === 'broker') return v === 'finance';
  if (actor.role === 'agent') return v !== 'finance' && (!d.contact_id || !contact?.owner_id || contact.owner_id === actor.userId);
  return false;
}
function canSeeCommission(actor: Actor, c: CommissionRow, deal?: DealLite, contact?: CrmContact): boolean {
  if (actor.role === 'owner') return true;
  const v = c.vertical || 'realty';
  if (actor.role === 'broker') return v === 'finance';
  if (actor.role === 'agent') {
    if (v === 'finance') return false;
    if (c.agent_id) return c.agent_id === actor.userId;
    return deal ? canSeeDeal(actor, deal, contact) : false;
  }
  return false;
}

async function loadScoped(svc: Svc, actor: Actor) {
  const [contactsR, dealsR, commissionsR, membersR, campaignsR, spendR, rulesR] = await Promise.all([
    svc.from('crm_contacts').select('*').order('created_at', { ascending: false }).limit(2000),
    svc.from('deals').select('*').order('created_at', { ascending: false }).limit(500),
    svc.from('crm_commissions').select('*').limit(1000),
    svc.from('crm_team_members').select('user_id, email, role, vertical'),
    svc.from('crm_campaigns').select('*').limit(500),
    svc.from('crm_ad_spend').select('*').order('spend_date', { ascending: false }).limit(2000),
    svc.from('crm_routing_rules').select('id, name, conditions, assignees, round_robin_pointer, response_timeout_seconds, enabled').limit(100),
  ]);
  const allContacts = (contactsR.data || []) as CrmContact[];
  const contacts = allContacts.filter((c) => canSeeContact(actor, c));
  const contactById = new Map(allContacts.map((c) => [c.id, c]));
  const deals = ((dealsR.data || []) as DealLite[]).filter((d) =>
    canSeeDeal(actor, d, d.contact_id ? contactById.get(d.contact_id) : undefined));
  const dealById = new Map(((dealsR.data || []) as DealLite[]).map((d) => [d.id, d]));
  const commissions = ((commissionsR.data || []) as CommissionRow[]).filter((c) => {
    const deal = c.deal_id ? dealById.get(c.deal_id) : undefined;
    return canSeeCommission(actor, c, deal, deal?.contact_id ? contactById.get(deal.contact_id) : undefined);
  });
  return {
    contacts, allContacts, contactById, deals, commissions,
    members: membersR.data || [],
    campaigns: isOwner(actor) ? (campaignsR.data || []) : [],
    spend: (isOwner(actor) ? (spendR.data || []) : []) as SpendLite[],
    rules: rulesR.data || [],
    teamId: (allContacts[0] as any)?.team_id ?? null,
  };
}

async function consentMaps(svc: Svc, contacts: CrmContact[]) {
  // Chunked in() queries: ~800 contact UUIDs in one PostgREST URL exceeds
  // length limits and silently returns no consents (caught in Phase 6 E2E).
  const chunk = <T,>(arr: T[], n: number) =>
    Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, (i + 1) * n));
  const consents: CrmConsent[] = [];
  for (const ids of chunk(contacts.map((c) => c.id), 100)) {
    const { data } = await svc.from('crm_consents').select('*').in('contact_id', ids).limit(3000);
    consents.push(...((data || []) as CrmConsent[]));
  }
  const byContact = new Map<string, CrmConsent[]>();
  for (const x of consents) {
    if (x.contact_id) byContact.set(x.contact_id, [...(byContact.get(x.contact_id) || []), x]);
  }
  const leadIds = contacts.map((c) => c.lead_id).filter(Boolean) as string[];
  const leads: any[] = [];
  for (const ids of chunk(leadIds, 100)) {
    const { data } = await svc.from('leads')
      .select('id, contact_consent, marketing_consent').in('id', ids);
    leads.push(...(data || []));
  }
  const leadById = new Map((leads || []).map((l: any) => [l.id, l]));
  const leadConsentByContact = new Map<string, any>();
  for (const c of contacts) if (c.lead_id && leadById.has(c.lead_id)) leadConsentByContact.set(c.id, leadById.get(c.lead_id));
  return { byContact, leadConsentByContact };
}

function rangeOf(input: { from?: string; to?: string }) {
  const to = input.to && DATE_RE.test(input.to) ? input.to : new Date().toISOString().slice(0, 10);
  const from = input.from && DATE_RE.test(input.from)
    ? input.from
    : new Date(Date.parse(`${to}T00:00:00Z`) - 364 * 86400_000).toISOString().slice(0, 10);
  return from <= to ? { from, to } : { from: to, to: from };
}

export async function growthSummary(actor: Actor, input: { from?: string; to?: string; asOf?: string } = {}) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  const { from, to } = rangeOf(input);
  const asOf = input.asOf && DATE_RE.test(input.asOf) ? new Date(`${input.asOf}T12:00:00Z`) : new Date();
  const s = await loadScoped(svc, actor);
  const campaignNameById = new Map(s.campaigns.map((c: any) => [c.id, { source: c.source || '', name: c.name || '' }]));
  const perf = sourcePerformance({ spend: s.spend, contacts: s.contacts, deals: s.deals, from, to, campaignNameById });
  const [eventsR, activitiesR, notifsR] = await Promise.all([
    svc.from('crm_site_events').select('*').order('occurred_at', { ascending: false }).limit(2000),
    svc.from('crm_activities').select('*').order('occurred_at', { ascending: false }).limit(2000),
    svc.from('crm_notifications').select('id, kind, contact_id, channel, status, dedupe_key, detail, created_at')
      .in('kind', ['reengagement_dry_run', 'referral_draft']).order('created_at', { ascending: false }).limit(100),
  ]);
  const visibleIds = new Set(s.contacts.map((c) => c.id));
  const events = ((eventsR.data || []) as CrmSiteEvent[]).filter((e) => e.contact_id && visibleIds.has(e.contact_id));
  const activities = ((activitiesR.data || []) as CrmActivity[]).filter((a) => a.contact_id && visibleIds.has(a.contact_id));
  const { byContact, leadConsentByContact } = await consentMaps(svc, s.contacts);
  const scan = scanReengagement({ contacts: s.contacts, events, activities, consentsByContact: byContact, leadConsentByContact, asOf });
  const referral = referralQueue({ contacts: s.contacts as any, deals: s.deals, consentsByContact: byContact, leadConsentByContact, asOf });
  const referralSources = new Map<string, number>();
  for (const c of s.contacts as any[]) {
    if (c.is_test) continue;
    const k = (c.referral_source || '').trim();
    if (k) referralSources.set(k, (referralSources.get(k) || 0) + 1);
  }
  // Finance funnel: owner + broker only; counts only, never financials.
  let financeFunnel = null;
  if (actor.role === 'owner' || actor.role === 'broker') {
    const fromTs = `${from}T00:00:00Z`;
    const toTs = `${to}T23:59:59Z`;
    const [fEventsR, fIntrosR, fClientsR] = await Promise.all([
      svc.from('crm_site_events')
        .select('event, project_slug, metadata, occurred_at')
        .in('event', ['finance_view', 'project_view', 'finance_cta_click', 'readiness_start', 'readiness_complete', 'finance_intro', 'finance_booked_click'])
        .gte('occurred_at', fromTs).lte('occurred_at', toTs)
        .order('occurred_at', { ascending: false }).limit(5000),
      svc.from('finance_intro_requests')
        .select('project_slug, project_title, source, status, created_at')
        .eq('recipient', 'mortgage-alliance')
        .gte('created_at', fromTs).lte('created_at', toTs)
        .order('created_at', { ascending: false }).limit(2000),
      svc.from('mortgage_clients')
        .select('stage, source, project_slug, project_title, created_at, funded_date, is_test')
        .gte('created_at', fromTs).lte('created_at', toTs)
        .order('created_at', { ascending: false }).limit(2000),
    ]);
    let introRows: any[] = fIntrosR.data || [];
    if (fIntrosR.error) {
      const fb = await svc.from('finance_intro_requests')
        .select('status, created_at').eq('recipient', 'mortgage-alliance')
        .gte('created_at', fromTs).lte('created_at', toTs).limit(2000);
      introRows = fb.data || [];
    }
    let clientRows: any[] = fClientsR.data || [];
    if (fClientsR.error) {
      const fb = await svc.from('mortgage_clients')
        .select('stage, source, created_at, funded_date, is_test')
        .gte('created_at', fromTs).lte('created_at', toTs).limit(2000);
      clientRows = fb.data || [];
    }
    financeFunnel = aggregateFinanceFunnel({
      events: (fEventsR.data || []) as any,
      intros: introRows,
      mortgageClients: clientRows,
      from,
      to,
    });
  }
  return {
    ok: true as const, role: actor.role, from, to,
    finance_funnel: financeFunnel,
    finance_funnel_note: financeFunnel
      ? 'Counts only — no financial values. Booked = Calendly click, not a confirmed booking.'
      : 'Finance funnel is owner/broker only.',
    spend_visible: isOwner(actor),
    spend_note: isOwner(actor) ? null : 'Spend and cost-per-lead/deal are owner-only. Your leads/deals below are scoped to you.',
    performance: perf,
    routing: {
      rules: s.rules.map((r: any) => ({
        id: r.id, name: r.name, enabled: Boolean(r.enabled),
        vertical: r.conditions?.vertical || 'any', source: r.conditions?.source || null,
        area: r.conditions?.area || null, assignees: (r.assignees || []).length,
        timeout_seconds: r.response_timeout_seconds ?? 300,
      })),
      fallback: 'No enabled rule match falls back to the owner (Phase 3).',
    },
    scanner: { hits: scan.hits, excluded: scan.excluded },
    referral: {
      hits: referral.hits, excluded: referral.excluded,
      sources: [...referralSources.entries()].map(([source, count]) => ({ source, count }))
        .sort((a, b) => b.count - a.count),
    },
    drafts: (notifsR.data || []).filter((n: any) => !n.contact_id || visibleIds.has(n.contact_id)),
    sync: {
      meta: 'gated_off_no_account_connected', google: 'gated_off_no_account_connected',
      live_lead_sync: false, ad_spend_from_crm: false, offline_conversions: false,
      webhook: 'disabled_by_default_signature_required',
    },
  };
}

export async function reportsSummary(actor: Actor, input: { from?: string; to?: string; asOf?: string } = {}) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  const { from, to } = rangeOf(input);
  const asOf = input.asOf && DATE_RE.test(input.asOf) ? new Date(`${input.asOf}T12:00:00Z`) : new Date();
  const s = await loadScoped(svc, actor);
  const campaignNameById = new Map(s.campaigns.map((c: any) => [c.id, { source: c.source || '', name: c.name || '' }]));
  const forecast = commissionForecast({ commissions: s.commissions, deals: s.deals, asOf });
  // Leaderboard scoping: owner all; agent own row only; broker finance
  // metrics only (finance/both members).
  let board = leaderboard({
    members: s.members as any, contacts: s.allContacts, deals: s.deals,
    commissions: s.commissions,
    verticalFilter: actor.role === 'broker' ? 'finance' : null,
  });
  if (actor.role === 'agent') board = board.filter((r) => r.userId === actor.userId);
  if (actor.role === 'broker') board = board.filter((r) => r.vertical === 'finance' || r.vertical === 'both');
  const { data: briefRow } = await svc.from('crm_automations')
    .select('id, enabled, conditions, steps').eq('trigger', 'daily_brief').maybeSingle();
  const cond = (briefRow?.conditions || {}) as Record<string, unknown>;
  // Finance funnel: owner + broker only; counts only, never financials.
  let financeFunnel = null;
  if (actor.role === 'owner' || actor.role === 'broker') {
    const fromTs = `${from}T00:00:00Z`;
    const toTs = `${to}T23:59:59Z`;
    const [fEventsR, fIntrosR, fClientsR] = await Promise.all([
      svc.from('crm_site_events')
        .select('event, project_slug, metadata, occurred_at')
        .in('event', ['finance_view', 'project_view', 'finance_cta_click', 'readiness_start', 'readiness_complete', 'finance_intro', 'finance_booked_click'])
        .gte('occurred_at', fromTs).lte('occurred_at', toTs)
        .order('occurred_at', { ascending: false }).limit(5000),
      svc.from('finance_intro_requests')
        .select('project_slug, project_title, source, status, created_at')
        .eq('recipient', 'mortgage-alliance')
        .gte('created_at', fromTs).lte('created_at', toTs)
        .order('created_at', { ascending: false }).limit(2000),
      svc.from('mortgage_clients')
        .select('stage, source, project_slug, project_title, created_at, funded_date, is_test')
        .gte('created_at', fromTs).lte('created_at', toTs)
        .order('created_at', { ascending: false }).limit(2000),
    ]);
    let introRows: any[] = fIntrosR.data || [];
    if (fIntrosR.error) {
      const fb = await svc.from('finance_intro_requests')
        .select('status, created_at').eq('recipient', 'mortgage-alliance')
        .gte('created_at', fromTs).lte('created_at', toTs).limit(2000);
      introRows = fb.data || [];
    }
    let clientRows: any[] = fClientsR.data || [];
    if (fClientsR.error) {
      const fb = await svc.from('mortgage_clients')
        .select('stage, source, created_at, funded_date, is_test')
        .gte('created_at', fromTs).lte('created_at', toTs).limit(2000);
      clientRows = fb.data || [];
    }
    financeFunnel = aggregateFinanceFunnel({
      events: (fEventsR.data || []) as any,
      intros: introRows,
      mortgageClients: clientRows,
      from,
      to,
    });
  }
  return {
    ok: true as const, role: actor.role, from, to,
    finance_funnel: financeFunnel,
    finance_funnel_note: financeFunnel
      ? 'Counts only — no financial values. Booked = Calendly click, not a confirmed booking.'
      : 'Finance funnel is owner/broker only.',
    spend_visible: isOwner(actor),
    forecast,
    conversion: conversionFunnel(s.contacts),
    source_performance: sourcePerformance({ spend: s.spend, contacts: s.contacts, deals: s.deals, from, to, campaignNameById }),
    leaderboard: board,
    leaderboard_scope: actor.role === 'owner' ? 'all team' : actor.role === 'broker' ? 'finance only' : 'own row only',
    daily_brief: {
      enabled: Boolean(briefRow?.enabled),
      time: typeof cond.time === 'string' ? cond.time : '07:30',
      weekdays: Array.isArray(cond.weekdays) ? cond.weekdays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      send_state: 'preview_only_no_send_scheduled',
    },
  };
}

// --- Owner-only imports ------------------------------------------------------------
export async function importSpend(actor: Actor, input: { csv?: string; rows?: Record<string, string>[]; entryKind?: string }) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  if (!isOwner(actor)) return err('Spend import is owner-only.', 403);
  const records = input.rows?.length ? input.rows : parseCsv(input.csv || '');
  if (!records.length) return err('No spend rows found. CSV needs a header row: date,source,campaign,amount.', 400);
  if (records.length > 500) return err('Import is capped at 500 rows per file.', 400);
  const { rows, errors } = validateSpendRows(records);
  if (!rows.length) return { ok: false as const, imported: 0, deduped: 0, errors, status: 400, error: 'No valid spend rows.' };
  const s = await loadScoped(svc, actor);
  const keys = rows.map((r) => r.importKey);
  const { data: existing } = await svc.from('crm_ad_spend').select('import_key').in('import_key', keys);
  const have = new Set((existing || []).map((r: any) => r.import_key));
  const seen = new Set<string>();
  const fresh = rows.filter((r) => {
    if (have.has(r.importKey) || seen.has(r.importKey)) return false;
    seen.add(r.importKey); return true;
  });
  // Campaign registry rows (source+campaign), created once.
  const campaignIdByKey = new Map<string, string>();
  for (const r of fresh) {
    const k = `${r.source.toLowerCase()}|${r.campaign.toLowerCase()}`;
    if (campaignIdByKey.has(k)) continue;
    const found = s.campaigns.find((c: any) =>
      (c.source || '').toLowerCase() === r.source.toLowerCase()
      && (c.name || '').toLowerCase() === r.campaign.toLowerCase());
    if (found) { campaignIdByKey.set(k, found.id); continue; }
    const { data, error } = await svc.from('crm_campaigns').insert({
      team_id: s.teamId, source: r.source, name: r.campaign || r.source,
      external_id: r.externalRef || null,
    }).select('id').single();
    if (error) return err(error.message, 500);
    campaignIdByKey.set(k, data.id);
  }
  if (fresh.length) {
    const { error } = await svc.from('crm_ad_spend').insert(fresh.map((r) => ({
      team_id: s.teamId,
      campaign_id: campaignIdByKey.get(`${r.source.toLowerCase()}|${r.campaign.toLowerCase()}`) || null,
      spend_date: r.spendDate, amount_cents: r.amountCents,
      leads: r.reportedLeads, deals: r.reportedDeals,
      source: r.source, campaign_name: r.campaign || null,
      import_key: r.importKey, external_ref: r.externalRef || null,
      entry_kind: input.entryKind === 'manual' ? 'manual' : 'csv_import',
      entered_by: actor.userId, note: r.note || null,
    })));
    if (error) return err(error.message, 500);
  }
  return {
    ok: true as const, imported: fresh.length,
    deduped: rows.length - fresh.length, errors,
    total_cents: fresh.reduce((sum, r) => sum + r.amountCents, 0),
  };
}

export async function importLeads(actor: Actor, input: { csv?: string }) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  if (!isOwner(actor)) return err('Lead-source import is owner-only.', 403);
  const records = parseCsv(input.csv || '');
  if (!records.length) return err('No lead rows found. CSV header: name,email,phone,source,campaign,consent_service,consent_marketing.', 400);
  if (records.length > 500) return err('Import is capped at 500 rows per file.', 400);
  const { rows, errors, excludedTest } = validateLeadRows(records);
  const s = await loadScoped(svc, actor);
  const existingEmails = new Set(s.allContacts.flatMap((c) => (c.emails || []).map((e) => e.toLowerCase())));
  const existingPhones = new Set(s.allContacts.flatMap((c) => (c.phones || []).map((p) => p.replace(/[^\d+]/g, ''))));
  const seen = new Set<string>(); let deduped = 0;
  const fresh = rows.filter((r) => {
    const k = r.email || r.phone;
    if (seen.has(k) || (r.email && existingEmails.has(r.email)) || (r.phone && existingPhones.has(r.phone))) {
      deduped++; return false;
    }
    seen.add(k); return true;
  });
  let imported = 0;
  for (const r of fresh) {
    const { data, error } = await svc.from('crm_contacts').insert({
      team_id: s.teamId, name: r.name || null,
      emails: r.email ? [r.email] : [], phones: r.phone ? [r.phone] : [],
      source: r.source, campaign: r.campaign || null, vertical: 'realty',
      stage: 'New', tags: ['import:phase6'], is_test: false,
    }).select('id').single();
    if (error) { errors.push({ row: 0, error: error.message }); continue; }
    const consentRows = [{
      team_id: s.teamId, contact_id: data.id, channel: 'service_email',
      granted_at: r.consentAt || new Date().toISOString(), method: 'csv_import_owner',
      form_version: 'phase6-lead-import-v1',
    }];
    if (r.marketingConsent) consentRows.push({ ...consentRows[0], channel: 'marketing_email' });
    await svc.from('crm_consents').insert(consentRows);
    imported++;
  }
  return { ok: true as const, imported, deduped, excluded_test: excludedTest, errors };
}

// --- Dry-run actions ------------------------------------------------------------------
async function insertDrafts(svc: Svc, teamId: string | null, rows: {
  kind: string; contactId: string; dedupeKey: string; title: string; detail: Record<string, unknown>;
}[]) {
  if (!rows.length) return { created: 0, deduped: 0, tasks: 0 };
  const { data: existing } = await svc.from('crm_notifications')
    .select('dedupe_key').in('dedupe_key', rows.map((r) => r.dedupeKey));
  const have = new Set((existing || []).map((r: any) => r.dedupe_key));
  const seenKeys = new Set<string>();
  const fresh = rows.filter((r) => {
    if (have.has(r.dedupeKey) || seenKeys.has(r.dedupeKey)) return false;
    seenKeys.add(r.dedupeKey); return true;
  });
  if (fresh.length) {
    const { error } = await svc.from('crm_notifications').insert(fresh.map((r) => ({
      team_id: teamId, kind: r.kind, contact_id: r.contactId, channel: 'dry_run',
      dedupe_key: r.dedupeKey, status: 'dry_run', sent_at: null,
      detail: { ...r.detail, dry_run: true, sent: false },
    })));
    if (error) throw new Error(error.message);
    const { error: taskError } = await svc.from('crm_tasks').insert(fresh.map((r) => ({
      team_id: teamId, contact_id: r.contactId, title: r.title,
      due_date: new Date(Date.now() + 86400_000).toISOString().slice(0, 10),
      priority: 'Normal', done: false, auto_created: true,
    })));
    if (taskError) throw new Error(taskError.message);
  }
  return { created: fresh.length, deduped: rows.length - fresh.length, tasks: fresh.length };
}

export async function runReengagementScan(actor: Actor, input: { asOf?: string } = {}) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  const summary = await growthSummary(actor, input);
  if ('error' in summary) return summary;
  const s = await loadScoped(svc, actor);
  try {
    const res = await insertDrafts(svc, s.teamId, summary.scanner.hits.map((h) => ({
      kind: 'reengagement_dry_run', contactId: h.contactId, dedupeKey: h.dedupeKey,
      title: `Re-engagement (${h.kind.replaceAll('_', ' ')}): ${h.name} — review draft, nothing sent`,
      detail: { hit_kind: h.kind, reason: h.reason, score: h.score, draft: h.draft },
    })));
    return { ok: true as const, hits: summary.scanner.hits.length, excluded: summary.scanner.excluded, ...res, live_sends: false as const };
  } catch (e) { return err(e instanceof Error ? e.message : 'Scan failed.', 500); }
}

export async function runReferralScan(actor: Actor, input: { asOf?: string } = {}) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  const summary = await growthSummary(actor, input);
  if ('error' in summary) return summary;
  const s = await loadScoped(svc, actor);
  try {
    const res = await insertDrafts(svc, s.teamId, summary.referral.hits.map((h) => ({
      kind: 'referral_draft', contactId: h.contactId, dedupeKey: h.dedupeKey,
      title: `Referral touch (${h.kind.replaceAll('_', ' ')}): ${h.name} — review draft, nothing sent`,
      detail: { hit_kind: h.kind, due_date: h.dueDate, reason: h.reason, draft: h.draft },
    })));
    return { ok: true as const, hits: summary.referral.hits.length, excluded: summary.referral.excluded, ...res, live_sends: false as const };
  } catch (e) { return err(e instanceof Error ? e.message : 'Referral scan failed.', 500); }
}

export async function setReferralSource(actor: Actor, input: {
  contactId: string; referredByContactId?: string; referralSource?: string;
}) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  const { data: contact } = await svc.from('crm_contacts').select('*').eq('id', input.contactId).maybeSingle();
  if (!contact) return err('Contact not found.', 404);
  if (!canSeeContact(actor, contact as CrmContact)) return err('That contact is outside your scope.', 403);
  if (input.referredByContactId && input.referredByContactId === input.contactId) {
    return err('A contact cannot refer themselves.', 400);
  }
  const { error } = await svc.from('crm_contacts').update({
    referred_by_contact_id: input.referredByContactId || null,
    referral_source: (input.referralSource || '').trim().slice(0, 120) || null,
    updated_at: new Date().toISOString(),
  }).eq('id', input.contactId);
  if (error) return err(error.message, 500);
  return { ok: true as const, contact_id: input.contactId };
}

export async function saveDailyBriefSettings(actor: Actor, input: { time?: string; weekdays?: string[]; enabled?: boolean }) {
  const svc = svcOrErr(); if ('error' in svc) return svc;
  if (!isOwner(actor)) return err('Daily-brief settings are owner-only.', 403);
  const time = /^\d{2}:\d{2}$/.test(input.time || '') ? input.time! : '07:30';
  const weekdays = (input.weekdays || []).filter((d) => ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].includes(d));
  const s = await loadScoped(svc, actor);
  const { data: existing } = await svc.from('crm_automations')
    .select('id').eq('trigger', 'daily_brief').maybeSingle();
  const conditions = { dry_run_locked: true, time, weekdays: weekdays.length ? weekdays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] };
  const { error } = existing
    ? await svc.from('crm_automations').update({ conditions, enabled: Boolean(input.enabled) }).eq('id', existing.id)
    : await svc.from('crm_automations').insert({
        team_id: s.teamId, name: 'Daily brief — weekday 7:30 a.m. (preview only, no send scheduled)',
        trigger: 'daily_brief', conditions, steps: [], enabled: Boolean(input.enabled),
      });
  if (error) return err(error.message, 500);
  return { ok: true as const, daily_brief: { ...conditions, enabled: Boolean(input.enabled), send_state: 'preview_only_no_send_scheduled' } };
}
