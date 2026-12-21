#!/usr/bin/env python3
"""Phase A (§22) dry-run for migration 007_phase_a_snapshots.sql.

Read-only. Reports the counts the migration would touch, so the apply
step can be checked against them afterwards. Exits non-zero if any
query fails.

Usage:
  python3 phase_a_dry_run.py [--apply]

With --apply, runs supabase/migrations/007_phase_a_snapshots.sql via
the Supabase Management API (same endpoint as the dry-run queries),
then re-runs the counts as a post-check. Without --apply it only
reports. Never touches data except through the migration file itself.
"""
import json
import os
import re
import subprocess
import sys

SB_API = os.path.expanduser(
    "~/workspace/custom-connectors/custom.supabase/bin/sb_api.py"
)
MIGRATION = os.path.join(
    os.path.dirname(os.path.abspath(__file__)),
    "supabase/migrations/007_phase_a_snapshots.sql",
)


def project_ref() -> str:
    url = ""
    env_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env.local")
    if os.path.exists(env_path):
        with open(env_path) as f:
            for line in f:
                m = re.match(r"\s*NEXT_PUBLIC_SUPABASE_URL\s*=\s*(\S+)\s*$", line)
                if m:
                    url = m.group(1).strip().strip('"').strip("'")
    m = re.match(r"https://([a-z0-9]+)\.supabase\.co", url)
    if not m:
        print("cannot determine project ref from .env.local", file=sys.stderr)
        sys.exit(2)
    return m.group(1)


def run_query(ref: str, query: str):
    """Run one SQL query via the Management API. Returns parsed JSON."""
    out = subprocess.run(
        [sys.executable, SB_API, "POST", f"/v1/projects/{ref}/database/query",
         json.dumps({"query": query})],
        capture_output=True, text=True, timeout=120,
    )
    try:
        data = json.loads(out.stdout)
    except json.JSONDecodeError:
        print(f"sb_api returned non-JSON: {out.stdout[:500]} {out.stderr[:500]}",
              file=sys.stderr)
        sys.exit(1)
    if isinstance(data, dict) and "http_error" in data:
        print(f"query failed: {data}", file=sys.stderr)
        sys.exit(1)
    return data


def counts(ref: str):
    print("== Phase A migration 007 — dry-run counts ==")
    print(f"project ref: {ref}")
    q = "select count(*) as n from public.finance_plans"
    print("finance_plans total:", run_query(ref, q)[0]["n"])
    q = ("select coalesce(inputs ->> 'version', '(no version)') as v, "
         "count(*) as n from public.finance_plans group by v order by v")
    print("finance_plans by inputs version:", run_query(ref, q))
    q = ("select count(*) as n from public.finance_plans "
         "where inputs ? 'snapshotMeta'")
    print("finance_plans with inputs.snapshotMeta:", run_query(ref, q)[0]["n"])
    q = ("select count(*) as n from information_schema.columns "
         "where table_schema='public' and table_name='finance_plans' "
         "and column_name in ('schema_version','engine_version','source_snapshot')")
    print("snapshot columns already present (0 expected pre-apply):",
          run_query(ref, q)[0]["n"])
    q = ("select count(*) as n from information_schema.tables "
         "where table_schema='public' and table_name='project_aliases'")
    print("project_aliases table exists (0 expected pre-apply):",
          run_query(ref, q)[0]["n"])
    q = ("select count(*) as n from information_schema.tables "
         "where table_schema='public' and table_name='finance_plans_backup_20261110'")
    print("backup table exists (0 expected pre-apply):", run_query(ref, q)[0]["n"])
    q = "select count(*) as n from public.c21_portal_listings"
    print("c21_portal_listings total:", run_query(ref, q)[0]["n"])
    q = ("select count(*) as n from public.projects")
    try:
        print("legacy projects total (0 expected):", run_query(ref, q)[0]["n"])
    except SystemExit:
        print("legacy projects table: not queryable (see error above)")


def main() -> int:
    apply = "--apply" in sys.argv
    ref = project_ref()
    counts(ref)
    if not apply:
        print("\nDry-run only — no changes made. Re-run with --apply to apply.")
        return 0
    print("\n== Applying supabase/migrations/007_phase_a_snapshots.sql ==")
    with open(MIGRATION) as f:
        sql = f.read()
    result = run_query(ref, sql)
    print("apply result:", json.dumps(result)[:2000])
    print("\n== Post-apply counts ==")
    counts(ref)
    return 0


if __name__ == "__main__":
    sys.exit(main())
