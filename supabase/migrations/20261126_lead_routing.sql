-- Findle Experts — Lead routing + agent preferences, CRM item 1 (2026-11-26).
--
-- ADDITIVE ONLY: two new tables, one new nullable column set on no
-- existing table, no changes to existing columns, no weakening of
-- existing RLS. PREVIEW ONLY — production go is Sam's separate call.
-- Routing is DRY-RUN by default; a live assignment run needs Sam's
-- explicit go per run, and the runner never auto-unassigns anything.
--
-- CONSENT GATE (hard rule): a lead may be routed ONLY when
-- agent_id IS NULL AND contact_consent = true. The NovaCRM-imported
-- contacts (consent false) are never routable. The gate lives in the
-- pure engine (lib/lead-routing.ts) AND in the runner's query — a
-- consent-false row can never reach an assignment.
--
-- TERRITORY: resolved from the lead's target_property via the
-- c21_portal_listings row (match on project title) to get the project
-- city. An unresolvable project routes to HQ (Sam), never to a guessed
-- territory. An empty territories array means "all territories"
-- (that is the HQ default).
--
-- PRICE: the target project's price where parseable, else a budget
-- parsed from the lead's notes/budget where present; missing data
-- matches ALL bands — routing is never blocked on a missing price,
-- and a budget is never invented.
--
-- ROUND-ROBIN: least recently assigned, computed from
-- lead_routing_log — no extra state table.
--
-- RECYCLE: a lead assigned >24h ago with no claim and no touch in
-- lead_activity / whatsapp_messages is a recycle CANDIDATE only.
-- Nothing auto-unassigns in this item.
--
-- No broker-compensation wording in this layer.

-- ---------------------------------------------------------------------------
-- 1. agent_routing_prefs — one row per agent profile.
--    territories: text[] of cities/regions; EMPTY = all territories.
--    price_min_cents / price_max_cents: NULL = no band limit.
--    monthly_capacity: NULL = unlimited.
--    is_active: false = never routed to (paused by the agent or admin).
-- ---------------------------------------------------------------------------
create table if not exists public.agent_routing_prefs (
  id uuid primary key default gen_random_uuid(),
  agent_profile_id uuid not null unique references public.agent_profiles(id) on delete cascade,
  territories text[] not null default '{}',
  price_min_cents bigint,
  price_max_cents bigint,
  monthly_capacity integer,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint agent_routing_prefs_price_band check (
    price_min_cents is null or price_max_cents is null or price_min_cents <= price_max_cents
  ),
  constraint agent_routing_prefs_prices_non_negative check (
    (price_min_cents is null or price_min_cents >= 0)
    and (price_max_cents is null or price_max_cents >= 0)
  ),
  constraint agent_routing_prefs_capacity_non_negative check (
    monthly_capacity is null or monthly_capacity >= 0
  )
);

create index if not exists agent_routing_prefs_agent_idx
  on public.agent_routing_prefs(agent_profile_id);

alter table public.agent_routing_prefs enable row level security;

-- Admin: full access.
drop policy if exists admin_all_agent_routing_prefs on public.agent_routing_prefs;
create policy admin_all_agent_routing_prefs on public.agent_routing_prefs
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Agent: SELECT / INSERT / UPDATE only their own prefs row.
-- (INSERT lets an agent create their row on first edit; the
-- agent_profile_id must be their own profile. No DELETE — only an
-- admin removes a prefs row, via the admin policy.)
drop policy if exists agent_read_own_routing_prefs on public.agent_routing_prefs;
create policy agent_read_own_routing_prefs on public.agent_routing_prefs
  for select to authenticated
  using (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

drop policy if exists agent_insert_own_routing_prefs on public.agent_routing_prefs;
create policy agent_insert_own_routing_prefs on public.agent_routing_prefs
  for insert to authenticated
  with check (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

drop policy if exists agent_update_own_routing_prefs on public.agent_routing_prefs;
create policy agent_update_own_routing_prefs on public.agent_routing_prefs
  for update to authenticated
  using (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()))
  with check (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

-- HQ default: Sam's profile gets a prefs row (all territories, no
-- band limit, unlimited capacity, active) as the default route.
-- Idempotent: does nothing when the row (or the profile) is absent.
insert into public.agent_routing_prefs
  (agent_profile_id, territories, price_min_cents, price_max_cents, monthly_capacity, is_active)
select id, '{}', null, null, null, true
from public.agent_profiles
where handle = 'samsharma'
on conflict (agent_profile_id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. lead_routing_log — the audit trail and the round-robin / recycle
--    source of truth. One row per assignment event. A lead's current
--    assignment is the latest non-dry-run row with outcome 'assigned'
--    and no claimed_at / recycled_at. assigned_at lives HERE, not on
--    leads (leads gains no new column in this item).
--    outcome: 'assigned' | 'claimed' | 'recycled'.
--    dry_run: true rows are planning records only — they never count
--    toward capacity, round-robin, or recycle, and a dry run writes
--    nothing at all through the API runner (the flag exists so a
--    future audited dry-run write is distinguishable).
-- ---------------------------------------------------------------------------
create table if not exists public.lead_routing_log (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  agent_profile_id uuid not null references public.agent_profiles(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  claimed_at timestamptz,
  recycled_at timestamptz,
  outcome text not null default 'assigned'
    check (outcome in ('assigned', 'claimed', 'recycled')),
  dry_run boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists lead_routing_log_lead_idx
  on public.lead_routing_log(lead_id, assigned_at desc);
create index if not exists lead_routing_log_agent_idx
  on public.lead_routing_log(agent_profile_id, assigned_at desc);
create index if not exists lead_routing_log_outcome_idx
  on public.lead_routing_log(outcome, assigned_at desc);

alter table public.lead_routing_log enable row level security;

-- Admin: full access.
drop policy if exists admin_all_lead_routing_log on public.lead_routing_log;
create policy admin_all_lead_routing_log on public.lead_routing_log
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Agent: SELECT only their own log rows. No writes — assignments are
-- made by the admin runner, never by an agent writing their own log.
drop policy if exists agent_read_own_routing_log on public.lead_routing_log;
create policy agent_read_own_routing_log on public.lead_routing_log
  for select to authenticated
  using (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

-- Anonymous: no policy, so no access to either table.
