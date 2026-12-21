#!/usr/bin/env python3
"""Weekly data QA report vs the Dec 3, 2026 audit baseline.

Read-only. Queries c21_portal_listings via Supabase REST with the anon
key (same public read the directory uses) and prints a markdown table
comparing current counts with the audit baseline in lib/data-quality.ts
(DATA_QA_BASELINE). Rules mirror lib/data-quality.ts validateListingRow.

Usage:
    python3 scripts/data-qa-report.py [--json]

Env: NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY, read
from the environment or ./.env.local. No writes, no sends. Scheduling
is external (agent cron) — this script creates no schedule.
"""
import json
import os
import re
import subprocess
import sys

BASELINE = {
    "catalogue_rows": 850,
    "price_basis_unknown_pct": 93.4,
    "beds_no_digit": 276,
    "sqft_no_digit": 221,
    "occupancy_contains_price_projects": 13,
    "selling_now_rows": 640,
    "selling_now_deposit_missing_pct": 92.7,
    "selling_now_occupancy_missing_pct": 94.2,
    "drive_document_link_pct": 86.8,
}

OCC_WORDS = re.compile(r"\bclos|\boccup|\bready\b|completion", re.I)
PRICE_AMOUNT = re.compile(r"\$\s?\d[\d,]*(\.\d+)?\s?[kKmM]?\b")


def load_env():
    env = dict(os.environ)
    if not env.get("NEXT_PUBLIC_SUPABASE_URL"):
        try:
            with open(os.path.join(os.getcwd(), ".env.local")) as f:
                for line in f:
                    m = re.match(r"\s*([A-Z_]+)=(.*)", line)
                    if m:
                        env.setdefault(m.group(1), m.group(2).strip().strip('"').strip("'"))
        except FileNotFoundError:
            pass
    return env


def fetch_rows(url, key):
    cols = ("id,price_basis,beds_text,sqft_text,deposit_list,highlights,"
            "incentives_list,document_links,selling_status")
    rows, offset = [], 0
    while True:
        # curl, not urllib: chunked Supabase REST responses truncate
        # under urllib from some networks (IncompleteRead).
        out = subprocess.run(
            ["curl", "-sS", "--retry", "3", "--max-time", "60",
             "-H", f"apikey: {key}", "-H", f"Authorization: Bearer {key}",
             f"{url}/rest/v1/c21_portal_listings?select={cols}&limit=500&offset={offset}"],
            capture_output=True, text=True, timeout=200,
        )
        if out.returncode != 0:
            raise RuntimeError(f"curl failed: {out.stderr[:300]}")
        batch = json.loads(out.stdout)
        rows.extend(batch)
        if len(batch) < 500:
            return rows
        offset += 500


def pct(n, d):
    return round(100.0 * n / d, 1) if d else 0.0


def main() -> int:
    env = load_env()
    url = (env.get("NEXT_PUBLIC_SUPABASE_URL") or "").rstrip("/")
    key = env.get("NEXT_PUBLIC_SUPABASE_ANON_KEY") or ""
    if not url or not key:
        print("NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY not set", file=sys.stderr)
        return 2
    rows = fetch_rows(url, key)

    def occ_lines(r):
        lines = [s for s in (r.get("highlights") or []) + (r.get("incentives_list") or [])
                 if isinstance(s, str) and s.strip()]
        return [l for l in lines if OCC_WORDS.search(l) and not re.search(r"closing costs|capped", l, re.I)]

    selling = [r for r in rows if (r.get("selling_status") or "").strip().lower() == "selling now"]
    docs = [d for r in rows for d in (r.get("document_links") or []) if isinstance(d, str) and d.strip()]
    current = {
        "catalogue_rows": len(rows),
        "price_basis_unknown_pct": pct(sum(1 for r in rows if not (r.get("price_basis") or "").strip()), len(rows)),
        "beds_no_digit": sum(1 for r in rows if not re.search(r"\d", r.get("beds_text") or "")),
        "sqft_no_digit": sum(1 for r in rows if not re.search(r"\d", r.get("sqft_text") or "")),
        "occupancy_contains_price_projects": sum(
            1 for r in rows if any(PRICE_AMOUNT.search(l) for l in occ_lines(r))),
        "selling_now_rows": len(selling),
        "selling_now_deposit_missing_pct": pct(
            sum(1 for r in selling if not [s for s in (r.get("deposit_list") or []) if str(s).strip()]),
            len(selling)),
        "selling_now_occupancy_missing_pct": pct(
            sum(1 for r in selling if not occ_lines(r)), len(selling)),
        "drive_document_link_pct": pct(
            sum(1 for d in docs if "drive.google.com" in d.lower()), len(docs)),
    }

    if "--json" in sys.argv:
        print(json.dumps({"baseline_dec3_2026": BASELINE, "current": current}, indent=2))
        return 0
    print("# Findle data QA — vs Dec 3, 2026 audit baseline\n")
    print("| Metric | Baseline | Current |")
    print("|---|---:|---:|")
    for k, base in BASELINE.items():
        print(f"| {k} | {base} | {current[k]} |")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
