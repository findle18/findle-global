#!/usr/bin/env python3
"""Mortgage message delivery — follow-up + renewal engine Phase 1
(spec §3). Sends APPROVED mortgage_messages rows via the Findle
WhatsApp API number (+1 437-432-0003, display name Findle), signed
as Nidhi from Findle Finance, and logs every send.

THE APPROVAL GATE: this script is the ONLY sender in the system.
The web app contains no send code path at all. This script reads
only rows whose status is 'approved' — a draft can never go out,
and a superseded row can never go out. Approving is a broker tap in
the Outbox; this script never approves anything itself.

DRY-RUN IS THE DEFAULT. Run without flags to see what WOULD be
sent; pass --live to actually send. No cron is enabled for this
script — run it by hand after Nidhi approves messages (or add the
cron line below only on Sam's separate go). The spec's "Nidhi taps
Approve → it sends" is implemented as approve → next delivery run,
because the WhatsApp access token lives only in this VM's connector
store (no token exists in Vercel env or .env.local), so the web app
cannot send synchronously. A future step can wire a token into
Vercel env for one-tap synchronous send.

Channel rules (Meta):
- Inside the 24h window (client messaged in the last 24h, per the
  whatsapp_messages inbox): free-form text goes out.
- Outside the window: free-form is refused — the row is marked
  'failed' with a clear error, NOT silently retried as a template.
  The broker approves the findle_reactivation template instead
  (kind 'template'), which is the approved marketing template.
- Template sends use the Meta-locked body with parameters
  [first name, hook] — the draft's stored body IS that rendered
  text, so what Nidhi approved is exactly what goes out.

TEST-ROW GUARD: a row whose client email uses a reserved example
domain (example.invalid / example.com / .org / .net) or whose name
starts with "Test " is NEVER sent, even with --live — it is
reported TEST-SKIP. Verification runs use --dry-run only.

SMS channel (Phase 2, spec §3 Option B): approved rows with
channel='sms' send via the Twilio Messages API (basic auth, curl).
SMS has no 24h window rule — approved SMS rows send directly. If
the Twilio env (TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN +
TWILIO_FROM_NUMBER) is missing, the row is reported SMS-BLOCKED and
LEFT 'approved' — never failed, never patched — so it sends on the
next run once Sam supplies the token. Every successful SMS send is
backfilled into public.mortgage_sms_messages (direction 'out',
twilio_sid) so the thread view shows both sides.

Every successful send is backfilled into public.whatsapp_messages
(direction 'out', message_type 'text' or 'template', status 'sent')
so the thread view shows both sides, mirroring the Nov 25 campaign
backfill pattern. The mortgage_messages row is then marked 'sent'
with sent_at + the Meta message id (wamid). Failures are marked
'failed' with delivery_error — nothing is dropped silently.

Setup (manual run):
  python3 mortgage_message_delivery.py          # dry-run (default)
  python3 mortgage_message_delivery.py --live   # send approved rows
Cron (NOT enabled — needs Sam's separate go):
  # */5 * * * * cd /home/hatch/workspace/findle-site &&
  #   python3 mortgage_message_delivery.py --live >> /tmp/mortgage-message-delivery.log 2>&1

Exit codes: 0 = run completed (per-row failures are recorded on
the rows and printed); 1 = the Supabase query itself failed.
"""
import json
import os
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

sys.path.insert(0, "/home/hatch/workspace/custom-connectors/custom.legacy-whatsapp/bin")
sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
import wa  # noqa: E402

SUPABASE_URL = "https://dtmgulknjiogxnrcutgl.supabase.co"
PHONE_NUMBER_ID = "1466117356584488"
TEMPLATE_NAME = "findle_reactivation"

# Reserved example domains (RFC 2606) — synthetic test addresses only.
TEST_DOMAINS = ("example.invalid", "example.com", "example.org", "example.net")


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


def rest_patch(key, table, query, patch):
    url = f"{SUPABASE_URL}/rest/v1/{table}?{query}"
    return curl_rest("PATCH", url, key, patch)


def rest_post(key, table, row):
    url = f"{SUPABASE_URL}/rest/v1/{table}"
    rows = curl_rest("POST", url, key, row)
    return rows[0] if rows else None


def phone_key(phone):
    if not phone:
        return None
    digits = "".join(c for c in phone if c.isdigit())
    return digits[-10:] if len(digits) >= 10 else None


def is_test_row(client):
    email = (client.get("email") or "").strip().lower()
    domain = email.rsplit("@", 1)[-1] if "@" in email else ""
    if domain in TEST_DOMAINS:
        return True
    name = f"{client.get('first_name') or ''} {client.get('last_name') or ''}".strip().lower()
    return name.startswith("test ")


def decide_send(kind, window_open):
    """Pure send decision, unit tested (tests/mortgage-message-delivery.test.py):
    - kind 'template' -> send the approved template (the only send
      allowed outside the 24h window).
    - free-form + window open -> send as text.
    - free-form + window closed -> refuse (mark failed); the broker
      approves the reactivation template instead. Never auto-fallback.
    """
    if kind == "template":
        return "template"
    if window_open:
        return "text"
    return "window_closed"


def send_text(to_digits, body):
    data = {
        "messaging_product": "whatsapp",
        "to": "+" + to_digits,
        "type": "text",
        "text": {"body": body, "preview_url": False},
    }
    return wa.api_call("POST", f"{PHONE_NUMBER_ID}/messages", data=data)


def twilio_config():
    """Twilio credentials from env. None when anything is missing —
    the SMS path then reports SMS-BLOCKED and leaves the row
    'approved'. TWILIO_FROM_NUMBER is the name this engine uses;
    TWILIO_PHONE_NUMBER is what the OTP route already reads — accept
    either, prefer the new one. Pure (env read only), unit tested."""
    sid = os.environ.get("TWILIO_ACCOUNT_SID", "").strip()
    token = os.environ.get("TWILIO_AUTH_TOKEN", "").strip()
    from_number = (os.environ.get("TWILIO_FROM_NUMBER")
                   or os.environ.get("TWILIO_PHONE_NUMBER") or "").strip()
    if not sid or not token or not from_number:
        return None
    return {"sid": sid, "token": token, "from": from_number}


def send_sms(cfg, to_digits, body):
    """POST one SMS via the Twilio Messages API (curl, basic auth).
    Returns the Twilio message SID. Raises on transport failure or
    on a response with no SID."""
    url = f"https://api.twilio.com/2010-04-01/Accounts/{cfg['sid']}/Messages.json"
    proc = subprocess.run(
        ["curl", "-s", "-m", "45", "-X", "POST", url,
         "-u", f"{cfg['sid']}:{cfg['token']}",
         "--data-urlencode", f"To=+{to_digits}",
         "--data-urlencode", f"From={cfg['from']}",
         "--data-urlencode", f"Body={body}"],
        capture_output=True, text=True, timeout=60)
    if proc.returncode != 0:
        raise RuntimeError(f"curl to Twilio failed rc={proc.returncode}: {proc.stderr[:200]}")
    resp = json.loads(proc.stdout) if proc.stdout.strip() else {}
    if not isinstance(resp, dict) or "sid" not in resp:
        raise RuntimeError(f"no sid in Twilio response: {json.dumps(resp)[:300]}")
    return resp["sid"]


def send_template(to_digits, first_name, hook):
    data = {
        "messaging_product": "whatsapp",
        "to": "+" + to_digits,
        "type": "template",
        "template": {
            "name": TEMPLATE_NAME,
            "language": {"code": "en_US"},
            "components": [
                {"type": "body", "parameters": [
                    {"type": "text", "text": first_name},
                    {"type": "text", "text": hook},
                ]},
            ],
        },
    }
    return wa.api_call("POST", f"{PHONE_NUMBER_ID}/messages", data=data)


def main():
    live = "--live" in sys.argv[1:]
    try:
        key = get_service_key()
        approved = rest_get(
            key, "mortgage_messages",
            "select=id,client_id,broker_id,channel,kind,body,status,template_name,template_hook,created_at"
            "&status=eq.approved&order=created_at.asc")
        counts = rest_get(
            key, "mortgage_messages",
            "select=status&order=status.asc&limit=1000")
    except Exception as e:
        print(f"QUERY_FAIL: {e}", file=sys.stderr)
        return 1

    by_status = {}
    for r in counts:
        by_status[r.get("status")] = by_status.get(r.get("status"), 0) + 1
    print(f"gate check: {by_status.get('draft', 0)} draft(s) and "
          f"{by_status.get('superseded', 0)} superseded row(s) will NOT be sent — "
          f"only 'approved' rows are eligible ({len(approved)} approved)")

    if not approved:
        print("no approved messages to send")
        return 0

    sent = 0
    failed = 0
    test_skipped = 0
    for row in approved:
        mid = row["id"]
        try:
            clients = rest_get(
                key, "mortgage_clients",
                f"select=id,first_name,last_name,email,phone&id=eq.{row['client_id']}")
            client = clients[0] if clients else None
        except Exception as e:
            print(f"QUERY_FAIL {mid}: {e}", file=sys.stderr)
            return 1
        if not client:
            print(f"FAIL {mid}: client file not found — marking failed")
            if live:
                rest_patch(key, "mortgage_messages", f"id=eq.{mid}",
                           {"status": "failed", "delivery_error": "client file not found"})
            failed += 1
            continue
        name = f"{client.get('first_name') or ''} {client.get('last_name') or ''}".strip() or "(No name recorded)"
        if is_test_row(client):
            print(f"TEST-SKIP {mid} ({name}): synthetic test client — never sent, even with --live")
            test_skipped += 1
            continue
        digits = "".join(c for c in (client.get("phone") or "") if c.isdigit())
        if len(digits) < 10:
            print(f"FAIL {mid} ({name}): no usable phone on file — marking failed")
            if live:
                rest_patch(key, "mortgage_messages", f"id=eq.{mid}",
                           {"status": "failed", "delivery_error": "no usable phone number on the client file"})
            failed += 1
            continue

        # SMS channel (Phase 2): no 24h window rule — approved SMS
        # rows send directly. Twilio not configured -> SMS-BLOCKED:
        # the row stays 'approved' (never failed, never patched) so
        # it sends on the next run once Sam supplies the token.
        if row.get("channel") == "sms":
            cfg = twilio_config()
            body = row.get("body") or ""
            if not live:
                print(f"DRY-RUN {mid} ({name}, kind={row.get('kind')}): would send SMS "
                      f"to +{digits} (Twilio {'configured' if cfg else 'NOT configured — would be SMS-BLOCKED'}): "
                      f"{body[:120]!r}")
                continue
            if not cfg:
                print(f"SMS-BLOCKED {mid} ({name}): Twilio not configured "
                      f"(SID/token/from-number) — row left 'approved', not failed")
                continue
            try:
                sms_sid = send_sms(cfg, digits, body)
            except Exception as e:
                err = f"Twilio send failed: {e}"[:500]
                print(f"FAIL {mid} ({name}): {err}", file=sys.stderr)
                rest_patch(key, "mortgage_messages", f"id=eq.{mid}",
                           {"status": "failed", "delivery_error": err})
                failed += 1
                continue
            now_iso = datetime.now(timezone.utc).isoformat()
            rest_patch(key, "mortgage_messages", f"id=eq.{mid}",
                       {"status": "sent", "sent_at": now_iso})
            rest_post(key, "mortgage_sms_messages", {
                "broker_id": row["broker_id"],
                "client_id": row["client_id"],
                "phone": "+" + digits,
                "direction": "out",
                "body": body,
                "twilio_sid": sms_sid,
            })
            print(f"SENT {mid} ({name}): sms sid={sms_sid}")
            sent += 1
            continue

        # 24h free-form window: last inbound message from this number.
        # Fetched newest-first, capped at 100 rows: the window only
        # needs the last day, and the egress proxy truncates large
        # urllib responses (an unpaginated fetch of this table fails
        # deterministically with IncompleteRead mid-body).
        try:
            inbound = rest_get(
                key, "whatsapp_messages",
                "select=wa_id,wa_timestamp&direction=eq.in"
                "&order=wa_timestamp.desc&limit=100")
        except Exception as e:
            print(f"QUERY_FAIL {mid}: {e}", file=sys.stderr)
            return 1
        ckey = phone_key(client.get("phone"))
        cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
        window_open = any(
            phone_key(r.get("wa_id")) == ckey
            and datetime.fromisoformat(str(r.get("wa_timestamp")).replace("Z", "+00:00")) >= cutoff
            for r in inbound
        ) if ckey else False

        decision = decide_send(row.get("kind"), window_open)
        body = row.get("body") or ""
        if not live:
            mode = {
                "template": "template",
                "text": "text (window open)",
                "window_closed": "text (WINDOW CLOSED — would fail)",
            }[decision]
            print(f"DRY-RUN {mid} ({name}, kind={row.get('kind')}): would send {mode} "
                  f"to +{digits}: {body[:120]!r}")
            continue

        # Live: the decision is the only send path — template rows send
        # as the template; free-form rows send only inside the window;
        # a closed window marks the row failed (never auto-fallback).
        try:
            if decision == "template":
                hook = row.get("template_hook") or "your mortgage"
                resp = send_template(digits, (client.get("first_name") or "").strip() or "there", hook)
                msg_type = "template"
            elif decision == "text":
                resp = send_text(digits, body)
                msg_type = "text"
            else:
                err = ("outside the 24h free-form window — free-form cannot send; "
                       "approve the reactivation template instead")
                print(f"FAIL {mid} ({name}): {err}")
                rest_patch(key, "mortgage_messages", f"id=eq.{mid}",
                           {"status": "failed", "delivery_error": err})
                failed += 1
                continue
        except Exception as e:
            err = f"Meta send failed: {e}"[:500]
            print(f"FAIL {mid} ({name}): {err}", file=sys.stderr)
            rest_patch(key, "mortgage_messages", f"id=eq.{mid}",
                       {"status": "failed", "delivery_error": err})
            failed += 1
            continue

        wamid = ((resp.get("messages") or [{}])[0].get("id")) if isinstance(resp, dict) else None
        if not wamid:
            err = f"no message id in Meta response: {json.dumps(resp)[:300]}"
            print(f"FAIL {mid} ({name}): {err}", file=sys.stderr)
            rest_patch(key, "mortgage_messages", f"id=eq.{mid}",
                       {"status": "failed", "delivery_error": err[:500]})
            failed += 1
            continue
        now_iso = datetime.now(timezone.utc).isoformat()
        rest_patch(key, "mortgage_messages", f"id=eq.{mid}",
                   {"status": "sent", "sent_at": now_iso, "wa_message_id": wamid})
        rest_post(key, "whatsapp_messages", {
            "wa_message_id": wamid,
            "direction": "out",
            "wa_id": digits,
            "contact_name": name,
            "body": body,
            "message_type": msg_type,
            "status": "sent",
            "wa_timestamp": now_iso,
        })
        print(f"SENT {mid} ({name}): {msg_type} wamid={wamid}")
        sent += 1

    if live:
        print(f"live complete: sent={sent} failed={failed} test_skipped={test_skipped}")
    else:
        print(f"dry-run complete: {len(approved)} approved row(s) checked, 0 sent, 0 patched — pass --live to send")
    return 0


if __name__ == "__main__":
    sys.exit(main())
