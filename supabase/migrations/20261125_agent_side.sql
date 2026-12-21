-- Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
--
-- TENANCY DESIGN (verified against the live schema/policies first):
--   * leads / deals / crm_tasks gain `agent_id` (FK -> agent_profiles,
--     NULL = Sam's HQ rows). Every existing row has agent_id NULL, so
--     Sam's CRM keeps working unchanged: the admin policies below are
--     untouched, and agent policies only match rows whose agent_id is
--     the caller's own profile. An agent can never match a NULL
--     agent_id, so HQ rows stay admin-only.
--   * leads.user_id keeps its existing meaning (the submitting client).
--     agent_id is the NEW tenancy column; assigned_agent (free text)
--     is untouched.
--   * deal_deposits / deal_documents / lead_activity are scoped through
--     their parent deal/lead, never by a column of their own.
--   * agent_profiles gains `status` ('pending' | 'active' |
--     'suspended'). Public read shows ACTIVE profiles only, so a
--     pending signup is invisible on /agents until an admin activates
--     it. A non-admin can only INSERT a profile as 'pending' and can
--     never change status (BEFORE UPDATE trigger below); activation
--     runs with the admin's own JWT so public.is_admin() is true
--     inside the trigger. Service-role status updates are also
--     blocked by design — activate through the admin API route.
--   * agent_posts public read now requires the owning agent to be
--     active, so a pending/suspended agent's posts are never public.
--   * All new policies are INLINE expressions over OTHER tables only
--     (never a helper function reading the table being written — the
--     Phase 2 RETURNING lesson).
--
-- Additive only, except the two policy replacements named below
-- (anon_insert_leads, owner_write_agent_profiles, and the public-read
-- policies on agent_profiles / agent_posts) — each replacement is
-- strictly narrower for non-admins and unchanged for admins.
-- PREVIEW ONLY — production go is Sam's separate call.
-- NEVER any broker commission / co-op wording in this layer.

-- ---------------------------------------------------------------------------
-- 1. agent_id tenancy columns (NULL = Sam's HQ rows, admin-only).
-- ---------------------------------------------------------------------------
alter table public.leads
  add column if not exists agent_id uuid references public.agent_profiles(id) on delete cascade;

alter table public.deals
  add column if not exists agent_id uuid references public.agent_profiles(id) on delete cascade;

alter table public.crm_tasks
  add column if not exists agent_id uuid references public.agent_profiles(id) on delete cascade;

create index if not exists leads_agent_id_idx on public.leads(agent_id);
create index if not exists deals_agent_id_idx on public.deals(agent_id);
create index if not exists crm_tasks_agent_id_idx on public.crm_tasks(agent_id);

-- ---------------------------------------------------------------------------
-- 2. agent_profiles.status — pending signup, active, suspended.
-- ---------------------------------------------------------------------------
alter table public.agent_profiles
  add column if not exists status text not null default 'active'
    check (status in ('pending', 'active', 'suspended'));

create index if not exists agent_profiles_status_idx on public.agent_profiles(status);

-- ---------------------------------------------------------------------------
-- 3. agent_registrations — an agent's builder/project registrations,
--    managed by the agent. One registration per agent per project.
--    No rows are ever invented: only the agent (or an admin) creates
--    them, from a real listing the agent picks.
-- ---------------------------------------------------------------------------
create table if not exists public.agent_registrations (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agent_profiles(id) on delete cascade,
  project_slug text not null,
  project_title text not null,
  status text not null default 'registered'
    check (status in ('registered', 'waitlist', 'withdrawn')),
  registered_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint agent_registrations_unique unique (agent_id, project_slug)
);

create index if not exists agent_registrations_agent_idx
  on public.agent_registrations(agent_id, created_at desc);

alter table public.agent_registrations enable row level security;

drop policy if exists agent_all_agent_registrations on public.agent_registrations;
create policy agent_all_agent_registrations on public.agent_registrations
  for all to authenticated
  using (agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()))
  with check (agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

drop policy if exists admin_all_agent_registrations on public.agent_registrations;
create policy admin_all_agent_registrations on public.agent_registrations
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- 4. leads tenancy.
--    * anon_insert_leads is narrowed to the anon role AND to
--      agent_id IS NULL: anonymous inserts (VIP modal, chat, service
--      requests) never carry an agent_id, so a stranger can no longer
--      plant a row inside an agent's CRM — and an authenticated agent
--      can no longer plant an orphan row in Sam's HQ pile either
--      (verified: no app code inserts leads as an authenticated
--      client; both live insert paths use the anon role).
--    * agent_insert_leads: an agent inserts only rows tagged with
--      their own profile; a signed-in client inserts only their own
--      row with no agent tag; admin unrestricted.
--    * agent_read/update/delete: only rows tagged with the caller's
--      own profile. HQ rows (agent_id NULL) never match.
--    Existing own_read / own_update policies are untouched (client
--    user_id rows + admin keep working exactly as before).
-- ---------------------------------------------------------------------------
drop policy if exists "anon_insert_leads" on public.leads;
create policy "anon_insert_leads"
  on public.leads for insert
  to anon
  with check (agent_id is null);

drop policy if exists agent_insert_leads on public.leads;
create policy agent_insert_leads
  on public.leads for insert
  to authenticated
  with check (
    agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid())
    or (agent_id is null and user_id = auth.uid())
    or public.is_admin()
  );

drop policy if exists agent_read_leads on public.leads;
create policy agent_read_leads
  on public.leads for select
  to authenticated
  using (agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

drop policy if exists agent_update_leads on public.leads;
create policy agent_update_leads
  on public.leads for update
  to authenticated
  using (agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()))
  with check (agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

drop policy if exists agent_delete_leads on public.leads;
create policy agent_delete_leads
  on public.leads for delete
  to authenticated
  using (agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

-- ---------------------------------------------------------------------------
-- 5. deals / crm_tasks tenancy. admin_all_* policies are untouched —
--    admins keep full access to HQ rows (agent_id NULL) and agent rows
--    alike. Agent policies only match the caller's own profile id.
-- ---------------------------------------------------------------------------
drop policy if exists agent_all_deals on public.deals;
create policy agent_all_deals on public.deals
  for all to authenticated
  using (agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()))
  with check (agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

drop policy if exists agent_all_crm_tasks on public.crm_tasks;
create policy agent_all_crm_tasks on public.crm_tasks
  for all to authenticated
  using (agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()))
  with check (agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

-- ---------------------------------------------------------------------------
-- 6. deal_deposits / deal_documents — scoped through the parent deal.
--    admin_all_* policies untouched.
-- ---------------------------------------------------------------------------
drop policy if exists agent_all_deal_deposits on public.deal_deposits;
create policy agent_all_deal_deposits on public.deal_deposits
  for all to authenticated
  using (deal_id in (
    select d.id from public.deals d
    where d.agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid())
  ))
  with check (deal_id in (
    select d.id from public.deals d
    where d.agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid())
  ));

drop policy if exists agent_all_deal_documents on public.deal_documents;
create policy agent_all_deal_documents on public.deal_documents
  for all to authenticated
  using (deal_id in (
    select d.id from public.deals d
    where d.agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid())
  ))
  with check (deal_id in (
    select d.id from public.deals d
    where d.agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid())
  ));

-- ---------------------------------------------------------------------------
-- 7. lead_activity — scoped through the parent lead.
--    admin policies untouched.
-- ---------------------------------------------------------------------------
drop policy if exists agent_read_lead_activity on public.lead_activity;
create policy agent_read_lead_activity
  on public.lead_activity for select
  to authenticated
  using (lead_id in (
    select l.id from public.leads l
    where l.agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid())
  ));

drop policy if exists agent_insert_lead_activity on public.lead_activity;
create policy agent_insert_lead_activity
  on public.lead_activity for insert
  to authenticated
  with check (lead_id in (
    select l.id from public.leads l
    where l.agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid())
  ));

-- ---------------------------------------------------------------------------
-- 8. agent_profiles — pending profiles are invisible to the public.
--    Public read: ACTIVE profiles only. Owners can always read their
--    own row (so a pending agent sees their own request state).
--    Writes: split the old owner_write_agent_profiles (FOR ALL) into
--    INSERT / UPDATE / DELETE so a non-admin insert can only create a
--    'pending' profile — never an active, listed one.
-- ---------------------------------------------------------------------------
drop policy if exists public_read_agent_profiles on public.agent_profiles;
create policy public_read_agent_profiles on public.agent_profiles
  for select to anon, authenticated using (status = 'active');

drop policy if exists owner_read_agent_profiles on public.agent_profiles;
create policy owner_read_agent_profiles on public.agent_profiles
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists owner_write_agent_profiles on public.agent_profiles;
create policy owner_insert_agent_profiles on public.agent_profiles
  for insert to authenticated
  with check ((user_id = auth.uid() and status = 'pending') or public.is_admin());

drop policy if exists owner_update_agent_profiles on public.agent_profiles;
create policy owner_update_agent_profiles on public.agent_profiles
  for update to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

drop policy if exists owner_delete_agent_profiles on public.agent_profiles;
create policy owner_delete_agent_profiles on public.agent_profiles
  for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists admin_delete_agent_profiles on public.agent_profiles;
create policy admin_delete_agent_profiles on public.agent_profiles
  for delete to authenticated
  using (public.is_admin());

-- Status guard: only an admin may change an agent's status (this is
-- what stops a pending agent self-activating, and what stops a
-- suspended agent re-activating). Activation runs with the admin's
-- own JWT; service-role status writes are blocked by design.
create or replace function public.guard_agent_profile_status()
returns trigger language plpgsql as $$
begin
  if old.status is distinct from new.status and not public.is_admin() then
    raise exception 'Only an admin may change an agent profile status.';
  end if;
  return new;
end;
$$;

drop trigger if exists agent_profiles_status_guard on public.agent_profiles;
create trigger agent_profiles_status_guard before update on public.agent_profiles
  for each row execute function public.guard_agent_profile_status();

-- ---------------------------------------------------------------------------
-- 9. agent_posts — public read only when the owning agent is active.
--    A pending agent's posts are never public (the studio gate also
--    blocks pending agents from composing). Owner write policy
--    untouched.
-- ---------------------------------------------------------------------------
drop policy if exists public_read_agent_posts on public.agent_posts;
create policy public_read_agent_posts on public.agent_posts
  for select to anon, authenticated
  using (exists (
    select 1 from public.agent_profiles p
    where p.id = agent_posts.agent_id and p.status = 'active'
  ));
