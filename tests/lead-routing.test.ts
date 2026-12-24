// Findle Experts — Lead routing engine unit tests, CRM item 1.
// SYNTHETIC data only: no live rows, no live Auth, no network.
// Covers the consent gate, territory match + HQ fallback, price-band
// matching + missing-data pass-through, capacity skip, round-robin
// fairness, and 24h recycle detection.
import { describe, it, expect } from 'vitest';
import {
  RECYCLE_AFTER_MS,
  atCapacity,
  assignedThisMonthCount,
  findRecycleCandidates,
  isRecycleCandidate,
  isRoutableLead,
  lastAssignedAt,
  matchesPriceBand,
  matchesTerritory,
  parseBudgetCents,
  parsePriceCents,
  pickAgent,
  planRouting,
  priceForLead,
  resolveLeadTerritory,
  type RoutingAgent,
  type RoutingLead,
  type RoutingLogRow,
  type RoutingProject,
} from '../lib/lead-routing';

const NOW = new Date('2026-11-26T18:00:00Z');

const HQ_ID = 'hq-profile-id';
const AGENT_A_ID = 'agent-a-id';
const AGENT_B_ID = 'agent-b-id';

function hqAgent(overrides: Partial<RoutingAgent> = {}): RoutingAgent {
  return {
    agent_profile_id: HQ_ID,
    handle: 'samsharma',
    display_name: 'Sam Sharma',
    status: 'active',
    territories: [],
    price_min_cents: null,
    price_max_cents: null,
    monthly_capacity: null,
    is_active: true,
    verified_pro: true,
    ...overrides,
  };
}

function agentA(overrides: Partial<RoutingAgent> = {}): RoutingAgent {
  return {
    agent_profile_id: AGENT_A_ID,
    handle: 'agent-a',
    display_name: 'Agent A',
    status: 'active',
    territories: ['Brampton'],
    price_min_cents: null,
    price_max_cents: null,
    monthly_capacity: null,
    is_active: true,
    verified_pro: true,
    ...overrides,
  };
}

function agentB(overrides: Partial<RoutingAgent> = {}): RoutingAgent {
  return {
    agent_profile_id: AGENT_B_ID,
    handle: 'agent-b',
    display_name: 'Agent B',
    status: 'active',
    territories: ['Brampton', 'Mississauga'],
    price_min_cents: null,
    price_max_cents: null,
    monthly_capacity: null,
    is_active: true,
    verified_pro: true,
    ...overrides,
  };
}

function lead(overrides: Partial<RoutingLead> = {}): RoutingLead {
  return {
    id: 'lead-1',
    agent_id: null,
    contact_consent: true,
    target_property: 'Crown of Caledon',
    budget: null,
    notes: null,
    ...overrides,
  };
}

const LISTINGS: RoutingProject[] = [
  { title: 'Crown of Caledon', city: 'Caledon', price_text: 'From $899,990' },
  { title: 'Ridge Grand', city: 'Hamilton', price_text: 'From $649,000' },
  { title: 'Arbourview', city: 'Georgetown', price_text: 'Pricing TBA' },
];

function logRow(overrides: Partial<RoutingLogRow> = {}): RoutingLogRow {
  return {
    lead_id: 'lead-1',
    agent_profile_id: AGENT_A_ID,
    assigned_at: '2026-11-20T10:00:00Z',
    claimed_at: null,
    recycled_at: null,
    outcome: 'assigned',
    dry_run: false,
    ...overrides,
  };
}

describe('consent gate', () => {
  it('routes an unassigned lead with consent', () => {
    expect(isRoutableLead(lead())).toBe(true);
  });

  it('never routes a consent-false lead (NovaCRM import shape)', () => {
    expect(isRoutableLead(lead({ contact_consent: false }))).toBe(false);
    expect(isRoutableLead(lead({ contact_consent: null }))).toBe(false);
  });

  it('never routes an already-assigned lead', () => {
    expect(isRoutableLead(lead({ agent_id: AGENT_A_ID }))).toBe(false);
  });

  it('planRouting skips consent-false leads with a consent reason', () => {
    const plan = planRouting(
      [lead({ id: 'no-consent', contact_consent: false })],
      [hqAgent()],
      [],
      LISTINGS,
      HQ_ID,
      NOW,
    );
    expect(plan.assignments).toHaveLength(0);
    expect(plan.skipped).toHaveLength(1);
    expect(plan.skipped[0].reason).toMatch(/consent/i);
  });
});

describe('price parsing', () => {
  it('parses plain dollar figures to cents', () => {
    expect(parsePriceCents('From $649,000')).toBe(64_900_000);
    expect(parsePriceCents('$1,200,000')).toBe(120_000_000);
    expect(parsePriceCents('From $899,990')).toBe(89_999_000);
  });

  it('returns null for Pricing TBA and qualified ranges — never invents a price', () => {
    expect(parsePriceCents('Pricing TBA')).toBeNull();
    expect(parsePriceCents(null)).toBeNull();
    expect(parsePriceCents('')).toBeNull();
    expect(parsePriceCents('From the high $300,000s')).toBeNull();
    expect(parsePriceCents('From the low $500,000s')).toBeNull();
    expect(parsePriceCents('From $500,000s')).toBeNull();
  });

  it('parses budgets with K/M suffixes from the budget column or notes', () => {
    expect(parseBudgetCents('$800K', null)).toBe(80_000_000);
    expect(parseBudgetCents('up to $700,000', null)).toBe(70_000_000);
    expect(parseBudgetCents(null, 'Budget: $1.2M')).toBe(120_000_000);
    expect(parseBudgetCents(null, 'No budget mentioned here')).toBeNull();
    expect(parseBudgetCents(null, null)).toBeNull();
  });

  it('prefers the project price over the lead budget', () => {
    const l = lead({ budget: '$500K' });
    expect(priceForLead(l, LISTINGS[0])).toBe(89_999_000);
  });

  it('falls back to the lead budget when the project price is TBA', () => {
    const l = lead({ target_property: 'Arbourview', budget: '$750K' });
    expect(priceForLead(l, LISTINGS[2])).toBe(75_000_000);
  });

  it('returns null when neither project price nor budget is available', () => {
    expect(priceForLead(lead(), LISTINGS[2])).toBeNull();
  });
});

describe('territory match + HQ fallback', () => {
  it('resolves the territory from the project listing title', () => {
    expect(resolveLeadTerritory(lead(), LISTINGS)).toBe('Caledon');
  });

  it('returns null when the project cannot be resolved', () => {
    expect(resolveLeadTerritory(lead({ target_property: 'Unknown Project' }), LISTINGS)).toBeNull();
    expect(resolveLeadTerritory(lead({ target_property: null }), LISTINGS)).toBeNull();
  });

  it('routes an unresolvable project to HQ, never to a guessed territory', () => {
    const pick = pickAgent(
      lead({ target_property: 'Unknown Project' }),
      [hqAgent(), agentA()],
      [],
      LISTINGS,
      HQ_ID,
      NOW,
    );
    expect(pick.agent?.agent_profile_id).toBe(HQ_ID);
    expect(pick.agent).not.toBeNull();
    if (pick.agent) expect(pick.reason).toMatch(/HQ fallback/i);
  });

  it('matches agents by territory, case-insensitively; empty territories serve all', () => {
    expect(matchesTerritory('Brampton', agentA())).toBe(true);
    expect(matchesTerritory('brampton', agentA())).toBe(true);
    expect(matchesTerritory('Toronto', agentA())).toBe(false);
    expect(matchesTerritory('Toronto', hqAgent())).toBe(true);
    expect(matchesTerritory(null, agentA())).toBe(false);
    expect(matchesTerritory(null, hqAgent())).toBe(true);
  });

  it('skips when no agent serves the territory', () => {
    const pick = pickAgent(
      lead({ target_property: 'Ridge Grand' }),
      [agentA()],
      [],
      LISTINGS,
      HQ_ID,
      NOW,
    );
    expect(pick.agent).toBeNull();
    expect(pick.reason).toMatch(/No agent serves Hamilton/);
  });
});

describe('price-band matching', () => {
  it('missing price matches all bands', () => {
    const banded = agentA({ price_min_cents: 50_000_000, price_max_cents: 90_000_000 });
    expect(matchesPriceBand(null, banded)).toBe(true);
  });

  it('enforces band bounds inclusively', () => {
    const banded = agentA({ price_min_cents: 50_000_000, price_max_cents: 90_000_000 });
    expect(matchesPriceBand(50_000_000, banded)).toBe(true);
    expect(matchesPriceBand(90_000_000, banded)).toBe(true);
    expect(matchesPriceBand(49_999_999, banded)).toBe(false);
    expect(matchesPriceBand(90_000_001, banded)).toBe(false);
  });

  it('an open-ended band only binds on its set side', () => {
    const minOnly = agentA({ price_min_cents: 100_000_000, price_max_cents: null });
    expect(matchesPriceBand(200_000_000, minOnly)).toBe(true);
    expect(matchesPriceBand(50_000_000, minOnly)).toBe(false);
  });

  it('picks the in-band agent over an out-of-band one', () => {
    const pricey = agentB({ territories: ['Caledon'], price_min_cents: 100_000_000 });
    const pick = pickAgent(
      lead(),
      [pricey, hqAgent()],
      [],
      LISTINGS,
      HQ_ID,
      NOW,
    );
    // $899,990 is below agent B's $1,000,000 floor, so HQ (no band) wins.
    expect(pick.agent?.agent_profile_id).toBe(HQ_ID);
  });
});

describe('capacity', () => {
  it('counts only live assignments in the current month', () => {
    const rows = [
      logRow({ lead_id: 'l1', assigned_at: '2026-11-05T10:00:00Z' }),
      logRow({ lead_id: 'l2', assigned_at: '2026-11-06T10:00:00Z' }),
      logRow({ lead_id: 'l3', assigned_at: '2026-10-06T10:00:00Z' }),
      logRow({ lead_id: 'l4', assigned_at: '2026-11-07T10:00:00Z', dry_run: true }),
      logRow({ lead_id: 'l5', assigned_at: '2026-11-08T10:00:00Z', outcome: 'recycled' }),
    ];
    expect(assignedThisMonthCount(AGENT_A_ID, rows, NOW)).toBe(2);
  });

  it('skips agents at capacity; unlimited capacity never blocks', () => {
    const rows = [
      logRow({ lead_id: 'l1', assigned_at: '2026-11-05T10:00:00Z' }),
      logRow({ lead_id: 'l2', assigned_at: '2026-11-06T10:00:00Z' }),
    ];
    expect(atCapacity(agentA({ monthly_capacity: 2 }), rows, NOW)).toBe(true);
    expect(atCapacity(agentA({ monthly_capacity: 3 }), rows, NOW)).toBe(false);
    expect(atCapacity(agentA({ monthly_capacity: null }), rows, NOW)).toBe(false);
  });

  it('pickAgent skips a full agent and takes the next eligible one', () => {
    const rows = [logRow({ lead_id: 'l1', assigned_at: '2026-11-05T10:00:00Z' })];
    const full = agentA({ territories: ['Caledon'], monthly_capacity: 1 });
    const pick = pickAgent(lead(), [full, hqAgent()], rows, LISTINGS, HQ_ID, NOW);
    expect(pick.agent?.agent_profile_id).toBe(HQ_ID);
  });
});

describe('round-robin fairness', () => {
  it('picks the least recently assigned agent', () => {
    const rows = [
      logRow({ agent_profile_id: AGENT_A_ID, assigned_at: '2026-11-25T10:00:00Z' }),
      logRow({ agent_profile_id: AGENT_B_ID, assigned_at: '2026-11-20T10:00:00Z' }),
    ];
    const pick = pickAgent(
      lead({ target_property: 'Ridge Grand' }),
      [
        agentA({ territories: ['Hamilton'] }),
        agentB({ territories: ['Hamilton'] }),
      ],
      rows,
      LISTINGS,
      HQ_ID,
      NOW,
    );
    expect(pick.agent?.agent_profile_id).toBe(AGENT_B_ID);
  });

  it('prefers a never-assigned agent over any assigned one', () => {
    const rows = [logRow({ agent_profile_id: AGENT_A_ID, assigned_at: '2026-11-25T10:00:00Z' })];
    expect(lastAssignedAt(AGENT_B_ID, rows)).toBeNull();
    const pick = pickAgent(
      lead({ target_property: 'Ridge Grand' }),
      [
        agentA({ territories: ['Hamilton'] }),
        agentB({ territories: ['Hamilton'] }),
      ],
      rows,
      LISTINGS,
      HQ_ID,
      NOW,
    );
    expect(pick.agent?.agent_profile_id).toBe(AGENT_B_ID);
  });

  it('ignores dry-run rows when computing last assignment', () => {
    const rows = [logRow({ agent_profile_id: AGENT_A_ID, assigned_at: '2026-11-25T10:00:00Z', dry_run: true })];
    expect(lastAssignedAt(AGENT_A_ID, rows)).toBeNull();
  });
});

describe('24h recycle detection', () => {
  it('flags an assignment older than 24h with no claim and no touch', () => {
    const row = logRow({ assigned_at: '2026-11-24T10:00:00Z' });
    expect(NOW.getTime() - new Date(row.assigned_at).getTime()).toBeGreaterThan(RECYCLE_AFTER_MS);
    expect(isRecycleCandidate(row, null, NOW)).toBe(true);
  });

  it('does not flag an assignment under 24h old', () => {
    const row = logRow({ assigned_at: '2026-11-26T10:00:00Z' });
    expect(isRecycleCandidate(row, null, NOW)).toBe(false);
  });

  it('does not flag a claimed assignment', () => {
    const row = logRow({ assigned_at: '2026-11-24T10:00:00Z', claimed_at: '2026-11-24T12:00:00Z' });
    expect(isRecycleCandidate(row, null, NOW)).toBe(false);
  });

  it('does not flag when the lead was touched after assignment', () => {
    const row = logRow({ assigned_at: '2026-11-24T10:00:00Z' });
    expect(isRecycleCandidate(row, '2026-11-25T09:00:00Z', NOW)).toBe(false);
    // A touch BEFORE the assignment does not save it.
    expect(isRecycleCandidate(row, '2026-11-23T09:00:00Z', NOW)).toBe(true);
  });

  it('does not flag dry-run or already-recycled rows', () => {
    const dry = logRow({ assigned_at: '2026-11-20T10:00:00Z', dry_run: true });
    const recycled = logRow({ assigned_at: '2026-11-20T10:00:00Z', recycled_at: '2026-11-22T10:00:00Z' });
    expect(isRecycleCandidate(dry, null, NOW)).toBe(false);
    expect(isRecycleCandidate(recycled, null, NOW)).toBe(false);
  });

  it('findRecycleCandidates returns only the latest assignment per lead, oldest first', () => {
    const rows = [
      logRow({ lead_id: 'old', assigned_at: '2026-11-20T10:00:00Z' }),
      logRow({ lead_id: 'old', assigned_at: '2026-11-21T10:00:00Z', claimed_at: '2026-11-21T11:00:00Z' }),
      logRow({ lead_id: 'stale', assigned_at: '2026-11-22T10:00:00Z' }),
      logRow({ lead_id: 'fresh', assigned_at: '2026-11-26T10:00:00Z' }),
    ];
    const found = findRecycleCandidates(rows, new Map(), NOW);
    expect(found.map((c) => c.lead_id)).toEqual(['stale']);
    expect(found[0].hours_since_assigned).toBeGreaterThan(24);
  });
});
