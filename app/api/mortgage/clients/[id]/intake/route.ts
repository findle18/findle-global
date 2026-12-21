// /api/mortgage/clients/[id]/intake — the broker's intake link for
// one client file. Broker-only, and the broker must own the client: any
// other broker (or an admin with no broker row) gets 404, never 403, so
// file existence is not leaked (same rule as the client PATCH route).
//
//   GET  → the current link's state (none / sent / expired / submitted)
//         with its dates. The token value itself is returned — the broker
//         is the one sharing it.
//   POST → create (or regenerate) the link. Regenerating deletes the old
//         token, so a previous link stops working immediately.
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, getMortgageClient } from '../../../../../../lib/mortgage-crm';
import {
  createMortgageIntakeToken,
  getMortgageIntakeStatus,
  intakeTokenState,
} from '../../../../../../lib/mortgage-intake';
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

function toJson(row: Awaited<ReturnType<typeof getMortgageIntakeStatus>>) {
  if (!row) return { state: 'none' as const, token: null, expiresAt: null, submittedAt: null, createdAt: null };
  return {
    state: intakeTokenState(row),
    token: row.token,
    expiresAt: row.expiresAt,
    submittedAt: row.submittedAt,
    createdAt: row.createdAt,
  };
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/mortgage/clients:intake:get' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  const { id } = await params;
  const client = await getMortgageClient(auth.broker.brokerId, id);
  if (!client) return NextResponse.json({ error: 'Client file not found.' }, { status: 404 });
  const status = await getMortgageIntakeStatus(auth.broker.brokerId, id);
  return NextResponse.json({ intake: toJson(status) });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/mortgage/clients:intake:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  const { id } = await params;
  const client = await getMortgageClient(auth.broker.brokerId, id);
  if (!client) return NextResponse.json({ error: 'Client file not found.' }, { status: 404 });
  try {
    const created = await createMortgageIntakeToken(auth.broker.brokerId, id);
    return NextResponse.json({ intake: toJson(created) });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Could not create the intake link.' },
      { status: 500 },
    );
  }
}
