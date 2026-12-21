#!/usr/bin/env python3
"""Mortgage reactivation generator — follow-up + renewal engine
Phases 2 + 3 (spec §5 review, §6 birthday/annual). Creates
mortgage_messages DRAFTS (channel whatsapp) for funded clients due a
review ask, clients whose birthday is today, and clients whose
closing anniversary is today. It NEVER sends anything: every message
it creates is a draft in the Outbox until Nidhi approves the exact
text.

DRY-RUN IS THE DEFAULT. Run without flags to see what WOULD be
created; pass --live to actually create rows. No cron is enabled for
this script — run it by hand (or add the cron line below only on
Sam's separate go).

Three passes, in this run order (the order matters for the cadence
rule — birthday runs before annual):
- REVIEW (§5): stage 'funded', funded_at at least 7 days ago,
  marketing_consent = true, review_asked_at IS NULL,
  review_skipped = false. One ask per funded file, never repeated
  (review_asked_at is stamped on create). If the broker has no
  review_url on file the pass is BLOCKED for that broker and creates
  NOTHING — the review link is never invented and never pointed
  anywhere else. Draft copy mirrors lib/mortgage-drafts.ts
  draftReviewAsk (no-link variant when there is no URL — but that
  variant is unreachable while the pass is blocked; it exists for
  the frontend's manual drafts).
- BIRTHDAY (§6): date_of_birth month/day == today,
  marketing_consent = true, birthday_draft_year != current year.
  One per year (birthday_draft_year is stamped on create).
- ANNUAL (§6): closing_date month/day == today,
  marketing_consent = true, annual_draft_year != current year.
  One per year (annual_draft_year is stamped on create).

CADENCE RULE (§6, hard): max one marketing touch per client per
calendar month. If a marketing draft (kind review / birthday /
annual, status draft / approved / sent) already exists for that
client created this month, the other touches are skipped with a
CADENCE-SKIP line. Birthday and annual in the same month: the
earlier one in run order (birthday first) wins.

Re-runs are idempotent via the year stamps + review_asked_at.

TEST ROWS: mortgage_messages is not read by any cron, so test rows
here cannot trigger a send. Test client rows created for
verification are deleted in the same task run, immediately after
verification (plus their drafts).

Setup (manual run):
  python3 mortgage_reactivation_generator.py            # dry-run (default)
  python3 mortgage_reactivation_generator.py --live     # create drafts
Cron (NOT enabled — needs Sam's separate go):
  # 0 8 * * * cd /home/hatch/workspace/findle-site &&
  #   python3 mortgage_reactivation_generator.py --live >> /tmp/mortgage-reactivation-generator.log 2>&1

Exit codes: 0 = run completed (per-client skips are printed, not
errors); 1 = the Supabase query itself failed.
"""
import json
import subprocess
import sys
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

SUPABASE_URL = "https://dtmgulknjiogxnrcutgl.supabase.co"
TORONTO = ZoneInfo("America/Toronto")
REVIEW_MIN_DAYS_FUNDED = 7
MARKETING_KINDS = ("review", "birthday", "annual")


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
    """Supabase REST call via curl (subprocess) — same helper as
    mortgage_renewal_generator.py: curl has been 100% reliable
    through the egress proxy where urllib intermittently drops
    connections. Retries on transport failure; HTTP errors are not
    retried. Returns the parsed JSON body (or None for an empty body)."""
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


def rest_patch(key, table, query, patch):
    url = f"{SUPABASE_URL}/rest/v1/{table}?{query}"
    return curl_rest("PATCH", url, key, patch)


def _month_day(iso_date):
    """(month, day) of a YYYY-MM-DD (or timestamptz) value, or None."""
    if not iso_date:
        return None
    try:
        parts = str(iso_date)[:10].split("-")
        return (int(parts[1]), int(parts[2]))
    except (ValueError, IndexError):
        return None


def is_birthday_today(dob_iso, today):
    """True when date_of_birth falls on today's month/day. Pure, so it
    is unit tested (tests/mortgage-reactivation-generator.test.py)."""
    md = _month_day(dob_iso)
    return md == (today.month, today.day) if md else False


def is_anniversary_today(date_iso, today):
    """True when a date (closing_date) falls on today's month/day."""
    md = _month_day(date_iso)
    return md == (today.month, today.day) if md else False


def funded_long_enough(funded_at_iso, today, min_days=REVIEW_MIN_DAYS_FUNDED):
    """True when the funding date is at least `min_days` before today.
    funded_at is a timestamptz; only its calendar date is compared."""
    if not funded_at_iso:
        return False
    try:
        funded = date.fromisoformat(str(funded_at_iso)[:10])
    except ValueError:
        return False
    return (today - funded).days >= min_days


def touched_this_month(messages, year, month):
    """Cadence rule (§6), pure: True when any live (draft / approved /
    sent) marketing-touch message was created in the given YYYY-MM.
    Mirrors lib/mortgage-messages.ts hasMarketingTouchThisMonth — the
    month is taken from the created_at timestamp's own YYYY-MM prefix
    (UTC, as stored), compared with the run's YYYY-MM. Keep the two
    in step."""
    prefix = f"{year}-{month:02d}"
    return any(
        m.get("kind") in MARKETING_KINDS
        and m.get("status") in ("draft", "approved", "sent")
        and str(m.get("created_at") or "")[:7] == prefix
        for m in messages
    )


def _sign_off(booking_url):
    """Mirror of the signOff helper in lib/mortgage-drafts.ts."""
    book = f" Grab a time here: {booking_url}" if booking_url else ""
    return f" — Nidhi, Findle Finance.{book}"


def review_body(first, review_url, booking_url=None):
    """Mirror of lib/mortgage-drafts.ts draftReviewAsk. When
    review_url is None/empty the body contains NO link — it asks the
    client to reply and Nidhi will send the link."""
    name = (first or "").strip() or "there"
    link = (review_url or "").strip()
    if not link:
        return (
            f"Hi {name}, it's Nidhi from Findle Finance. It's been a week since your mortgage funded "
            f"— thank you for trusting me with it. "
            f"If you have a moment, would you share a few words about your experience? "
            f"Just reply to this message and I'll send you the link — it only takes a minute, "
            f"and it means a lot.{_sign_off(booking_url)}"
        )
    return (
        f"Hi {name}, it's Nidhi from Findle Finance. It's been a week since your mortgage funded "
        f"— thank you for trusting me with it. "
        f"If you have a moment, would you share a few words about your experience? "
        f"Here's the link: {link} — it only takes a minute, and it means a lot.{_sign_off(booking_url)}"
    )


def birthday_body(first, booking_url=None):
    """Mirror of lib/mortgage-drafts.ts draftBirthday."""
    name = (first or "").strip() or "there"
    return (
        f"Hi {name}, it's Nidhi from Findle Finance. Happy birthday! Wishing you a wonderful year ahead — "
        f"and if anything changes on the mortgage side this year, I'm one message away.{_sign_off(booking_url)}"
    )


def annual_body(first, booking_url=None):
    """Mirror of lib/mortgage-drafts.ts draftAnnualCheckIn."""
    name = (first or "").strip() or "there"
    return (
        f"Hi {name}, it's Nidhi from Findle Finance. It's been a year since you closed on your home "
        f"— happy anniversary! "
        f"Anything changed on the mortgage side — income, plans, or just questions? "
        f"Happy to take a quick look if it would help.{_sign_off(booking_url)}"
    )


def main():
    live = "--live" in sys.argv[1:]
    try:
        key = get_service_key()
        brokers = rest_get(
            key, "mortgage_brokers",
            "select=id,display_name,review_url,booking_url&status=eq.active")
        clients = rest_get(
            key, "mortgage_clients",
            "select=id,broker_id,first_name,last_name,stage,funded_at,date_of_birth,"
            "closing_date,review_asked_at,review_skipped,birthday_draft_year,"
            "annual_draft_year&marketing_consent=eq.true&order=created_at.asc")
    except Exception as e:
        print(f"QUERY_FAIL: {e}", file=sys.stderr)
        return 1

    broker_by_id = {b["id"]: b for b in brokers}
    today = datetime.now(TORONTO).date()
    month_prefix = f"{today.year}-{today.month:02d}"
    created = 0
    skipped = 0
    blocked_brokers = set()
    # Clients already given a marketing touch by THIS run (cadence).
    touched_in_run = set()

    def client_messages(cid):
        return rest_get(
            key, "mortgage_messages",
            f"select=id,kind,status,created_at&client_id=eq.{cid}")

    def create_draft(client, kind, body, stamp):
        """Create the draft (+ stamp the client row in --live). In
        dry-run, print only. `stamp` is the idempotency patch
        (review_asked_at / birthday_draft_year / annual_draft_year)."""
        nonlocal created
        name = f"{(client.get('first_name') or '').strip()} {(client.get('last_name') or '').strip()}".strip() or "(No name recorded)"
        if not live:
            print(f"DRY-RUN {name} ({kind}): would create draft + stamp {stamp}")
            created += 1
            return
        rest_post(key, "mortgage_messages", {
            "broker_id": client["broker_id"],
            "client_id": client["id"],
            "channel": "whatsapp",
            "kind": kind,
            "body": body,
            "status": "draft",
        })
        rest_patch(key, "mortgage_clients", f"id=eq.{client['id']}", stamp)
        print(f"LIVE {name} ({kind}): draft created + stamp {stamp}")
        created += 1

    # -- REVIEW pass ---------------------------------------------------
    for client in clients:
        if client.get("stage") != "funded":
            continue
        if not funded_long_enough(client.get("funded_at"), today):
            continue
        if client.get("review_asked_at"):
            continue
        if client.get("review_skipped") is True:
            continue
        broker = broker_by_id.get(client.get("broker_id") or "")
        review_url = (broker or {}).get("review_url") if broker else None
        if not (review_url or "").strip():
            if broker and broker["id"] not in blocked_brokers:
                blocked_brokers.add(broker["id"])
                print(f"BLOCKED review engine blocked: no review link on file "
                      f"(broker {broker.get('display_name') or broker['id']}) — "
                      f"no review drafts created for this broker")
            continue
        name = f"{(client.get('first_name') or '').strip()} {(client.get('last_name') or '').strip()}".strip() or "(No name recorded)"
        try:
            messages = client_messages(client["id"])
        except Exception as e:
            print(f"QUERY_FAIL messages {name}: {e}", file=sys.stderr)
            return 1
        if any(m.get("kind") == "review" and m.get("status") in ("draft", "approved", "sent")
               for m in messages):
            print(f"SKIP {name} (review): review draft already exists")
            skipped += 1
            continue
        if touched_this_month(messages, today.year, today.month) or client["id"] in touched_in_run:
            print(f"CADENCE-SKIP {name} (review): marketing touch already sent this month ({month_prefix})")
            skipped += 1
            continue
        create_draft(
            client, "review",
            review_body(client.get("first_name"), review_url,
                        (broker or {}).get("booking_url")),
            {"review_asked_at": datetime.now(TORONTO).isoformat()},
        )
        touched_in_run.add(client["id"])

    # -- BIRTHDAY pass -------------------------------------------------
    for client in clients:
        if not is_birthday_today(client.get("date_of_birth"), today):
            continue
        if client.get("birthday_draft_year") == today.year:
            continue
        name = f"{(client.get('first_name') or '').strip()} {(client.get('last_name') or '').strip()}".strip() or "(No name recorded)"
        try:
            messages = client_messages(client["id"])
        except Exception as e:
            print(f"QUERY_FAIL messages {name}: {e}", file=sys.stderr)
            return 1
        if touched_this_month(messages, today.year, today.month) or client["id"] in touched_in_run:
            print(f"CADENCE-SKIP {name} (birthday): marketing touch already sent this month ({month_prefix})")
            skipped += 1
            continue
        broker = broker_by_id.get(client.get("broker_id") or "")
        create_draft(
            client, "birthday",
            birthday_body(client.get("first_name"),
                          (broker or {}).get("booking_url") if broker else None),
            {"birthday_draft_year": today.year},
        )
        touched_in_run.add(client["id"])

    # -- ANNUAL pass ---------------------------------------------------
    for client in clients:
        if not is_anniversary_today(client.get("closing_date"), today):
            continue
        if client.get("annual_draft_year") == today.year:
            continue
        name = f"{(client.get('first_name') or '').strip()} {(client.get('last_name') or '').strip()}".strip() or "(No name recorded)"
        try:
            messages = client_messages(client["id"])
        except Exception as e:
            print(f"QUERY_FAIL messages {name}: {e}", file=sys.stderr)
            return 1
        if touched_this_month(messages, today.year, today.month) or client["id"] in touched_in_run:
            print(f"CADENCE-SKIP {name} (annual): marketing touch already sent this month ({month_prefix})")
            skipped += 1
            continue
        broker = broker_by_id.get(client.get("broker_id") or "")
        create_draft(
            client, "annual",
            annual_body(client.get("first_name"),
                        (broker or {}).get("booking_url") if broker else None),
            {"annual_draft_year": today.year},
        )
        touched_in_run.add(client["id"])

    if live:
        print(f"live complete: {len(clients)} consenting file(s), {created} draft(s) created, "
              f"{skipped} skipped, {len(blocked_brokers)} broker(s) blocked (no review link), 0 sent")
    else:
        print(f"dry-run complete: {len(clients)} consenting file(s), {created} draft(s) WOULD be created, "
              f"{skipped} skipped, {len(blocked_brokers)} broker(s) blocked (no review link), "
              f"0 created, 0 sent — pass --live to create")
    return 0


if __name__ == "__main__":
    sys.exit(main())
