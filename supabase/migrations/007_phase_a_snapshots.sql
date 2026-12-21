-- Findle rectification Phase A (§9 + §22) — versioned finance-plan
-- snapshots + canonical project aliases.
--
-- ADDITIVE and IDEMPOTENT only: new nullable columns, one new table,
-- one backup table. No column is dropped, renamed or retyped; no row's
-- inputs/snapshot/checklist JSON is rewritten; no raw source wording
-- and no legacy alias is overwritten.
--
-- Why these columns: finance_plans.inputs already carries the draft
-- (v2 drafts stamp snapshotMeta inside inputs), but the server needs
-- the schema/engine version queryable without parsing JSON, and the
-- source snapshot needs a first-class home for staleness checks.
-- project_aliases records resolver-verified alternate identities
-- (legacy bare ids, old slugs) pointing at the canonical
-- c21_portal_listings id. It NEVER rewrites a primary key, and it is
-- populated only by resolver-verified inserts (none in this migration).
--
-- Apply only after the dry-run counts are recorded (see
-- 007_phase_a_snapshots.dry-run.md). Rollback: the added columns and
-- the new table can be dropped; the backup table restores pre-migration
-- rows. Application code reads inputs.snapshotMeta when the columns are
-- absent, so dropping them is safe.
-- DRY-RUN FIRST: python3 phase_a_dry_run.py (repo root).

-- 0. Backup of every finance_plans row, before any mutation.
create table if not exists public.finance_plans_backup_20261110 as
  select * from public.finance_plans;

-- 1. finance_plans: queryable snapshot metadata.
alter table public.finance_plans
  add column if not exists schema_version integer;
alter table public.finance_plans
  add column if not exists engine_version text;
alter table public.finance_plans
  add column if not exists source_snapshot jsonb;

comment on column public.finance_plans.schema_version is
  'Plan-snapshot schema version (Phase A §9): 1 = pre-snapshot drafts, 2 = versioned snapshots with sourceSnapshot. Null = never stamped.';
comment on column public.finance_plans.engine_version is
  'Calculation-engine version the stored snapshot was computed under (e.g. 1.1.0). Null = never stamped.';
comment on column public.finance_plans.source_snapshot is
  'Builder/source facts the plan was calculated against (price text, basis, deposit labels, fetchedAt, engine/rules versions). Null = never stamped.';

-- 2. Backfill derived metadata ONLY (never touches inputs/snapshot).
--    Rows whose inputs carry a draft version get that version; rows
--    without one stay null (unknown, not guessed).
update public.finance_plans
set schema_version = (inputs ->> 'version')::integer
where schema_version is null
  and inputs is not null
  and (inputs ->> 'version') ~ '^[0-9]+$';

update public.finance_plans
set engine_version = inputs -> 'snapshotMeta' ->> 'engineVersion'
where engine_version is null
  and inputs is not null
  and (inputs -> 'snapshotMeta' ->> 'engineVersion') is not null;

update public.finance_plans
set source_snapshot = inputs -> 'snapshotMeta' -> 'sourceSnapshot'
where source_snapshot is null
  and inputs is not null
  and (inputs -> 'snapshotMeta' -> 'sourceSnapshot') is not null;

-- 3. Canonical project aliases (empty at creation; resolver-verified
--    inserts only — see lib/project-resolver.ts).
create table if not exists public.project_aliases (
  alias text primary key,
  canonical_id uuid not null references public.c21_portal_listings (id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now(),
  constraint project_aliases_kind_check
    check (kind in ('legacy-id', 'old-slug', 'imported-id', 'other'))
);

comment on table public.project_aliases is
  'Resolver-verified alternate identities for projects. alias is the alternate form as received (e.g. a legacy bare id or an old slug); canonical_id is the authoritative c21_portal_listings id. Primary keys are never rewritten.';

create index if not exists project_aliases_canonical_id_idx
  on public.project_aliases (canonical_id);

-- 4. Read access for the anon role mirrors c21_portal_listings (public
--    catalogue data). No write grants: aliases are written server-side
--    only, after resolver verification.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'project_aliases'
      and policyname = 'project_aliases_read_all'
  ) then
    alter table public.project_aliases enable row level security;
    create policy project_aliases_read_all on public.project_aliases
      for select using (true);
  end if;
end $$;
