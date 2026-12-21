// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
//
// Server-only resolver for the client ↔ agent link ("Your agent: X").
//
// HOW THE LINK WORKS:
//   leads.agent_id -> agent_profiles.id (set when the agent works
//   the lead in their own tenancy), and deals.agent_id the same way.
//   A client is linked to an agent when one of THEIR leads (by
//   account id, or by the verified auth email — the same match the
//   client deal-file resolver uses) or one of their deals carries
//   that agent's id. The email comes from the verified Supabase Auth
//   session, never from request input.
//
// WHY AN API ROUTE, NOT DIRECT RLS:
//   agent_profiles rows are public-read, but leads/deals are
//   tenancy-scoped under RLS — a client cannot read them directly.
//   This resolver runs with the service-role key (server only) AFTER
//   verifying the caller's JWT, and returns a SANITIZED view: the
//   agent's public profile fields only. It never returns other
//   clients' rows or any agent-side data.
import { serviceRoleClient } from './supabase';

export type LinkedAgent = {
  id: string;
  handle: string;
  displayName: string;
  tagline: string | null;
  brokerage: string | null;
  phone: string | null;
  emailPublic: string | null;
  avatarUrl: string | null;
};

export type ClientAgentLink = {
  agent: LinkedAgent | null;
  /** Which record carried the link — honest provenance, never guessed. */
  via: 'lead' | 'deal' | null;
};

export async function resolveClientAgent(user: {
  id: string;
  email?: string | null;
}): Promise<ClientAgentLink> {
  const svc = serviceRoleClient();
  if (!svc) return { agent: null, via: null };
  const email = (user.email || '').trim().toLowerCase();

  let leadRows: { id: string; agent_id: string | null; created_at: string }[] = [];
  if (email) {
    const { data, error } = await svc
      .from('leads')
      .select('id, agent_id, created_at')
      .or(`user_id.eq.${user.id},email.ilike.${email}`)
      .order('created_at', { ascending: false });
    if (error) return { agent: null, via: null };
    leadRows = (data || []) as typeof leadRows;
  } else {
    const { data, error } = await svc
      .from('leads')
      .select('id, agent_id, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    if (error) return { agent: null, via: null };
    leadRows = (data || []) as typeof leadRows;
  }

  // Most recent agent link wins (a client reassigns by buying again).
  const leadAgentId = leadRows.find((r) => r.agent_id)?.agent_id || null;
  let via: 'lead' | 'deal' | null = leadAgentId ? 'lead' : null;
  let agentId: string | null = leadAgentId;

  if (!agentId && leadRows.length > 0) {
    const { data: dealRows } = await svc
      .from('deals')
      .select('agent_id, created_at')
      .in(
        'lead_id',
        leadRows.map((r) => r.id),
      )
      .order('created_at', { ascending: false });
    const dealAgentId = ((dealRows || []) as { agent_id: string | null }[]).find(
      (d) => d.agent_id,
    )?.agent_id;
    if (dealAgentId) {
      agentId = dealAgentId;
      via = 'deal';
    }
  }
  if (!agentId) return { agent: null, via: null };

  // Only an ACTIVE agent is shown as "your agent".
  const { data: profile } = await svc
    .from('agent_profiles')
    .select('id, handle, display_name, tagline, brokerage, phone, email_public, avatar_url')
    .eq('id', agentId)
    .eq('status', 'active')
    .maybeSingle();
  if (!profile) return { agent: null, via: null };
  const p = profile as {
    id: string;
    handle: string;
    display_name: string;
    tagline: string | null;
    brokerage: string | null;
    phone: string | null;
    email_public: string | null;
    avatar_url: string | null;
  };
  return {
    agent: {
      id: p.id,
      handle: p.handle,
      displayName: p.display_name,
      tagline: p.tagline,
      brokerage: p.brokerage,
      phone: p.phone,
      emailPublic: p.email_public,
      avatarUrl: p.avatar_url,
    },
    via,
  };
}
