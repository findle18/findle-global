#!/usr/bin/env python3
"""Read-only MLS sync health check (Repair Round 3 preview).

Prints one JSON line and exits 0 (healthy) / 2 (stale or failing).
Thresholds are set from the measured cadence, not guessed:
- Delta runs every 15 min but lock-skips during the 6h full run;
  a kind's last_checked_at can legitimately age ~50 min then
  (15 min pre-full + ~35 min until its full pass completes,
  measured Dec 18 2026). Alert at 75 min: catches a pause/failure
  well before the public badge's old 2h "refresh delayed".
- Full runs every 6h and take ~38 min; alert at 7.5h.
- consecutive_failures >= 3 (needs the R3 health migration) alerts
  even if the badge still looks fresh.
No writes, no MLS listing data (timestamps/counts only).
Usage: check_sync_health.py [--checked-max-min 75] [--full-max-min 450]
"""
import argparse, json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import mls_sync as m

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--checked-max-min", type=int, default=75)
    ap.add_argument("--full-max-min", type=int, default=450)
    a = ap.parse_args()
    try:
        rows = json.loads(m.sql(
            "select kind, last_checked_at, last_full_at, last_delta_at, "
            "watermark_ts, last_counts, "
            "round(extract(epoch from (now()-last_checked_at))/60)::int checked_min_ago, "
            "round(extract(epoch from (now()-last_full_at))/60)::int full_min_ago "
            "from mls_sync_state order by kind"))
    except Exception as e:
        print(json.dumps({"ok": False, "error": f"state unreadable: {e}"[:200]}))
        sys.exit(2)
    # Health columns are optional until the R3 migration lands.
    health = {}
    try:
        for r in json.loads(m.sql(
                "select kind, last_attempt_at, last_error, consecutive_failures "
                "from mls_sync_state")):
            health[r["kind"]] = r
    except Exception:
        pass
    problems = []
    for r in rows:
        r.update({k: health.get(r["kind"], {}).get(k)
                  for k in ("last_attempt_at", "last_error", "consecutive_failures")})
        if r["kind"] in ("sale", "rental"):
            if r["checked_min_ago"] is None or r["checked_min_ago"] > a.checked_max_min:
                problems.append(f"{r['kind']} checked {r['checked_min_ago']}m ago "
                                f"(> {a.checked_max_min}m: paused or failing)")
        if r["full_min_ago"] is None or r["full_min_ago"] > a.full_max_min:
            problems.append(f"{r['kind']} full sync {r['full_min_ago']}m ago "
                            f"(> {a.full_max_min}m)")
        if (r.get("consecutive_failures") or 0) >= 3:
            problems.append(f"{r['kind']} {r['consecutive_failures']} consecutive "
                            f"failures: {r.get('last_error')}")
    print(json.dumps({"ok": not problems, "problems": problems, "state": rows},
                     default=str))
    sys.exit(0 if not problems else 2)

if __name__ == "__main__":
    main()
