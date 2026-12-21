// lib/finance-conversion.ts — Finance conversion upgrade (Dec 5, 2026).
//
// Pure helpers shared by the project-page CTA, the 60-second readiness
// check, intro delivery reliability, and the CRM Growth finance funnel.
//
// Privacy contract:
// - Financial inputs live ONLY in the gated mortgage CRM. They are never
//   placed in URLs, analytics metadata, intro notifications, or logs.
// - Funnel metadata is allowlisted to source / surface / project slug.
// - Instant notifications carry contact + project + source only.
// - No rate is ever assumed: a price range is produced only from a rate
//   the buyer entered. Without one, the result is a monthly-payment
//   capacity range, not an invented price.

import { maxMortgageFromPaymentCents } from './finance';

export const READINESS_TIMELINES = [
  '0-3 months',
  '3-6 months',
  '6-12 months',
  '12+ months',
  'Just researching',
] as const;
export type ReadinessTimeline = (typeof READINESS_TIMELINES)[number];

export const READINESS_CREDIT_RANGES = [
  'Excellent (760+)',
  'Good (680-759)',
  'Fair (600-679)',
  'Below 600',
  'Not sure',
] as const;
export type ReadinessCreditRange = (typeof READINESS_CREDIT_RANGES)[number];

export const FINANCE_FUNNEL_EVENTS = [
  'finance_view',
  'finance_cta_click',
  'readiness_start',
  'readiness_complete',
  'finance_intro',
  'finance_booked_click',
] as const;
export type FinanceFunnelEvent = (typeof FINANCE_FUNNEL_EVENTS)[number];

export interface ReadinessInput {
  annualIncomeCents: number;
  downPaymentCents: number;
  monthlyDebtsCents: number;
  /** Buyer-entered rate only. Null means no price range is calculated. */
  ratePct: number | null;
  amortizationYears?: number;
}

export interface ReadinessResult {
  grossMonthlyCents: number;
  /** 32% GDS housing budget (mortgage + tax + heat + half condo fees). */
  maxHousingCents: number;
  /** Payment capacity after also respecting 44% TDS with entered debts.
   *  Property tax, heating and condo fees are not entered in the 60-second
   *  flow, so this is a ceiling before those housing costs. */
  paymentCapacityCents: number;
  paymentRangeCents: { low: number; high: number } | null;
  mortgageRangeCents: { low: number; high: number } | null;
  priceRangeCents: { low: number; high: number } | null;
  tdsAtCapacityPct: number | null;
  assumptions: string[];
}

const cleanCents = (v: number) =>
  Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;

/**
 * Indicative readiness range using the existing affordability engine's
 * GDS/TDS guidelines and payment inversion. The low end is 90% of the
 * calculated payment capacity so the answer is a range, not a false
 * point estimate. This is never a pre-approval or affordability verdict.
 */
export function calculateReadiness(input: ReadinessInput): ReadinessResult {
  const income = cleanCents(input.annualIncomeCents);
  const down = cleanCents(input.downPaymentCents);
  const debts = cleanCents(input.monthlyDebtsCents);
  const amort =
    input.amortizationYears && Number.isFinite(input.amortizationYears)
      ? Math.min(30, Math.max(5, input.amortizationYears))
      : 25;
  const grossMonthlyCents = Math.round(income / 12);
  const maxHousingCents = Math.round(grossMonthlyCents * 0.32);
  const tdsPaymentRoom = Math.round(grossMonthlyCents * 0.44) - debts;
  const paymentCapacityCents = Math.max(
    0,
    Math.min(maxHousingCents, tdsPaymentRoom),
  );
  const paymentRangeCents =
    paymentCapacityCents > 0
      ? {
          low: Math.round(paymentCapacityCents * 0.9),
          high: paymentCapacityCents,
        }
      : null;
  const rateValid =
    input.ratePct !== null &&
    Number.isFinite(input.ratePct) &&
    input.ratePct >= 0 &&
    input.ratePct <= 30;
  const mortgageRangeCents =
    paymentRangeCents && rateValid
      ? {
          low: maxMortgageFromPaymentCents(
            paymentRangeCents.low,
            input.ratePct as number,
            amort,
          ),
          high: maxMortgageFromPaymentCents(
            paymentRangeCents.high,
            input.ratePct as number,
            amort,
          ),
        }
      : null;
  const priceRangeCents = mortgageRangeCents
    ? {
        low: mortgageRangeCents.low + down,
        high: mortgageRangeCents.high + down,
      }
    : null;
  return {
    grossMonthlyCents,
    maxHousingCents,
    paymentCapacityCents,
    paymentRangeCents,
    mortgageRangeCents,
    priceRangeCents,
    tdsAtCapacityPct:
      grossMonthlyCents > 0
        ? ((paymentCapacityCents + debts) / grossMonthlyCents) * 100
        : null,
    assumptions: [
      '32% gross debt service and 44% total debt service guidelines.',
      'Property tax, heating and condo fees are not included in the 60-second check, so a lender may qualify a lower payment.',
      rateValid
        ? `Price range uses your entered rate over ${amort} years; no rate was assumed for you.`
        : 'No rate was entered, so no price range was calculated and no rate was assumed.',
      'Planning estimate only — not a pre-approval, offer or affordability verdict.',
    ],
  };
}

/**
 * Allowlist funnel metadata. Financial/contact values are dropped.
 * Attribution labels only: source, surface, project slug, city, realtor
 * handle and CTA action. Anything email-like or over-long is rejected
 * so PII cannot ride along in an attribution field.
 */
const FUNNEL_LABEL_RE = /^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,79}$/;
export function sanitizeFinanceFunnelMetadata(
  meta: unknown,
): Record<string, string> {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return {};
  const src = meta as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const key of ['source', 'surface', 'project_slug', 'city', 'realtor', 'action'] as const) {
    const v = src[key];
    if (typeof v !== 'string') continue;
    const t = v.trim();
    if (t && !t.includes('@') && FUNNEL_LABEL_RE.test(t)) out[key] = t;
  }
  return out;
}

export interface FunnelEventRow {
  event?: string;
  event_type?: string;
  project_slug?: string | null;
  metadata?: Record<string, unknown> | null;
  occurred_at?: string | null;
  created_at?: string | null;
}
export interface FunnelIntroRow {
  source?: string | null;
  project_slug?: string | null;
  created_at?: string | null;
}
export interface FunnelMortgageRow {
  stage?: string | null;
  source?: string | null;
  project_slug?: string | null;
  created_at?: string | null;
  funded_at?: string | null;
  funded_date?: string | null;
  is_test?: boolean | null;
}

export interface FinanceFunnelCounts {
  financeViews: number;
  projectViews: number;
  ctaClicks: number;
  readinessStarts: number;
  readinessCompletes: number;
  intros: number;
  bookedClicks: number;
  applications: number;
  funded: number;
}
export interface FinanceFunnelRow extends FinanceFunnelCounts {
  key: string;
  label: string;
}

const emptyCounts = (): FinanceFunnelCounts => ({
  financeViews: 0,
  projectViews: 0,
  ctaClicks: 0,
  readinessStarts: 0,
  readinessCompletes: 0,
  intros: 0,
  bookedClicks: 0,
  applications: 0,
  funded: 0,
});

function inRange(iso: string | null | undefined, from: string, to: string) {
  if (!iso) return false;
  const day = iso.slice(0, 10);
  return day >= from && day <= to;
}

/**
 * Aggregate the finance funnel. Booked is a Calendly click because the
 * external booking itself is not confirmed back to Findle; the UI labels
 * it that way. Application/funded come from mortgage CRM stages.
 */
export function aggregateFinanceFunnel(input: {
  events: FunnelEventRow[];
  intros: FunnelIntroRow[];
  mortgageClients: FunnelMortgageRow[];
  from: string;
  to: string;
}): {
  totals: FinanceFunnelCounts;
  bySource: FinanceFunnelRow[];
  byProject: FinanceFunnelRow[];
} {
  const totals = emptyCounts();
  const bySource = new Map<string, FinanceFunnelRow>();
  const byProject = new Map<string, FinanceFunnelRow>();
  const rowFor = (
    map: Map<string, FinanceFunnelRow>,
    keyRaw: string | null | undefined,
    fallback: string,
  ) => {
    const key = (keyRaw || '').trim() || fallback;
    if (!map.has(key)) map.set(key, { key, label: key, ...emptyCounts() });
    return map.get(key) as FinanceFunnelRow;
  };
  const bump = (
    field: keyof FinanceFunnelCounts,
    source: string | null | undefined,
    project: string | null | undefined,
  ) => {
    totals[field] += 1;
    rowFor(bySource, source, 'Unknown source')[field] += 1;
    rowFor(byProject, project, 'No project')[field] += 1;
  };

  for (const e of input.events) {
    if (!inRange(e.occurred_at || e.created_at, input.from, input.to)) continue;
    const meta = sanitizeFinanceFunnelMetadata(e.metadata);
    const source = meta.source || meta.surface || 'Findle';
    const project = e.project_slug || meta.project_slug || null;
    const type = e.event_type || e.event;
    if (type === 'finance_view') bump('financeViews', source, project);
    else if (type === 'project_view') bump('projectViews', source, project);
    else if (type === 'finance_cta_click') bump('ctaClicks', source, project);
    else if (type === 'readiness_start') bump('readinessStarts', source, project);
    else if (type === 'readiness_complete') bump('readinessCompletes', source, project);
    else if (type === 'finance_booked_click') bump('bookedClicks', source, project);
    // finance_intro events are not double-counted: intro rows below are
    // the canonical intro count.
  }
  for (const intro of input.intros) {
    if (!inRange(intro.created_at, input.from, input.to)) continue;
    bump('intros', intro.source || 'Findle Finance', intro.project_slug);
  }
  for (const client of input.mortgageClients) {
    if (client.is_test) continue;
    const stage = client.stage || 'lead';
    if (
      ['application', 'submitted', 'conditions', 'approval', 'funded'].includes(stage) &&
      inRange(client.created_at, input.from, input.to)
    ) {
      bump('applications', client.source || 'Findle Finance', client.project_slug);
    }
    if (stage === 'funded' && inRange(client.funded_at || client.funded_date || client.created_at, input.from, input.to)) {
      bump('funded', client.source || 'Findle Finance', client.project_slug);
    }
  }
  const sortRows = (rows: FinanceFunnelRow[]) =>
    rows.sort(
      (a, b) =>
        b.intros - a.intros ||
        b.readinessCompletes - a.readinessCompletes ||
        b.ctaClicks - a.ctaClicks ||
        b.projectViews - a.projectViews ||
        a.label.localeCompare(b.label),
    );
  return {
    totals,
    bySource: sortRows([...bySource.values()]),
    byProject: sortRows([...byProject.values()]),
  };
}

export interface IntroDeliveryRow {
  status: string;
  created_at?: string | null;
  consent_at?: string | null;
  delivered_at?: string | null;
  delivery_error?: string | null;
  delivery_attempts?: number | null;
  last_delivery_attempt_at?: string | null;
  buyer_confirmation_status?: string | null;
  buyer_confirmation_at?: string | null;
  buyer_confirmation_error?: string | null;
}

export function deliveryRetryState(row: IntroDeliveryRow): {
  canRetry: boolean;
  needsUnknownConfirmation: boolean;
  reason: string;
} {
  if (row.status !== 'failed') {
    return {
      canRetry: false,
      needsUnknownConfirmation: false,
      reason: 'Only a failed delivery can be retried.',
    };
  }
  const error = (row.delivery_error || '').toLowerCase();
  const unknown =
    error.includes('delivery state unknown') ||
    error.includes('email sent but') ||
    error.includes('verify before resending') ||
    error.includes('verify in sent');
  return {
    canRetry: true,
    needsUnknownConfirmation: unknown,
    reason: unknown
      ? 'The previous send may have landed. Confirm it was checked before retrying to avoid a duplicate.'
      : 'Retry queues this introduction again; the delivery job remains idempotent by submission.',
  };
}

export function deliveryTimeline(row: IntroDeliveryRow) {
  const items: { label: string; at: string | null; detail?: string }[] = [
    { label: 'Request received', at: row.created_at || null },
  ];
  if (row.consent_at) items.push({ label: 'Service consent recorded', at: row.consent_at });
  if (row.buyer_confirmation_status) {
    items.push({
      label: `Buyer confirmation ${row.buyer_confirmation_status}`,
      at: row.buyer_confirmation_at || null,
      detail: row.buyer_confirmation_error || undefined,
    });
  }
  if (row.last_delivery_attempt_at) {
    items.push({
      label: `Provider delivery attempt ${row.delivery_attempts || 1}`,
      at: row.last_delivery_attempt_at,
    });
  }
  if (row.status === 'delivered') {
    items.push({ label: 'Delivered to Nidhi', at: row.delivered_at || null });
  } else if (row.status === 'failed') {
    items.push({
      label: 'Provider delivery failed',
      at: row.last_delivery_attempt_at || null,
      detail: row.delivery_error || undefined,
    });
  } else {
    items.push({ label: 'Queued for provider delivery', at: null });
  }
  return items;
}

export interface FinanceIntroNotice {
  name: string;
  email: string;
  phone?: string | null;
  projectTitle?: string | null;
  source?: string | null;
  service?: string | null;
}

const SYNTHETIC_DOMAINS = new Set([
  'example.com',
  'example.invalid',
  'example.net',
  'example.org',
  'test.invalid',
  'localhost',
]);

export function buildFinanceProviderAlert(notice: FinanceIntroNotice) {
  const project = notice.projectTitle?.trim() || 'No project selected';
  const source = notice.source?.trim() || 'Findle Finance';
  return {
    from: 'Findle <connect@findle.global>',
    to: 'finance@findle.global',
    subject: `New Findle Finance introduction — ${project}`,
    text: [
      'A buyer asked for a mortgage introduction on findle.global and consented to be contacted.',
      '',
      `Name: ${notice.name}`,
      `Email: ${notice.email}`,
      `Phone: ${notice.phone || '-'}`,
      `Project: ${project}`,
      `Source: ${source}`,
      `Service: ${notice.service || 'Purchase'}`,
      '',
      'Only contact, project and source details are included here. Financial inputs stay in the gated mortgage CRM.',
    ].join('\n'),
  };
}

export function buildFinanceBuyerConfirmation(
  notice: FinanceIntroNotice,
  unsubscribeUrl?: string | null,
) {
  const first = notice.name.trim().split(/\s+/)[0] || 'there';
  const project = notice.projectTitle?.trim();
  return {
    from: 'Findle <connect@findle.global>',
    to: notice.email.trim().toLowerCase(),
    subject: 'Your Findle Finance request is received',
    text: [
      `Hi ${first},`,
      '',
      `Your mortgage introduction request${project ? ` for ${project}` : ''} is received.`,
      'Nidhi Sharma, Mortgage Agent Level 2 at Mortgage Alliance Company of Canada Inc. (FSRA Brokerage Licence #10530), will contact you about next steps.',
      '',
      'This was not a mortgage application and implies no approval.',
      'Questions: 437-580-0999',
      // Phase 3: every Resend mail to a consumer carries the one-click
      // unsubscribe footer + headers, even this service confirmation.
      // Unsubscribing stops marketing only; it does not cancel this
      // introduction request.
      ...(unsubscribeUrl
        ? ['', '—', `Marketing emails from Findle: unsubscribe at ${unsubscribeUrl}`, 'This does not cancel your introduction request.']
        : []),
    ].join('\n'),
    ...(unsubscribeUrl
      ? {
          headers: {
            'List-Unsubscribe': `<${unsubscribeUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
        }
      : {}),
  };
}

type EmailSender = (
  msg: ReturnType<typeof buildFinanceProviderAlert>,
  idempotencyKey?: string,
) => Promise<void>;

/**
 * Instant-alert gate status for admin/reporting (Dec 12, 2026). Sends
 * stay OFF unless FINANCE_INSTANT_SENDS_ENABLED=true AND a Resend key
 * is configured; either missing piece fails safe to the existing
 * 15-minute delivery sweep. Env names only — values are never exposed.
 */
export function financeInstantAlertStatus(
  env: Record<string, string | undefined> = process.env,
): { enabled: boolean; resendConfigured: boolean; ready: boolean; blocker: string | null } {
  const enabled = env.FINANCE_INSTANT_SENDS_ENABLED === 'true';
  const resendConfigured = Boolean(env.RESEND_API_KEY);
  return {
    enabled,
    resendConfigured,
    ready: enabled && resendConfigured,
    blocker: !enabled
      ? 'FINANCE_INSTANT_SENDS_ENABLED is not true — instant sends are gated off; the 15-minute delivery sweep remains the path.'
      : !resendConfigured
        ? 'RESEND_API_KEY is not configured in this environment — instant sends fail safe to the 15-minute delivery sweep.'
        : null,
  };
}

/**
 * Instant notification path. Disabled unless
 * FINANCE_INSTANT_SENDS_ENABLED=true, so preview/testing can never send
 * live mail by accident. Claims are supplied by the API route and are
 * atomic in Postgres; a failed definite send releases its claim so the
 * existing delivery sweep remains the fallback.
 */
export async function notifyFinanceIntroInstant(
  notice: FinanceIntroNotice,
  deps: {
    env?: Record<string, string | undefined>;
    sender?: EmailSender;
    claimProvider?: () => Promise<boolean>;
    releaseProvider?: () => Promise<void>;
    claimBuyer?: () => Promise<boolean>;
    releaseBuyer?: () => Promise<void>;
    markBuyer?: (status: 'sent' | 'failed' | 'queued', error?: string) => Promise<void>;
    /** Submission id for Resend idempotency keys (duplicate-send guard). */
    submissionId?: string;
    /** Record a definite instant provider failure without flipping
     *  status — the delivery sweep still owns delivery, admin sees it. */
    onProviderFailure?: (error: string) => Promise<void>;
    /** Phase 3: signed /unsubscribe URL for the buyer confirmation. */
    makeUnsubscribeUrl?: (email: string) => string;
  } = {},
): Promise<{ provider: string; buyer: string }> {
  const env = deps.env ?? process.env;
  if (env.FINANCE_INSTANT_SENDS_ENABLED !== 'true') {
    return { provider: 'queued', buyer: 'queued' };
  }
  const domain = notice.email.split('@').pop()?.toLowerCase() || '';
  if (SYNTHETIC_DOMAINS.has(domain)) return { provider: 'synthetic', buyer: 'synthetic' };
  const sender =
    deps.sender ??
    (env.RESEND_API_KEY
      ? async (msg: ReturnType<typeof buildFinanceProviderAlert>, idempotencyKey?: string) => {
          const res = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
              Authorization: `Bearer ${env.RESEND_API_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(msg),
            signal: AbortSignal.timeout(10_000),
          });
          if (!res.ok) throw new Error(`Resend responded ${res.status}`);
        }
      : null);
  if (!sender) return { provider: 'queued', buyer: 'queued' };

  let provider = 'queued';
  if (deps.claimProvider && (await deps.claimProvider())) {
    try {
      await sender(
        buildFinanceProviderAlert(notice),
        deps.submissionId ? `finance-intro-${deps.submissionId}-provider` : undefined,
      );
      provider = 'sent';
    } catch (e) {
      await deps.releaseProvider?.().catch(() => {});
      provider = 'queued';
      await deps
        .onProviderFailure?.(
          `instant alert failed: ${e instanceof Error ? e.message.slice(0, 240) : 'send failed'}`,
        )
        .catch(() => {});
    }
  } else if (deps.claimProvider) {
    provider = 'already_claimed';
  }

  let buyer = 'queued';
  if (deps.claimBuyer && (await deps.claimBuyer())) {
    try {
      await sender(
        buildFinanceBuyerConfirmation(notice, deps.makeUnsubscribeUrl?.(notice.email)),
        deps.submissionId ? `finance-intro-${deps.submissionId}-buyer` : undefined,
      );
      buyer = 'sent';
      await deps.markBuyer?.('sent').catch(() => {});
    } catch (e) {
      await deps.releaseBuyer?.().catch(() => {});
      buyer = 'queued';
      await deps
        .markBuyer?.('queued', e instanceof Error ? e.message.slice(0, 300) : 'send failed')
        .catch(() => {});
    }
  } else if (deps.claimBuyer) {
    buyer = 'already_claimed';
  }
  return { provider, buyer };
}
