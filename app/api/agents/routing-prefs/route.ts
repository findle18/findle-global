// Findle Experts — /api/agents/routing-prefs, CRM item 1 (2026-11-26).
// An agent reads and edits ONLY their own routing prefs. Ownership
// is resolved server-side from the caller's JWT (their active agent
// profile) — the profile id is NEVER trusted from the request body —
// and RLS (agent_*_own_routing_prefs) enforces it a second time.
// An agent with no prefs row yet gets defaults (all territories, no
// band limit, unlimited capacity, active); the first PUT creates it.
//
// Validation (server-enforced, plain-English errors):
//   territories: array of <= 30 strings, each <= 60 chars; empty = all.
//   priceMinCents / priceMaxCents: null or integer cents 0..1e12;
//     min must be <= max when both are set.
//   monthlyCapacity: null (unlimited) or integer 0..1000.
//   isActive: boolean.
// Money is integer cents; the UI sends dollars and converts.
// No broker-compensation wording in this layer.
import { NextResponse } from 'next/server';
import { authedClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

export type AgentRoutingPrefsResponse = {
  agent_profile_id: string;
  territories: string[];
  price_min_cents: number | null;
  price_max_cents: number | null;
  monthly_capacity: number | null;
  is_active: boolean;
  has_prefs_row: boolean;
};

const DEFAULT_PREFS = {
  territories: [] as string[],
  price_min_cents: null as number | null,
  price_max_cents: null as number | null,
  monthly_capacity: null as number | null,
  is_active: true,
};

async function callerProfile(req: Request) {
  const authHeader = req.headers.get('authorization');
  if (!authHeader) return { error: 'Missing Authorization header.', status: 401 } as const;
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) return { error: 'Invalid or expired session.', status: 401 } as const;
  const { data: profile } = await sb
    .from('agent_profiles')
    .select('id, status')
    .eq('user_id', data.user.id)
    .maybeSingle();
  if (!profile || (profile as { status: string }).status !== 'active') {
    return { error: 'An active agent profile is required.', status: 403 } as const;
  }
  return { sb, profileId: (profile as { id: string }).id } as const;
}

function isIntInRange(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;
}

function validatePrefs(body: Record<string, unknown>): { error?: string; prefs?: typeof DEFAULT_PREFS } {
  const territories = body.territories;
  if (!Array.isArray(territories) || territories.length > 30) {
    return { error: 'Territories must be a list of up to 30 places.' };
  }
  const cleanTerritories: string[] = [];
  for (const t of territories) {
    if (typeof t !== 'string') return { error: 'Each territory must be text.' };
    const trimmed = t.trim();
    if (!trimmed) continue;
    if (trimmed.length > 60) return { error: 'Each territory must be 60 characters or fewer.' };
    cleanTerritories.push(trimmed);
  }
  const priceMin = body.priceMinCents ?? null;
  const priceMax = body.priceMaxCents ?? null;
  if (priceMin !== null && !isIntInRange(priceMin, 1_000_000_000_000)) {
    return { error: 'Minimum price must be empty or a whole number of cents.' };
  }
  if (priceMax !== null && !isIntInRange(priceMax, 1_000_000_000_000)) {
    return { error: 'Maximum price must be empty or a whole number of cents.' };
  }
  if (priceMin !== null && priceMax !== null && priceMin > priceMax) {
    return { error: 'Minimum price must be less than or equal to maximum price.' };
  }
  const capacity = body.monthlyCapacity ?? null;
  if (capacity !== null && !isIntInRange(capacity, 1000)) {
    return { error: 'Monthly capacity must be empty or a whole number up to 1000.' };
  }
  if (typeof body.isActive !== 'boolean') {
    return { error: 'isActive must be true or false.' };
  }
  return {
    prefs: {
      territories: cleanTerritories,
      price_min_cents: priceMin,
      price_max_cents: priceMax,
      monthly_capacity: capacity,
      is_active: body.isActive,
    },
  };
}

export async function GET(req: Request) {
  const resolved = await callerProfile(req);
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  const { data, error } = await resolved.sb
    .from('agent_routing_prefs')
    .select('agent_profile_id, territories, price_min_cents, price_max_cents, monthly_capacity, is_active')
    .eq('agent_profile_id', resolved.profileId)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const row = data as AgentRoutingPrefsResponse | null;
  if (!row) {
    return NextResponse.json({
      agent_profile_id: resolved.profileId,
      ...DEFAULT_PREFS,
      has_prefs_row: false,
    } satisfies AgentRoutingPrefsResponse);
  }
  return NextResponse.json({ ...row, has_prefs_row: true } satisfies AgentRoutingPrefsResponse);
}

export async function PUT(req: Request) {
  const rl = checkRateLimit(req, { limit: 20, windowMs: 60_000, keyPrefix: 'api/agents/routing-prefs:put' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const resolved = await callerProfile(req);
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const validated = validatePrefs(body);
  if (validated.error || !validated.prefs) {
    return NextResponse.json({ error: validated.error || 'Invalid preferences.' }, { status: 400 });
  }

  const { data, error } = await resolved.sb
    .from('agent_routing_prefs')
    .upsert(
      {
        agent_profile_id: resolved.profileId,
        territories: validated.prefs.territories,
        price_min_cents: validated.prefs.price_min_cents,
        price_max_cents: validated.prefs.price_max_cents,
        monthly_capacity: validated.prefs.monthly_capacity,
        is_active: validated.prefs.is_active,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'agent_profile_id' },
    )
    .select('agent_profile_id, territories, price_min_cents, price_max_cents, monthly_capacity, is_active')
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ...(data as AgentRoutingPrefsResponse), has_prefs_row: true });
}
