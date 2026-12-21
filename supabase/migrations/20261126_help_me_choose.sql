-- "Help me choose" (2026-11-26) — ADDITIVE ONLY.
--
-- New tables only; no existing table or column is changed and no existing
-- RLS policy is weakened. PREVIEW ONLY — production go is Sam's separate call.
--
-- Tables:
--   project_units            per-unit / floor-plan rows (verified unit data
--                            lives here ONLY; until a row exists the site
--                            labels everything project-level and never
--                            presents a starting price as a unit price).
--   unit_deposit_schedules   per-unit deposit instalments, copying the
--                            deal_deposits shape (label, due_days,
--                            amount_cents, percent_of_price, sort).
--   project_documents        builder price sheets / floor plans in private
--                            Supabase Storage (bucket help-me-choose-sheets,
--                            private — never publicly listable). Versioned
--                            via replaces_id; the source behind an earlier
--                            comparison is preserved, never overwritten.
--   comparison_sessions      guest shareable comparisons: share token,
--                            snapshot JSONB of the figures shown (labelled
--                            with basis / verification state), expires_at.
--                            Public read is by share token ONLY, through the
--                            SECURITY DEFINER function below — there is NO
--                            anon SELECT policy on this table.
--   builder_answers          admin-recorded answers / sheet replacements:
--                            who supplied the update, when, which
--                            project/unit it applies to.
--   help_me_choose_events    coarse funnel events only (surface, homes
--                            count, completeness) — NEVER prices, budgets,
--                            or contact details.
--
-- No broker-compensation wording anywhere in this layer.
-- No builder accounts are created: builder-direct answering needs a
-- separate auth/role decision; admin answers first.

-- ---------------------------------------------------------------------------
-- 1. project_units
-- ---------------------------------------------------------------------------
create table if not exists public.project_units (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.c21_portal_listings(id) on delete cascade,
  unit_label text not null,
  floor_plan_name text,
  beds integer,
  baths numeric(3,1),
  sqft_min integer,
  sqft_max integer,
  price_cents bigint,
  price_basis text,
  -- 'project-level' until verified unit data exists; a unit row is
  -- 'verified' only when its price/deposits were confirmed against a
  -- builder sheet. Never present a starting price as a verified unit price.
  verification_state text not null default 'project-level'
    check (verification_state in ('project-level', 'buyer-entered', 'verified')),
  status text not null default 'available'
    check (status in ('available', 'sold', 'reserved', 'coming-soon')),
  source text,
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_units_price_non_negative check (price_cents is null or price_cents >= 0),
  constraint project_units_sqft_band check (sqft_min is null or sqft_max is null or sqft_min <= sqft_max)
);
create index if not exists project_units_project_idx on public.project_units (project_id);

-- ---------------------------------------------------------------------------
-- 2. unit_deposit_schedules (copies the deal_deposits shape)
-- ---------------------------------------------------------------------------
create table if not exists public.unit_deposit_schedules (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.project_units(id) on delete cascade,
  label text not null,
  due_days integer,
  amount_cents bigint,
  percent_of_price numeric(5,2),
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  constraint unit_deposits_amount_or_percent check (
    amount_cents is not null or percent_of_price is not null
  ),
  constraint unit_deposits_non_negative check (
    (amount_cents is null or amount_cents >= 0)
    and (percent_of_price is null or (percent_of_price >= 0 and percent_of_price <= 100))
  )
);
create index if not exists unit_deposit_schedules_unit_idx on public.unit_deposit_schedules (unit_id, sort);

-- ---------------------------------------------------------------------------
-- 3. project_documents (private price sheets / floor plans)
-- ---------------------------------------------------------------------------
create table if not exists public.project_documents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.c21_portal_listings(id) on delete cascade,
  unit_id uuid references public.project_units(id) on delete set null,
  kind text not null default 'price_sheet'
    check (kind in ('price_sheet', 'floor_plan', 'incentive_sheet', 'other')),
  -- Private Storage path, e.g. help-me-choose-sheets/<uuid>/<file>.
  -- NEVER a public URL; access is by signed URL only.
  storage_path text not null,
  file_name text not null,
  sheet_date date,
  version integer not null default 1,
  replaces_id uuid references public.project_documents(id) on delete set null,
  uploaded_by text,
  uploaded_by_role text not null default 'buyer' check (uploaded_by_role in ('buyer', 'admin', 'builder')),
  verification_state text not null default 'buyer-entered'
    check (verification_state in ('buyer-entered', 'builder-confirmed', 'superseded')),
  created_at timestamptz not null default now()
);
create index if not exists project_documents_project_idx on public.project_documents (project_id, created_at desc);
create index if not exists project_documents_replaces_idx on public.project_documents (replaces_id);

-- Private bucket for buyer-uploaded sheets (never publicly listable).
insert into storage.buckets (id, name, public)
values ('help-me-choose-sheets', 'help-me-choose-sheets', false)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 4. comparison_sessions (shareable, read-only, token-gated)
-- ---------------------------------------------------------------------------
create table if not exists public.comparison_sessions (
  id uuid primary key default gen_random_uuid(),
  share_token text not null unique,
  listing_ids text[] not null default '{}',
  listing_titles text[] not null default '{}',
  -- Snapshot of exactly the figures shown, each labelled with its basis /
  -- verification state (project-level vs unit, builder-confirmed vs
  -- buyer-entered vs missing/conflicting). Contact details and private
  -- upload contents are NEVER stored here.
  snapshot jsonb not null default '{}'::jsonb,
  question text,
  status text not null default 'open' check (status in ('open', 'answered', 'superseded', 'expired')),
  superseded_by uuid references public.comparison_sessions(id) on delete set null,
  expires_at timestamptz not null default (now() + interval '90 days'),
  created_at timestamptz not null default now()
);
create index if not exists comparison_sessions_token_idx on public.comparison_sessions (share_token);

-- ---------------------------------------------------------------------------
-- 5. builder_answers (who supplied the update, when, what it applies to)
-- ---------------------------------------------------------------------------
create table if not exists public.builder_answers (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.comparison_sessions(id) on delete set null,
  project_id uuid references public.c21_portal_listings(id) on delete cascade,
  unit_id uuid references public.project_units(id) on delete set null,
  document_id uuid references public.project_documents(id) on delete set null,
  question text not null,
  answer text,
  supplied_by text not null,
  supplied_by_role text not null default 'admin' check (supplied_by_role in ('admin', 'builder')),
  -- Recurring-question category for the aggregate view (no buyer data).
  category text check (category in ('deposit_flexibility', 'parking_costs', 'occupancy_timing', 'pricing', 'assignment', 'other')),
  answered_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists builder_answers_project_idx on public.builder_answers (project_id, created_at desc);
create index if not exists builder_answers_category_idx on public.builder_answers (category);

-- ---------------------------------------------------------------------------
-- 6. help_me_choose_events (coarse funnel metadata only — never prices)
-- ---------------------------------------------------------------------------
create table if not exists public.help_me_choose_events (
  id uuid primary key default gen_random_uuid(),
  event text not null check (event in (
    'help_me_choose_started', 'help_me_choose_compared',
    'help_me_choose_shared', 'help_me_choose_asked_sam'
  )),
  surface text,
  homes_count integer,
  complete boolean,
  created_at timestamptz not null default now(),
  constraint help_me_choose_events_homes check (homes_count is null or (homes_count >= 0 and homes_count <= 3))
);

-- ---------------------------------------------------------------------------
-- RLS — on every new table.
-- ---------------------------------------------------------------------------
alter table public.project_units enable row level security;
alter table public.unit_deposit_schedules enable row level security;
alter table public.project_documents enable row level security;
alter table public.comparison_sessions enable row level security;
alter table public.builder_answers enable row level security;
alter table public.help_me_choose_events enable row level security;

-- project_units + unit_deposit_schedules: public read (same as listings);
-- writes are admin-only (service-role / admin JWT policies below).
drop policy if exists public_read_project_units on public.project_units;
create policy public_read_project_units on public.project_units
  for select to anon, authenticated using (true);
drop policy if exists admin_write_project_units on public.project_units;
create policy admin_write_project_units on public.project_units
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
drop policy if exists public_read_unit_deposits on public.unit_deposit_schedules;
create policy public_read_unit_deposits on public.unit_deposit_schedules
  for select to anon, authenticated using (true);
drop policy if exists admin_write_unit_deposits on public.unit_deposit_schedules;
create policy admin_write_unit_deposits on public.unit_deposit_schedules
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- project_documents: NO public read. Buyer uploads insert their own row
-- (no user_id — guests); reads are via signed URLs issued server-side.
-- Admin reads/writes via the admin JWT policy.
drop policy if exists anon_insert_project_documents on public.project_documents;
create policy anon_insert_project_documents on public.project_documents
  for insert to anon, authenticated with check (true);
drop policy if exists admin_read_write_project_documents on public.project_documents;
create policy admin_read_write_project_documents on public.project_documents
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- comparison_sessions: NO anon/authenticated SELECT policy at all — a
-- session is readable ONLY by share token through the SECURITY DEFINER
-- function below, which returns the row without contact details.
-- Guests create their own session (insert only, no read-back of others).
drop policy if exists anon_insert_comparison_sessions on public.comparison_sessions;
create policy anon_insert_comparison_sessions on public.comparison_sessions
  for insert to anon, authenticated with check (true);
drop policy if exists admin_read_comparison_sessions on public.comparison_sessions;
create policy admin_read_comparison_sessions on public.comparison_sessions
  for select to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
drop policy if exists admin_update_comparison_sessions on public.comparison_sessions;
create policy admin_update_comparison_sessions on public.comparison_sessions
  for update to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- builder_answers: admin writes; no public read (answers may reference a
-- private comparison). Admin reads via the admin JWT policy.
drop policy if exists admin_all_builder_answers on public.builder_answers;
create policy admin_all_builder_answers on public.builder_answers
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- help_me_choose_events: anon insert only (coarse metadata, no PII, no
-- prices); no public read.
drop policy if exists anon_insert_hmc_events on public.help_me_choose_events;
create policy anon_insert_hmc_events on public.help_me_choose_events
  for insert to anon, authenticated with check (true);
drop policy if exists admin_read_hmc_events on public.help_me_choose_events;
create policy admin_read_hmc_events on public.help_me_choose_events
  for select to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- ---------------------------------------------------------------------------
-- Storage policies for the private bucket: anon may INSERT an upload
-- (guest buyer, unguessable UUID path) and create signed URLs server-side;
-- there is NO public SELECT — objects are never publicly listable.
-- ---------------------------------------------------------------------------
drop policy if exists hmc_sheets_anon_insert on storage.objects;
create policy hmc_sheets_anon_insert on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'help-me-choose-sheets');
drop policy if exists hmc_sheets_admin_all on storage.objects;
create policy hmc_sheets_admin_all on storage.objects
  for all to authenticated using (
    bucket_id = 'help-me-choose-sheets'
    and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    bucket_id = 'help-me-choose-sheets'
    and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- ---------------------------------------------------------------------------
-- SECURITY DEFINER helpers
-- ---------------------------------------------------------------------------

-- Read one comparison session by share token. Returns the snapshot and
-- titles only — comparison_sessions carries no contact details, and
-- project_documents contents are never returned here.
create or replace function public.get_comparison_session_by_token(p_token text)
returns table (
  id uuid, share_token text, listing_ids text[], listing_titles text[],
  snapshot jsonb, question text, status text, expires_at timestamptz, created_at timestamptz
)
language sql security definer stable as $$
  select id, share_token, listing_ids, listing_titles, snapshot, question, status, expires_at, created_at
  from public.comparison_sessions
  where share_token = p_token and expires_at > now();
$$;
grant execute on function public.get_comparison_session_by_token(text) to anon, authenticated;

-- Duplicate guard for Help-me-choose leads: same email + help_me_choose
-- within 24h across service_requests and leads. Mirrors
-- has_recent_service_request (20261105_security_rls_qa_stage34).
create or replace function public.has_recent_help_me_choose_lead(p_email text)
returns boolean
language sql security definer stable as $$
  select exists (
    select 1 from public.service_requests
    where lower(email) = lower(p_email)
      and request_type = 'help_me_choose'
      and created_at >= now() - interval '24 hours'
  ) or exists (
    select 1 from public.leads
    where lower(email) = lower(p_email)
      and source = 'help_me_choose'
      and created_at >= now() - interval '24 hours'
  );
$$;
grant execute on function public.has_recent_help_me_choose_lead(text) to anon, authenticated;

-- Aggregate view of recurring questions per builder — counts only, NO
-- buyer identities, contact details, individual budgets, or raw
-- conversations. (Builder is free text on c21_portal_listings; the view
-- joins on project title via the project row.)
create or replace view public.builder_question_counts as
select
  l.developer as builder,
  a.category as category,
  count(*)::bigint as question_count,
  max(a.created_at) as last_asked_at
from public.builder_answers a
join public.c21_portal_listings l on l.id = a.project_id
where a.category is not null
group by l.developer, a.category;
grant select on public.builder_question_counts to authenticated;
