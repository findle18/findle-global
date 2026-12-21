// POST /api/mortgage/clients/[id]/commissions — add a commission to a
// client file. Broker-only; ownership verified before the insert.
//
// The rate is entered by the broker (percent in the form → bps here).
// A missing rate is stored as NULL and the amount is NULL with it —
// there is NO default rate, and the UI shows "Not set", never $0.
// The amount is computed in code (lib/mortgage-commission.ts) on
// every write; the DB check constraint keeps rate/amount in step.
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, getMortgageClient } from '../../../../../../lib/mortgage-crm';
import {
  computeCommissionCents,
  isMortgageCommissionStatus,
} from '../../../../../../lib/mortgage-commission';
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

function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || value === '') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Shared validation for create + update bodies. Returns the cleaned
    fields or an error string. */
export function parseCommissionBody(body: Record<string, unknown>): {
  fields?: {
    lender: string;
    mortgageAmountCents: number;
    rateBps: number | null;
    status: string;
    fundedDate: string | null;
    paidDate: string | null;
    notes: string | null;
  };
  error?: string;
} {
  const lender = typeof body.lender === 'string' ? body.lender.trim() : '';
  if (!lender) return { error: 'Lender is required.' };
  if (lender.length > 200) return { error: 'Lender name is too long.' };

  const mortgageAmountCents = body.mortgageAmountCents;
  if (
    typeof mortgageAmountCents !== 'number' ||
    !Number.isInteger(mortgageAmountCents) ||
    mortgageAmountCents < 0
  ) {
    return { error: 'Mortgage amount must be a whole number of cents, 0 or more.' };
  }

  let rateBps: number | null = null;
  if (body.rateBps !== null && body.rateBps !== undefined && body.rateBps !== '') {
    if (
      typeof body.rateBps !== 'number' ||
      !Number.isInteger(body.rateBps) ||
      body.rateBps < 0 ||
      body.rateBps > 10000
    ) {
      return { error: 'Rate must be between 0 and 10000 basis points.' };
    }
    rateBps = body.rateBps;
  }

  const status = typeof body.status === 'string' ? body.status : 'expected';
  if (!isMortgageCommissionStatus(status)) return { error: 'Status is not valid.' };

  const fundedDate = body.fundedDate ?? null;
  const paidDate = body.paidDate ?? null;
  if (fundedDate !== null && !isValidDate(fundedDate)) return { error: 'Funded date is not valid.' };
  if (paidDate !== null && !isValidDate(paidDate)) return { error: 'Paid date is not valid.' };

  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
  if (notes.length > 5000) return { error: 'Notes are too long.' };

  return {
    fields: {
      lender,
      mortgageAmountCents,
      rateBps,
      status,
      fundedDate: fundedDate as string | null,
      paidDate: paidDate as string | null,
      notes: notes || null,
    },
  };
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/mortgage/clients:commissions' });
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
  const parsed = parseCommissionBody(body);
  if (!parsed.fields) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const f = parsed.fields;

  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Mortgage storage is temporarily unavailable.' }, { status: 503 });
  const { data, error } = await svc
    .from('mortgage_commissions')
    .insert({
      client_id: id,
      broker_id: auth.broker.brokerId,
      lender: f.lender,
      mortgage_amount_cents: f.mortgageAmountCents,
      rate_bps: f.rateBps,
      amount_cents: computeCommissionCents(f.mortgageAmountCents, f.rateBps),
      status: f.status,
      funded_date: f.fundedDate,
      paid_date: f.paidDate,
      notes: f.notes,
    })
    .select('*')
    .single();
  if (error || !data) {
    return NextResponse.json({ error: 'Could not save the commission.' }, { status: 500 });
  }
  return NextResponse.json({ commission: data }, { status: 201 });
}
