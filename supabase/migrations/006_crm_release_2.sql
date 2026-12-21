-- Findle.global — CRM Release 2 migration (2026-11-10)
-- Adds typed columns to public.leads for data the admin CRM previously
-- stored as parsed lines inside the `notes` text field, and creates
-- public.lead_activity for the per-lead activity timeline.
--
-- NON-DESTRUCTIVE: no rows are deleted or modified by this migration.
-- The backfill (separate one-off script, crm-release-2/backfill.py)
-- copies parsed values out of `notes` into the new columns; `notes`
-- itself is never modified.
-- Applied via the Supabase Management API database/query endpoint;
-- verify with: select column_name from information_schema.columns
-- where table_name in ('leads','lead_activity') order by 1,2;
-- and: select tablename, policyname, cmd from pg_policies
-- where tablename = 'lead_activity';

alter table public.leads
  add column if not exists next_action text,
  add column if not exists next_action_due date,
  add column if not exists assigned_agent text,
  add column if not exists follow_up_task text,
  add column if not exists budget text,
  add column if not exists areas text,
  add column if not exists financing text,
  add column if not exists requested_action text,
  add column if not exists campaign text;

create index if not exists leads_next_action_due_idx
  on public.leads (next_action_due)
  where next_action_due is not null;

create table if not exists public.lead_activity (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  actor text,
  action text not null,
  detail text,
  created_at timestamptz not null default now()
);

create index if not exists lead_activity_lead_id_idx
  on public.lead_activity (lead_id, created_at desc);

alter table public.lead_activity enable row level security;

drop policy if exists "admin_read_lead_activity" on public.lead_activity;
create policy "admin_read_lead_activity"
  on public.lead_activity for select
  to authenticated
  using (public.is_admin());

drop policy if exists "admin_insert_lead_activity" on public.lead_activity;
create policy "admin_insert_lead_activity"
  on public.lead_activity for insert
  to authenticated
  with check (public.is_admin());
