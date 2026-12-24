// Findle Experts — Lead routing runner, CRM item 1 (2026-11-26).
//
// SERVER-ONLY: uses the service-role client (bypasses RLS) and is
// called only from admin-gated entry points (/api/admin/routing/run
// and scripts/routing-run.mjs). The pure decisions live in
// lib/lead-routing.ts; this file only fetches rows, applies the plan,
// and writes the audit log.
//
// DRY-RUN IS THE DEFAULT: planRouting with no writes. A live run
// writes one lead_routing_log row (outcome 'assigned', dry_run false)
// plus leads.agent_id per assignment, one lead at a time, re-picking
// after each write so round-robin stays fair inside the batch.
// Nothing here ever unassigns a lead; recycle candidates are reported
// only. The consent gate is enforced twice: in the fetch query
// (agent_id IS NULL AND contact_consent = true) and in the engine.
//
// API CONTRACT (also the future app's contract — same data, same API):
//   GET  /api/admin/routing/run  -> RoutingSummary
//   POST /api/admin/routing/run  { live?: false } -> RoutingRunResult (dry-run)
//   POST /api/admin/routing/run  { live: true }   -> RoutingRunResult (live)
//   GET  /api/agents/routing-prefs -> own prefs or defaults
//   PUT  /api/agents/routing-prefs -> upsert own prefs (validated)
// No broker-compensation wording in this layer.
import {
  findRecycleCandidates,
  pickAgent,
  planRouting,
  priceForLead,
  resolveLeadProject,
  type RecycleCandidate,
  type RoutingAgent,
  type RoutingLead,
  type RoutingLogRow,
  type RoutingPlan,
  type RoutingProject,
} from './lead-routing';
import { serviceRoleClient } from './supabase';
import { enrolLeadForAgent } from './sequences-runner';
import {
  deliverViaFcm,
  notifyLeadAssigned,
  type LeadAssignedPush,
  type PushNotifyResult,
} from './push-send';

export type AgentWithPrefs = {
  agent_profile_id: string;
  handle: string;
  display_name: string | null;
  status: string;
  territories: string[];
  price_min_cents: number | null;
  price_max_cents: number | null;
  monthly_capacity: number | null;
  is_active: boolean;
  has_prefs_row: boolean;
  verified_pro: boolean;
};

export type RoutingSummary = {
  generated_at: string;
  hq_profile_id: string | null;
  total_leads: number;
  unassigned_leads: number;
  eligible_leads: number;
  agents: AgentWithPrefs[];
  recycle_candidates: RecycleCandidate[];
  recent_log: Array<{
    lead_id: string;
    agent_profile_id: string;
    agent_handle: string | null;
    assigned_at: string;
    outcome: string;
    dry_run: boolean;
  }>;
};

export type RoutingRunResult = RoutingPlan & {
  dry_run: boolean;
  generated_at: string;
  hq_profile_id: string | null;
  eligible_leads: number;
  recycle_candidates: RecycleCandidate[];
  applied: Array<{ lead_id: string; agent_profile_id: string }>;
  errors: Array<{ lead_id: string; error: string }>;
  /** Follow-up enrolments created for the assigned leads (live runs
   *  only; CRM item 2). A lead that cannot be enrolled (no consent,
   *  no sequence) is listed here, never as an error. */
  sequence_enrolments: Array<{
    lead_id: string;
    enrolment_id: string | null;
    sequence_id: string | null;
    sequence_name: string | null;
    reason: string | null;
  }>;
  /** Push-notification outcomes for the assigned leads (live runs
   *  only; Capacitor milestone 4). A failed push NEVER fails the
   *  assignment — the lead is still assigned and on the queue; only
   *  the ping is missing, and it is recorded here LOUDLY instead of
   *  swallowed. Until FCM credentials exist (no FCM project, no
   *  google-services.json, no service-account JSON) every entry is
   *  'not-configured'. Dry runs attempt no push at all. */
  push_notifications: Array<{
    lead_id: string;
    agent_profile_id: string;
    status: 'sent' | 'no-devices' | 'not-configured' | 'delivery-failed' | 'error';
    detail: string;
  }>;
};

const HQ_HANDLE = 'samsharma';
const FETCH_LIMIT = 2000;

type ServiceClient = NonNullable<ReturnType<typeof serviceRoleClient>>;

async function fetchInputs(service: ServiceClient, now: Date) {
  const { data: profiles, error: profilesError } = await service
    .from('agent_profiles')
    .select('id, handle, display_name, status, avatar_url, brokerage, bio, areas_served, identity_verified, brokerage_verified, subscription_status, subscription_expires_at')
    .order('created_at', { ascending: true })
    .limit(FETCH_LIMIT);
  if (profilesError) throw new Error(`Could not load agent profiles: ${profilesError.message}`);

  const { data: prefsRows, error: prefsError } = await service
    .from('agent_routing_prefs')
    .select('agent_profile_id, territories, price_min_cents, price_max_cents, monthly_capacity, is_active')
    .limit(FETCH_LIMIT);
  if (prefsError) throw new Error(`Could not load routing prefs: ${prefsError.message}`);

  const prefsByAgent = new Map<string, (typeof prefsRows)[number]>(
    (prefsRows || []).map((p) => [p.agent_profile_id as string, p]),
  );

  const agents: AgentWithPrefs[] = (profiles || []).map((p) => {
    const prefs = prefsByAgent.get(p.id as string);
    return {
      agent_profile_id: p.id as string,
      handle: p.handle as string,
      display_name: (p.display_name as string | null) ?? null,
      status: p.status as string,
      territories: (prefs?.territories as string[] | undefined) ?? [],
      price_min_cents: (prefs?.price_min_cents as number | null | undefined) ?? null,
      price_max_cents: (prefs?.price_max_cents as number | null | undefined) ?? null,
      monthly_capacity: (prefs?.monthly_capacity as number | null | undefined) ?? null,
      is_active: (prefs?.is_active as boolean | undefined) ?? true,
      verified_pro:
        p.subscription_status === 'active' &&
        (!p.subscription_expires_at || new Date(p.subscription_expires_at as string) > now) &&
        p.identity_verified === true &&
        p.brokerage_verified === true &&
        Boolean(p.avatar_url && p.brokerage && p.bio && ((p.areas_served as string[] | null)?.length ?? 0) > 0),
      has_prefs_row: Boolean(prefs),
    };
  });

  const hq = agents.find((a) => a.handle === HQ_HANDLE) ?? null;

  const { data: leadRows, error: leadsError } = await service
    .from('leads')
    .select('id, agent_id, contact_consent, target_property, budget, notes')
    .is('agent_id', null)
    .eq('contact_consent', true)
    .order('created_at', { ascending: true })
    .limit(FETCH_LIMIT);
  if (leadsError) throw new Error(`Could not load eligible leads: ${leadsError.message}`);

  const { count: unassignedCount } = await service
    .from('leads')
    .select('id', { count: 'exact', head: true })
    .is('agent_id', null);

  const { count: totalCount } = await service
    .from('leads')
    .select('id', { count: 'exact', head: true });

  const { data: logRows, error: logError } = await service
    .from('lead_routing_log')
    .select('lead_id, agent_profile_id, assigned_at, claimed_at, recycled_at, outcome, dry_run')
    .eq('dry_run', false)
    .order('assigned_at', { ascending: false })
    .limit(FETCH_LIMIT);
  if (logError) throw new Error(`Could not load routing log: ${logError.message}`);

  const { data: listings, error: listingsError } = await service
    .from('c21_portal_listings')
    .select('title, city, price_text')
    .limit(FETCH_LIMIT);
  if (listingsError) throw new Error(`Could not load project listings: ${listingsError.message}`);

  return {
    agents,
    hqProfileId: hq ? hq.agent_profile_id : null,
    leads: (leadRows || []) as RoutingLead[],
    totalLeads: totalCount ?? 0,
    unassignedLeads: unassignedCount ?? 0,
    logRows: (logRows || []) as RoutingLogRow[],
    listings: (listings || []) as RoutingProject[],
    now,
  };
}

async function fetchTouches(
  service: ServiceClient,
  leadIds: string[],
): Promise<Map<string, string | null>> {
  const touches = new Map<string, string | null>();
  if (leadIds.length === 0) return touches;
  const [activity, messages] = await Promise.all([
    service.from('lead_activity').select('lead_id, created_at').in('lead_id', leadIds).limit(FETCH_LIMIT),
    service.from('whatsapp_messages').select('lead_id, created_at').in('lead_id', leadIds).limit(FETCH_LIMIT),
  ]);
  for (const row of [...(activity.data || []), ...(messages.data || [])]) {
    const leadId = row.lead_id as string | null;
    const at = row.created_at as string | null;
    if (!leadId || !at) continue;
    const prev = touches.get(leadId);
    if (!prev || at > prev) touches.set(leadId, at);
  }
  for (const id of leadIds) if (!touches.has(id)) touches.set(id, null);
  return touches;
}

function toRoutingAgents(agents: AgentWithPrefs[]): RoutingAgent[] {
  return agents.map((a) => ({
    agent_profile_id: a.agent_profile_id,
    handle: a.handle,
    display_name: a.display_name,
    status: a.status,
    territories: a.territories,
    price_min_cents: a.price_min_cents,
    price_max_cents: a.price_max_cents,
    monthly_capacity: a.monthly_capacity,
    is_active: a.is_active,
  }));
}

/**
 * Push trigger for one live assignment (Capacitor milestone 4).
 * Resolves the agent's registered device tokens from
 * push_subscriptions and attempts the FCM send. NEVER throws and
 * NEVER fails the assignment: every outcome — including the
 * not-configured credential gap and a missing push_subscriptions
 * table (migration not yet applied) — is returned as a recorded
 * status for the run result, and logged loudly.
 */
async function pushForAssignment(
  service: ServiceClient,
  assignment: LeadAssignedPush,
): Promise<RoutingRunResult['push_notifications'][number]> {
  const base = { lead_id: assignment.lead_id, agent_profile_id: assignment.agent_profile_id };
  let result: PushNotifyResult;
  try {
    result = await notifyLeadAssigned(assignment, {
      fetchTokens: async (agentProfileId) => {
        const { data, error } = await service
          .from('push_subscriptions')
          .select('token')
          .eq('agent_profile_id', agentProfileId);
        if (error) throw new Error(`Could not read push_subscriptions: ${error.message}`);
        return ((data || []) as { token: string }[]).map((r) => r.token);
      },
      deliver: (tokens, a) => deliverViaFcm(tokens, a),
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Push trigger failed.';
    console.error(`[push] Lead ${assignment.lead_id}: ${detail}`);
    return { ...base, status: 'error', detail };
  }
  if (!result.attempted) {
    return { ...base, status: 'no-devices', detail: result.error };
  }
  const delivery = result.delivery;
  if (delivery.ok) {
    return {
      ...base,
      status: 'sent',
      detail: `Sent to ${delivery.sent} device(s).`,
    };
  }
  if (delivery.reason === 'not-configured') {
    return { ...base, status: 'not-configured', detail: delivery.error };
  }
  return { ...base, status: 'delivery-failed', detail: delivery.error };
}

/** Admin summary for the /admin/routing page (and the future app). No personal lead data. */
export async function getRoutingSummary(): Promise<RoutingSummary> {
  const service = serviceRoleClient();
  if (!service) throw new Error('Admin service is not configured.');
  const now = new Date();
  const input = await fetchInputs(service, now);
  const assignedLeadIds = [...new Set(input.logRows.filter((r) => r.outcome === 'assigned').map((r) => r.lead_id))];
  const touches = await fetchTouches(service, assignedLeadIds);
  const recycleCandidates = findRecycleCandidates(input.logRows, touches, now);
  const handleById = new Map(input.agents.map((a) => [a.agent_profile_id, a.handle]));
  return {
    generated_at: now.toISOString(),
    hq_profile_id: input.hqProfileId,
    total_leads: input.totalLeads,
    unassigned_leads: input.unassignedLeads,
    eligible_leads: input.leads.length,
    agents: input.agents,
    recycle_candidates: recycleCandidates,
    recent_log: input.logRows.slice(0, 20).map((r) => ({
      lead_id: r.lead_id,
      agent_profile_id: r.agent_profile_id,
      agent_handle: handleById.get(r.agent_profile_id) ?? null,
      assigned_at: r.assigned_at,
      outcome: r.outcome,
      dry_run: r.dry_run,
    })),
  };
}

/**
 * Run routing. Dry-run (default) plans and writes nothing. A live run
 * applies assignments one lead at a time, re-picking after each write
 * so round-robin stays fair inside the batch.
 */
export async function runRouting(options: { live: boolean }): Promise<RoutingRunResult> {
  const service = serviceRoleClient();
  if (!service) throw new Error('Admin service is not configured.');
  const now = new Date();
  const input = await fetchInputs(service, now);
  const routingAgents = toRoutingAgents(input.agents);
  const hqProfileId = input.hqProfileId ?? '';
  const assignedLeadIds = [...new Set(input.logRows.filter((r) => r.outcome === 'assigned').map((r) => r.lead_id))];
  const touches = await fetchTouches(service, assignedLeadIds);
  const recycleCandidates = findRecycleCandidates(input.logRows, touches, now);

  if (!options.live) {
    const plan = planRouting(input.leads, routingAgents, input.logRows, input.listings, hqProfileId, now);
    return {
      ...plan,
      dry_run: true,
      generated_at: now.toISOString(),
      hq_profile_id: input.hqProfileId,
      eligible_leads: input.leads.length,
      recycle_candidates: recycleCandidates,
      applied: [],
      errors: [],
      sequence_enrolments: [],
      // Dry runs attempt no push: no tokens resolved, no send.
      push_notifications: [],
    };
  }

  // Live: sequential pick + write, so each pick sees the previous
  // assignment in the log (fair round-robin within the batch).
  const applied: RoutingRunResult['applied'] = [];
  const errors: RoutingRunResult['errors'] = [];
  const sequenceEnrolments: RoutingRunResult['sequence_enrolments'] = [];
  const pushNotifications: RoutingRunResult['push_notifications'] = [];
  const assignments: RoutingPlan['assignments'] = [];
  const skipped: RoutingPlan['skipped'] = [];
  const liveLog = [...input.logRows];
  for (const lead of input.leads) {
    const pick = pickAgent(lead, routingAgents, liveLog, input.listings, hqProfileId, now);
    if (!pick.agent) {
      skipped.push({ lead_id: lead.id, target_property: lead.target_property, reason: pick.reason });
      continue;
    }
    const assignedAt = new Date().toISOString();
    const { error: logError } = await service.from('lead_routing_log').insert({
      lead_id: lead.id,
      agent_profile_id: pick.agent.agent_profile_id,
      assigned_at: assignedAt,
      outcome: 'assigned',
      dry_run: false,
    });
    if (logError) {
      errors.push({ lead_id: lead.id, error: `Could not write routing log: ${logError.message}` });
      skipped.push({ lead_id: lead.id, target_property: lead.target_property, reason: 'Routing log write failed.' });
      continue;
    }
    const { error: leadError } = await service
      .from('leads')
      .update({ agent_id: pick.agent.agent_profile_id })
      .eq('id', lead.id)
      .is('agent_id', null);
    if (leadError) {
      errors.push({ lead_id: lead.id, error: `Could not assign lead: ${leadError.message}` });
      skipped.push({ lead_id: lead.id, target_property: lead.target_property, reason: 'Lead assignment write failed.' });
      continue;
    }
    liveLog.push({
      lead_id: lead.id,
      agent_profile_id: pick.agent.agent_profile_id,
      assigned_at: assignedAt,
      claimed_at: null,
      recycled_at: null,
      outcome: 'assigned',
      dry_run: false,
    });
    applied.push({ lead_id: lead.id, agent_profile_id: pick.agent.agent_profile_id });
    // CRM item 2: the lead just gained an agent, so enrol it in that
    // agent's active sequence (or the HQ default). A failed enrolment
    // never fails the assignment — it is reported here instead.
    try {
      const enrol = await enrolLeadForAgent(service, lead.id, pick.agent.agent_profile_id);
      sequenceEnrolments.push(
        enrol.ok
          ? {
              lead_id: lead.id,
              enrolment_id: enrol.enrolment_id,
              sequence_id: enrol.sequence_id,
              sequence_name: enrol.sequence_name,
              reason: enrol.existing ? 'Already enrolled.' : null,
            }
          : {
              lead_id: lead.id,
              enrolment_id: null,
              sequence_id: null,
              sequence_name: null,
              reason: enrol.reason,
            },
      );
    } catch (err) {
      sequenceEnrolments.push({
        lead_id: lead.id,
        enrolment_id: null,
        sequence_id: null,
        sequence_name: null,
        reason: err instanceof Error ? err.message : 'Enrolment failed.',
      });
    }
    const project = resolveLeadProject(lead, input.listings);
    assignments.push({
      lead_id: lead.id,
      target_property: lead.target_property,
      agent_profile_id: pick.agent.agent_profile_id,
      agent_handle: pick.agent.handle,
      agent_display_name: pick.agent.display_name,
      territory: project?.city ?? null,
      price_cents: priceForLead(lead, project),
      reason: pick.reason,
    });
    // Capacitor milestone 4: ping the agent's phone about the new
    // lead. A push failure never fails the assignment — it is
    // recorded in push_notifications instead (loudly, not swallowed).
    pushNotifications.push(
      await pushForAssignment(service, {
        lead_id: lead.id,
        agent_profile_id: pick.agent.agent_profile_id,
        agent_handle: pick.agent.handle,
        target_property: lead.target_property,
      }),
    );
  }
  return {
    assignments,
    skipped,
    dry_run: false,
    generated_at: now.toISOString(),
    hq_profile_id: input.hqProfileId,
    eligible_leads: input.leads.length,
    recycle_candidates: recycleCandidates,
    applied,
    errors,
    sequence_enrolments: sequenceEnrolments,
    push_notifications: pushNotifications,
  };
}
