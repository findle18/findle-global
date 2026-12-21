#!/usr/bin/env node
/**
 * scripts/routing-run.mjs — lead routing runner, CRM item 1 (2026-11-26).
 *
 * Same engine as /api/admin/routing/run (lib/lead-routing.ts, imported
 * directly — Node 24 strips the types). Same data, same API shape.
 *
 *   node scripts/routing-run.mjs            -> dry-run (default): prints
 *                                              the planned assignments,
 *                                              writes NOTHING.
 *   node scripts/routing-run.mjs --dry-run  -> same as above.
 *   node scripts/routing-run.mjs --live --confirm-live
 *                                           -> live run, ONLY when the
 *                                              env var FINDLE_ROUTING_LIVE=1
 *                                              is also set. A live run
 *                                              needs Sam's explicit go
 *                                              per run; this script
 *                                              refuses otherwise.
 *
 * Output is counts + assignments (lead id, project, agent handle,
 * reason). No personal lead data (no names, emails or phones) is ever
 * printed. The consent gate is enforced in the fetch query AND in the
 * engine, so consent-false rows can never be assigned.
 *
 * Reads the Supabase URL from .env.local and the service-role key via
 * sb_api.py (same pattern as lead-notify.py). No broker-compensation
 * wording in this layer.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import {
  findRecycleCandidates,
  pickAgent,
  planRouting,
  priceForLead,
  resolveLeadProject,
} from '../lib/lead-routing.ts';

const SB_API = '/home/hatch/workspace/custom-connectors/custom.supabase/bin/sb_api.py';
const PROJECT_REF = 'dtmgulknjiogxnrcutgl';
const FETCH_LIMIT = 2000;

function envValue(key) {
  try {
    for (const line of readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n')) {
      const m = line.match(new RegExp(`^${key}=(.*)$`));
      if (m) return m[1].trim().replace(/^['"]|['"]$/g, '');
    }
  } catch {
    // .env.local missing: fall through to process env.
  }
  return process.env[key] || '';
}

function getServiceKey() {
  const out = spawnSync(
    'python3',
    [SB_API, 'GET', `/v1/projects/${PROJECT_REF}/api-keys`],
    { encoding: 'utf8', timeout: 30000 },
  );
  const lines = (out.stdout || '').split('\n').filter((l) => !l.startsWith('userConfirmation'));
  const d = JSON.parse(lines.join('\n'));
  const keys = Array.isArray(d) ? d : d.api_keys || [];
  const hit = keys.find((k) => k.name === 'service_role' && String(k.api_key || '').startsWith('eyJhbGciOi'));
  if (!hit) throw new Error('Could not fetch the service-role key via sb_api.py.');
  return hit.api_key;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const live = args.has('--live');
  if (live && (!args.has('--confirm-live') || process.env.FINDLE_ROUTING_LIVE !== '1')) {
    console.error(
      'REFUSED: a live routing run needs BOTH --confirm-live AND FINDLE_ROUTING_LIVE=1, ' +
        'and Sam\'s explicit go for this run. Dry-run instead: node scripts/routing-run.mjs --dry-run',
    );
    process.exit(2);
  }

  const url = envValue('NEXT_PUBLIC_SUPABASE_URL');
  if (!url) throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set in .env.local.');
  const service = createClient(url, getServiceKey(), { auth: { persistSession: false } });
  const now = new Date();

  const { data: profiles, error: profilesError } = await service
    .from('agent_profiles')
    .select('id, handle, display_name, status')
    .order('created_at', { ascending: true })
    .limit(FETCH_LIMIT);
  if (profilesError) throw profilesError;

  const { data: prefsRows, error: prefsError } = await service
    .from('agent_routing_prefs')
    .select('agent_profile_id, territories, price_min_cents, price_max_cents, monthly_capacity, is_active')
    .limit(FETCH_LIMIT);
  if (prefsError) throw prefsError;
  const prefsByAgent = new Map((prefsRows || []).map((p) => [p.agent_profile_id, p]));
  const agents = (profiles || []).map((p) => {
    const prefs = prefsByAgent.get(p.id);
    return {
      agent_profile_id: p.id,
      handle: p.handle,
      display_name: p.display_name ?? null,
      status: p.status,
      territories: prefs?.territories ?? [],
      price_min_cents: prefs?.price_min_cents ?? null,
      price_max_cents: prefs?.price_max_cents ?? null,
      monthly_capacity: prefs?.monthly_capacity ?? null,
      is_active: prefs?.is_active ?? true,
    };
  });
  const hq = agents.find((a) => a.handle === 'samsharma') ?? null;

  const { data: leads, error: leadsError } = await service
    .from('leads')
    .select('id, agent_id, contact_consent, target_property, budget, notes')
    .is('agent_id', null)
    .eq('contact_consent', true)
    .order('created_at', { ascending: true })
    .limit(FETCH_LIMIT);
  if (leadsError) throw leadsError;

  const { data: logRows, error: logError } = await service
    .from('lead_routing_log')
    .select('lead_id, agent_profile_id, assigned_at, claimed_at, recycled_at, outcome, dry_run')
    .eq('dry_run', false)
    .order('assigned_at', { ascending: false })
    .limit(FETCH_LIMIT);
  if (logError) throw logError;

  const { data: listings, error: listingsError } = await service
    .from('c21_portal_listings')
    .select('title, city, price_text')
    .limit(FETCH_LIMIT);
  if (listingsError) throw listingsError;

  const assignedLeadIds = [...new Set((logRows || []).filter((r) => r.outcome === 'assigned').map((r) => r.lead_id))];
  const touches = new Map();
  if (assignedLeadIds.length > 0) {
    const [activity, messages] = await Promise.all([
      service.from('lead_activity').select('lead_id, created_at').in('lead_id', assignedLeadIds).limit(FETCH_LIMIT),
      service.from('whatsapp_messages').select('lead_id, created_at').in('lead_id', assignedLeadIds).limit(FETCH_LIMIT),
    ]);
    for (const row of [...(activity.data || []), ...(messages.data || [])]) {
      if (!row.lead_id || !row.created_at) continue;
      const prev = touches.get(row.lead_id);
      if (!prev || row.created_at > prev) touches.set(row.lead_id, row.created_at);
    }
  }
  const recycleCandidates = findRecycleCandidates(logRows || [], touches, now);

  const result = {
    dry_run: !live,
    generated_at: now.toISOString(),
    hq_profile_id: hq ? hq.agent_profile_id : null,
    eligible_leads: (leads || []).length,
    agents: agents.length,
    recycle_candidates: recycleCandidates,
    assignments: [],
    skipped: [],
    applied: [],
    errors: [],
  };

  if (!live) {
    const plan = planRouting(leads || [], agents, logRows || [], listings || [], hq ? hq.agent_profile_id : '', now);
    result.assignments = plan.assignments;
    result.skipped = plan.skipped;
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  const liveLog = [...(logRows || [])];
  for (const lead of leads || []) {
    const pick = pickAgent(lead, agents, liveLog, listings || [], hq ? hq.agent_profile_id : '', now);
    if (!pick.agent) {
      result.skipped.push({ lead_id: lead.id, target_property: lead.target_property, reason: pick.reason });
      continue;
    }
    const assignedAt = new Date().toISOString();
    const { error: logInsertError } = await service.from('lead_routing_log').insert({
      lead_id: lead.id,
      agent_profile_id: pick.agent.agent_profile_id,
      assigned_at: assignedAt,
      outcome: 'assigned',
      dry_run: false,
    });
    if (logInsertError) {
      result.errors.push({ lead_id: lead.id, error: logInsertError.message });
      result.skipped.push({ lead_id: lead.id, target_property: lead.target_property, reason: 'Routing log write failed.' });
      continue;
    }
    const { error: leadError } = await service
      .from('leads')
      .update({ agent_id: pick.agent.agent_profile_id })
      .eq('id', lead.id)
      .is('agent_id', null);
    if (leadError) {
      result.errors.push({ lead_id: lead.id, error: leadError.message });
      result.skipped.push({ lead_id: lead.id, target_property: lead.target_property, reason: 'Lead assignment write failed.' });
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
    result.applied.push({ lead_id: lead.id, agent_profile_id: pick.agent.agent_profile_id });
    const project = resolveLeadProject(lead, listings || []);
    result.assignments.push({
      lead_id: lead.id,
      target_property: lead.target_property,
      agent_profile_id: pick.agent.agent_profile_id,
      agent_handle: pick.agent.handle,
      agent_display_name: pick.agent.display_name,
      territory: project?.city ?? null,
      price_cents: priceForLead(lead, project),
      reason: pick.reason,
    });
  }
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error('ROUTING_FAIL:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
