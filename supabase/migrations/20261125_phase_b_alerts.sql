-- Findle Experts — Phase B: saved searches + price-drop alerts (2026-11-25).
--
-- No product spec existed for Phase B (the design doc §4.2 covers only the
-- client-app alert context, and audit-2026-11-10/phase-b-report.md is the
-- old finance-rectification report, not a spec). This is the minimal honest
-- version, per the task brief:
--   saved_searches     — a signed-in user's stored filters (city, price
--                        band, home type, beds) + a name; alerts on NEW
--                        matching projects.
--   price_drop_alerts  — a project + a threshold price (with typed price
--                        basis); alerts when the live price falls below it.
--   saved_search_alerts — the RECORDED alert log (one row per alert
--                        delivered/queued, with the facts that triggered
--                        it). Nothing here sends mail by itself; the
--                        phase_b_alerts.py script reads these tables and
--                        sends via the Gmail CLI, dry-run by default.
--                        No cron is created by this build.
--
-- Additive only — no existing table, column, or policy is changed.
-- Prices are stored as integer cents with a typed basis column; a live
-- price of "Pricing TBA" is never treated as zero (the matcher treats an
-- unparseable price as unknown, never as a match for a price filter).
-- PREVIEW ONLY — production go is Sam's separate call.
-- NEVER any broker commission / co-op wording in this layer.

-- ---------------------------------------------------------------------------
-- saved_searches — one stored filter set per user.
-- filters jsonb shape (see lib/alerts.ts SavedSearchFilters):
--   { city?: string, min_price_cents?: number, max_price_cents?: number,
--     min_beds?: number, home_type?: string }
-- Prices in filters are integer cents; null/absent means "no bound".
-- ---------------------------------------------------------------------------
create table if not exists public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  name text not null,
  filters jsonb not null default '{}'::jsonb,
  email_alerts boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint saved_searches_name_check
    check (char_length(trim(name)) between 1 and 80)
);

create index if not exists saved_searches_user_idx
  on public.saved_searches(user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- price_drop_alerts — one threshold watch per user per project.
-- threshold_price_cents is the price the live starting price must fall
-- BELOW to trigger. threshold_price_basis is the typed basis of that
-- threshold ('net_of_rebate' | 'hst_included' | 'hst_extra' | 'unknown').
-- last_known_price_cents is the live price the checker last saw (null
-- while the price is unpublished OR the watch has not been checked yet);
-- the checker only records a new alert when the live price CHANGES
-- below the threshold, so one drop is never re-alerted every run. A
-- watch whose first check already finds the price below the threshold
-- DOES alert (null -> live counts as a change).
-- ---------------------------------------------------------------------------
create table if not exists public.price_drop_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  listing_id uuid not null,
  project_slug text,
  project_title text,
  threshold_price_cents bigint not null,
  threshold_price_basis text not null default 'unknown'
    check (threshold_price_basis in ('net_of_rebate', 'hst_included', 'hst_extra', 'unknown')),
  last_known_price_cents bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint price_drop_alerts_threshold_check
    check (threshold_price_cents > 0),
  constraint price_drop_alerts_user_listing_unique
    unique (user_id, listing_id)
);

create index if not exists price_drop_alerts_user_idx
  on public.price_drop_alerts(user_id, created_at desc);
create index if not exists price_drop_alerts_listing_idx
  on public.price_drop_alerts(listing_id);

-- ---------------------------------------------------------------------------
-- saved_search_alerts — the recorded alert log.
-- kind 'new_match': a live project newly matched a saved search.
-- kind 'price_drop': a watched project's live price fell below its
-- threshold. detail jsonb carries the triggering facts (live price in
-- cents + basis, threshold, matched filters) so the record is
-- self-explanatory without re-querying. status is the delivery state:
-- 'queued' (recorded, email not yet attempted), 'sent', 'send_unknown'
-- (mail may have gone out — verify in Sent before any resend),
-- 'failed' (no mail sent). read_at is set by the owner when they open it.
-- ---------------------------------------------------------------------------
create table if not exists public.saved_search_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  kind text not null check (kind in ('new_match', 'price_drop')),
  saved_search_id uuid references public.saved_searches(id) on delete cascade,
  price_drop_alert_id uuid references public.price_drop_alerts(id) on delete cascade,
  listing_id uuid,
  project_slug text,
  project_title text,
  detail jsonb not null default '{}'::jsonb,
  status text not null default 'queued'
    check (status in ('queued', 'sent', 'send_unknown', 'failed')),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint saved_search_alerts_source_check
    check (
      (kind = 'new_match' and saved_search_id is not null)
      or (kind = 'price_drop' and price_drop_alert_id is not null)
    )
);

create index if not exists saved_search_alerts_user_idx
  on public.saved_search_alerts(user_id, created_at desc);
create index if not exists saved_search_alerts_search_idx
  on public.saved_search_alerts(saved_search_id, created_at desc);
create index if not exists saved_search_alerts_drop_idx
  on public.saved_search_alerts(price_drop_alert_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at maintenance (reuses public.touch_updated_at from Phase 0).
-- ---------------------------------------------------------------------------
drop trigger if exists saved_searches_touch on public.saved_searches;
create trigger saved_searches_touch before update on public.saved_searches
  for each row execute function public.touch_updated_at();

drop trigger if exists price_drop_alerts_touch on public.price_drop_alerts;
create trigger price_drop_alerts_touch before update on public.price_drop_alerts
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- RLS — all three tables are strictly per-user. A user sees/creates/
-- updates/deletes ONLY their own rows; anonymous users get nothing (no
-- anon policy exists on any of these tables). Policies are INLINE
-- expressions over auth.uid() only — no helper function reads the table
-- being written (Phase 2 lesson: a policy function reading the table
-- under write breaks INSERT ... RETURNING).
-- ---------------------------------------------------------------------------
alter table public.saved_searches enable row level security;
alter table public.price_drop_alerts enable row level security;
alter table public.saved_search_alerts enable row level security;

drop policy if exists saved_searches_own on public.saved_searches;
create policy saved_searches_own on public.saved_searches
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists price_drop_alerts_own on public.price_drop_alerts;
create policy price_drop_alerts_own on public.price_drop_alerts
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists saved_search_alerts_own on public.saved_search_alerts;
create policy saved_search_alerts_own on public.saved_search_alerts
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
