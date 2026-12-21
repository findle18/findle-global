#!/usr/bin/env python3
"""Live-visitor alert email sender (Sam, Dec 3, 2026).

The site-events ingest route queues ONE crm_activities row per known
lead per 4-hour cooldown (kind='live_visitor_alert',
outcome='pending_email'). This VM script delivers those rows to Sam
by email through the Gmail CLI pinned to connect@findle.global —
the same transport as the other Findle alert scripts; Vercel holds
no mail credentials.

Safety:
  * Dry-run by default. Real sends need --send (cron passes it only
    after Sam approves production).
  * Claim-first: a row is PATCHed pending_email -> sending before the
    Gmail call, so overlapping runs cannot double-send.
  * Stale rows (>2h) are marked expired_no_email, never sent — turning
    the cron on later cannot blast old preview activity.
  * Gmail timeout = send_unknown (verify in Sent before any resend).
"""
import argparse
import fcntl
import json
import os
import subprocess
import sys
import urllib.parse
from datetime import datetime, timedelta, timezone

SUPABASE_URL = "https://dtmgulknjiogxnrcutgl.supabase.co"
SAM_EMAIL = "realty@samsharma.homes"
CONNECT_ACCOUNT_ID = "e81b007b18834ce1a5859946b5f3fc40"
KIND = "live_visitor_alert"
MAX_AGE = timedelta(hours=2)
STATE_DIR = os.path.expanduser("~/workspace/findle-state")


def subject_for(body):
    first = (body or "").strip().splitlines()[0] if (body or "").strip() else ""
    name = first.replace(" is on findle.global now.", "").strip() or "Known lead"
    return f"Live on Findle: {name}"


def is_stale(created_at, now=None):
    now = now or datetime.now(timezone.utc)
    try:
        created = datetime.fromisoformat(str(created_at).replace("Z", "+00:00"))
    except ValueError:
        return True
    if created.tzinfo is None:
        created = created.replace(tzinfo=timezone.utc)
    return now - created > MAX_AGE


def get_service_key():
    out = subprocess.run(
        ["python3", "/home/hatch/workspace/custom-connectors/custom.supabase/bin/sb_api.py",
         "GET", "/v1/projects/dtmgulknjiogxnrcutgl/api-keys"],
        capture_output=True, text=True, timeout=30)
    lines = [l for l in out.stdout.split("\n") if not l.startswith("userConfirmation")]
    d = json.loads("\n".join(lines))
    keys = d if isinstance(d, list) else d.get("api_keys", [])
    return next(k["api_key"] for k in keys
                if k.get("name") == "service_role" and k.get("api_key", "").startswith("eyJhbGciOi"))


def rest(key, method, path, payload=None):
    cmd = ["curl", "-sS", "--max-time", "30", "-X", method,
           "-H", f"apikey: {key}", "-H", f"Authorization: Bearer {key}",
           "-H", "Content-Type: application/json",
           "-H", "Prefer: return=representation"]
    if payload is not None:
        cmd += ["-d", json.dumps(payload)]
    cmd.append(f"{SUPABASE_URL}/rest/v1/{path}")
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
    if r.returncode != 0:
        raise RuntimeError((r.stderr or r.stdout)[:300])
    return json.loads(r.stdout) if r.stdout.strip() else []


def fetch_pending(key, limit=20):
    q = urllib.parse.urlencode({
        "select": "id,contact_id,body,outcome,created_at",
        "kind": f"eq.{KIND}",
        "outcome": "eq.pending_email",
        "order": "created_at.asc",
        "limit": str(limit),
    })
    return rest(key, "GET", f"crm_activities?{q}")


def patch_outcome(key, row_id, from_outcome, to_outcome):
    q = urllib.parse.urlencode({
        "id": f"eq.{row_id}",
        "kind": f"eq.{KIND}",
        "outcome": f"eq.{from_outcome}",
    })
    rows = rest(key, "PATCH", f"crm_activities?{q}", {"outcome": to_outcome})
    return bool(rows)


def send_email(subject, body):
    try:
        result = subprocess.run(
            ["/opt/hatch/bin/hatch_gws_cli", "gmail",
             "--account", CONNECT_ACCOUNT_ID, "+send",
             "--to", SAM_EMAIL, "--subject", subject, "--body", body],
            capture_output=True, text=True, timeout=120)
    except subprocess.TimeoutExpired:
        return "unknown"
    return "sent" if result.returncode == 0 else "failed"


def main(argv=None):
    parser = argparse.ArgumentParser()
    parser.add_argument("--send", action="store_true",
                        help="actually email Sam (default: dry-run)")
    args = parser.parse_args(argv)

    os.makedirs(STATE_DIR, exist_ok=True)
    lock_fh = open(os.path.join(STATE_DIR, "live-visitor-alerts.lock"), "w")
    try:
        fcntl.flock(lock_fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print("another live-visitor-alerts run is active; skipping")
        return 0

    key = get_service_key()
    rows = fetch_pending(key)
    if not rows:
        print("no pending live-visitor alerts")
        return 0

    sent = expired = failed = 0
    for row in rows:
        body = row.get("body") or ""
        if is_stale(row.get("created_at")):
            if args.send:
                patch_outcome(key, row["id"], "pending_email", "expired_no_email")
            expired += 1
            print(f"{'expired' if args.send else '[dry-run] would expire'} stale alert {row['id']}")
            continue
        subject = subject_for(body)
        if not args.send:
            print(f"[dry-run] would email {SAM_EMAIL}: {subject}")
            continue
        if not patch_outcome(key, row["id"], "pending_email", "sending"):
            print(f"alert {row['id']} already claimed; skipping")
            continue
        outcome = send_email(subject, body)
        if outcome == "sent":
            patch_outcome(key, row["id"], "sending", "emailed")
            sent += 1
            print(f"emailed live-visitor alert {row['id']} to {SAM_EMAIL}")
        elif outcome == "unknown":
            patch_outcome(key, row["id"], "sending", "send_unknown")
            failed += 1
            print(f"UNKNOWN alert {row['id']}: Gmail timed out — verify in Sent before resending",
                  file=sys.stderr)
        else:
            patch_outcome(key, row["id"], "sending", "pending_email")
            failed += 1
            print(f"SEND_FAIL alert {row['id']}; returned to pending", file=sys.stderr)
    print(f"done: sent={sent} expired={expired} failed={failed} dry_run={not args.send}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
