#!/usr/bin/env python3
"""Findle agent-signup notifier — emails Sam when a new agent profile is
waiting for approval. Runs via cron every 15 minutes.
State in hidden_files/agent-approval-notify-state.json.

Standing rule (Sam, Nov 27, 2026): ALWAYS send an email to Sam for every
new pending agent signup, with the approval link, so he can approve it
from the email. The email goes to realty@samsharma.homes and links to
https://www.findle.global/admin/agents (Approve button there).

Uses sbq.py (Supabase Management API SQL) for the query — one join of
agent_profiles to auth.users — and the Gmail CLI for the send, the same
pair the VIP-lead notifier uses. --dry-run prints what would be sent
and advances nothing.
"""
import json
import os
import subprocess
import sys

BASE = os.path.dirname(os.path.abspath(__file__))
STATE_FILE = os.path.join(BASE, "hidden_files", "agent-approval-notify-state.json")
SBQ = "/home/hatch/workspace/findle-qa/rls-check-2026-11-17/sbq.py"
SAM_EMAIL = "realty@samsharma.homes"
APPROVE_URL = "https://www.findle.global/admin/agents"

SYNTHETIC_DOMAINS = {"example.com", "example.invalid", "example.net",
                     "example.org", "test.invalid", "localhost"}


def fetch_pending_since(last_check):
    """Pending agent profiles created after last_check, with the account email."""
    sql = (
        "select p.handle, p.display_name, p.brokerage, p.phone, p.email_public,"
        " u.email as account_email, p.created_at"
        " from public.agent_profiles p"
        " join auth.users u on u.id = p.user_id"
        f" where p.status = 'pending' and p.created_at > '{last_check}'"
        " order by p.created_at asc;"
    )
    r = subprocess.run(["python3", SBQ, sql], capture_output=True, text=True, timeout=60)
    if r.returncode != 0:
        print(f"QUERY_FAIL: sbq exit {r.returncode}: {r.stderr[:300]}", file=sys.stderr)
        return None
    try:
        rows = json.loads(r.stdout)
    except json.JSONDecodeError as e:
        print(f"QUERY_FAIL: bad JSON: {e}", file=sys.stderr)
        return None
    if isinstance(rows, dict):
        print(f"QUERY_FAIL: unexpected response: {str(rows)[:300]}", file=sys.stderr)
        return None
    return rows


def load_state():
    try:
        with open(STATE_FILE) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return {"last_check": "2026-11-27T00:00:00+00:00"}


def save_state(state):
    os.makedirs(os.path.dirname(STATE_FILE), exist_ok=True)
    with open(STATE_FILE, "w") as f:
        json.dump(state, f)


def build_email(rows):
    lines = [f"New agent signup(s) waiting for approval — {len(rows)}", ""]
    for p in rows:
        lines.append(f"• {p.get('display_name') or '?'} (@{p.get('handle') or '?'})")
        lines.append(f"  Brokerage: {p.get('brokerage') or '-'}")
        lines.append(f"  Account email: {p.get('account_email') or '-'}")
        lines.append(f"  Public email: {p.get('email_public') or '-'}")
        lines.append(f"  Phone: {p.get('phone') or '-'}")
        lines.append(f"  Signed up: {p.get('created_at') or '-'}")
        lines.append("")
    lines.append(f"Approve here: {APPROVE_URL}")
    lines.append("Tap Approve next to their name — that lists them on /agents and opens their workspace.")
    body = "\n".join(lines)
    first = rows[0]
    subject = (f"New agent signup — {first.get('display_name') or first.get('handle') or '?'}"
               f" — approve on Findle")
    return subject, body


def main():
    dry_run = "--dry-run" in sys.argv
    state = load_state()
    last_check = state["last_check"]

    rows = fetch_pending_since(last_check)
    if rows is None:
        print("QUERY_FAIL: could not fetch pending agent profiles", file=sys.stderr)
        return 1

    real, synthetic = [], []
    for p in rows:
        domain = (p.get("account_email") or "").rsplit("@", 1)[-1].lower()
        (synthetic if domain in SYNTHETIC_DOMAINS else real).append(p)
    if synthetic:
        print(f"skipping {len(synthetic)} synthetic test signup(s)")

    if not real:
        if rows:
            state["last_check"] = max(p["created_at"] for p in rows)
            if not dry_run:
                save_state(state)
        print("no new pending agent signups")
        return 0

    subject, body = build_email(real)
    if dry_run:
        print(f"[dry-run] would email {SAM_EMAIL}")
        print(f"[dry-run] subject: {subject}")
        print(f"[dry-run] body:\n{body}")
        return 0

    # NOTE: 120s timeout — the Gmail CLI can exceed 60s client-side AFTER
    # Gmail accepts the send (same defect fixed in lead-notify.py Nov 9).
    result = subprocess.run(
        ["/opt/hatch/bin/hatch_gws_cli", "gmail", "+send",
         "--to", SAM_EMAIL, "--subject", subject, "--body", body],
        capture_output=True, text=True, timeout=120)
    if result.returncode != 0:
        print(f"SEND_FAIL: {result.stderr[:300]}", file=sys.stderr)
        return 1

    state["last_check"] = max(p["created_at"] for p in rows)
    save_state(state)
    print(f"sent approval alert for {len(real)} new agent signup(s) to {SAM_EMAIL}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
