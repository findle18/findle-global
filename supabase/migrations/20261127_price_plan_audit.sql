-- Price & Floor Plan Audit (2026-11-27) — ADDITIVE ONLY.
--
-- New tables only; no existing table or column is changed and no existing
-- RLS policy is weakened. PREVIEW ONLY — production go is Sam's separate call.
--
-- Tables:
--   audit_settings       singleton (id = 1): reconfirmation window (days),
--                        pilot project ids, pilot scope note.
--   audit_runs           one row per audit run: scope, status, counts,
--                        last_success_at kept SEPARATE from last_attempt_at
--                        (a failed run retains the last successful result).
--   audit_items          inventory: per pilot project x placement — live
--                        URL, live value, price kind/basis, last live-site
--                        check (last_live_check_at). Includes published
--                        items with NO builder source so they stay visible
--                        in coverage totals. P18 (unit table / plan viewer)
--                        is recorded as absent, not assumed.
--   audit_issues         issue queue: four statuses (mismatch | broken |
--                        needs_builder_confirmation | verified), dedupe_key
--                        unique (project + check type, + placement/document
--                        for placement-specific checks), affected_placements
--                        lists EVERY placement the issue touches, live value
--                        + builder evidence side by side, owner, priority,
--                        is_fixture (preview fixtures, clearly labelled).
--   audit_history        append-only: source, old value, new value,
--                        reviewer, verification time per issue.
--   audit_builder_drafts builder messages: DRAFTS only, never auto-sent;
--                        sending stays Sam-approved via the existing
--                        outreach channel.
--
-- No broker-compensation wording anywhere in this layer.
-- No live listing row is ever edited by the audit: a correction is a
-- DRAFT until an admin approves it in the dashboard, and approval only
-- records the proposal + history — the listing edit itself is a separate
-- Sam-approved step, and the issue can only resolve after EVERY affected
-- placement is rechecked.

-- ---------------------------------------------------------------------------
-- 1. audit_settings (singleton)
-- ---------------------------------------------------------------------------
create table if not exists public.audit_settings (
  id integer primary key default 1,
  reconfirmation_window_days integer not null default 180,
  pilot_project_ids uuid[] not null default '{}',
  pilot_scope_note text,
  updated_at timestamptz not null default now(),
  constraint audit_settings_singleton check (id = 1)
);

-- ---------------------------------------------------------------------------
-- 2. audit_runs
-- ---------------------------------------------------------------------------
create table if not exists public.audit_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running'
    check (status in ('running', 'success', 'failed', 'partial')),
  scope_project_ids uuid[] not null default '{}',
  counts jsonb not null default '{}'::jsonb,
  uninspectable jsonb not null default '[]'::jsonb,
  error text,
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists audit_runs_created_idx on public.audit_runs (created_at desc);

-- ---------------------------------------------------------------------------
-- 3. audit_items (inventory)
-- ---------------------------------------------------------------------------
create table if not exists public.audit_items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.c21_portal_listings(id) on delete cascade,
  placement text not null,
  kind text not null check (kind in ('price', 'plan')),
  live_url text,
  live_value text,
  price_kind text check (price_kind in ('exact', 'band', 'unpublished')),
  price_basis text,
  phase text,
  model text,
  unit_label text,
  document_url text,
  -- 'published' | 'absent' (P18: no unit table / plan viewer exists) |
  -- 'not-applicable' (e.g. homepage placement when not featured).
  inventory_state text not null default 'published'
    check (inventory_state in ('published', 'absent', 'not-applicable')),
  last_live_check_at timestamptz,
  last_live_check_result text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint audit_items_project_placement_unique unique (project_id, placement, document_url)
);
create index if not exists audit_items_project_idx on public.audit_items (project_id, kind);

-- ---------------------------------------------------------------------------
-- 4. audit_issues (queue)
-- ---------------------------------------------------------------------------
create table if not exists public.audit_issues (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  project_id uuid not null references public.c21_portal_listings(id) on delete cascade,
  placement text,
  check_type text not null,
  kind text not null default 'price' check (kind in ('price', 'plan')),
  status text not null default 'needs_builder_confirmation'
    check (status in ('mismatch', 'broken', 'needs_builder_confirmation', 'verified')),
  priority text not null default 'unverified-source'
    check (priority in ('wrong-plan', 'conflicting-price', 'unsupported-starting-price', 'broken-link', 'unverified-source')),
  title text not null,
  explanation text not null,
  live_value text,
  live_url text,
  evidence_value text,
  evidence_source text,
  evidence_page text,
  evidence_date date,
  evidence_url text,
  affected_placements text[] not null default '{}',
  owner text,
  -- Proposed correction (admin-approved draft). NEVER applied to
  -- c21_portal_listings by the audit itself.
  correction_proposed jsonb,
  correction_approved_at timestamptz,
  correction_approved_by text,
  is_fixture boolean not null default false,
  last_rechecked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists audit_issues_project_idx on public.audit_issues (project_id, status);
create index if not exists audit_issues_status_idx on public.audit_issues (status, priority);

-- ---------------------------------------------------------------------------
-- 5. audit_history (append-only)
-- ---------------------------------------------------------------------------
create table if not exists public.audit_history (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.audit_issues(id) on delete cascade,
  actor text not null,
  action text not null,
  old_value text,
  new_value text,
  source text,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists audit_history_issue_idx on public.audit_history (issue_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 6. audit_builder_drafts (DRAFTS only — never auto-sent)
-- ---------------------------------------------------------------------------
create table if not exists public.audit_builder_drafts (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.audit_issues(id) on delete cascade,
  draft text not null,
  status text not null default 'draft' check (status in ('draft', 'sent', 'discarded')),
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists audit_builder_drafts_issue_idx on public.audit_builder_drafts (issue_id, created_at desc);

-- ---------------------------------------------------------------------------
-- RLS — admin-only on every audit table. No anon/authenticated read:
-- this is an admin tool; the public site never reads audit data.
-- Service-role writes (the run route) bypass RLS.
-- ---------------------------------------------------------------------------
alter table public.audit_settings enable row level security;
alter table public.audit_runs enable row level security;
alter table public.audit_items enable row level security;
alter table public.audit_issues enable row level security;
alter table public.audit_history enable row level security;
alter table public.audit_builder_drafts enable row level security;

drop policy if exists admin_all_audit_settings on public.audit_settings;
create policy admin_all_audit_settings on public.audit_settings
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
drop policy if exists admin_all_audit_runs on public.audit_runs;
create policy admin_all_audit_runs on public.audit_runs
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
drop policy if exists admin_all_audit_items on public.audit_items;
create policy admin_all_audit_items on public.audit_items
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
drop policy if exists admin_all_audit_issues on public.audit_issues;
create policy admin_all_audit_issues on public.audit_issues
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
drop policy if exists admin_all_audit_history on public.audit_history;
create policy admin_all_audit_history on public.audit_history
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
drop policy if exists admin_all_audit_builder_drafts on public.audit_builder_drafts;
create policy admin_all_audit_builder_drafts on public.audit_builder_drafts
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
