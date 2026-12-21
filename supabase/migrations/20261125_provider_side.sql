-- Findle Experts — Provider side, Phase 3 (2026-11-25, design §4.4, Flow D).
--
-- Builds on the Item 2 read model (20261125_client_app.sql) — the
-- provider_profiles + provider_enquiries tables already exist and the
-- seeded anchor row (Nidhi Sharma Mortgages, FSRA licence 10530,
-- status published, featured) is left untouched by this migration.
--
--   provider_profiles — gains owner_user_id (the account that applied),
--     status values pending + active (pending = application waiting for
--     verification, active = verified and published), categories
--     Inspector + Insurance, and a licence CHECK: regulated categories
--     (Mortgage, Legal, Insurance) MUST carry a licence/registration
--     number. A non-admin can only insert a pending row of their own,
--     and only an admin may change status or the featured flag
--     (guard trigger below). Public read is published-or-active only,
--     so a pending, draft, or suspended listing is invisible.
--   provider_enquiries — gains a source column (directory today;
--     closing-checklist for moment placements) so the monthly report
--     can count by source. Providers gain a read policy for enquiries
--     addressed to their own listings only.
--   provider_complaints — clients log a complaint against a listing.
--     The provider NEVER gets a SELECT policy on this table, so
--     complainant details cannot leak through PostgREST: the provider
--     dashboard reads complaints through an API route that returns
--     status + dates only. An open complaint takes the listing down:
--     a SECURITY DEFINER trigger sets the profile to suspended the
--     moment an open complaint lands (any status except suspended),
--     and resolving every complaint does NOT re-publish — an admin
--     must verify the profile again. All policies are INLINE
--     expressions over OTHER tables only, never a helper function
--     reading the table being written.
--
-- Additive only, except the three policy replacements named below
-- (provider_profiles_published_read) and the two widened CHECKs —
-- each replacement is strictly narrower for non-admins, and the
-- seeded anchor row still satisfies every CHECK.
-- PREVIEW ONLY — production go is Sam's separate call.

-- ---------------------------------------------------------------------------
-- 1. provider_profiles — owner, pending/active statuses, new categories,
--    licence gate.
-- ---------------------------------------------------------------------------
alter table public.provider_profiles
  add column if not exists owner_user_id uuid;

create index if not exists provider_profiles_owner_idx
  on public.provider_profiles(owner_user_id);

alter table public.provider_profiles
  drop constraint if exists provider_profiles_category_check;
alter table public.provider_profiles
  add constraint provider_profiles_category_check
  check (category in ('Mortgage', 'Legal', 'Moving', 'Home services', 'Inspector', 'Insurance'));

alter table public.provider_profiles
  drop constraint if exists provider_profiles_status_check;
alter table public.provider_profiles
  add constraint provider_profiles_status_check
  check (status in ('draft', 'pending', 'published', 'active', 'suspended'));

-- Licence gate, enforced at the database: a regulated category without
-- a licence/registration number can never be stored, so it can never
-- be published by any path (application, direct insert, or admin).
alter table public.provider_profiles
  drop constraint if exists provider_profiles_licence_check;
alter table public.provider_profiles
  add constraint provider_profiles_licence_check
  check (
    category not in ('Mortgage', 'Legal', 'Insurance')
    or (licence_number is not null and btrim(licence_number) <> '')
  );

-- ---------------------------------------------------------------------------
-- 2. provider_enquiries — source, for the monthly report by source.
-- ---------------------------------------------------------------------------
alter table public.provider_enquiries
  add column if not exists source text not null default 'directory';

alter table public.provider_enquiries
  drop constraint if exists provider_enquiries_source_check;
alter table public.provider_enquiries
  add constraint provider_enquiries_source_check
  check (source in ('directory', 'closing-checklist'));

-- ---------------------------------------------------------------------------
-- 3. provider_complaints — a complaint against a listing.
-- ---------------------------------------------------------------------------
create table if not exists public.provider_complaints (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles(id) on delete cascade,
  client_user_id uuid not null,
  client_name text not null,
  client_email text not null,
  body text not null,
  status text not null default 'open'
    check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  constraint provider_complaints_body_check
    check (char_length(btrim(body)) >= 1 and char_length(body) <= 2000)
);

create index if not exists provider_complaints_provider_idx
  on public.provider_complaints(provider_id, created_at desc);
create index if not exists provider_complaints_client_idx
  on public.provider_complaints(client_user_id, created_at desc);
create index if not exists provider_complaints_open_idx
  on public.provider_complaints(provider_id) where status = 'open';

alter table public.provider_complaints enable row level security;

drop policy if exists client_insert_provider_complaints on public.provider_complaints;
create policy client_insert_provider_complaints on public.provider_complaints
  for insert to authenticated
  with check (client_user_id = auth.uid() and status = 'open');

drop policy if exists client_read_own_provider_complaints on public.provider_complaints;
create policy client_read_own_provider_complaints on public.provider_complaints
  for select to authenticated
  using (client_user_id = auth.uid());

drop policy if exists client_delete_own_provider_complaints on public.provider_complaints;
create policy client_delete_own_provider_complaints on public.provider_complaints
  for delete to authenticated
  using (client_user_id = auth.uid());

drop policy if exists admin_all_provider_complaints on public.provider_complaints;
create policy admin_all_provider_complaints on public.provider_complaints
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- NOTE: deliberately NO provider policy on this table. A provider
-- reads complaints only through GET /api/providers/me/complaints,
-- which returns status + dates and never complainant details.

-- ---------------------------------------------------------------------------
-- 4. Guard: only an admin may change a provider status or the featured
--    flag — except the complaint takedown below, which sets a
--    transaction-local flag before it writes. A provider editing their
--    own listing can change business details, never status/featured.
-- ---------------------------------------------------------------------------
create or replace function public.guard_provider_profile_changes()
returns trigger language plpgsql as $$
begin
  -- NOTE: current_setting(..., true) returns NULL when the flag was
  -- never set, so the flag test MUST be IS DISTINCT FROM 'on' — a
  -- plain <> comparison against NULL is NULL and would let the
  -- status change through. (Caught by the live RLS probe, 2026-11-25.)
  if old.status is distinct from new.status
    and not public.is_admin()
    and current_setting('findle.complaint_takedown', true) is distinct from 'on' then
    raise exception 'Only an admin may change a provider profile status.';
  end if;
  if old.featured is distinct from new.featured and not public.is_admin() then
    raise exception 'Only an admin may change the featured flag.';
  end if;
  return new;
end;
$$;

drop trigger if exists provider_profiles_change_guard on public.provider_profiles;
create trigger provider_profiles_change_guard before update on public.provider_profiles
  for each row execute function public.guard_provider_profile_changes();

-- ---------------------------------------------------------------------------
-- 5. Complaint takedown: an open complaint suspends the listing.
--    SECURITY DEFINER so it runs past RLS on provider_profiles (the
--    complaining client has no write policy there); the guard above
--    lets it through on the transaction-local flag. Resolving a
--    complaint never re-publishes — an admin must verify again.
-- ---------------------------------------------------------------------------
create or replace function public.suspend_provider_on_open_complaint()
returns trigger language plpgsql security definer as $$
begin
  if new.status = 'open' and (tg_op = 'INSERT' or old.status is distinct from 'open') then
    perform set_config('findle.complaint_takedown', 'on', true);
    update public.provider_profiles
      set status = 'suspended'
      where id = new.provider_id and status <> 'suspended';
  end if;
  return new;
end;
$$;

drop trigger if exists provider_complaints_takedown on public.provider_complaints;
create trigger provider_complaints_takedown
  after insert or update of status on public.provider_complaints
  for each row execute function public.suspend_provider_on_open_complaint();

-- ---------------------------------------------------------------------------
-- 6. provider_profiles RLS — public read is published-or-active only.
--    Owners read/insert/update/delete only their own rows; an insert
--    must be pending (never published); status/featured changes are
--    blocked for non-admins by the guard trigger in §4.
-- ---------------------------------------------------------------------------
drop policy if exists provider_profiles_published_read on public.provider_profiles;
create policy provider_profiles_published_read on public.provider_profiles
  for select to anon, authenticated
  using (status in ('published', 'active'));

drop policy if exists provider_profiles_owner_read on public.provider_profiles;
create policy provider_profiles_owner_read on public.provider_profiles
  for select to authenticated
  using (owner_user_id = auth.uid());

drop policy if exists provider_profiles_owner_insert on public.provider_profiles;
create policy provider_profiles_owner_insert on public.provider_profiles
  for insert to authenticated
  with check (owner_user_id = auth.uid() and status = 'pending');

drop policy if exists provider_profiles_owner_update on public.provider_profiles;
create policy provider_profiles_owner_update on public.provider_profiles
  for update to authenticated
  using (owner_user_id = auth.uid())
  with check (owner_user_id = auth.uid());

drop policy if exists provider_profiles_owner_delete on public.provider_profiles;
create policy provider_profiles_owner_delete on public.provider_profiles
  for delete to authenticated
  using (owner_user_id = auth.uid());

drop policy if exists provider_profiles_admin_all on public.provider_profiles;
create policy provider_profiles_admin_all on public.provider_profiles
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- 7. provider_enquiries RLS — providers read enquiries addressed to
--    their own listings; clients keep their own rows; admins see all.
--    Providers never update enquiry rows directly — status changes go
--    through PATCH /api/providers/me/enquiries (ownership-checked).
-- ---------------------------------------------------------------------------
drop policy if exists provider_read_provider_enquiries on public.provider_enquiries;
create policy provider_read_provider_enquiries on public.provider_enquiries
  for select to authenticated
  using (provider_id in (
    select p.id from public.provider_profiles p where p.owner_user_id = auth.uid()
  ));

drop policy if exists admin_all_provider_enquiries on public.provider_enquiries;
create policy admin_all_provider_enquiries on public.provider_enquiries
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());
