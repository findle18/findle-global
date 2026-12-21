// PATCH /api/mortgage/commissions/[id] — update a commission row.
// Broker-only; the row must belong to the caller's broker id.
// The amount is recomputed in code whenever the mortgage amount or
// the rate changes (lib/mortgage-commission.ts); a null rate keeps a
// null amount — there is NO default rate.
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser } from '../../../../../lib/mortgage-crm';
import { computeCommissionCents } from '../../../../../lib/mortgage-commission';
import { serviceRoleClient } from '../../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../../lib/rate-limit';
import { parseCommissionBody } from '../../clients/[id]/commissions/route';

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

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/mortgage/commissions' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  const { id } = await params;

  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Mortgage storage is temporarily unavailable.' }, { status: 503 });

  // Ownership first: the row must belong to this broker.
  const { data: existing, error: readError } = await svc
    .from('mortgage_commissions')
    .select('id, broker_id')
    .eq('id', id)
    .maybeSingle();
  if (readError) return NextResponse.json({ error: 'Could not load the commission.' }, { status: 500 });
  if (!existing || existing.broker_id !== auth.broker.brokerId) {
    return NextResponse.json({ error: 'Commission not found.' }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = parseCommissionBody(body);
  if (!parsed.fields) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const f = parsed.fields;

  const { data, error } = await svc
    .from('mortgage_commissions')
    .update({
      lender: f.lender,
      mortgage_amount_cents: f.mortgageAmountCents,
      rate_bps: f.rateBps,
      amount_cents: computeCommissionCents(f.mortgageAmountCents, f.rateBps),
      status: f.status,
      funded_date: f.fundedDate,
      paid_date: f.paidDate,
      notes: f.notes,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('broker_id', auth.broker.brokerId)
    .select('*')
    .single();
  if (error || !data) {
    return NextResponse.json({ error: 'Could not save the commission.' }, { status: 500 });
  }
  return NextResponse.json({ commission: data }, { status: 200 });
}
