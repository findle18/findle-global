#!/usr/bin/env python3
"""Mortgage renewal task + draft generator — follow-up + renewal engine
Phase 1 (spec §4). Creates mortgage_tasks (kind follow_up) and
mortgage_messages DRAFTS for renewals approaching. It NEVER sends
anything: every message it creates is a draft in the Outbox until
Nidhi approves the exact text.

DRY-RUN IS THE DEFAULT. Run without flags to see what WOULD be
created; pass --live to actually create rows. No cron is enabled for
this script — run it by hand (or add the cron line below only on
Sam's separate go).

Staged thresholds (BrokerFlo's 120 / 90 / 60 queues, plus 30):
- 120 days out: "renewal coming up" task + draft check-in
-  90 days out: task + draft rate-review message
-  60 days out: task + draft renewal offer message
-  30 days out: URGENT task + draft, ONLY if the client has not
  replied on WhatsApp in the last 90 days (spec §4: "urgent task if
  no reply"). If they replied, the broker owns the live conversation
  and nothing is auto-created.

A threshold fires once, inside its window (e.g. 120 fires while
90 < days <= 120). Re-runs are idempotent: an existing undone task
with the same title, or an existing draft/approved/sent message of
the same renewal kind, skips that threshold for that client.

Renewal dates come only from the client file (entered by Nidhi at
funding, or backfilled from her records). The engine NEVER invents
a renewal date — a file with no renewal_date is skipped silently.
Overdue renewals (date passed) are reported, not auto-tasked: the
broker reviews those on the Renewals board.

Consent: renewal check-ins are service follow-ups on the client's
own mortgage, not marketing touches (spec §2 rule 2 gates review
asks, birthday texts, newsletters and realtor drips — renewals are
not in that list). No marketing-consent gate here. The review ask
(Phase 2) IS gated; this script does not send review asks.

Draft copy mirrors lib/mortgage-drafts.ts draftRenewalMessage —
that file is the canonical copy; keep the two in step.

TEST ROWS: mortgage_tasks and mortgage_messages are not read by any
cron (finance_intro_delivery.py reads finance_intro_requests;
lead-notify.py reads leads), so test rows here cannot trigger a
send. Test client rows created for verification are deleted in the
same task run, immediately after verification.

Setup (manual run):
  python3 mortgage_renewal_generator.py            # dry-run (default)
  python3 mortgage_renewal_generator.py --live     # create tasks+drafts
Cron (NOT enabled — needs Sam's separate go):
  # 0 8 * * * cd /home/hatch/workspace/findle-site &&
  #   python3 mortgage_renewal_generator.py --live >> /tmp/mortgage-renewal-generator.log 2>&1

Exit codes: 0 = run completed (per-client skips are printed, not
errors); 1 = the Supabase query itself failed.
"""
import json
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

SUPABASE_URL = "https://dtmgulknjiogxnrcutgl.supabase.co"
TORONTO = ZoneInfo("America/Toronto")

# (threshold days, window lower bound exclusive, kind, task title)
THRESHOLDS = [
    (120, 90, "renewal_120", "Renewal in 120 days"),
    (90, 60, "renewal_90", "Renewal in 90 days"),
    (60, 30, "renewal_60", "Renewal in 60 days"),
    (30, -1, "renewal_30", "URGENT: renewal in 30 days, no reply"),
]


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


def curl_rest(method, url, key, data=None):
    """Supabase REST call via curl (subprocess). curl has been 100%
    reliable through the egress proxy in every check so far, while
    urllib intermittently drops connections (RemoteDisconnected) and
    truncates larger responses mid-body (IncompleteRead) — the
    whatsapp_messages inbound fetch fails deterministically under
    urllib. Retries on transport failure; HTTP errors are not retried.
    Returns the parsed JSON body (or None for an empty body)."""
    import time as _time
    cmd = ["curl", "-s", "-f", "-m", "45", "-X", method, url,
           "-H", f"apikey: {key}",
           "-H", f"Authorization: Bearer {key}",
           "-H", "Content-Type: application/json",
           "-H", "Prefer: return=representation"]
    if data is not None:
        cmd += ["--data", json.dumps(data)]
    last = None
    for i in range(4):
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
        if proc.returncode == 0:
            out = proc.stdout.strip()
            return json.loads(out) if out else None
        last = RuntimeError(f"curl {method} {url} failed rc={proc.returncode}: {proc.stderr[:200]}")
        _time.sleep(3 * (i + 1))
    raise last


def rest_get(key, table, query):
    url = f"{SUPABASE_URL}/rest/v1/{table}?{query}"
    return curl_rest("GET", url, key)


def rest_post(key, table, row):
    url = f"{SUPABASE_URL}/rest/v1/{table}"
    rows = curl_rest("POST", url, key, row)
    return rows[0] if rows else None


def phone_key(phone):
    if not phone:
        return None
    digits = "".join(c for c in phone if c.isdigit())
    return digits[-10:] if len(digits) >= 10 else None


def thresholds_for(days):
    """Thresholds that fire for a renewal `days` out. Each fires once,
    inside its window (e.g. 120 fires while 90 < days <= 120) — a
    client first seen at 85 days gets the 90 task, not the 120 one."""
    return [t for t in THRESHOLDS if t[1] < days <= t[0]]


def has_recent_reply(inbound_rows, phone, cutoff_iso):
    """True when any inbound WhatsApp row matches the client's phone
    (last-10 digits) at or after the cutoff. Pure, so it is unit
    tested (tests/mortgage-renewal-generator.test.py) — a live test
    would inject a fake inbound row the 1-minute reply-watch cron
    would see, so the live run only covers the no-reply path."""
    ckey = phone_key(phone)
    if not ckey:
        return False
    for r in inbound_rows:
        if phone_key(r.get("wa_id")) != ckey:
            continue
        ts = str(r.get("wa_timestamp") or "")
        if ts >= cutoff_iso:
            return True
    return False


def format_day(iso_date):
    y, m, d = (int(x) for x in iso_date.split("-"))
    months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
              "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    return f"{months[m - 1]} {d}, {y}"


def renewal_body(first, renewal_date, lender, days_out):
    """Mirror of lib/mortgage-drafts.ts draftRenewalMessage."""
    name = (first or "").strip() or "there"
    renewal = format_day(renewal_date)
    lender_bit = f" with {lender}" if lender else ""
    if days_out == 120:
        return (
            f"Hi {name}, it's Nidhi from Findle Finance. Your mortgage renewal{lender_bit} "
            f"is coming up on {renewal} — about 4 months out. "
            f"Worth a quick review now while there's time to compare options. "
            f"Want me to run the numbers for you? — Nidhi, Findle Finance."
        )
    if days_out == 90:
        return (
            f"Hi {name}, it's Nidhi from Findle Finance. Your renewal{lender_bit} "
            f"is about 3 months away ({renewal}). "
            f"I can review what your lender offers against the market and tell you plainly "
            f"whether it's worth switching or staying. Shall I take a look? — Nidhi, Findle Finance."
        )
    if days_out == 60:
        return (
            f"Hi {name}, it's Nidhi from Findle Finance. Your renewal{lender_bit} "
            f"is about 2 months away ({renewal}). "
            f"If you'd like me to compare options and hold a rate while you decide, now's the time. "
            f"Want to book a quick call? — Nidhi, Findle Finance."
        )
    return (
        f"Hi {name}, it's Nidhi from Findle Finance. Your renewal{lender_bit} "
        f"is about a month away ({renewal}). "
        f"If you haven't locked anything in yet, let's talk this week — I can review your options "
        f"and get things moving. — Nidhi, Findle Finance."
    )


def main():
    live = "--live" in sys.argv[1:]
    try:
        key = get_service_key()
        clients = rest_get(
            key, "mortgage_clients",
            "select=id,broker_id,first_name,last_name,stage,renewal_date,lender_name"
            "&renewal_date=not.is.null&order=renewal_date.asc")
    except Exception as e:
        print(f"QUERY_FAIL: {e}", file=sys.stderr)
        return 1

    today = datetime.now(TORONTO).date()
    created_tasks = 0
    created_drafts = 0
    skipped = 0
    overdue = 0

    for client in clients:
        cid = client["id"]
        first = (client.get("first_name") or "").strip()
        last = (client.get("last_name") or "").strip()
        name = f"{first} {last}".strip() or "(No name recorded)"
        renewal_date = datetime.strptime(client["renewal_date"][:10], "%Y-%m-%d").date()
        days = (renewal_date - today).days
        if days < 0:
            print(f"OVERDUE {name}: renewal {client['renewal_date'][:10]} passed "
                  f"({-days} days ago) — broker review, no auto-task")
            overdue += 1
            continue

        # Existing renewal tasks + messages for this client (idempotency).
        try:
            tasks = rest_get(
                key, "mortgage_tasks",
                f"select=id,title,done&client_id=eq.{cid}&kind=eq.follow_up")
            messages = rest_get(
                key, "mortgage_messages",
                f"select=id,kind,status&client_id=eq.{cid}")
        except Exception as e:
            print(f"QUERY_FAIL tasks-msgs {name}: {e}", file=sys.stderr)
            return 1
        task_titles = {t.get("title") for t in tasks if not t.get("done")}
        msg_kinds = {(m.get("kind"), m.get("status")) for m in messages}

        for threshold, lower, kind, title_base in thresholds_for(days):
            title = f"{title_base} — {name}"
            has_task = title in task_titles
            has_msg = any(k == kind and s in ("draft", "approved", "sent")
                          for (k, s) in msg_kinds)
            if has_task and has_msg:
                print(f"SKIP {name} ({threshold}d): task + draft already exist")
                skipped += 1
                continue

            # 30-day urgent rule: only escalate when the client has
            # not replied on WhatsApp in the last 90 days. The inbound
            # fetch is paginated (limit=100 pages, newest first) because
            # the egress proxy truncates large urllib responses — one
            # unpaginated fetch of this table fails deterministically
            # (IncompleteRead mid-body). Pages stop once timestamps fall
            # below the cutoff.
            if threshold == 30:
                cutoff = (datetime.now(timezone.utc) - timedelta(days=90)).isoformat()
                try:
                    inbound = []
                    offset = 0
                    while True:
                        page = rest_get(
                            key, "whatsapp_messages",
                            "select=wa_id,wa_timestamp&direction=eq.in"
                            f"&wa_timestamp=gte.{urllib.parse.quote(cutoff)}"
                            f"&order=wa_timestamp.desc&limit=100&offset={offset}")
                        inbound.extend(page)
                        if len(page) < 100:
                            break
                        oldest = min(str(r.get("wa_timestamp") or "") for r in page)
                        if oldest < cutoff:
                            break
                        offset += 100
                    row = rest_get(
                        key, "mortgage_clients",
                        f"select=phone&id=eq.{cid}")
                    phone = (row[0] or {}).get("phone") if row else None
                except Exception as e:
                    print(f"QUERY_FAIL inbound-30d {name}: {e}", file=sys.stderr)
                    return 1
                if has_recent_reply(inbound, phone, cutoff):
                    print(f"SKIP {name} (30d urgent): client replied recently — broker owns the conversation")
                    skipped += 1
                    continue

            due = renewal_date - timedelta(days=threshold)
            due_str = due.isoformat() if due >= today else today.isoformat()
            body = renewal_body(first, client["renewal_date"][:10],
                                client.get("lender_name"), threshold)
            if not live:
                print(f"DRY-RUN {name} ({threshold}d, renewal in {days}d): would create "
                      f"task {title!r} due {due_str} + draft kind={kind}")
                created_tasks += 1
                created_drafts += 1
                continue
            try:
                if not has_task:
                    rest_post(key, "mortgage_tasks", {
                        "broker_id": client["broker_id"],
                        "client_id": cid,
                        "title": title,
                        "kind": "follow_up",
                        "due_date": due_str,
                        "done": False,
                    })
                    created_tasks += 1
                if not has_msg:
                    rest_post(key, "mortgage_messages", {
                        "broker_id": client["broker_id"],
                        "client_id": cid,
                        "channel": "whatsapp",
                        "kind": kind,
                        "body": body,
                        "status": "draft",
                    })
                    created_drafts += 1
                print(f"LIVE {name} ({threshold}d): task={'created' if not has_task else 'exists'} "
                      f"draft={'created' if not has_msg else 'exists'}")
            except Exception as e:
                print(f"CREATE_FAIL {name} ({threshold}d): {e}", file=sys.stderr)

    if live:
        print(f"live complete: {len(clients)} dated file(s), {overdue} overdue, "
              f"{created_tasks} task(s) created, {created_drafts} draft(s) created, "
              f"{skipped} skipped, 0 sent")
    else:
        print(f"dry-run complete: {len(clients)} dated file(s), {overdue} overdue, "
              f"{created_tasks} task(s) + {created_drafts} draft(s) WOULD be created, "
              f"{skipped} skipped, 0 created, 0 sent — pass --live to create")
    return 0


if __name__ == "__main__":
    sys.exit(main())
