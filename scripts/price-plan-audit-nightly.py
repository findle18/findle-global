#!/usr/bin/env python3
"""Nightly live-site check for the Price & Floor Plan Audit.

Cron shape (NOT created by this script — scheduling is via the external
agent-cron system, same as findle-portal-verify-tracker Fri 17:00 and
findle-daily-launch-tracker daily 09:15; there is no vercel.json /
Vercel Cron in this repo, so do not invent a scheduler here).

Suggested cron: daily 02:00 EST, command:
    AUDIT_ADMIN_JWT='<admin session token>' \
    python3 scripts/price-plan-audit-nightly.py [--base-url https://www.findle.global]

What it does: POST { action: 'run' } to /api/admin/price-plan-audit.
The run upserts inventory/issues by dedupe key (no duplicates), records
the run outcome, and on failure retains the last successful result and
records when the failed attempt occurred.

The admin JWT must belong to a user whose app_metadata.role === 'admin'.
It is passed via env only — never in chat, never committed. Without it
the script exits non-zero with a clear message and runs nothing.
"""
import json
import os
import sys
import urllib.request

BASE_URL = os.environ.get("AUDIT_BASE_URL", "https://www.findle.global").rstrip("/")
TOKEN = os.environ.get("AUDIT_ADMIN_JWT", "")


def main() -> int:
    if "--base-url" in sys.argv:
        global BASE_URL
        BASE_URL = sys.argv[sys.argv.index("--base-url") + 1].rstrip("/")
    if not TOKEN:
        print("AUDIT_ADMIN_JWT is not set — refusing to run without an admin token.", file=sys.stderr)
        return 2
    req = urllib.request.Request(
        f"{BASE_URL}/api/admin/price-plan-audit",
        data=json.dumps({"action": "run"}).encode(),
        method="POST",
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {TOKEN}"},
    )
    try:
        with urllib.request.urlopen(req, timeout=300) as resp:
            body = json.loads(resp.read().decode())
    except urllib.error.HTTPError as e:
        print(f"audit run failed: HTTP {e.code} {e.read().decode()[:500]}", file=sys.stderr)
        return 1
    print(json.dumps({
        "ran": body.get("ran"),
        "runId": body.get("runId"),
        "counts": body.get("counts"),
        "uninspectable": len(body.get("uninspectable") or []),
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
