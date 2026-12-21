// POST /api/mortgage/clients — create a mortgage client file.
// Broker-only: the caller must have an active mortgage_brokers row;
// admins (no broker row) get 403 and never see or create file contents.
// Money arrives in integer cents, rates in basis points — no floats.
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, MORTGAGE_STAGES } from '../../../../lib/mortgage-crm';
import { serviceRoleClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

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
            // Route handlers may set cookies; swallow when not possible.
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

function optCents(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
}

function optInt(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : null;
}

function optDate(v: unknown): string | null {
  if (typeof v !== 'string' || !v) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/mortgage/clients:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker to add a client.' }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : '';
  const lastName = typeof body.lastName === 'string' ? body.lastName.trim() : '';
  if (!firstName || !lastName) {
    return NextResponse.json({ error: 'First name and last name are required.' }, { status: 400 });
  }
  const stage =
    typeof body.stage === 'string' && (MORTGAGE_STAGES as readonly string[]).includes(body.stage)
      ? body.stage
      : 'lead';
  const email = typeof body.email === 'string' ? body.email.trim() || null : null;
  const phone = typeof body.phone === 'string' ? body.phone.trim() || null : null;
  const source = typeof body.source === 'string' ? body.source.trim() || null : null;
  const tags = Array.isArray(body.tags)
    ? body.tags.filter((t): t is string => typeof t === 'string').map((t) => t.trim()).filter(Boolean).slice(0, 20)
    : [];

  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Mortgage storage is temporarily unavailable.' }, { status: 503 });
  const { data, error } = await svc
    .from('mortgage_clients')
    .insert({
      broker_id: auth.broker.brokerId,
      first_name: firstName,
      last_name: lastName,
      email,
      phone,
      stage,
      source,
      tags,
      property_price_cents: optCents(body.propertyPriceCents),
      down_payment_cents: optCents(body.downPaymentCents),
      contract_rate_bps: optInt(body.contractRateBps),
      amortization_years: optInt(body.amortizationYears),
      annual_income_cents: optCents(body.annualIncomeCents),
      monthly_debts_cents: optCents(body.monthlyDebtsCents),
      is_first_time_buyer: body.isFirstTimeBuyer === true,
      is_self_employed: body.isSelfEmployed === true,
      closing_date: optDate(body.closingDate),
      rate_hold_expiry: optDate(body.rateHoldExpiry),
    })
    .select('id')
    .single();
  if (error || !data) {
    return NextResponse.json({ error: 'Could not create the client file.' }, { status: 500 });
  }
  return NextResponse.json({ client: { id: String(data.id) } }, { status: 201 });
}
