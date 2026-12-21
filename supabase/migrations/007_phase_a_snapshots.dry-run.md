# Phase A migration 007 — dry-run report

**Date:** 2026-11-10 (EST) · **Project ref:** `dtmgulknjiogxnrcutgl` (findle's Project)
**Migration file:** `supabase/migrations/007_phase_a_snapshots.sql`
**Dry-run script:** `phase_a_dry_run.py` (read-only counts via Supabase
Management API `POST /v1/projects/<ref>/database/query`)

## Pre-apply counts (recorded before any mutation)

| Check | Result |
|---|---|
| `finance_plans` total rows | **0** |
| `finance_plans` by `inputs.version` | none (empty table) |
| `finance_plans` with `inputs.snapshotMeta` | **0** |
| Snapshot columns already present (`schema_version`, `engine_version`, `source_snapshot`) | **0** |
| `project_aliases` table exists | no |
| `finance_plans_backup_20261110` table exists | no |
| `c21_portal_listings` total rows | **758** |
| Legacy `projects` total rows | **0** (confirms the empty-table finding behind the resolver switch) |

## What the migration changes

Additive + idempotent only: 3 nullable columns on `finance_plans`,
`project_aliases` table + index + read-only RLS policy, and a
`finance_plans_backup_20261110` copy taken before any mutation. The
backfill UPDATEs derive `schema_version` / `engine_version` /
`source_snapshot` from `inputs` metadata only — with 0 plan rows they
touch 0 rows. No `inputs` / `snapshot` / `checklist` JSON is rewritten;
no raw source wording or legacy alias is overwritten.

## Apply status

- [x] **Applied 2026-11-10** via `python3 phase_a_dry_run.py --apply`
  (Supabase Management API). Apply returned no error.
- Post-apply counts (verified): 3 snapshot columns present,
  `project_aliases` exists (0 rows), backup table exists (0 rows),
  `finance_plans` still 0 rows, `c21_portal_listings` 758, legacy
  `projects` 0.
- Idempotency verified: the migration was applied a second time with
  identical post-apply counts and no error.
