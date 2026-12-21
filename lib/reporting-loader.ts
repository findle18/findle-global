// Findle Experts — Reporting data loader, CRM item 3 (2026-11-26).
// Server-side only: reads the rows lib/agent-reporting.ts computes
// over and returns a ReportingInput. The loader enforces the same
// tenancy as the routes: an agent's input contains only their own
// agent_id rows (plus RLS underneath); admin gets everything.
//
// Consent is server-enforced here: only contact_consent = true leads
// are read. Imported contacts with consent FALSE never surface in a
// report. No notes, no personal contact details leave the server in
// the report payload — the engine returns counts and rates only.
import type { SupabaseClient } from '@supabase/supabase-js';
import { torontoToday } from './deals';
import type {
  ReportingAppointment,
  ReportingDeal,
  ReportingInput,
  ReportingLead,
  ReportingTask,
  ReportingTouch,
} from './agent-reporting';
import type { FollowupEnrolment } from './followup-sequences';
import type { RoutingLogRow } from './lead-routing';

export type ReportingScope =
  | { kind: 'agent'; profileId: string }
  | { kind: 'admin' };

export type ReportingLoad = {
  input: ReportingInput;
  agents: Array<{ id: string; display_name: string }>;
};

const LEAD_LIMIT = 2000;
const ROW_LIMIT = 5000;

type AuthedSb = SupabaseClient<any>;

function asLead(row: Record<string, unknown>): ReportingLead {
  return {
    id: String(row.id),
    agent_id: (row.agent_id as string | null) ?? null,
    stage: (row.stage as string | null) ?? null,
    contact_consent: (row.contact_consent as boolean | null) ?? null,
    created_at: String(row.created_at),
  };
}

export async function loadReportingInput(
  sb: AuthedSb,
  scope: ReportingScope,
): Promise<ReportingLoad> {
  const now = new Date();
  const today = torontoToday();

  let leadQuery = sb
    .from('leads')
    .select('id, agent_id, stage, contact_consent, created_at')
    .eq('contact_consent', true)
    .order('created_at', { ascending: false })
    .limit(LEAD_LIMIT);
  if (scope.kind === 'agent') leadQuery = leadQuery.eq('agent_id', scope.profileId);
  const { data: leadRows, error: leadError } = await leadQuery;
  if (leadError) throw new Error(leadError.message);
  const leads = ((leadRows || []) as Record<string, unknown>[]).map(asLead);
  const ids = leads.map((l) => l.id);

  // Deals, tasks, routing log, enrolments, touches — scoped the same
  // way. Empty id lists skip the .in() query (Supabase rejects an
  // empty .in() list).
  let deals: ReportingDeal[] = [];
  if (ids.length > 0) {
    const { data, error } = await sb
      .from('deals')
      .select('id, lead_id, status')
      .in('lead_id', ids)
      .limit(ROW_LIMIT);
    if (error) throw new Error(error.message);
    deals = (data || []) as ReportingDeal[];
  }

  let tasks: ReportingTask[] = [];
  if (scope.kind === 'agent') {
    const [byAgent, byLead] = await Promise.all([
      sb
        .from('crm_tasks')
        .select('id, lead_id, agent_id, due_date, done, created_at')
        .eq('agent_id', scope.profileId)
        .limit(ROW_LIMIT),
      ids.length > 0
        ? sb
            .from('crm_tasks')
            .select('id, lead_id, agent_id, due_date, done, created_at')
            .in('lead_id', ids)
            .limit(ROW_LIMIT)
        : Promise.resolve({ data: [], error: null } as { data: unknown[]; error: null }),
    ]);
    if (byAgent.error) throw new Error(byAgent.error.message);
    if (byLead.error) throw new Error(byLead.error.message);
    const seen = new Set<string>();
    for (const row of [...((byAgent.data || []) as ReportingTask[]), ...((byLead.data || []) as ReportingTask[])]) {
      if (!seen.has(row.id)) {
        seen.add(row.id);
        tasks.push(row);
      }
    }
  } else {
    const { data, error } = await sb
      .from('crm_tasks')
      .select('id, lead_id, agent_id, due_date, done, created_at')
      .limit(ROW_LIMIT);
    if (error) throw new Error(error.message);
    tasks = (data || []) as ReportingTask[];
  }

  let routingLog: RoutingLogRow[] = [];
  {
    let q = sb
      .from('lead_routing_log')
      .select('lead_id, agent_profile_id, assigned_at, claimed_at, recycled_at, outcome, dry_run')
      .order('assigned_at', { ascending: true })
      .limit(ROW_LIMIT);
    if (scope.kind === 'agent') q = q.eq('agent_profile_id', scope.profileId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    routingLog = (data || []) as RoutingLogRow[];
  }

  let enrolments: FollowupEnrolment[] = [];
  {
    let q = sb
      .from('lead_sequence_enrolments')
      .select('id, lead_id, sequence_id, agent_profile_id, current_step, next_due_at, status, enrolled_at')
      .order('enrolled_at', { ascending: false })
      .limit(ROW_LIMIT);
    if (scope.kind === 'agent') q = q.eq('agent_profile_id', scope.profileId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    enrolments = (data || []) as FollowupEnrolment[];
  }

  // Appointments (CRM item 4): non-cancelled counts + completion rate
  // in the report. Agent scope filters by their profile id; admin reads
  // all. The engine attributes by agent_profile_id, falling back to
  // the appointment's lead's agent.
  let appointments: ReportingAppointment[] = [];
  {
    let q = sb
      .from('appointments')
      .select('id, agent_profile_id, lead_id, status')
      .order('scheduled_at', { ascending: false })
      .limit(ROW_LIMIT);
    if (scope.kind === 'agent') q = q.eq('agent_profile_id', scope.profileId);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    appointments = (data || []) as ReportingAppointment[];
  }

  let touches: ReportingTouch[] = [];
  if (ids.length > 0) {
    const [actR, msgR] = await Promise.all([
      sb.from('lead_activity').select('lead_id, created_at').in('lead_id', ids).limit(ROW_LIMIT),
      sb
        .from('whatsapp_messages')
        .select('lead_id, created_at')
        .not('lead_id', 'is', null)
        .in('lead_id', ids)
        .limit(ROW_LIMIT),
    ]);
    if (actR.error) throw new Error(actR.error.message);
    if (msgR.error) throw new Error(msgR.error.message);
    touches = [
      ...((actR.data || []) as ReportingTouch[]),
      ...((msgR.data || []) as ReportingTouch[]),
    ];
  }

  let agents: Array<{ id: string; display_name: string }> = [];
  if (scope.kind === 'admin') {
    const { data, error } = await sb
      .from('agent_profiles')
      .select('id, display_name')
      .order('display_name', { ascending: true });
    if (error) throw new Error(error.message);
    agents = (data || []) as Array<{ id: string; display_name: string }>;
  }

  const input: ReportingInput = {
    leads,
    deals,
    tasks,
    routingLog,
    enrolments,
    touches,
    appointments,
    today,
    now,
  };
  return { input, agents };
}
