#!/usr/bin/env python3
"""Findle CRM follow-up reminder — emails Sam each morning with the next
actions due today or overdue. Runs via cron daily at 09:00 America/Toronto.

READ-ONLY: reads public.leads and sends one email. It writes NOTHING to
the database — no stage changes, no messages to leads, no auto-escalation.
Rotation limit: one email per run; if it already sent today it exits
quietly (state in hidden_files/crm-reminder-state.json; --force bypasses).
Silent (exit 0, "no follow-ups due") when nothing is due.

Mirrors lead-notify.py: Supabase reads via curl (urllib truncates chunked
responses through this VM's egress proxy), service-role key via sb_api.py,
Gmail CLI send with a 120s timeout (the CLI can exceed 60s client-side
after Gmail accepts the send).
"""
import json
import os
import subprocess
import sys
import urllib.parse
from datetime import date

BASE = os.path.dirname(os.path.abspath(__file__))
STATE_FILE = os.path.join(BASE, "hidden_files", "crm-reminder-state.json")
SAM_EMAIL = "realty@samsharma.homes"
CRM_URL = "https://www.findle.global/crm"
DEALS_URL = "https://www.findle.global/admin/deals"
SUPABASE_URL = "https://dtmgulknjiogxnrcutgl.supabase.co"

# Same synthetic-test domains as lead-notify.py: test rows never get a
# reminder, even if someone sets a due date on one while testing the CRM.
SYNTHETIC_DOMAINS = {"example.com", "example.invalid", "example.net",
                     "example.org", "test.invalid", "localhost"}

REMINDER_CAP = 50


def select_due(leads, today):
    """Rows needing a reminder: a next-action due date on or before today,
    not Closed (stage or status). Oldest due first, capped at REMINDER_CAP.
    Pure function — unit-tested in tests/crm-reminder.test.py."""
    due = []
    for l in leads:
        if not l.get("next_action_due"):
            continue
        if l["next_action_due"] > today:
            continue
        if l.get("stage") == "Closed" or l.get("status") == "Closed":
            continue
        domain = (l.get("email") or "").rsplit("@", 1)[-1].lower()
        if domain in SYNTHETIC_DOMAINS:
            continue
        due.append(l)
    due.sort(key=lambda l: (l.get("next_action_due") or "", l.get("created_at") or ""))
    return due[:REMINDER_CAP]


# ---------------------------------------------------------------------------
# Phase 0 (2026-11-24): deal obligations + tasks join the morning email.
# Mirrors lib/deals.ts. Email thresholds: deposits, condition deadlines,
# irrevocable deadlines and tasks are included when due today or overdue;
# closings are included up to 7 days ahead (they need lead time). Pure
# functions — unit-tested in tests/phase0-reminders.test.py.
# ---------------------------------------------------------------------------

ACTIVE_DEAL_STATUSES = {"Offer submitted", "Conditional", "Firm", "On hold"}
CLOSING_WARN_DAYS = 7


def _days_until(date_str, today):
    from datetime import date as _date
    return (_date.fromisoformat(date_str) - _date.fromisoformat(today)).days


def _money(cents):
    if cents is None:
        return ""
    dollars = cents / 100
    if cents % 100 == 0:
        return f"${dollars:,.0f}"
    return f"${dollars:,.2f}"


def select_obligations(deals, deposits, tasks, today):
    """Deal + task items the morning email must surface. Most urgent first."""
    out = []
    deals_by_id = {d["id"]: d for d in deals or []}
    for dep in deposits or []:
        deal = deals_by_id.get(dep.get("deal_id"))
        if not deal or deal.get("status") not in ACTIVE_DEAL_STATUSES:
            continue
        paid = dep.get("paid_amount_cents")
        if paid is None and dep.get("paid_on"):
            paid = dep.get("amount_cents")
        if paid is not None and dep.get("amount_cents") is not None and paid >= dep["amount_cents"]:
            continue
        if not dep.get("due_date"):
            continue
        days = _days_until(dep["due_date"], today)
        if days > 0:
            continue
        out.append({
            "kind": "Deposit",
            "label": f"{dep.get('label') or 'Deposit'} — {_money(dep.get('amount_cents'))}",
            "deal_title": deal.get("project_title") or "Deal",
            "date": dep["due_date"],
            "days": days,
        })
    for deal in deals or []:
        if deal.get("status") not in ACTIVE_DEAL_STATUSES:
            continue
        for kind, field, warn in (
            ("Condition deadline", "condition_deadline", 0),
            ("Irrevocable deadline", "irrevocable_at", 0),
            ("Closing", "closing_date", CLOSING_WARN_DAYS),
        ):
            raw = deal.get(field)
            if not raw:
                continue
            day = raw[:10]
            days = _days_until(day, today)
            if days > warn:
                continue
            out.append({
                "kind": kind,
                "label": kind,
                "deal_title": deal.get("project_title") or "Deal",
                "date": day,
                "days": days,
            })
    for t in tasks or []:
        if t.get("done") or not t.get("due_date"):
            continue
        days = _days_until(t["due_date"], today)
        if days > 0:
            continue
        deal = deals_by_id.get(t.get("deal_id") or "")
        out.append({
            "kind": "Task",
            "label": t.get("title") or "Task",
            "deal_title": (deal or {}).get("project_title"),
            "date": t["due_date"],
            "days": days,
        })
    out.sort(key=lambda o: (o["days"], o["date"]))
    return out[:REMINDER_CAP]


def format_obligations_section(obligations, today):
    """Body lines for the deal/task section of the morning email."""
    if not obligations:
        return []
    lines = ["", f"— Deal deadlines & tasks ({len(obligations)}) —", ""]
    for o in obligations:
        if o["days"] < 0:
            flag = f"OVERDUE by {abs(o['days'])}d"
        elif o["days"] == 0:
            flag = "due today"
        else:
            flag = f"in {o['days']}d"
        where = f" — {o['deal_title']}" if o.get("deal_title") else ""
        lines.append(f"• {o['kind']}: {o['label']}{where}")
        lines.append(f"  Date: {o['date']} — {flag}")
        lines.append("")
    lines.append(f"Open Deals HQ: {DEALS_URL}")
    return lines


def format_email(due, today, obligations=None):
    """Subject + body for the reminder email."""
    overdue = [l for l in due if (l.get("next_action_due") or "") < today]
    lines = [f"Follow-ups due — Findle CRM — {today}", ""]
    if due:
        lines.append(f"{len(due)} next action(s) due today or overdue "
                     f"({len(overdue)} overdue).")
        lines.append("")
    for l in due:
        flag = "OVERDUE" if (l.get("next_action_due") or "") < today else "due today"
        lines.append(f"• {l.get('full_name') or 'No name'} — {l.get('target_property') or 'General enquiry'}")
        lines.append(f"  Next: {l.get('next_action') or '—'} (due {l.get('next_action_due')} — {flag})")
        lines.append(f"  Email: {l.get('email') or '-'} · Phone: {l.get('phone') or '-'}")
        lines.append("")
    lines.extend(format_obligations_section(obligations or [], today))
    lines.append(f"Open the CRM: {CRM_URL}")
    n_ob = len(obligations or [])
    if due and n_ob:
        subject = f"📌 {len(due)} follow-up{'s' if len(due) != 1 else ''} + {n_ob} deal/task deadline{'s' if n_ob != 1 else ''} — Findle CRM"
    elif n_ob:
        subject = f"📌 {n_ob} deal/task deadline{'s' if n_ob != 1 else ''} — Findle CRM"
    else:
        subject = f"📌 {len(due)} follow-up{'s' if len(due) != 1 else ''} due — Findle CRM"
    return subject, "\n".join(lines)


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


def fetch_due_candidates(key, page_size=100):
    """All leads with a next-action due date, paginated via curl."""
    all_leads, offset = [], 0
    while True:
        url = (f"{SUPABASE_URL}/rest/v1/leads"
               f"?select=id,full_name,email,phone,target_property,stage,status,next_action,next_action_due,created_at"
               f"&next_action_due=not.is.null&order=next_action_due.asc"
               f"&limit={page_size}&offset={offset}")
        page = None
        for attempt in range(3):
            r = subprocess.run(
                ["curl", "-sS", "--max-time", "30",
                 "-H", f"apikey: {key}", "-H", f"Authorization: Bearer {key}", url],
                capture_output=True, text=True, timeout=60)
            if r.returncode == 0:
                try:
                    page = json.loads(r.stdout)
                    break
                except json.JSONDecodeError as e:
                    print(f"QUERY_FAIL: bad JSON at offset={offset}: {e}", file=sys.stderr)
            else:
                print(f"QUERY_FAIL: curl attempt {attempt + 1} offset={offset}: {r.stderr[:200]}",
                      file=sys.stderr)
        if page is None:
            return None
        all_leads.extend(page)
        if len(page) < page_size:
            break
        offset += page_size
    return all_leads


def fetch_table(key, table, query):
    """One REST read via curl (same pattern as fetch_due_candidates).
    Returns a list, or None on failure — callers treat None as 'no data'
    so a Phase 0 table problem can never break the lead reminder."""
    url = f"{SUPABASE_URL}/rest/v1/{table}?{query}"
    for attempt in range(3):
        r = subprocess.run(
            ["curl", "-sS", "--max-time", "30",
             "-H", f"apikey: {key}", "-H", f"Authorization: Bearer {key}", url],
            capture_output=True, text=True, timeout=60)
        if r.returncode == 0:
            try:
                data = json.loads(r.stdout)
                return data if isinstance(data, list) else None
            except json.JSONDecodeError:
                pass
        print(f"QUERY_FAIL: {table} attempt {attempt + 1}: {r.stderr[:200]}",
              file=sys.stderr)
    return None


def load_state():
    try:
        with open(STATE_FILE) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def save_state(state):
    os.makedirs(os.path.dirname(STATE_FILE), exist_ok=True)
    with open(STATE_FILE, "w") as f:
        json.dump(state, f)


def main():
    dry_run = "--dry-run" in sys.argv
    force = "--force" in sys.argv
    today = date.today().isoformat()
    state = load_state()
    if state.get("last_sent_date") == today and not force and not dry_run:
        print("reminder already sent today")
        return 0

    key = get_service_key()
    leads = fetch_due_candidates(key)
    if leads is None:
        print("QUERY_FAIL: could not fetch leads", file=sys.stderr)
        return 1

    due = select_due(leads, today)

    # Phase 0: deal obligations + tasks. Fully isolated — any failure here
    # leaves the original lead-only behaviour untouched.
    obligations = []
    try:
        deals = fetch_table(key, "deals", "select=*") or []
        deposits = fetch_table(key, "deal_deposits", "select=*") or []
        tasks = fetch_table(key, "crm_tasks", "select=*&done=eq.false") or []
        obligations = select_obligations(deals, deposits, tasks, today)
    except Exception as e:  # never block the lead reminder
        print(f"Phase 0 obligations skipped: {e}", file=sys.stderr)
        obligations = []

    if not due and not obligations:
        print("no follow-ups due")
        return 0

    subject, body = format_email(due, today, obligations)
    if dry_run:
        print(f"[dry run] subject: {subject}")
        print(body)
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

    state["last_sent_date"] = today
    state["last_count"] = len(due) + len(obligations)
    save_state(state)
    print(f"sent reminder for {len(due)} follow-up(s) + {len(obligations)} deal/task deadline(s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
