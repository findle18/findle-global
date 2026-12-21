-- QR-powered project assistant (2026-11-26) — ADDITIVE ONLY.
--
-- New tables only; no existing table or column is changed and no existing
-- RLS policy is weakened. PREVIEW ONLY — production go is Sam's separate call.
--
-- Tables:
--   plan_watches               "Watch this floor plan": unit- or plan-wide
--                              scope, watched field, last_known_* values,
--                              explicit opt-in, unsubscribe token. OUTBOUND
--                              DELIVERY STAYS DISABLED in preview: alerts
--                              are recorded + queued only (status='queued').
--   plan_watch_alerts          change log for a watch: old vs new value,
--                              affected unit/layout, builder confirmation
--                              date, sheet fingerprint (same-sheet re-upload
--                              = NO duplicate alert).
--   reservation_checklists     buyer reservation checklist (pre-signature
--                              — NOT deals, which is post-signature):
--                              guest token or signed-in user, project/unit.
--   reservation_checklist_items  per-item date / amount / responsible
--                              person / contact / source (+ source date);
--                              done + done_at; question flag for Sam.
--   reservation_checklist_revisions  revised dates keep previous AND
--                              updated values (never overwritten silently).
--   search_events              server-side search demand (Feature 5):
--                              parsed filters only — NEVER question text,
--                              names, contact details, or individual
--                              budgets. buyer_key is a non-PII session hash.
--
-- No broker-compensation wording anywhere in this layer.
-- No builder accounts are created: the demand dashboard is ADMIN-ONLY
-- (app/admin/demand) until a builder auth/role model exists.

-- ---------------------------------------------------------------------------
-- 1. plan_watches
-- ---------------------------------------------------------------------------
create table if not exists public.plan_watches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  -- Guest watches are keyed by email + unsubscribe token (no account).
  email text,
  project_id uuid not null references public.c21_portal_listings(id) on delete cascade,
  unit_id uuid references public.project_units(id) on delete set null,
  -- Plan-wide scope: floor_plan_name across units (free text until units
  -- exist — a plan name is a watch label, never a verified unit).
  floor_plan_name text,
  scope text not null default 'plan' check (scope in ('unit', 'plan')),
  -- What the buyer wants to hear about: unit back in inventory, price
  -- change, parking becoming included.
  watch_types text[] not null default '{"back_in_inventory","price_change","parking_included"}',
  last_known_price_cents bigint,
  last_known_status text,
  last_known_parking text,
  -- Fingerprint of the last sheet version evaluated (content hash or
  -- storage path + version). A re-upload with the same fingerprint fires
  -- NO duplicate alert (see lib/qr-assistant.ts isDuplicateSheetUpload).
  last_sheet_fingerprint text,
  email_alerts boolean not null default true,
  unsubscribe_token text not null default encode(gen_random_bytes(18), 'hex'),
  created_at timestamptz not null default now(),
  constraint plan_watches_scope_target check (
    (scope = 'unit' and unit_id is not null)
    or (scope = 'plan' and floor_plan_name is not null)
  ),
  constraint plan_watches_contact check (user_id is not null or email is not null)
);
create index if not exists plan_watches_project_idx on public.plan_watches (project_id, created_at desc);
create index if not exists plan_watches_token_idx on public.plan_watches (unsubscribe_token);
create index if not exists plan_watches_unit_idx on public.plan_watches (unit_id);

-- ---------------------------------------------------------------------------
-- 2. plan_watch_alerts (queued only in preview — no outbound send)
-- ---------------------------------------------------------------------------
create table if not exists public.plan_watch_alerts (
  id uuid primary key default gen_random_uuid(),
  watch_id uuid not null references public.plan_watches(id) on delete cascade,
  change_type text not null check (change_type in ('back_in_inventory', 'price_change', 'parking_included')),
  old_value text,
  new_value text,
  affected_unit text,
  affected_layout text,
  -- The builder confirmation date behind the change (sheet_date); a
  -- buyer-uploaded change is never an alert trigger.
  builder_confirmation_date date,
  sheet_fingerprint text,
  status text not null default 'queued' check (status in ('queued', 'sent', 'send_unknown', 'failed', 'suppressed_duplicate')),
  created_at timestamptz not null default now()
);
create index if not exists plan_watch_alerts_watch_idx on public.plan_watch_alerts (watch_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 3. reservation_checklists + items + revisions
-- ---------------------------------------------------------------------------
create table if not exists public.reservation_checklists (
  id uuid primary key default gen_random_uuid(),
  share_token text not null unique default encode(gen_random_bytes(18), 'hex'),
  user_id uuid references auth.users(id) on delete set null,
  project_id uuid references public.c21_portal_listings(id) on delete cascade,
  unit_id uuid references public.project_units(id) on delete set null,
  title text not null default 'My reservation checklist',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists reservation_checklists_token_idx on public.reservation_checklists (share_token);

create table if not exists public.reservation_checklist_items (
  id uuid primary key default gen_random_uuid(),
  checklist_id uuid not null references public.reservation_checklists(id) on delete cascade,
  kind text not null check (kind in ('deposit', 'document_review', 'appointment', 'occupancy', 'closing')),
  label text not null,
  due_date date,
  -- Occupancy dates are ESTIMATES until the builder confirms them;
  -- date_is_estimate flags that visibly in the UI.
  date_is_estimate boolean not null default false,
  -- Where no document establishes a deadline, the item says so and the
  -- buyer is asked to "Confirm date" rather than showing a guessed one.
  date_needs_confirmation boolean not null default false,
  amount_cents bigint,
  responsible_person text,
  contact text,
  source text,
  source_date date,
  done boolean not null default false,
  done_at timestamptz,
  question text,
  question_status text not null default 'none' check (question_status in ('none', 'pending', 'answered')),
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists reservation_checklist_items_checklist_idx on public.reservation_checklist_items (checklist_id, sort);

create table if not exists public.reservation_checklist_revisions (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.reservation_checklist_items(id) on delete cascade,
  field text not null,
  previous_value text,
  updated_value text,
  changed_at timestamptz not null default now(),
  source text,
  -- A revised date replaces a confirmed reminder only after the buyer
  -- reviews it: reviewed=false until the buyer confirms the change.
  reviewed boolean not null default false
);
create index if not exists reservation_checklist_revisions_item_idx on public.reservation_checklist_revisions (item_id, changed_at desc);

-- ---------------------------------------------------------------------------
-- 4. search_events (server-side demand, aggregates only)
-- ---------------------------------------------------------------------------
create table if not exists public.search_events (
  id uuid primary key default gen_random_uuid(),
  -- Non-PII session/buyer key (hashed session id or share token).
  -- NEVER an email, phone, or name.
  buyer_key text,
  city text,
  home_type text,
  beds integer,
  price_min_cents bigint,
  price_max_cents bigint,
  -- Coarse deposit-timing bucket, never a raw budget:
  -- 'under_3_months' | '3_to_6_months' | '6_to_12_months' | 'over_12_months' | 'unknown'
  deposit_timing text,
  outcome text not null check (outcome in ('matched', 'no_matching_inventory', 'inventory_incomplete')),
  surface text,
  created_at timestamptz not null default now()
);
create index if not exists search_events_created_idx on public.search_events (created_at desc);
create index if not exists search_events_dims_idx on public.search_events (city, home_type, beds);

-- ---------------------------------------------------------------------------
-- RLS — on every new table.
-- ---------------------------------------------------------------------------
alter table public.plan_watches enable row level security;
alter table public.plan_watch_alerts enable row level security;
alter table public.reservation_checklists enable row level security;
alter table public.reservation_checklist_items enable row level security;
alter table public.reservation_checklist_revisions enable row level security;
alter table public.search_events enable row level security;

-- plan_watches: guests create their own watch (insert only); reads are
-- admin-only or via the unsubscribe token in the API route (service-role
-- lookup, never an anon SELECT policy).
drop policy if exists anon_insert_plan_watches on public.plan_watches;
create policy anon_insert_plan_watches on public.plan_watches
  for insert to anon, authenticated with check (true);
drop policy if exists admin_all_plan_watches on public.plan_watches;
create policy admin_all_plan_watches on public.plan_watches
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- plan_watch_alerts: admin reads/writes; the checker inserts via the
-- admin API route. No anon access.
drop policy if exists admin_all_plan_watch_alerts on public.plan_watch_alerts;
create policy admin_all_plan_watch_alerts on public.plan_watch_alerts
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- reservation_checklists + items + revisions: guests create (insert
-- only); reads are by share token through the SECURITY DEFINER function
-- below, or admin. No anon SELECT policy.
drop policy if exists anon_insert_reservation_checklists on public.reservation_checklists;
create policy anon_insert_reservation_checklists on public.reservation_checklists
  for insert to anon, authenticated with check (true);
drop policy if exists admin_all_reservation_checklists on public.reservation_checklists;
create policy admin_all_reservation_checklists on public.reservation_checklists
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
drop policy if exists anon_insert_reservation_checklist_items on public.reservation_checklist_items;
create policy anon_insert_reservation_checklist_items on public.reservation_checklist_items
  for insert to anon, authenticated with check (true);
drop policy if exists admin_all_reservation_checklist_items on public.reservation_checklist_items;
create policy admin_all_reservation_checklist_items on public.reservation_checklist_items
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
drop policy if exists anon_insert_reservation_checklist_revisions on public.reservation_checklist_revisions;
create policy anon_insert_reservation_checklist_revisions on public.reservation_checklist_revisions
  for insert to anon, authenticated with check (true);
drop policy if exists admin_all_reservation_checklist_revisions on public.reservation_checklist_revisions;
create policy admin_all_reservation_checklist_revisions on public.reservation_checklist_revisions
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- search_events: anon insert only (parsed filters, no PII, no prices
-- beyond coarse bands); no public read — admin aggregates only.
drop policy if exists anon_insert_search_events on public.search_events;
create policy anon_insert_search_events on public.search_events
  for insert to anon, authenticated with check (true);
drop policy if exists admin_read_search_events on public.search_events;
create policy admin_read_search_events on public.search_events
  for select to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- ---------------------------------------------------------------------------
-- SECURITY DEFINER helpers
-- ---------------------------------------------------------------------------

-- Read one reservation checklist by share token (checklist + items +
-- revisions). No contact details are stored on checklists.
create or replace function public.get_reservation_checklist_by_token(p_token text)
returns table (
  checklist_id uuid, share_token text, project_id uuid, unit_id uuid,
  title text, created_at timestamptz,
  items jsonb, revisions jsonb
)
language sql security definer stable as $$
  select
    c.id, c.share_token, c.project_id, c.unit_id, c.title, c.created_at,
    coalesce((select jsonb_agg(to_jsonb(i) order by i.sort, i.created_at)
              from public.reservation_checklist_items i
              where i.checklist_id = c.id), '[]'::jsonb),
    coalesce((select jsonb_agg(to_jsonb(r) order by r.changed_at desc)
              from public.reservation_checklist_revisions r
              where r.item_id in (select id from public.reservation_checklist_items where checklist_id = c.id)), '[]'::jsonb)
  from public.reservation_checklists c
  where c.share_token = p_token;
$$;
grant execute on function public.get_reservation_checklist_by_token(text) to anon, authenticated;

-- Duplicate guard for QR-assistant leads: same email + qr_assistant
-- within 24h across service_requests and leads. Mirrors
-- has_recent_help_me_choose_lead (20261126_help_me_choose).
create or replace function public.has_recent_qr_assistant_lead(p_email text)
returns boolean
language sql security definer stable as $$
  select exists (
    select 1 from public.service_requests
    where lower(email) = lower(p_email)
      and request_type = 'qr_assistant'
      and created_at >= now() - interval '24 hours'
  ) or exists (
    select 1 from public.leads
    where lower(email) = lower(p_email)
      and source = 'qr_assistant'
      and created_at >= now() - interval '24 hours'
  );
$$;
grant execute on function public.has_recent_qr_assistant_lead(text) to anon, authenticated;
