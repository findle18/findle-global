// POST /api/finance/intro-requests — record a mortgage-introduction (or
// general-enquiry) request in finance_intro_requests (the auditable record
// with delivery state).
// PATCH — flip a received request to delivered / failed (admin / provider
// confirmation only; the form never marks a request delivered itself).
//
// PROVIDER CONFIGURED (2026-11-06, lib/finance-provider.ts): introductions
// go to Nidhi Sharma, Mortgage Agent Level 2, Mortgage Alliance Company
// of Canada Inc., FSRA Brokerage Licence #10530. recipient
// 'mortgage-alliance' is the introduction path; 'general-enquiry' is the
// fallback when no provider is configured (INTRODUCTIONS_ENABLED false).
//
// Consent (skill rule): service contact consent is REQUIRED and enforced
// HERE, server-side — a submission with contactConsent !== true is
// rejected with 400 and creates NO row. Both choices are stored with a
// server timestamp (consent_at). Marketing consent is a separate,
// unchecked-by-default optional choice and never gates the request.
//
// Delivery states, honestly: 'received' = recorded by Findle (and, for
// introductions, passed to Sam's CRM intake via /api/service-request so
// Sam's team forwards it to the provider). 'delivered' = the provider
// has actually received it (set by admin/provider confirmation via
// PATCH — never by the form). 'failed' = the intake failed. The form
// says "Request received" only after this POST persists.
//
// Auth: none required — guests use this form. Ownership is owner_id =
// caller when signed in, NULL for guests (migration 002). Rows are
// readable only via the service-role admin route.
// Idempotency: submission_id is UNIQUE; a repeat POST returns the
// existing record (200, deduped) instead of a duplicate. PATCH is keyed
// by the unguessable submission_id and only allows received ->
// delivered/failed.
// Payload allowlist: ONLY name, email, phone, recipient, mortgage
// service + property type (plain labels), consent flags and versions are
// accepted. No financial values, scenarios or chat transcripts are
// accepted or stored. Rate limit: 30/min per IP.

import { NextResponse } from 'next/server';
import { unsubscribeUrlFor } from '../../../../lib/unsubscribe';
import { authedClient, requireAdminUser, serviceRoleClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import {
  FINANCE_CONSENT_VERSION,
  FINANCE_DISCLOSURE_VERSION,
  INTRODUCTIONS_ENABLED,
  MORTGAGE_SERVICE_OPTIONS,
  PROPERTY_TYPE_OPTIONS,
  PROVIDER_RECIPIENT,
} from '../../../../lib/finance-provider';
import {
  deliveryRetryState,
  notifyFinanceIntroInstant,
} from '../../../../lib/finance-conversion';
import {
  evaluateFinanceSpam,
  FINANCE_SPAM_GENERIC_ERROR,
} from '../../../../lib/finance-spam-guard';
import {
  checkFinanceRepeatThrottle,
  logFinanceSpamBlock,
} from '../../../../lib/finance-spam-server';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX = { name: 120, email: 254, phone: 40, project: 200, surface: 80, version: 40 };
const RECIPIENTS = ['general-enquiry', PROVIDER_RECIPIENT] as const;
type Recipient = (typeof RECIPIENTS)[number];

function bad(message: string) {
  return NextResponse.json({ error: message }, { status: 400 });
}

function cleanString(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (!t || t.length > max) return null;
  return t;
}

async function callerId(req: Request): Promise<string | null> {
  const auth = req.headers.get('authorization');
  if (!auth) return null;
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) return null;
  return data.user.id;
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/finance/intro-requests' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return bad('Invalid request body.');
  }
  if (!body || typeof body !== 'object') return bad('Invalid request body.');
  const b = body as Record<string, unknown>;

  const submissionId = cleanString(b.submissionId, 128);
  if (!submissionId) return bad('submissionId is required.');
  const contactEmail = cleanString(b.contactEmail, MAX.email);
  if (!contactEmail || !EMAIL_RE.test(contactEmail)) return bad('A valid contactEmail is required.');

  // Service contact consent is enforced server-side: without it, no row.
  if (b.contactConsent !== true) {
    return bad('Service-contact permission is required to send a request.');
  }
  const marketingConsent = b.marketingConsent === true;

  // Spam guard (Dec 13, 2026): honeypot + form-age + gibberish-name
  // signals. Blocked submissions create no row and get a generic error.
  const spam = evaluateFinanceSpam({
    honeypot: b.website,
    formStartedAt: b.formStartedAt,
    formToken: b.formToken,
    contactName: b.contactName,
    contactEmail,
    contactPhone: b.contactPhone,
  });
  if (spam.blocked) {
    logFinanceSpamBlock('api/finance/intro-requests', spam);
    return bad(FINANCE_SPAM_GENERIC_ERROR);
  }

  const recipientRaw = cleanString(b.recipient, 40) ?? 'general-enquiry';
  if (!(RECIPIENTS as readonly string[]).includes(recipientRaw)) {
    return bad('Unknown recipient.');
  }
  const recipient = recipientRaw as Recipient;
  if (recipient === PROVIDER_RECIPIENT && !INTRODUCTIONS_ENABLED) {
    return bad('Professional introductions are not available at this time.');
  }

  // Mortgage service + property type travel as plain labels only (Sam,
  // Nov 6 — lead generation across all of the provider's services).
  // Invalid values are rejected; missing values default to Purchase /
  // residential for introductions and NULL for general enquiries.
  const serviceRaw = cleanString(b.service, 40);
  const propertyTypeRaw = cleanString(b.propertyType, 40);
  let service: string | null = null;
  let propertyType: string | null = null;
  if (recipient === PROVIDER_RECIPIENT) {
    if (serviceRaw && !(MORTGAGE_SERVICE_OPTIONS as readonly string[]).includes(serviceRaw)) {
      return bad('Unknown mortgage service.');
    }
    if (propertyTypeRaw && !(PROPERTY_TYPE_OPTIONS as readonly string[]).includes(propertyTypeRaw)) {
      return bad('Unknown property type.');
    }
    service = serviceRaw ?? 'Purchase';
    propertyType = propertyTypeRaw ?? 'residential';
  }

  // Disclosure version is set server-side from the provider config for
  // introductions, so a client cannot claim a different disclosure.
  const disclosureVersion =
    recipient === PROVIDER_RECIPIENT
      ? FINANCE_DISCLOSURE_VERSION
      : cleanString(b.disclosureVersion, MAX.version) ?? FINANCE_CONSENT_VERSION;

  const sbEarly = serviceRoleClient();
  if (!sbEarly) {
    return NextResponse.json(
      { error: 'Finance storage is temporarily unavailable.' },
      { status: 503 },
    );
  }
  const repeat = await checkFinanceRepeatThrottle(sbEarly, {
    email: contactEmail,
    phone: cleanString(b.contactPhone, MAX.phone),
    submissionId,
  });
  if (repeat.blocked) {
    logFinanceSpamBlock('api/finance/intro-requests', repeat);
    return NextResponse.json({ error: FINANCE_SPAM_GENERIC_ERROR }, { status: 429 });
  }
  const projectSlug = cleanString(b.projectSlug, 160);
  let projectTitle: string | null = null;
  if (projectSlug) {
    const { data: project } = await sbEarly
      .from('c21_portal_listings')
      .select('title')
      .eq('slug', projectSlug)
      .maybeSingle();
    if (!project) return bad('That project could not be found.');
    projectTitle = project.title;
  }
  const source = cleanString(b.source, 80) || 'finance-intro';

  const row = {
    owner_id: await callerId(req),
    plan_id: null,
    contact_name: cleanString(b.contactName, MAX.name),
    contact_email: contactEmail,
    contact_phone: cleanString(b.contactPhone, MAX.phone),
    recipient,
    service,
    property_type: propertyType,
    contact_consent: true,
    marketing_consent: marketingConsent,
    consent_at: new Date().toISOString(),
    consent_version: cleanString(b.consentVersion, MAX.version) ?? FINANCE_CONSENT_VERSION,
    disclosure_version: disclosureVersion,
    status: 'received',
    submission_id: submissionId,
  };

  const sb = sbEarly;
  let inserted = await sb
    .from('finance_intro_requests')
    .insert({ ...row, project_slug: projectSlug, project_title: projectTitle, source })
    .select('id, status')
    .single();
  if (inserted.error && inserted.error.code !== '23505') {
    // Additive migration may not be applied yet; core intro still records.
    inserted = await sb
      .from('finance_intro_requests')
      .insert(row)
      .select('id, status')
      .single();
  }
  const { data, error } = inserted;
  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ deduped: true, status: 'received' }, { status: 200 });
    }
    return NextResponse.json({ error: 'Could not record the enquiry.' }, { status: 500 });
  }
  let delivery = { provider: 'queued', buyer: 'queued' };
  if (recipient === PROVIDER_RECIPIENT) {
    const claim = async (column: string) => {
      const { data: claimed, error: claimError } = await sb
        .from('finance_intro_requests')
        .update({ [column]: new Date().toISOString() })
        .eq('id', data.id)
        .is(column, null)
        .select('id');
      return !claimError && (claimed?.length || 0) > 0;
    };
    const release = async (column: string) => {
      await sb.from('finance_intro_requests').update({ [column]: null }).eq('id', data.id);
    };
    delivery = await notifyFinanceIntroInstant(
      {
        name: row.contact_name || 'Buyer',
        email: contactEmail,
        phone: row.contact_phone,
        projectTitle,
        source,
        service,
      },
      {
        submissionId,
        makeUnsubscribeUrl: (email: string) => unsubscribeUrlFor(process.env, email),
        onProviderFailure: async (errorText) => {
          await sb
            .from('finance_intro_requests')
            .update({ delivery_error: errorText, last_delivery_attempt_at: new Date().toISOString() })
            .eq('submission_id', submissionId);
        },
        claimProvider: () => claim('provider_alert_claim_at'),
        releaseProvider: () => release('provider_alert_claim_at'),
        claimBuyer: () => claim('buyer_confirmation_claim_at'),
        releaseBuyer: () => release('buyer_confirmation_claim_at'),
        markBuyer: async (status, errorText) => {
          await sb
            .from('finance_intro_requests')
            .update({
              buyer_confirmation_status: status,
              buyer_confirmation_at: status === 'sent' ? new Date().toISOString() : null,
              buyer_confirmation_error: errorText || null,
            })
            .eq('id', data.id);
        },
      },
    ).catch(() => ({ provider: 'queued', buyer: 'queued' }));
    if (delivery.provider === 'sent') {
      await sb
        .from('finance_intro_requests')
        .update({
          status: 'delivered',
          delivered_at: new Date().toISOString(),
          delivery_error: null,
          last_delivery_attempt_at: new Date().toISOString(),
        })
        .eq('id', data.id)
        .eq('status', 'received');
    }
  }
  return NextResponse.json({ id: data.id, status: data.status, delivery }, { status: 201 });
}

export async function PATCH(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/finance/intro-requests' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return bad('Invalid request body.');
  }
  if (!body || typeof body !== 'object') return bad('Invalid request body.');
  const b = body as Record<string, unknown>;

  const submissionId = cleanString(b.submissionId, 128);
  if (!submissionId) return bad('submissionId is required.');
  if (b.action === 'retry') {
    const admin = await requireAdminUser(req);
    if ('error' in admin) {
      return NextResponse.json({ error: admin.error }, { status: admin.status });
    }
    const sbRetry = serviceRoleClient();
    if (!sbRetry) return bad('Finance storage is temporarily unavailable.');
    const { data: current } = await sbRetry
      .from('finance_intro_requests')
      .select('id, status, delivery_error, delivery_attempts')
      .eq('submission_id', submissionId)
      .maybeSingle();
    if (!current) {
      return NextResponse.json({ error: 'Enquiry record not found.' }, { status: 404 });
    }
    const state = deliveryRetryState(current);
    if (!state.canRetry) return bad(state.reason);
    if (state.needsUnknownConfirmation && b.confirmUnknownChecked !== true) {
      return NextResponse.json(
        { error: state.reason, needsUnknownConfirmation: true },
        { status: 409 },
      );
    }
    const { data: retried, error: retryError } = await sbRetry
      .from('finance_intro_requests')
      .update({
        status: 'received',
        delivery_error: null,
        provider_alert_claim_at: null,
        delivery_attempts: (current.delivery_attempts || 0) + 1,
        last_delivery_attempt_at: new Date().toISOString(),
      })
      .eq('submission_id', submissionId)
      .eq('status', 'failed')
      .select('id, status, delivery_attempts')
      .single();
    if (retryError || !retried) {
      return NextResponse.json({ error: 'Retry could not be queued.' }, { status: 409 });
    }
    return NextResponse.json({ ...retried, queued: true }, { status: 200 });
  }
  const status = b.status;
  if (status !== 'delivered' && status !== 'failed') {
    return bad("status must be 'delivered' or 'failed'.");
  }

  const sb = serviceRoleClient();
  if (!sb) {
    return NextResponse.json(
      { error: 'Finance storage is temporarily unavailable.' },
      { status: 503 },
    );
  }

  let patched = await sb
    .from('finance_intro_requests')
    .update({
      status,
      last_delivery_attempt_at: new Date().toISOString(),
      ...(status === 'delivered'
        ? { delivered_at: new Date().toISOString(), delivery_error: null }
        : {}),
    })
    .eq('submission_id', submissionId)
    .eq('status', 'received')
    .select('id, status')
    .single();
  if (patched.error) {
    patched = await sb
      .from('finance_intro_requests')
      .update({ status })
      .eq('submission_id', submissionId)
      .eq('status', 'received')
      .select('id, status')
      .single();
  }
  const { data, error } = patched;

  if (error || !data) {
    return NextResponse.json({ error: 'Enquiry record not found.' }, { status: 404 });
  }
  return NextResponse.json({ id: data.id, status: data.status }, { status: 200 });
}
