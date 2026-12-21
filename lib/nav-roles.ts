// lib/nav-roles.ts — server-side role resolution for the account menus
// (navigation scenario plan, 2026-11-28, §2.1 / §2.4 rule 3).
//
// Server use ONLY: resolves the signed-in user's roles from the session
// (cookie-based server client, JWT verified by auth.getUser()) plus the
// three role tables. Never reads user_metadata (user-editable) and never
// trusts a client-side flag. Returns null for guests — the guest header
// is byte-identical to today (plain "Sign in" pill).
//
// Role sources (single source of truth, plan §1.3):
//   admin  = app_metadata.role === 'admin' (lib/supabase.ts isAdmin)
//   agent  = agent_profiles row for user_id (status pending/active)
//   broker = active mortgage_brokers row for user_id
//   client = signed in with none of the above
//
// mortgageView mirrors app/mortgage/layout.tsx precedence: broker wins
// over admin, so while Sam's account is linked to the TEST broker row he
// sees the broker workspace ("test file" label); after the TEST broker is
// deleted before launch he sees the counts-only dashboard.
//
// The lookups fail soft (absent role on error): the homepage must never
// break because the menu could not resolve — a missing item only hides
// a link, and every page keeps its own gate regardless.

import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { isAdmin, serviceRoleClient } from './supabase';

export type AgentStatus = 'active' | 'pending' | null;

export interface NavRoles {
  email: string;
  isAdmin: boolean;
  isBroker: boolean;
  agentStatus: AgentStatus;
  /** Effective mortgage view, mirroring the mortgage layout gate. */
  mortgageView: 'broker' | 'admin-counts' | 'none';
}

async function serverSupabase() {
  const cookieStore = await cookies();
  return createServerClient(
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
            // Server Components cannot set cookies; @supabase/ssr's
            // documented pattern is to swallow here.
          }
        },
      },
    },
  );
}

export async function getNavRoles(): Promise<NavRoles | null> {
  const supabase = await serverSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const admin = isAdmin(user);
  // Service-role lookups (same as the mortgage layout); fall back to the
  // caller's JWT client when no service key is configured — the two
  // tables both allow self-reads, so the fallback still resolves.
  const sb: any = serviceRoleClient() ?? supabase;
  const [agentRes, brokerRes] = await Promise.all([
    sb.from('agent_profiles').select('status').eq('user_id', user.id).maybeSingle(),
    sb
      .from('mortgage_brokers')
      .select('id')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle(),
  ]);
  const agentStatus: AgentStatus =
    agentRes.data?.status === 'active'
      ? 'active'
      : agentRes.data?.status === 'pending'
        ? 'pending'
        : null;
  const isBroker = !!brokerRes.data;
  return {
    email: user.email ?? '',
    isAdmin: admin,
    isBroker,
    agentStatus,
    mortgageView: isBroker ? 'broker' : admin ? 'admin-counts' : 'none',
  };
}
