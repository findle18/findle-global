// POST /api/finance/readiness — 60-second readiness check.
// Service consent is enforced server-side. Financial inputs are stored
// ONLY on the gated mortgage CRM client file; the intro row and instant
// notifications carry contact + project + source only. Submission ID
// dedupes both records. Instant sends are gated off unless
// FINANCE_INSTANT_SENDS_ENABLED=true (preview/testing never sends).
import { NextResponse } from 'next/server';
import { unsubscribeUrlFor } from '../../../../lib/unsubscribe';
import { serviceRoleClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import {
  calculateReadiness,
  notifyFinanceIntroInstant,
  READINESS_CREDIT_RANGES,
  READINESS_TIMELINES,
} from '../../../../lib/finance-conversion';
import {
  FINANCE_CONSENT_VERSION,
  FINANCE_DISCLOSURE_VERSION,
  NIDHI_BOOKING_URL,
  NIDHI_WHATSAPP_URL,
  PROVIDER_RECIPIENT,
} from '../../../../lib/finance-provider';
import { parsePriceBasis, parsePriceCents } from '../../../../lib/finance';
import { parseDepositLines } from '../../../../lib/deposits';
import { priceBasisLabel } from '../../../../lib/talk-helpers';
import {
  evaluateFinanceSpam,
  FINANCE_SPAM_GENERIC_ERROR,
} from '../../../../lib/finance-spam-guard';
import {
  checkFinanceRepeatThrottle,
  logFinanceSpamBlock,
} from '../../../../lib/finance-spam-server';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const bad = (message: string, status = 400) =>
  NextResponse.json({ error: message }, { status });
const clean = (v: unknown, max: number) =>
  typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : null;
const cents = (v: unknown, max: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max
    ? Math.floor(v)
    : null;

export async function POST(req: Request) {
  const rl = checkRateLimit(req, {
    limit: 20,
    windowMs: 60_000,
    keyPrefix: 'api/finance/readiness',
  });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return bad('Invalid request body.');
  }
  if (body.contactConsent !== true) {
    return bad('Service-contact permission is required to send a request.');
  }
  const submissionId = clean(body.submissionId, 128);
  const name = clean(body.contactName, 120);
  const email = clean(body.contactEmail, 254);
  const phone = clean(body.contactPhone, 40);
  if (!submissionId || !name || !email || !EMAIL_RE.test(email)) {
    return bad('Name, valid email and submission ID are required.');
  }
  // Spam guard (Dec 13, 2026): same shared guard as the intro route so
  // bots cannot bypass via readiness. Blocked = no intro row, no CRM
  // client, generic error.
  const spam = evaluateFinanceSpam({
    honeypot: body.website,
    formStartedAt: body.formStartedAt,
    formToken: body.formToken,
    contactName: name,
    contactEmail: email,
    contactPhone: phone,
  });
  if (spam.blocked) {
    logFinanceSpamBlock('api/finance/readiness', spam);
    return bad(FINANCE_SPAM_GENERIC_ERROR);
  }
  const income = cents(body.annualIncomeCents, 1_000_000_000);
  const down = cents(body.downPaymentCents, 1_000_000_000);
  const debts = cents(body.monthlyDebtsCents, 100_000_000);
  if (!income || down === null || debts === null) {
    return bad('Income, down payment and monthly debts are required.');
  }
  const timeline = clean(body.timeline, 40);
  if (!timeline || !(READINESS_TIMELINES as readonly string[]).includes(timeline)) {
    return bad('Choose a buying timeline.');
  }
  const creditRange = clean(body.creditRange, 40);
  if (creditRange && !(READINESS_CREDIT_RANGES as readonly string[]).includes(creditRange)) {
    return bad('Unknown credit range.');
  }
  const ratePct =
    body.ratePct === null || body.ratePct === undefined || body.ratePct === ''
      ? null
      : typeof body.ratePct === 'number' && Number.isFinite(body.ratePct)
        ? body.ratePct
        : Number.NaN;
  if (ratePct !== null && (!Number.isFinite(ratePct) || ratePct < 0 || ratePct > 30)) {
    return bad('Enter a rate between 0% and 30%, or leave it blank.');
  }
  const source = clean(body.source, 80) || 'finance-readiness';
  const projectSlug = clean(body.projectSlug, 160);
  const visitorId = clean(body.visitorId, 80);

  const svc = serviceRoleClient();
  if (!svc) return bad('Finance storage is temporarily unavailable.', 503);

  const repeat = await checkFinanceRepeatThrottle(svc, {
    email,
    phone,
    submissionId,
  });
  if (repeat.blocked) {
    logFinanceSpamBlock('api/finance/readiness', repeat);
    return bad(FINANCE_SPAM_GENERIC_ERROR, 429);
  }

  // Project facts are resolved server-side; client-sent price/deposit
  // values are never trusted or stored.
  let project: {
    id: string;
    slug: string;
    title: string;
    city: string | null;
    price_text: string | null;
    price_basis: string | null;
    deposit_list: string[] | null;
  } | null = null;
  if (projectSlug) {
    const { data } = await svc
      .from('c21_portal_listings')
      .select('id, slug, title, city, price_text, price_basis, deposit_list')
      .eq('slug', projectSlug)
      .maybeSingle();
    project = data || null;
    if (!project) return bad('That project could not be found.');
  }

  const result = calculateReadiness({
    annualIncomeCents: income,
    downPaymentCents: down,
    monthlyDebtsCents: debts,
    ratePct,
    amortizationYears: 25,
  });
  const projectPriceCents = project?.price_text
    ? parsePriceCents(project.price_text)
    : null;
  const basis = project
    ? project.price_basis && project.price_basis !== 'unknown'
      ? project.price_basis
      : parsePriceBasis(project.price_text || '')
    : null;
  const depositPlans = project ? parseDepositLines(project.deposit_list || []).plans : [];

  const introBase = {
    owner_id: null,
    plan_id: null,
    contact_name: name,
    contact_email: email,
    contact_phone: phone,
    recipient: PROVIDER_RECIPIENT,
    service: 'Purchase',
    property_type: 'residential',
    contact_consent: true,
    marketing_consent: body.marketingConsent === true,
    consent_at: new Date().toISOString(),
    consent_version: FINANCE_CONSENT_VERSION,
    disclosure_version: FINANCE_DISCLOSURE_VERSION,
    status: 'received',
    submission_id: submissionId,
  };
  let intro: { id: string; status: string } | null = null;
  let deduped = false;
  const introInsert = await svc
    .from('finance_intro_requests')
    .insert({
      ...introBase,
      project_slug: project?.slug || null,
      project_title: project?.title || null,
      source,
    })
    .select('id, status')
    .single();
  if (introInsert.error?.code === '23505') {
    deduped = true;
    const { data } = await svc
      .from('finance_intro_requests')
      .select('id, status')
      .eq('submission_id', submissionId)
      .maybeSingle();
    intro = data;
  } else if (introInsert.error) {
    // Graceful degradation if the additive migration is not applied yet.
    const fallback = await svc
      .from('finance_intro_requests')
      .insert(introBase)
      .select('id, status')
      .single();
    if (fallback.error?.code === '23505') {
      deduped = true;
      const { data } = await svc
        .from('finance_intro_requests')
        .select('id, status')
        .eq('submission_id', submissionId)
        .maybeSingle();
      intro = data;
    } else if (fallback.error) {
      return bad('Could not record the request.', 500);
    } else {
      intro = fallback.data;
    }
  } else {
    intro = introInsert.data;
  }
  if (!intro) return bad('Could not record the request.', 500);

  const { data: broker } = await svc
    .from('mortgage_brokers')
    .select('id, booking_url')
    .eq('email', 'finance@findle.global')
    .eq('status', 'active')
    .maybeSingle();
  if (!broker) return bad('Mortgage CRM is temporarily unavailable.', 503);

  const [firstName, ...rest] = name.split(/\s+/);
  const clientBase = {
    broker_id: broker.id,
    first_name: firstName,
    last_name: rest.join(' ') || '—',
    email,
    phone,
    stage: 'lead',
    source,
    tags: ['finance-readiness'],
    property_price_cents: projectPriceCents,
    down_payment_cents: down,
    contract_rate_bps: ratePct === null ? null : Math.round(ratePct * 100),
    amortization_years: 25,
    annual_income_cents: income,
    monthly_debts_cents: debts,
    marketing_consent: body.marketingConsent === true,
    marketing_consent_at:
      body.marketingConsent === true ? new Date().toISOString() : null,
    score_json: {
      readiness: {
        timeline,
        creditRange: creditRange || null,
        projectSlug: project?.slug || null,
        projectTitle: project?.title || null,
        paymentRangeCents: result.paymentRangeCents,
        priceRangeCents: result.priceRangeCents,
        assumptions: result.assumptions,
        calculatedAt: new Date().toISOString(),
      },
    },
  };
  let clientId: string | null = null;
  const clientInsert = await svc
    .from('mortgage_clients')
    .insert({
      ...clientBase,
      readiness_timeline: timeline,
      credit_range: creditRange,
      project_slug: project?.slug || null,
      project_title: project?.title || null,
      intro_request_id: intro.id,
      readiness_submission_id: submissionId,
    })
    .select('id')
    .single();
  if (clientInsert.error?.code === '23505') {
    const { data } = await svc
      .from('mortgage_clients')
      .select('id')
      .eq('readiness_submission_id', submissionId)
      .maybeSingle();
    clientId = data?.id || null;
  } else if (clientInsert.error) {
    const fallback = await svc
      .from('mortgage_clients')
      .insert(clientBase)
      .select('id')
      .single();
    if (fallback.error) return bad('Could not create the finance file.', 500);
    clientId = fallback.data.id;
  } else {
    clientId = clientInsert.data.id;
  }

  // Privacy-safe funnel events. No financial/contact values.
  if (visitorId && !deduped) {
    const { data: teams } = await svc.from('crm_teams').select('id').limit(1);
    await svc.from('crm_site_events').insert([
      {
        team_id: teams?.[0]?.id || null,
        visitor_id: visitorId,
        event: 'readiness_complete',
        project_slug: project?.slug || null,
        page: '/finance/readiness',
        metadata: { source, surface: 'readiness', project_slug: project?.slug || '' },
        occurred_at: new Date().toISOString(),
      },
      {
        team_id: teams?.[0]?.id || null,
        visitor_id: visitorId,
        event: 'finance_intro',
        project_slug: project?.slug || null,
        page: '/finance/readiness',
        metadata: { source, surface: 'readiness', project_slug: project?.slug || '' },
        occurred_at: new Date().toISOString(),
      },
    ]);
  }

  const claim = async (column: string) => {
    const { data, error } = await svc
      .from('finance_intro_requests')
      .update({ [column]: new Date().toISOString() })
      .eq('id', intro?.id)
      .is(column, null)
      .select('id');
    return !error && (data?.length || 0) > 0;
  };
  const release = async (column: string) => {
    await svc
      .from('finance_intro_requests')
      .update({ [column]: null })
      .eq('id', intro?.id);
  };
  const notice = {
    name,
    email,
    phone,
    projectTitle: project?.title || null,
    source,
    service: 'Purchase',
  };
  const delivery = deduped
    ? { provider: 'deduped', buyer: 'deduped' }
    : await notifyFinanceIntroInstant(notice, {
        submissionId,
        makeUnsubscribeUrl: (email: string) => unsubscribeUrlFor(process.env, email),
        onProviderFailure: async (errorText) => {
          await svc
            .from('finance_intro_requests')
            .update({ delivery_error: errorText, last_delivery_attempt_at: new Date().toISOString() })
            .eq('submission_id', submissionId);
        },
        claimProvider: () => claim('provider_alert_claim_at'),
        releaseProvider: () => release('provider_alert_claim_at'),
        claimBuyer: () => claim('buyer_confirmation_claim_at'),
        releaseBuyer: () => release('buyer_confirmation_claim_at'),
        markBuyer: async (status, error) => {
          await svc
            .from('finance_intro_requests')
            .update({
              buyer_confirmation_status: status,
              buyer_confirmation_at: status === 'sent' ? new Date().toISOString() : null,
              buyer_confirmation_error: error || null,
            })
            .eq('id', intro?.id);
        },
      }).catch(() => ({ provider: 'queued', buyer: 'queued' }));

  // If instant provider alert actually sent, close the delivery state so
  // the 15-minute sweep cannot duplicate it.
  if (delivery.provider === 'sent') {
    await svc
      .from('finance_intro_requests')
      .update({
        status: 'delivered',
        delivered_at: new Date().toISOString(),
        delivery_error: null,
        last_delivery_attempt_at: new Date().toISOString(),
      })
      .eq('id', intro.id)
      .eq('status', 'received');
  }

  return NextResponse.json(
    {
      ok: true,
      deduped,
      introId: intro.id,
      clientId,
      delivery,
      result,
      project: project
        ? {
            slug: project.slug,
            title: project.title,
            city: project.city,
            priceText: project.price_text,
            priceCents: projectPriceCents,
            priceBasis: basis,
            priceBasisLabel: priceBasisLabel(basis),
            depositPublished: depositPlans.length > 0,
            depositPlanCount: depositPlans.length,
          }
        : null,
      bookingUrl:
        typeof broker.booking_url === 'string' && broker.booking_url
          ? broker.booking_url
          : NIDHI_BOOKING_URL,
      whatsappUrl: NIDHI_WHATSAPP_URL,
    },
    { status: deduped ? 200 : 201 },
  );
}
