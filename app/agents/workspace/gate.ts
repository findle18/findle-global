// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// Shared workspace gate: the signed-in user must own an ACTIVE
// agent profile. Pending profiles see their request state (they
// cannot work the CRM until an admin activates them); accounts with
// no profile see the signup path. Admins without a profile fall back
// to Sam's profile, the same rule as the Studio gate.
import { supabase, isAdmin } from '../../../lib/supabase';
import { canWorkAsAgent, isPendingProfile } from '../../../lib/agent-side';
import type { AgentProfile } from '../../../lib/agents';

export type AgentGate =
  | { kind: 'ok'; profile: AgentProfile; admin: boolean }
  | { kind: 'signin' }
  | { kind: 'pending'; profile: AgentProfile }
  | { kind: 'none' };

export async function loadAgentGate(): Promise<AgentGate> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { kind: 'signin' };
  const { data: profile } = await supabase
    .from('agent_profiles')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();
  if (profile) {
    const p = profile as AgentProfile & { status: string };
    if (isPendingProfile(p.status)) return { kind: 'pending', profile: p };
    if (!canWorkAsAgent(p.status)) return { kind: 'none' };
    return { kind: 'ok', profile: p, admin: isAdmin(user) };
  }
  if (isAdmin(user)) {
    const { data: sam } = await supabase
      .from('agent_profiles')
      .select('*')
      .eq('handle', 'samsharma')
      .maybeSingle();
    if (sam) return { kind: 'ok', profile: sam as AgentProfile, admin: true };
  }
  return { kind: 'none' };
}

/** Session token for the agent API routes (Bearer <redacted>). */
export async function agentAccessToken(): Promise<string | null> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session?.access_token || null;
}
