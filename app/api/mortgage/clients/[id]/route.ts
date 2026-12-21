// PATCH /api/mortgage/clients/[id] — update a client file's stage or
// details. Broker-only, and the broker must own the client: any other
// broker (or an admin with no broker row) gets 404, never 403, so file
// existence is not leaked.
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, getMortgageClient, MORTGAGE_STAGES } from '../../../../../lib/mortgage-crm';
import { EMPLOYMENT_TYPES, PROPERTY_TYPES } from '../../../../../lib/mortgage-intake';
import { serviceRoleClient } from '../../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

async function brokerFromCookies() {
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
  const broker = await getBrokerForUser(user.id);
  if (!broker) return null;
  return { user, broker };
}

function optCents(v: unknown): number | null | undefined {
  if (v === null) return null;
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : undefined;
}

function optInt(v: unknown): number | null | undefined {
  if (v === null) return null;
  return typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : undefined;
}

function optDate(v: unknown): string | null | undefined {
  if (v === null) return null;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  if (typeof v === 'string' && v === '') return null;
  return undefined;
}

function optTimestamp(v: unknown): string | null | undefined {
  if (v === null) return null;
  if (typeof v === 'string' && v === '') return null;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  if (
    typeof v === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) &&
    !Number.isNaN(Date.parse(v))
  ) {
    return v;
  }
  return undefined;
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/mortgage/clients:patch' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  const { id } = await params;
  const existing = await getMortgageClient(auth.broker.brokerId, id);
  if (!existing) return NextResponse.json({ error: 'Client file not found.' }, { status: 404 });

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.stage === 'string') {
    if (!(MORTGAGE_STAGES as readonly string[]).includes(body.stage)) {
      return NextResponse.json({ error: 'Unknown stage.' }, { status: 400 });
    }
    patch.stage = body.stage;
  }
  if (typeof body.firstName === 'string' && body.firstName.trim()) patch.first_name = body.firstName.trim();
  if (typeof body.lastName === 'string' && body.lastName.trim()) patch.last_name = body.lastName.trim();
  if (typeof body.email === 'string') patch.email = body.email.trim() || null;
  if (typeof body.phone === 'string') patch.phone = body.phone.trim() || null;
  if (typeof body.source === 'string') patch.source = body.source.trim() || null;
  // Intake-sheet fields (2026-11-28): the broker edits what the client
  // sent back, in the same Details editor.
  if (typeof body.address === 'string') patch.address_text = body.address.trim() || null;
  if (typeof body.city === 'string') patch.city = body.city.trim() || null;
  if (typeof body.employer === 'string') patch.employer = body.employer.trim() || null;
  if (typeof body.jobTitle === 'string') patch.job_title = body.jobTitle.trim() || null;
  if (body.dateOfBirth !== undefined) {
    const v = optDate(body.dateOfBirth);
    if (v !== undefined) patch.date_of_birth = v;
  }
  // employmentType is the source of truth for is_self_employed: when it
  // is present it sets both, and a stale isSelfEmployed in the same
  // request is ignored so the checklist cannot go stale.
  let employmentTypeSet = false;
  if (body.employmentType !== undefined) {
    if (body.employmentType === null || body.employmentType === '') {
      patch.employment_type = null;
      patch.is_self_employed = false;
      employmentTypeSet = true;
    } else if (
      typeof body.employmentType === 'string' &&
      (EMPLOYMENT_TYPES as readonly string[]).includes(body.employmentType)
    ) {
      patch.employment_type = body.employmentType;
      patch.is_self_employed = body.employmentType === 'self-employed';
      employmentTypeSet = true;
    } else {
      return NextResponse.json({ error: 'Unknown employment type.' }, { status: 400 });
    }
  }
  if (body.propertyType !== undefined) {
    if (body.propertyType === null || body.propertyType === '') {
      patch.property_type = null;
    } else if (
      typeof body.propertyType === 'string' &&
      (PROPERTY_TYPES as readonly string[]).includes(body.propertyType)
    ) {
      patch.property_type = body.propertyType;
    } else {
      return NextResponse.json({ error: 'Unknown property type.' }, { status: 400 });
    }
  }
  if (Array.isArray(body.tags)) {
    patch.tags = body.tags
      .filter((t): t is string => typeof t === 'string')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 20);
  }
  const centsFields: [string, string][] = [
    ['propertyPriceCents', 'property_price_cents'],
    ['downPaymentCents', 'down_payment_cents'],
    ['annualIncomeCents', 'annual_income_cents'],
    ['monthlyDebtsCents', 'monthly_debts_cents'],
  ];
  for (const [jsonKey, col] of centsFields) {
    if (body[jsonKey] !== undefined) {
      const v = optCents(body[jsonKey]);
      if (v !== undefined) patch[col] = v;
    }
  }
  const intFields: [string, string][] = [
    ['contractRateBps', 'contract_rate_bps'],
    ['amortizationYears', 'amortization_years'],
  ];
  for (const [jsonKey, col] of intFields) {
    if (body[jsonKey] !== undefined) {
      const v = optInt(body[jsonKey]);
      if (v !== undefined) patch[col] = v;
    }
  }
  if (body.isFirstTimeBuyer !== undefined) patch.is_first_time_buyer = body.isFirstTimeBuyer === true;
  if (body.isSelfEmployed !== undefined && !employmentTypeSet) {
    patch.is_self_employed = body.isSelfEmployed === true;
  }
  if (body.closingDate !== undefined) {
    const v = optDate(body.closingDate);
    if (v !== undefined) patch.closing_date = v;
  }
  if (body.rateHoldExpiry !== undefined) {
    const v = optDate(body.rateHoldExpiry);
    if (v !== undefined) patch.rate_hold_expiry = v;
  }
  // Follow-up + renewal engine, Phase 1 (2026-12-01): renewal input
  // is entered by the broker — never invented. The engine only works
  // on dates the broker or the client supplies.
  if (body.renewalDate !== undefined) {
    const v = optDate(body.renewalDate);
    if (v !== undefined) patch.renewal_date = v;
  }
  if (body.mortgageTermYears !== undefined) {
    const v = optInt(body.mortgageTermYears);
    if (v !== undefined) {
      if (v !== null && (v < 1 || v > 30)) {
        return NextResponse.json({ error: 'Mortgage term must be between 1 and 30 years.' }, { status: 400 });
      }
      patch.mortgage_term_years = v;
    }
  }
  if (typeof body.lenderName === 'string') patch.lender_name = body.lenderName.trim() || null;
  // Marketing consent is a separate, timestamped choice (skill rule):
  // the timestamp records the moment the choice CHANGES, not every
  // details save — the route compares against the stored value.
  if (body.marketingConsent !== undefined) {
    const next = body.marketingConsent === true;
    patch.marketing_consent = next;
    if (next !== existing.marketingConsent) {
      patch.marketing_consent_at = new Date().toISOString();
    }
  }
  // Follow-up + renewal engine, Phase 2 (2026-12-01): the reactivation
  // engine's stamps. funded_at is set by the broker (an ISO date or
  // timestamp) or stamped automatically below when a file moves to
  // 'funded'; the engine never invents a funding date. reviewSkipped
  // lets the broker skip the one review ask for a file.
  if (body.fundedAt !== undefined) {
    const v = optTimestamp(body.fundedAt);
    if (v !== undefined) patch.funded_at = v;
  }
  if (body.reviewSkipped !== undefined) patch.review_skipped = body.reviewSkipped === true;

  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Mortgage storage is temporarily unavailable.' }, { status: 503 });
  // Stamp funded_at when a file moves to 'funded' and no funding date
  // is stored yet (and none was supplied in this same request). A file
  // that already has one keeps its original date — re-funding never
  // re-stamps it.
  if (patch.stage === 'funded' && patch.funded_at === undefined) {
    const { data: fundedRow } = await svc
      .from('mortgage_clients')
      .select('funded_at')
      .eq('broker_id', auth.broker.brokerId)
      .eq('id', id)
      .maybeSingle();
    if (fundedRow && !(fundedRow as Record<string, unknown>).funded_at) {
      patch.funded_at = new Date().toISOString();
    }
  }
  const { error } = await svc
    .from('mortgage_clients')
    .update(patch)
    .eq('broker_id', auth.broker.brokerId)
    .eq('id', id);
  if (error) return NextResponse.json({ error: 'Could not update the client file.' }, { status: 500 });
  const updated = await getMortgageClient(auth.broker.brokerId, id);
  return NextResponse.json({ client: updated ? { id: updated.id, stage: updated.stage } : { id } });
}
