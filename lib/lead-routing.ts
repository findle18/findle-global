// Findle Experts — Lead routing engine, CRM item 1 (2026-11-26).
//
// PURE functions only: no DB calls, no I/O, no dates taken from the
// environment (callers pass `now`). Unit-testable with synthetic data.
// The runner (lib/routing-runner.ts) and the script
// (scripts/routing-run.mjs) feed these functions real rows; the engine
// never sees a live table itself.
//
// HARD RULES baked in here:
//   * CONSENT GATE: a lead routes ONLY when agent_id IS NULL AND
//     contact_consent is true. Consent-false rows (including the
//     NovaCRM import) are never routable.
//   * TERRITORY: resolved from the lead's target_property via the
//     c21_portal_listings row (match on project title). Unresolvable
//     project -> HQ (Sam), never a guessed territory.
//   * PRICE: the target project's price where parseable, else a budget
//     parsed from the lead's notes/budget where present. Missing data
//     matches ALL bands — routing is never blocked on a missing price,
//     and a budget is never invented.
//   * ROUND-ROBIN: least recently assigned, from the routing log.
//   * RECYCLE: assigned >24h ago, no claim, no touch — a CANDIDATE
//     only. Nothing here unassigns anything.
//
// Money is integer cents (number). Prices are never invented: a
// parse that is not a plain dollar figure returns null.
// No broker-compensation wording in this layer.

/** A lead row as the engine needs it (subset of public.leads). */
export type RoutingLead = {
  id: string;
  agent_id: string | null;
  contact_consent: boolean | null;
  target_property: string | null;
  budget: string | null;
  notes: string | null;
};

/** An agent + their routing prefs (subset of agent_profiles joined to agent_routing_prefs). */
export type RoutingAgent = {
  agent_profile_id: string;
  handle: string;
  display_name: string | null;
  /** 'active' | 'pending' | 'suspended' from agent_profiles.status. */
  status: string;
  /** Cities/regions served. EMPTY = all territories (the HQ default). */
  territories: string[];
  price_min_cents: number | null;
  price_max_cents: number | null;
  /** NULL = unlimited. */
  monthly_capacity: number | null;
  is_active: boolean;
  /** Verified Pro subscriber (item 13). HQ is exempt as fallback. */
  verified_pro?: boolean;
};

/** A routing-log row as the engine needs it (subset of public.lead_routing_log). */
export type RoutingLogRow = {
  lead_id: string;
  agent_profile_id: string;
  assigned_at: string;
  claimed_at: string | null;
  recycled_at: string | null;
  outcome: string;
  dry_run: boolean;
};

/** A project row as the engine needs it (subset of public.c21_portal_listings). */
export type RoutingProject = {
  title: string;
  city: string | null;
  price_text: string | null;
};

export type PlanAssignment = {
  lead_id: string;
  target_property: string | null;
  agent_profile_id: string;
  agent_handle: string;
  agent_display_name: string | null;
  territory: string | null;
  price_cents: number | null;
  reason: string;
};

export type PlanSkip = {
  lead_id: string;
  target_property: string | null;
  reason: string;
};

export type RoutingPlan = {
  assignments: PlanAssignment[];
  skipped: PlanSkip[];
};

export type RecycleCandidate = {
  lead_id: string;
  agent_profile_id: string;
  assigned_at: string;
  hours_since_assigned: number;
};

/** A lead is recyclable 24h after assignment with no claim and no touch. */
export const RECYCLE_AFTER_MS = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Consent gate
// ---------------------------------------------------------------------------

/**
 * The hard consent gate: routable only when unassigned AND the lead
 * gave service-contact consent. Consent-false rows are never routable,
 * whatever else matches.
 */
export function isRoutableLead(lead: RoutingLead): boolean {
  return lead.agent_id === null && lead.contact_consent === true;
}

// ---------------------------------------------------------------------------
// Price parsing — plain dollar figures only, never invented
// ---------------------------------------------------------------------------

/**
 * Parse a plain dollar figure ("From $649,000", "$1,200,000") into
 * integer cents. Returns null when no plain figure is present:
 * "Pricing TBA", "From the high $300,000s" (a qualified range, not a
 * figure — parsing "$300,000" out of it would invent a price), and
 * anything without a $ amount. A trailing "s" after the figure
 * ("$300,000s") also means a range, not a price.
 */
export function parsePriceCents(text: string | null | undefined): number | null {
  if (!text) return null;
  const match = /\$([\d,]+(?:\.\d{1,2})?)/.exec(text);
  if (!match) return null;
  const after = text.slice(match.index + match[0].length, match.index + match[0].length + 1);
  if (after === 's' || after === 'S') return null;
  const before = text.slice(Math.max(0, match.index - 12), match.index).toLowerCase();
  if (/\b(high|low|mid|upper|starting)\b/.test(before)) return null;
  const dollars = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(dollars) || dollars <= 0) return null;
  return Math.round(dollars * 100);
}

/**
 * Parse a budget from a lead's budget column, else from its notes
 * ("Budget: $800K", "up to $700,000"). Understands K/M suffixes
 * ("$800K" = $800,000; "$1.2M" = $1,200,000). Returns null when
 * nothing parseable is present — never invents a budget.
 */
export function parseBudgetCents(
  budget: string | null | undefined,
  notes: string | null | undefined,
): number | null {
  const fromBudget = parseSuffixedAmount(budget);
  if (fromBudget !== null) return fromBudget;
  if (!notes) return null;
  const line = /(?:budget|price|afford|up to)\s*:?\s*\$?([\d,]+(?:\.\d{1,2})?)\s*([kKmM])?\b/i.exec(notes);
  if (!line) return null;
  return amountToCents(line[1], line[2] || null);
}

function parseSuffixedAmount(text: string | null | undefined): number | null {
  if (!text) return null;
  // Check the K/M suffix FIRST: parsePriceCents would otherwise match
  // the "$750" inside "$750K" and return $750 instead of $750,000.
  const suffixed = /\$?\s*([\d,]+(?:\.\d{1,2})?)\s*([kKmM])\b/.exec(text);
  if (suffixed) return amountToCents(suffixed[1], suffixed[2]);
  return parsePriceCents(text);
}

function amountToCents(digits: string, suffix: string | null): number | null {
  const value = Number(digits.replace(/,/g, ''));
  if (!Number.isFinite(value) || value <= 0) return null;
  const multiplier = suffix === 'k' || suffix === 'K' ? 1_000 : suffix === 'm' || suffix === 'M' ? 1_000_000 : 1;
  return Math.round(value * multiplier * 100);
}

// ---------------------------------------------------------------------------
// Territory + price resolution
// ---------------------------------------------------------------------------

function normalizeTitle(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Resolve the lead's territory from its target_property via the
 * project listing (exact title match, case-insensitive). Returns the
 * project city, or null when the project cannot be resolved — the
 * caller routes an unresolvable lead to HQ, never to a guess.
 */
export function resolveLeadTerritory(
  lead: RoutingLead,
  listings: RoutingProject[],
): string | null {
  if (!lead.target_property) return null;
  const wanted = normalizeTitle(lead.target_property);
  const hit = listings.find((l) => normalizeTitle(l.title) === wanted);
  return hit?.city ?? null;
}

/** Find the resolved project row for a lead, or null. */
export function resolveLeadProject(
  lead: RoutingLead,
  listings: RoutingProject[],
): RoutingProject | null {
  if (!lead.target_property) return null;
  const wanted = normalizeTitle(lead.target_property);
  return listings.find((l) => normalizeTitle(l.title) === wanted) ?? null;
}

/**
 * The price to test against an agent's band: the target project's
 * price where parseable, else a budget parsed from the lead. Null
 * when neither is available — null matches ALL bands.
 */
export function priceForLead(lead: RoutingLead, project: RoutingProject | null): number | null {
  const fromProject = parsePriceCents(project?.price_text);
  if (fromProject !== null) return fromProject;
  return parseBudgetCents(lead.budget, lead.notes);
}

// ---------------------------------------------------------------------------
// Eligibility: territory, price band, capacity
// ---------------------------------------------------------------------------

/** Empty territories = serves all territories. Otherwise case-insensitive match. */
export function matchesTerritory(territory: string | null, agent: RoutingAgent): boolean {
  if (agent.territories.length === 0) return true;
  if (!territory) return false;
  const wanted = territory.trim().toLowerCase();
  return agent.territories.some((t) => t.trim().toLowerCase() === wanted);
}

/** A missing price matches ALL bands. Otherwise the band bounds are inclusive; null bound = open. */
export function matchesPriceBand(priceCents: number | null, agent: RoutingAgent): boolean {
  if (priceCents === null) return true;
  if (agent.price_min_cents !== null && priceCents < agent.price_min_cents) return false;
  if (agent.price_max_cents !== null && priceCents > agent.price_max_cents) return false;
  return true;
}

/** Live (non-dry-run) assignments this agent received in the calendar month of `now` (UTC). */
export function assignedThisMonthCount(
  agentProfileId: string,
  logRows: RoutingLogRow[],
  now: Date,
): number {
  const month = now.getUTCFullYear() * 12 + now.getUTCMonth();
  return logRows.filter((r) => {
    if (r.agent_profile_id !== agentProfileId) return false;
    if (r.dry_run || r.outcome !== 'assigned') return false;
    const d = new Date(r.assigned_at);
    return !Number.isNaN(d.getTime()) && d.getUTCFullYear() * 12 + d.getUTCMonth() === month;
  }).length;
}

/** True when the agent's monthly capacity is set and already reached. NULL capacity = unlimited. */
export function atCapacity(agent: RoutingAgent, logRows: RoutingLogRow[], now: Date): boolean {
  if (agent.monthly_capacity === null) return false;
  return assignedThisMonthCount(agent.agent_profile_id, logRows, now) >= agent.monthly_capacity;
}

/** Most recent live assignment for the agent, or null when never assigned. */
export function lastAssignedAt(agentProfileId: string, logRows: RoutingLogRow[]): Date | null {
  let latest: Date | null = null;
  for (const row of logRows) {
    if (row.agent_profile_id !== agentProfileId) continue;
    if (row.dry_run || row.outcome !== 'assigned') continue;
    const d = new Date(row.assigned_at);
    if (Number.isNaN(d.getTime())) continue;
    if (!latest || d.getTime() > latest.getTime()) latest = d;
  }
  return latest;
}

// ---------------------------------------------------------------------------
// Round-robin pick + full plan
// ---------------------------------------------------------------------------

export type PickResult =
  | { agent: RoutingAgent; reason: string }
  | { agent: null; reason: string };

/**
 * Pick the agent for one lead. `hqProfileId` is Sam's HQ profile:
 * the fallback when the project cannot be resolved, and the only
 * agent eligible for an unresolvable lead.
 */
export function pickAgent(
  lead: RoutingLead,
  agents: RoutingAgent[],
  logRows: RoutingLogRow[],
  listings: RoutingProject[],
  hqProfileId: string,
  now: Date,
): PickResult {
  if (!isRoutableLead(lead)) {
    if (lead.agent_id !== null) return { agent: null, reason: 'Already assigned.' };
    return { agent: null, reason: 'No service-contact consent — never routable.' };
  }
  const project = resolveLeadProject(lead, listings);
  const territory = project?.city ?? null;
  const priceCents = priceForLead(lead, project);

  const activeAgents = agents.filter(
    (a) => a.is_active && a.status === 'active' && (a.verified_pro === true || a.agent_profile_id === hqProfileId),
  );
  if (activeAgents.length === 0) return { agent: null, reason: 'No active agents.' };

  // Unresolvable project: HQ only, never a guessed territory.
  const territoryPool = territory === null
    ? activeAgents.filter((a) => a.agent_profile_id === hqProfileId)
    : activeAgents.filter((a) => matchesTerritory(territory, a));
  if (territoryPool.length === 0) {
    return { agent: null, reason: `No agent serves ${territory}.` };
  }

  const bandPool = territoryPool.filter((a) => matchesPriceBand(priceCents, a));
  if (bandPool.length === 0) {
    return { agent: null, reason: 'No agent in this territory matches the price band.' };
  }

  const capacityPool = bandPool.filter((a) => !atCapacity(a, logRows, now));
  if (capacityPool.length === 0) {
    return { agent: null, reason: 'Every matching agent is at monthly capacity.' };
  }

  // Round-robin: least recently assigned wins; never-assigned first;
  // ties break on handle so the pick is deterministic.
  const ranked = [...capacityPool].sort((a, b) => {
    const aLast = lastAssignedAt(a.agent_profile_id, logRows);
    const bLast = lastAssignedAt(b.agent_profile_id, logRows);
    const aTime = aLast ? aLast.getTime() : -Infinity;
    const bTime = bLast ? bLast.getTime() : -Infinity;
    if (aTime !== bTime) return aTime - bTime;
    return a.handle.localeCompare(b.handle);
  });
  const winner = ranked[0];
  const reason =
    territory === null
      ? 'HQ fallback: project could not be resolved, so no territory was guessed.'
      : `Territory ${territory} match${priceCents === null ? ' (no price on file — matches all bands)' : ''}; least recently assigned.`;
  return { agent: winner, reason };
}

/**
 * Plan routing for a batch of leads. Dry-run by nature: returns the
 * plan, writes nothing. Assignments are computed in input order; the
 * plan does NOT mutate the log, so a second lead in the same batch
 * does not see the first lead's assignment (live runs apply one
 * lead at a time through the runner instead).
 */
export function planRouting(
  leads: RoutingLead[],
  agents: RoutingAgent[],
  logRows: RoutingLogRow[],
  listings: RoutingProject[],
  hqProfileId: string,
  now: Date,
): RoutingPlan {
  const assignments: PlanAssignment[] = [];
  const skipped: PlanSkip[] = [];
  for (const lead of leads) {
    const pick = pickAgent(lead, agents, logRows, listings, hqProfileId, now);
    if (!pick.agent) {
      skipped.push({ lead_id: lead.id, target_property: lead.target_property, reason: pick.reason });
      continue;
    }
    const project = resolveLeadProject(lead, listings);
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
  }
  return { assignments, skipped };
}

// ---------------------------------------------------------------------------
// Recycle candidates (>24h assigned, no claim, no touch)
// ---------------------------------------------------------------------------

/**
 * True when one assigned log row is a recycle candidate: assigned
 * more than 24h before `now`, never claimed, never recycled, and no
 * touch (lead_activity / whatsapp_messages) after the assignment.
 * `lastTouchAt` is the latest touch timestamp for the lead, or null
 * when the lead was never touched. Pure: the caller supplies the
 * touch data; nothing here reads a table.
 */
export function isRecycleCandidate(
  row: RoutingLogRow,
  lastTouchAt: string | null,
  now: Date,
): boolean {
  if (row.dry_run || row.outcome !== 'assigned') return false;
  if (row.claimed_at !== null || row.recycled_at !== null) return false;
  const assigned = new Date(row.assigned_at);
  if (Number.isNaN(assigned.getTime())) return false;
  if (now.getTime() - assigned.getTime() <= RECYCLE_AFTER_MS) return false;
  if (lastTouchAt) {
    const touch = new Date(lastTouchAt);
    if (!Number.isNaN(touch.getTime()) && touch.getTime() > assigned.getTime()) return false;
  }
  return true;
}

/**
 * All recycle candidates in the log. `touchesByLeadId` maps lead id
 * to its latest touch timestamp (or null). Candidates are the latest
 * live assignment per lead that passes isRecycleCandidate.
 */
export function findRecycleCandidates(
  logRows: RoutingLogRow[],
  touchesByLeadId: Map<string, string | null>,
  now: Date,
): RecycleCandidate[] {
  const latestByLead = new Map<string, RoutingLogRow>();
  for (const row of logRows) {
    if (row.dry_run) continue;
    const prev = latestByLead.get(row.lead_id);
    if (!prev || new Date(row.assigned_at).getTime() > new Date(prev.assigned_at).getTime()) {
      latestByLead.set(row.lead_id, row);
    }
  }
  const out: RecycleCandidate[] = [];
  for (const row of latestByLead.values()) {
    if (!isRecycleCandidate(row, touchesByLeadId.get(row.lead_id) ?? null, now)) continue;
    const assigned = new Date(row.assigned_at);
    out.push({
      lead_id: row.lead_id,
      agent_profile_id: row.agent_profile_id,
      assigned_at: row.assigned_at,
      hours_since_assigned: Math.floor((now.getTime() - assigned.getTime()) / 3_600_000),
    });
  }
  return out.sort((a, b) => b.hours_since_assigned - a.hours_since_assigned);
}
