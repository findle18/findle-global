-- Findle CRM Phase 5 (2026-12-03): Deals and builders. Additive only,
-- preview build; production site untouched. Backup copies first (RLS on,
-- no policies = anon/authenticated denied; service role only).
-- Reuses deals / deal_deposits / deal_documents / project_units / builders /
-- crm_saved_projects / crm_unit_watches / crm_builder_users /
-- crm_commissions / crm_notifications (Phase 1). New: crm_builder_updates
-- (pending-review queue; approval never auto-publishes), deals.unit_id,
-- crm_commissions.agent_id + paid_amount_cents, crm_notifications
-- detail/status for deduped dry-run alert/reminder records.
-- RLS: deals/deposits/documents gain team-scoped policies (owner all,
-- agent own/unassigned realty, broker finance only); crm_commissions
-- policy tightened to the same scoping (was: any agent saw all);
-- crm_builder_users self-read; builder updates: team all, builder
-- insert/select own builder only. E-sign gated OFF (no provider).

-- Backup before apply ------------------------------------------------------
create table if not exists public.deals_backup_20261203_p5 as select * from public.deals;
create table if not exists public.deal_deposits_backup_20261203_p5 as select * from public.deal_deposits;
create table if not exists public.deal_documents_backup_20261203_p5 as select * from public.deal_documents;
create table if not exists public.project_units_backup_20261203_p5 as select * from public.project_units;
create table if not exists public.builders_backup_20261203_p5 as select * from public.builders;
create table if not exists public.crm_commissions_backup_20261203_p5 as select * from public.crm_commissions;
create table if not exists public.crm_builder_users_backup_20261203_p5 as select * from public.crm_builder_users;
create table if not exists public.crm_notifications_backup_20261203_p5 as select * from public.crm_notifications;
do $$ declare t text; begin
  foreach t in array array['deals_backup_20261203_p5','deal_deposits_backup_20261203_p5',
    'deal_documents_backup_20261203_p5','project_units_backup_20261203_p5',
    'builders_backup_20261203_p5','crm_commissions_backup_20261203_p5',
    'crm_builder_users_backup_20261203_p5','crm_notifications_backup_20261203_p5']
  loop execute format('alter table public.%I enable row level security', t); end loop;
end $$;

-- Additive columns ---------------------------------------------------------
alter table public.deals add column if not exists unit_id uuid references public.project_units(id) on delete set null;
alter table public.crm_commissions add column if not exists agent_id uuid;
alter table public.crm_commissions add column if not exists paid_amount_cents bigint;
alter table public.crm_notifications add column if not exists detail jsonb not null default '{}'::jsonb;
alter table public.crm_notifications add column if not exists status text;

-- Builder pending-review queue ----------------------------------------------
create table if not exists public.crm_builder_updates (
  id uuid primary key default gen_random_uuid(),
  team_id uuid,
  builder_id uuid not null references public.builders(id) on delete cascade,
  listing_id uuid references public.c21_portal_listings(id) on delete set null,
  project_title text,
  field text not null check (field in ('price','deposits','incentives','files','status','other')),
  current_value text,
  proposed_value text not null,
  source text not null,
  source_date date not null,
  status text not null default 'pending'
    check (status in ('pending','approved_not_published','rejected')),
  submitted_by uuid,
  submitter_kind text not null default 'team_preview'
    check (submitter_kind in ('team_preview','builder')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists crm_builder_updates_status_idx
  on public.crm_builder_updates(status, created_at desc);
create index if not exists crm_builder_updates_builder_idx
  on public.crm_builder_updates(builder_id, created_at desc);
alter table public.crm_builder_updates enable row level security;

-- Helpers --------------------------------------------------------------------
create or replace function public.crm_is_builder_user(p_builder uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.crm_builder_users
                 where user_id = auth.uid() and builder_id = p_builder)
$$;

create or replace function public.crm_can_access_deal(p_deal uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.deals d
    left join public.crm_contacts c on c.id = d.contact_id
    where d.id = p_deal and (
      public.crm_role() = 'owner'
      or (public.crm_role() = 'broker' and coalesce(d.vertical,'realty') = 'finance')
      or (public.crm_role() = 'agent' and coalesce(d.vertical,'realty') <> 'finance'
          and (d.contact_id is null or c.owner_id is null or c.owner_id = auth.uid()))
    )
  )
$$;

-- Deals / deposits / documents: team-scoped policies (additive, OR with
-- existing admin/agent-profile policies) --------------------------------------
drop policy if exists crm_deals_access on public.deals;
create policy crm_deals_access on public.deals
  for all to authenticated
  using (public.crm_can_access_deal(id))
  with check (public.crm_is_member());

drop policy if exists crm_deal_deposits_access on public.deal_deposits;
create policy crm_deal_deposits_access on public.deal_deposits
  for all to authenticated
  using (public.crm_can_access_deal(deal_id))
  with check (public.crm_can_access_deal(deal_id));

drop policy if exists crm_deal_documents_access on public.deal_documents;
create policy crm_deal_documents_access on public.deal_documents
  for all to authenticated
  using (public.crm_can_access_deal(deal_id))
  with check (public.crm_can_access_deal(deal_id));

-- Commission: tighten to owner all / agent own deals / broker finance only ---
drop policy if exists crm_commissions_access on public.crm_commissions;
create policy crm_commissions_access on public.crm_commissions
  for all to authenticated
  using (
    public.crm_role() = 'owner'
    or (public.crm_role() = 'broker' and vertical = 'finance')
    or (public.crm_role() = 'agent' and coalesce(vertical,'realty') <> 'finance'
        and (agent_id = auth.uid()
             or (agent_id is null and deal_id is not null and public.crm_can_access_deal(deal_id))))
  )
  with check (public.crm_is_member());

-- Builder users: self-read (team member policy already exists) ----------------
drop policy if exists crm_builder_users_self on public.crm_builder_users;
create policy crm_builder_users_self on public.crm_builder_users
  for select to authenticated using (user_id = auth.uid());

-- Builder updates: team all; builder insert/select own, pending only ----------
drop policy if exists crm_builder_updates_team on public.crm_builder_updates;
create policy crm_builder_updates_team on public.crm_builder_updates
  for all to authenticated
  using (public.crm_is_member()) with check (public.crm_is_member());

drop policy if exists crm_builder_updates_builder_select on public.crm_builder_updates;
create policy crm_builder_updates_builder_select on public.crm_builder_updates
  for select to authenticated using (public.crm_is_builder_user(builder_id));

drop policy if exists crm_builder_updates_builder_insert on public.crm_builder_updates;
create policy crm_builder_updates_builder_insert on public.crm_builder_updates
  for insert to authenticated
  with check (public.crm_is_builder_user(builder_id) and status = 'pending'
              and submitter_kind = 'builder');

-- Widen unit status check to the brief allocation list (legacy values kept).
alter table public.project_units drop constraint if exists project_units_status_check;
alter table public.project_units add constraint project_units_status_check
  check (status = any (array['available','held','worksheet_in','allocated','sold','reserved','coming-soon']));
