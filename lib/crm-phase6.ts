// lib/crm-phase6.ts — Findle CRM Phase 6 (Growth and reports, Dec 3, 2026).
// Pure logic: spend/lead CSV parsing + validation, source/campaign
// performance (spend/leads/deals/CPL/CPD in exact cents), re-engagement
// scanner, referral queue/drafts, 12-month commission forecast, conversion
// funnel, leaderboard. No I/O, no sends, no invented figures.
//
// Gates (Sam, Dec 3 2026): Meta automation stopped Sep 22 2026 stands —
// no Meta/Google account connection, no live lead sync, no ad spend, no
// offline-conversion upload. Sync surfaces are GATED with honest state;
// spend and lead-source data enter only by owner manual/CSV import.
// Re-engagement and referral actions are dry-run tasks/drafts only.
// Commission/financial data is private CRM only.
import {
  CRM_STAGES, crmStageOf, isDoNotContact, scoreContact,
  type CrmActivity, type CrmConsent, type CrmContact, type CrmSiteEvent,
} from './crm-phase2';
import { consentVerdict } from './crm-phase3';
import type { CommissionRow } from './crm-phase5';

export const PHASE6_MARKER = 'crm-phase6-growth-reports-v1';

export const SYNC_GATE_COPY =
  'Meta and Google lead sync is gated OFF. Meta automation was stopped on ' +
  'Sep 22, 2026 and no Meta or Google account is connected — no live lead ' +
  'sync, no ad spend and no offline-conversion upload happens from Findle ' +
  'CRM. Enter or CSV-import spend and lead-source rows below (owner only) ' +
  'so cost per lead / cost per deal compute from real entered figures.';

export const DRY_RUN_COPY =
  'Dry-run only: scanner and referral actions create tasks and draft ' +
  'records for review. Nothing is sent to any contact.';

// --- CSV parsing (quoted fields, CRLF) ---------------------------------------
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = []; let field = ''; let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase().replace(/[\s-]+/g, '_'));
  return rows.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()])));
}

/** Exact decimal dollars -> cents. Rejects >2dp, negatives, junk. */
export function dollarsToCentsExact(v: string): number | null {
  const s = v.trim().replace(/^\$/, '').replace(/,/g, '');
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] || '').padEnd(2, '0') || 0);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isDateStr = (v: string) => DATE_RE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
export const normKey = (v: string | null | undefined) => (v || '').trim().toLowerCase().replace(/\s+/g, ' ');

// --- Spend import --------------------------------------------------------------
export type SpendRowInput = {
  spendDate: string; source: string; campaign: string; amountCents: number;
  reportedLeads: number | null; reportedDeals: number | null;
  externalRef: string; note: string; importKey: string;
};
export type RowError = { row: number; error: string };

export function spendImportKey(r: Omit<SpendRowInput, 'importKey' | 'note' | 'reportedLeads' | 'reportedDeals'>): string {
  return ['spend', normKey(r.source), normKey(r.campaign), r.spendDate, r.amountCents, normKey(r.externalRef)].join(':');
}

/** Validate spend rows (CSV records or manual form mapped to same shape).
 *  Amount is `amount` (dollars, exact) or `amount_cents` (integer). */
export function validateSpendRows(records: Record<string, string>[]): { rows: SpendRowInput[]; errors: RowError[] } {
  const rows: SpendRowInput[] = []; const errors: RowError[] = [];
  records.forEach((rec, i) => {
    const at = i + 2; // CSV line (header = 1)
    const spendDate = rec.date || rec.spend_date || '';
    const source = (rec.source || '').trim();
    const campaign = (rec.campaign || '').trim();
    let amountCents: number | null = null;
    if (rec.amount_cents) {
      amountCents = /^\d+$/.test(rec.amount_cents.trim()) ? Number(rec.amount_cents.trim()) : null;
    } else if (rec.amount) amountCents = dollarsToCentsExact(rec.amount);
    const intOrNull = (v?: string) => (v && /^\d+$/.test(v.trim()) ? Number(v.trim()) : null);
    if (!isDateStr(spendDate)) { errors.push({ row: at, error: 'date (YYYY-MM-DD) required' }); return; }
    if (!source) { errors.push({ row: at, error: 'source required — spend is never unattributed' }); return; }
    if (amountCents == null || amountCents <= 0) { errors.push({ row: at, error: 'amount > 0 required (dollars, max 2 decimals, or amount_cents)' }); return; }
    const base = {
      spendDate, source, campaign, amountCents,
      reportedLeads: intOrNull(rec.reported_leads || rec.leads),
      reportedDeals: intOrNull(rec.reported_deals || rec.deals),
      externalRef: (rec.external_ref || rec.reference || '').trim(),
      note: (rec.note || '').trim().slice(0, 300),
    };
    rows.push({ ...base, importKey: spendImportKey(base) });
  });
  return { rows, errors };
}

// --- Lead-source import ----------------------------------------------------------
export type LeadRowInput = {
  name: string; email: string; phone: string; source: string; campaign: string;
  serviceConsent: boolean; marketingConsent: boolean; consentAt: string | null;
};
const truthy = (v: string) => /^(true|yes|y|1)$/i.test(v.trim());
const falsy = (v: string) => /^(false|no|n|0)$/i.test(v.trim());

/** Consent fields are required columns; a row without explicit service
 *  consent is rejected (no consent = no lead). Test-flagged rows are
 *  excluded, never imported. */
export function validateLeadRows(records: Record<string, string>[]): { rows: LeadRowInput[]; errors: RowError[]; excludedTest: number } {
  const rows: LeadRowInput[] = []; const errors: RowError[] = []; let excludedTest = 0;
  records.forEach((rec, i) => {
    const at = i + 2;
    if (truthy(rec.is_test || '')) { excludedTest++; return; }
    const email = (rec.email || '').trim().toLowerCase();
    const phone = (rec.phone || '').replace(/[^\d+]/g, '');
    const source = (rec.source || '').trim();
    if (!email && !phone) { errors.push({ row: at, error: 'email or phone required' }); return; }
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { errors.push({ row: at, error: 'invalid email' }); return; }
    if (!source) { errors.push({ row: at, error: 'source required' }); return; }
    if (!('consent_service' in rec) || !('consent_marketing' in rec)) {
      errors.push({ row: at, error: 'consent_service and consent_marketing columns are required' }); return;
    }
    if (!truthy(rec.consent_service) && !falsy(rec.consent_service)) {
      errors.push({ row: at, error: 'consent_service must be true/false' }); return;
    }
    if (!truthy(rec.consent_service)) {
      errors.push({ row: at, error: 'no service consent — lead not created' }); return;
    }
    rows.push({
      name: (rec.name || '').trim().slice(0, 120), email, phone, source,
      campaign: (rec.campaign || '').trim(),
      serviceConsent: true, marketingConsent: truthy(rec.consent_marketing),
      consentAt: rec.consent_at && !Number.isNaN(Date.parse(rec.consent_at)) ? new Date(rec.consent_at).toISOString() : null,
    });
  });
  return { rows, errors, excludedTest };
}

// --- Source / campaign performance ----------------------------------------------
export type SpendLite = {
  spend_date: string; amount_cents: number;
  source?: string | null; campaign_name?: string | null;
  campaign_id?: string | null; reported_leads?: number | null; leads?: number | null;
};
export type DealLite = {
  id: string; contact_id: string | null; status: string | null;
  vertical: string | null; created_at: string; firm_date?: string | null;
  closing_date?: string | null; agent_id?: string | null;
  commission_amount_cents?: number | null; commission_rate_bps?: number | null;
  purchase_price_cents?: number | null;
};
export type PerformanceRow = {
  key: string; source: string; campaign: string;
  spendCents: number; leads: number; deals: number; closed: number;
  cplCents: number | null; cpdCents: number | null;
};
export const inRange = (iso: string, from: string, to: string) => {
  const d = iso.slice(0, 10); return d >= from && d <= to;
};
/** Group key: campaign when present, else source (legacy contacts carry the
 *  campaign name in source). Spend matches the same normalized key. */
export function attributionKey(source: string | null | undefined, campaign: string | null | undefined): string {
  return normKey(campaign) || normKey(source) || '(unattributed)';
}

export function sourcePerformance(input: {
  spend: SpendLite[]; contacts: CrmContact[]; deals: DealLite[];
  from: string; to: string; campaignNameById?: Map<string, { source: string; name: string }>;
}): { rows: PerformanceRow[]; totals: PerformanceRow } {
  const map = new Map<string, PerformanceRow>();
  const get = (source: string, campaign: string) => {
    const key = attributionKey(source, campaign);
    if (!map.has(key)) map.set(key, {
      key, source: source || '(unattributed)', campaign: campaign || '',
      spendCents: 0, leads: 0, deals: 0, closed: 0, cplCents: null, cpdCents: null,
    });
    return map.get(key)!;
  };
  for (const s of input.spend) {
    if (!inRange(s.spend_date, input.from, input.to)) continue;
    const camp = s.campaign_id ? input.campaignNameById?.get(s.campaign_id) : undefined;
    get(s.source || camp?.source || '', s.campaign_name || camp?.name || '').spendCents += s.amount_cents || 0;
  }
  const contactById = new Map(input.contacts.map((c) => [c.id, c]));
  for (const c of input.contacts) {
    if (c.is_test || !inRange(c.created_at, input.from, input.to)) continue;
    const r = get(c.source || '', c.campaign || '');
    r.leads++;
    if (crmStageOf(c.stage) === 'Closed') r.closed++;
  }
  for (const d of input.deals) {
    if (!inRange(d.created_at, input.from, input.to)) continue;
    const c = d.contact_id ? contactById.get(d.contact_id) : undefined;
    if (c?.is_test) continue;
    get(c?.source || '', c?.campaign || '').deals++;
  }
  const finish = (r: PerformanceRow): PerformanceRow => ({
    ...r,
    cplCents: r.leads > 0 && r.spendCents > 0 ? Math.round(r.spendCents / r.leads) : null,
    cpdCents: r.deals > 0 && r.spendCents > 0 ? Math.round(r.spendCents / r.deals) : null,
  });
  const rows = [...map.values()].map(finish)
    .sort((a, b) => b.spendCents - a.spendCents || b.leads - a.leads || a.source.localeCompare(b.source));
  const totals = finish(rows.reduce((t, r) => ({
    ...t, spendCents: t.spendCents + r.spendCents, leads: t.leads + r.leads,
    deals: t.deals + r.deals, closed: t.closed + r.closed,
  }), { key: 'total', source: 'Total', campaign: '', spendCents: 0, leads: 0, deals: 0, closed: 0, cplCents: null, cpdCents: null }));
  return { rows, totals };
}

// --- Re-engagement scanner ---------------------------------------------------------
export type ReengagementKind = 'dormant_returned' | 'dormant_30d' | 'hot_back_on_site';
export type ReengagementHit = {
  contactId: string; name: string; kind: ReengagementKind; reason: string;
  lastEventAt: string | null; score: number; dedupeKey: string; draft: string;
};
const DAY = 86_400_000;

/** Eligible hits only: test, do-not-contact, withdrawn and no-service-
 *  consent contacts are excluded (counted separately by the caller via
 *  `excluded`). Definitions are shown on the Growth screen. */
export function scanReengagement(input: {
  contacts: CrmContact[]; events: CrmSiteEvent[]; activities: CrmActivity[];
  consentsByContact: Map<string, CrmConsent[]>;
  leadConsentByContact?: Map<string, { contact_consent?: boolean | null; marketing_consent?: boolean | null }>;
  asOf?: Date;
}): { hits: ReengagementHit[]; excluded: number } {
  const now = (input.asOf ?? new Date()).getTime();
  const evBy = new Map<string, number[]>(); const acBy = new Map<string, number[]>();
  for (const e of input.events) if (e.contact_id) evBy.set(e.contact_id, [...(evBy.get(e.contact_id) || []), Date.parse(e.occurred_at) || 0]);
  for (const a of input.activities) if (a.contact_id) acBy.set(a.contact_id, [...(acBy.get(a.contact_id) || []), Date.parse(a.occurred_at) || 0]);
  const hits: ReengagementHit[] = []; let excluded = 0;
  for (const c of input.contacts) {
    const evs = (evBy.get(c.id) || []).filter(Boolean).sort((a, b) => b - a);
    const acts = (acBy.get(c.id) || []).filter(Boolean).sort((a, b) => b - a);
    const lastEvent = evs[0] ?? null;
    const lastTouch = Math.max(lastEvent ?? 0, acts[0] ?? 0, Date.parse(c.created_at) || 0);
    const created = Date.parse(c.created_at) || now;
    const score = scoreContact(c,
      input.events.filter((e) => e.contact_id === c.id),
      input.activities.filter((a) => a.contact_id === c.id),
      input.consentsByContact.get(c.id) || [], { now }).score;
    let kind: ReengagementKind | null = null; let reason = '';
    if (lastEvent && now - lastEvent <= 3 * DAY && score >= 80) {
      kind = 'hot_back_on_site'; reason = `Hot score ${score} and back on site within 3 days`;
    } else if (lastEvent && now - lastEvent <= 14 * DAY && created <= now - 30 * DAY) {
      const prior = [...evs.slice(1), ...acts].filter((t) => t < lastEvent - DAY);
      const gapBase = prior.length ? Math.max(...prior) : created;
      if (lastEvent - gapBase >= 30 * DAY) {
        kind = 'dormant_returned';
        reason = `Returned after ${Math.floor((lastEvent - gapBase) / DAY)} days away`;
      }
    }
    if (!kind && crmStageOf(c.stage) !== 'Closed' && now - lastTouch >= 30 * DAY && created <= now - 30 * DAY) {
      kind = 'dormant_30d'; reason = `No site event or activity for ${Math.floor((now - lastTouch) / DAY)} days`;
    }
    if (!kind) continue;
    const verdict = consentVerdict(c, input.consentsByContact.get(c.id) || [],
      input.leadConsentByContact?.get(c.id) || null);
    if (c.is_test || isDoNotContact(c) || verdict.excluded || !verdict.service) { excluded++; continue; }
    const day = new Date(now).toISOString().slice(0, 10);
    const first = (c.name || 'there').split(' ')[0];
    hits.push({
      contactId: c.id, name: c.name || (c.emails || [])[0] || 'Lead', kind, reason,
      lastEventAt: lastEvent ? new Date(lastEvent).toISOString() : null, score,
      dedupeKey: `reengagement:${kind}:${c.id}:${day}`,
      draft: kind === 'dormant_30d'
        ? `Hi ${first}, checking in — are you still looking? I can send current options that fit your budget and area. Pricing is confirmed with the builder before quoting. Reply STOP to opt out.`
        : `Hi ${first}, noticed you were looking again — want the latest price list and floor plans for the projects you viewed? Pricing is confirmed with the builder before quoting. Reply STOP to opt out.`,
    });
  }
  return { hits: hits.sort((a, b) => b.score - a.score), excluded };
}

// --- Referral engine -----------------------------------------------------------------
export type ReferralKind = 'closed_plus_30d' | 'anniversary' | 'birthday' | 'home_value';
export type ReferralHit = {
  contactId: string; name: string; kind: ReferralKind; dueDate: string;
  reason: string; dedupeKey: string; draft: string;
};
type ReferralContact = CrmContact & { birthday?: string | null; home_anniversary?: string | null };
const nextAnnual = (dateStr: string, now: number): string | null => {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(dateStr || '');
  if (!m) return null;
  const y = new Date(now).getUTCFullYear();
  let t = Date.parse(`${y}-${m[1]}-${m[2]}T00:00:00Z`);
  if (t < now - DAY) t = Date.parse(`${y + 1}-${m[1]}-${m[2]}T00:00:00Z`);
  return new Date(t).toISOString().slice(0, 10);
};

/** Referral queue: closed+30d ask, upcoming anniversary/birthday (30d),
 *  annual home-value touch for closed contacts. Drafts only; consent/DNC/
 *  test excluded exactly like the scanner. */
export function referralQueue(input: {
  contacts: ReferralContact[]; deals: DealLite[];
  consentsByContact: Map<string, CrmConsent[]>;
  leadConsentByContact?: Map<string, { contact_consent?: boolean | null; marketing_consent?: boolean | null }>;
  asOf?: Date;
}): { hits: ReferralHit[]; excluded: number } {
  const now = (input.asOf ?? new Date()).getTime();
  const today = new Date(now).toISOString().slice(0, 10);
  const hits: ReferralHit[] = []; let excluded = 0;
  const eligible = (c: ReferralContact) => {
    const v = consentVerdict(c, input.consentsByContact.get(c.id) || [],
      input.leadConsentByContact?.get(c.id) || null);
    return !(c.is_test || isDoNotContact(c) || v.excluded || !v.service);
  };
  const push = (c: ReferralContact, kind: ReferralKind, dueDate: string, reason: string, draft: string) => {
    if (!eligible(c)) { excluded++; return; }
    hits.push({
      contactId: c.id, name: c.name || (c.emails || [])[0] || 'Client', kind, dueDate, reason,
      dedupeKey: `referral:${kind}:${c.id}:${dueDate.slice(0, 7)}`, draft,
    });
  };
  const byId = new Map(input.contacts.map((c) => [c.id, c]));
  for (const d of input.deals) {
    const c = d.contact_id ? byId.get(d.contact_id) : undefined;
    if (!c) continue;
    const anchor = d.closing_date || d.firm_date || d.created_at.slice(0, 10);
    const due = new Date(Date.parse(`${anchor}T00:00:00Z`) + 30 * DAY).toISOString().slice(0, 10);
    if (due <= today && Date.parse(`${due}T00:00:00Z`) >= now - 90 * DAY) {
      const first = (c.name || 'there').split(' ')[0];
      push(c, 'closed_plus_30d', due, `Deal ${anchor} + 30 days — referral ask window`,
        `Hi ${first}, hope you are settling in well. If anyone you know is thinking of buying or selling, I would be grateful for an introduction — I will take good care of them. Reply STOP to opt out.`);
    }
  }
  for (const c of input.contacts) {
    const first = (c.name || 'there').split(' ')[0];
    for (const [kind, field, label] of [
      ['anniversary', c.home_anniversary, 'Home anniversary'],
      ['birthday', c.birthday, 'Birthday'],
    ] as const) {
      if (!field) continue;
      const due = nextAnnual(field, now);
      if (due && Date.parse(`${due}T00:00:00Z`) - now <= 30 * DAY) {
        push(c, kind, due, `${label} on ${due}`,
          kind === 'birthday'
            ? `Hi ${first}, happy birthday! Wishing you a great year ahead. Reply STOP to opt out.`
            : `Hi ${first}, happy home anniversary! If you would like a current value check on your home, I can prepare one. Reply STOP to opt out.`);
      }
    }
    if (crmStageOf(c.stage) === 'Closed') {
      const created = Date.parse(c.created_at) || now;
      if (now - created >= 180 * DAY) {
        push(c, 'home_value', today, 'Closed client — annual home-value touch',
          `Hi ${first}, it has been a while — would you like an updated value check on your home and a look at what has sold nearby? Reply STOP to opt out.`);
      }
    }
  }
  const seen = new Set<string>();
  return {
    hits: hits.filter((h) => (seen.has(h.dedupeKey) ? false : (seen.add(h.dedupeKey), true)))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    excluded,
  };
}

// --- Commission forecast (12 months, entered figures only) -----------------------------
export type ForecastMonth = { month: string; cents: number; count: number; overdueCents: number };
export type ForecastItem = { source: 'commission_row' | 'deal_entered'; cents: number; dueDate: string; overdue: boolean };

/** Unpaid commission rows by due month (past-due folds into month 1 and is
 *  labelled), plus deals with an entered commission amount/rate that have
 *  no commission row yet. Nothing is projected or invented. */
export function commissionForecast(input: {
  commissions: CommissionRow[]; deals: DealLite[]; asOf?: Date;
}): { months: ForecastMonth[]; totalCents: number; items: ForecastItem[]; assumptions: string[] } {
  const asOf = input.asOf ?? new Date();
  const startY = asOf.getUTCFullYear(); const startM = asOf.getUTCMonth();
  const months: ForecastMonth[] = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(startY, startM + i, 1));
    return { month: d.toISOString().slice(0, 7), cents: 0, count: 0, overdueCents: 0 };
  });
  const today = asOf.toISOString().slice(0, 10);
  const items: ForecastItem[] = [];
  const add = (cents: number, dueDate: string, source: ForecastItem['source']) => {
    if (!cents || cents <= 0) return;
    const overdue = dueDate < today;
    const idx = overdue ? 0
      : (Number(dueDate.slice(0, 4)) - startY) * 12 + (Number(dueDate.slice(5, 7)) - 1 - startM);
    if (idx < 0 || idx >= 12) return;
    months[idx].cents += cents; months[idx].count++;
    if (overdue) months[idx].overdueCents += cents;
    items.push({ source, cents, dueDate, overdue });
  };
  const dealsWithRows = new Set<string>();
  for (const c of input.commissions) {
    if (c.deal_id) dealsWithRows.add(c.deal_id);
    if (c.paid_date) continue;
    const due = c.due_date || input.deals.find((d) => d.id === c.deal_id)?.closing_date
      || input.deals.find((d) => d.id === c.deal_id)?.firm_date || today;
    add(c.amount_cents || 0, due, 'commission_row');
  }
  for (const d of input.deals) {
    if (dealsWithRows.has(d.id)) continue;
    const cents = d.commission_amount_cents
      || (d.commission_rate_bps && d.purchase_price_cents
        ? Math.round((d.purchase_price_cents * d.commission_rate_bps) / 10000) : 0);
    add(cents || 0, d.closing_date || d.firm_date || today, 'deal_entered');
  }
  return {
    months, items,
    totalCents: months.reduce((s, m) => s + m.cents, 0),
    assumptions: [
      'Unpaid entered commission rows only, bucketed by due date (deal closing/firm date when no due date).',
      'Past-due amounts fold into the current month and are labelled overdue.',
      'Deals with an entered commission amount or rate and no commission row are included once — never double-counted.',
      'No pipeline projection: deals without entered commission figures contribute $0.',
    ],
  };
}

// --- Conversion + leaderboard ------------------------------------------------------------
export function conversionFunnel(contacts: CrmContact[]) {
  const real = contacts.filter((c) => !c.is_test);
  const counts = CRM_STAGES.map((stage) => ({
    stage, count: real.filter((c) => crmStageOf(c.stage) === stage).length,
  }));
  const total = real.length;
  const qualifiedPlus = real.filter((c) =>
    ['Qualified', 'Showing', 'Offer', 'Firm', 'Closed'].includes(crmStageOf(c.stage))).length;
  const closed = counts.find((x) => x.stage === 'Closed')?.count ?? 0;
  const rate = (n: number) => (total > 0 ? Math.round((n / total) * 1000) / 10 : null);
  return { total, counts, qualifiedPlus, closed, qualifiedRate: rate(qualifiedPlus), closedRate: rate(closed) };
}

export type LeaderboardRow = {
  userId: string; email: string; role: string; vertical: string;
  contacts: number; qualifiedPlus: number; closed: number; deals: number;
  commissionCents: number;
};
export function leaderboard(input: {
  members: { user_id: string; email: string | null; role: string; vertical: string }[];
  contacts: CrmContact[]; deals: DealLite[]; commissions: CommissionRow[];
  verticalFilter?: 'realty' | 'finance' | null;
}): LeaderboardRow[] {
  const vOk = (v: string | null | undefined) =>
    !input.verticalFilter || (v || 'realty') === input.verticalFilter || v === 'both';
  return input.members.map((m) => {
    const mine = input.contacts.filter((c) => !c.is_test && c.owner_id === m.user_id && vOk(c.vertical));
    const myDeals = input.deals.filter((d) => vOk(d.vertical)
      && input.contacts.some((c) => c.id === d.contact_id && c.owner_id === m.user_id));
    return {
      userId: m.user_id, email: m.email || m.role, role: m.role, vertical: m.vertical,
      contacts: mine.length,
      qualifiedPlus: mine.filter((c) => ['Qualified', 'Showing', 'Offer', 'Firm', 'Closed'].includes(crmStageOf(c.stage))).length,
      closed: mine.filter((c) => crmStageOf(c.stage) === 'Closed').length,
      deals: myDeals.length,
      commissionCents: input.commissions
        .filter((c) => c.agent_id === m.user_id && vOk(c.vertical))
        .reduce((s, c) => s + (c.amount_cents || 0), 0),
    };
  }).sort((a, b) => b.closed - a.closed || b.deals - a.deals || b.contacts - a.contacts);
}

// --- Webhook gate (disabled by default) ---------------------------------------------------
export function webhookGate(env: Record<string, string | undefined>): { enabled: boolean; reason: string } {
  if (env.CRM_LEAD_WEBHOOK_ENABLED !== 'true') {
    return { enabled: false, reason: 'Lead-sync webhook is disabled. Meta automation stopped Sep 22, 2026; no Meta/Google account is connected.' };
  }
  if (!(env.CRM_LEAD_WEBHOOK_SECRET || '').trim()) {
    return { enabled: false, reason: 'Lead-sync webhook secret is not configured — endpoint stays disabled.' };
  }
  return { enabled: true, reason: 'Signature verification required; sync still gated pending Sam unlock.' };
}
