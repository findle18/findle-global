// Findle Experts — /api/agent/leads, CRM item 5 (2026-11-26).
// Manual add: an agent adds ONE of their own leads.
//
// The agent's profile is resolved server-side from their JWT —
// agent_id is NEVER trusted from the request body — and RLS
// (agent_insert_leads) enforces the tenancy a second time. Admins
// use /crm, not this route.
//
// CONSENT (hard rule, server-enforced): serviceConsent must be
// exactly true or NO lead is created. Marketing consent is a
// separate optional choice with its own timestamp
// (marketing_consent_at); it is never implied by service consent.
// The lead is created with stage New, source 'agent-manual', and
// appears in the agent's pipeline / reporting immediately — the
// pipeline list (GET /api/agents/leads) and the reporting loader
// both read the agent's own consented leads.
//
// API-FIRST contract — the future app consumes this same API:
//   POST { fullName, phone?, email?, targetProperty?, buyerType?,
//          notes?, serviceConsent: true, marketingConsent? }
//        -> { lead } (201). 400 on invalid input or missing service
//           consent; 401 without auth; 403 when the caller is not an
//           active agent.
//   Lead: { id, full_name, phone, email, target_property,
//     buyer_type, stage, agent_id, contact_consent,
//     marketing_consent, consent_at, marketing_consent_at,
//     created_at }.
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolveAppCaller } from '../../../../lib/app-shell';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import {
  manualLeadInsert,
  validateManualAdd,
  type ManualLeadInput,
} from '../../../../lib/agent-lead-import';

export const dynamic = 'force-dynamic';

type AuthedSb = SupabaseClient<any>;

const LEAD_COLUMNS =
  'id, full_name, phone, email, target_property, buyer_type, stage, agent_id, contact_consent, marketing_consent, consent_at, marketing_consent_at, created_at';

export type AgentManualLeadResponse = {
  lead: Record<string, unknown>;
};

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/agent/leads:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const caller = await resolveAppCaller(req);
  if ('error' in caller) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  if (caller.scope !== 'agent' || !caller.profileId) {
    return NextResponse.json(
      { error: 'This endpoint is for agents adding their own leads. HQ adds leads in /crm.' },
      { status: 403 },
    );
  }
  const profileId = caller.profileId;
  const sb: AuthedSb = caller.sb;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }

  const input: ManualLeadInput = {
    fullName: typeof body.fullName === 'string' ? body.fullName : '',
    phone: typeof body.phone === 'string' ? body.phone : null,
    email: typeof body.email === 'string' ? body.email : null,
    targetProperty: typeof body.targetProperty === 'string' ? body.targetProperty : null,
    buyerType: typeof body.buyerType === 'string' ? body.buyerType : null,
    notes: typeof body.notes === 'string' ? body.notes : null,
    serviceConsent: body.serviceConsent === true,
    marketingConsent: body.marketingConsent === true,
  };
  const errors = validateManualAdd(input);
  if (errors.length > 0) return NextResponse.json({ error: errors.join(' ') }, { status: 400 });

  try {
    const { data, error } = await sb
      .from('leads')
      .insert(manualLeadInsert(input, profileId, new Date()))
      .select(LEAD_COLUMNS)
      .single();
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ error: 'Could not add the lead.' }, { status: 500 });
    return NextResponse.json({ lead: data } satisfies AgentManualLeadResponse, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not add the lead.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
