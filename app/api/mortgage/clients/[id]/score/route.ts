// POST /api/mortgage/clients/[id]/score — save an instant-score run to a
// client file. The score itself is computed with lib/mortgage-score.ts
// qualifyScore (the single source of truth — never duplicated here).
// The inputs are also written back onto the client row so the client
// file's Score tab and rail always reflect the latest saved run.
// Every figure is an estimate only — no approval or pre-approval is
// promised anywhere in the response or the stored JSON.
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, getMortgageClient } from '../../../../../../lib/mortgage-crm';
import { qualifyScore, MORTGAGE_SCORE_VERSION } from '../../../../../../lib/mortgage-score';
import { serviceRoleClient } from '../../../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../../../lib/rate-limit';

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

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback;
}

/** Verdict → 0–100 gauge value (estimate display only). */
function scoreGaugeValue(verdict: 'strong' | 'borderline' | 'needs-work'): number {
  return verdict === 'strong' ? 85 : verdict === 'borderline' ? 55 : 25;
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/mortgage/clients:score' });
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
  const inputs = {
    priceCents: num(body.priceCents, 0),
    downPaymentCents: num(body.downPaymentCents, 0),
    contractRateBps: num(body.contractRateBps, 0),
    amortizationYears: num(body.amortizationYears, 25) || 25,
    annualIncomeCents: num(body.annualIncomeCents, 0),
    monthlyDebtsCents: num(body.monthlyDebtsCents, 0),
    propertyTaxMonthlyCents: num(body.propertyTaxMonthlyCents, 0),
    heatMonthlyCents:
      body.heatMonthlyCents === null || body.heatMonthlyCents === undefined
        ? null
        : num(body.heatMonthlyCents, 0),
    eligible30yrSurcharge: body.eligible30yrSurcharge === true,
  };
  const score = qualifyScore(inputs);
  const scoreJson = {
    version: MORTGAGE_SCORE_VERSION,
    savedAt: new Date().toISOString(),
    estimateOnly: true,
    inputs: {
      priceCents: inputs.priceCents,
      downPaymentCents: inputs.downPaymentCents,
      contractRateBps: inputs.contractRateBps,
      amortizationYears: inputs.amortizationYears,
      annualIncomeCents: inputs.annualIncomeCents,
      monthlyDebtsCents: inputs.monthlyDebtsCents,
      propertyTaxMonthlyCents: inputs.propertyTaxMonthlyCents,
      heatMonthlyCents: inputs.heatMonthlyCents,
      eligible30yrSurcharge: inputs.eligible30yrSurcharge,
    },
    result: {
      gds: score.gds,
      tds: score.tds,
      maxMortgageCents: score.maxMortgageCents,
      cmhcPremiumCents: score.cmhcPremiumCents,
      minDownPaymentCents: score.minDownPaymentCents,
      monthlyPaymentCents: score.monthlyPaymentCents,
      stressRateBps: score.stressRateBps,
      verdict: score.verdict,
      gauge: scoreGaugeValue(score.verdict),
    },
  };

  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Mortgage storage is temporarily unavailable.' }, { status: 503 });
  const { error } = await svc
    .from('mortgage_clients')
    .update({
      property_price_cents: inputs.priceCents || null,
      down_payment_cents: inputs.downPaymentCents || null,
      contract_rate_bps: inputs.contractRateBps || null,
      amortization_years: inputs.amortizationYears,
      annual_income_cents: inputs.annualIncomeCents || null,
      monthly_debts_cents: inputs.monthlyDebtsCents,
      score_json: scoreJson,
      updated_at: new Date().toISOString(),
    })
    .eq('broker_id', auth.broker.brokerId)
    .eq('id', id);
  if (error) return NextResponse.json({ error: 'Could not save the score.' }, { status: 500 });
  return NextResponse.json({ score: scoreJson.result, notes: score.notes });
}
