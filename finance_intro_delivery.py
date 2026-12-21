#!/usr/bin/env python3
"""Findle Finance intro-request delivery — emails received mortgage
introductions to the licensed provider (Nidhi Sharma, Mortgage Alliance)
and records the delivery state on the row.

Runs via cron every 15 minutes (same cadence as lead-notify.py).
Modelled on lead-notify.py: same service-key lookup (sb_api.py), same
Gmail CLI invocation (hatch_gws_cli gmail +send).

PERMITTED FIELDS ONLY (lib/finance-provider.ts / intro-requests route):
name, email, phone, mortgage-service label, property-type label, project
reference (when stored — the form does not store one on the intro row,
so the line is omitted rather than invented), consent record
(consent_at + disclosure version + consent version), submission id.
NO financial details, scenarios, or chat history anywhere in the email
(subject, body, or headers).

DELIVERY STATES (honest, never silent):
- received  -> the job picks it up, sends ONE email, PATCHes 'delivered'
               (+ delivered_at). A row already 'delivered' or 'failed' is
               never re-sent (query + status guard both enforce this).
- failed    -> send error: PATCH status 'failed' + delivery_error with
               the error text, so the row stays visible for retry/inspection
               in /admin/finance. Nothing is dropped silently.
- The job only touches recipient='mortgage-alliance' rows. General
  enquiries (recipient='general-enquiry') go to a Findle Expert, never
  to the provider.

TEST ROWS: a row whose contact email uses a reserved example domain
(example.invalid / example.com / .org / .net) or whose name starts with
"Test " is synthetic. Its email is marked TEST prominently in the
subject AND as the first body line, so a test send can never be
mistaken for a real introduction.

Exit codes: 0 = run completed (per-row failures are recorded on the
rows and printed); 1 = the Supabase query itself failed.
"""
import json
import os
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

SUPABASE_URL = "https://dtmgulknjiogxnrcutgl.supabase.co"
# Intro delivery recipient per Sam (Nov 28, 2026): finance@findle.global.
PROVIDER_EMAIL = "finance@findle.global"
PROVIDER_NAME = "Nidhi Sharma, Mortgage Agent Level 2, Mortgage Alliance"
# Sends from the Findle mailbox (connect@findle.global), NOT Sam's personal
# realty@ — switched Nov 9, 2026 at Sam's direction; verified live with a
# test send from this account id.
CONNECT_ACCOUNT_ID = "e81b007b18834ce1a5859946b5f3fc40"

# Columns the job is allowed to read. Nothing else is ever put in an email.
PERMITTED_COLUMNS = [
    "id",
    "submission_id",
    "contact_name",
    "contact_email",
    "contact_phone",
    "service",
    "property_type",
    "contact_consent",
    "marketing_consent",
    "consent_at",
    "consent_version",
    "disclosure_version",
    "status",
    "created_at",
    "project_slug",
    "project_title",
    "source",
    "delivery_attempts",
    "buyer_confirmation_status",
]

# Reserved example domains (RFC 2606) — synthetic test addresses only.
TEST_DOMAINS = ("example.invalid", "example.com", "example.org", "example.net")

# Words that must never appear in a delivery email. The payload builder
# only ever emits permitted fields, so this is a belt-and-braces guard:
# if a future field ever carried one, the send is refused, not sent.
FORBIDDEN_WORDS = (
    "mortgage amount", "down payment", "monthly payment", "interest rate",
    "purchase price", "closing cash", "deposit schedule", "chat transcript",
)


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


def is_test_row(row):
    """True when the row is synthetic test data (reserved example domain
    or a name starting with 'Test '). Test rows get TEST-marked mail."""
    email = (row.get("contact_email") or "").strip().lower()
    domain = email.rsplit("@", 1)[-1] if "@" in email else ""
    if domain in TEST_DOMAINS:
        return True
    name = (row.get("contact_name") or "").strip().lower()
    return name.startswith("test ")


def build_intro_email(row):
    """Build (subject, body) for one intro request from permitted fields
    only. Raises ValueError when a required permitted field is missing
    or the payload trips the forbidden-words guard."""
    name = (row.get("contact_name") or "").strip()
    email = (row.get("contact_email") or "").strip()
    phone = (row.get("contact_phone") or "").strip()
    service = (row.get("service") or "Purchase").strip()
    property_type = (row.get("property_type") or "residential").strip()
    if not email or "@" not in email:
        raise ValueError("missing contact email — cannot forward an introduction without one")
    if not name:
        raise ValueError("missing contact name")

    test = is_test_row(row)
    subject = (
        "[TEST] Findle Finance introduction request — please ignore"
        if test else
        f"Findle Finance introduction request — {service} ({property_type})"
    )
    lines = []
    if test:
        lines.append("TEST — please ignore this message.")
        lines.append("")
    lines.append(
        f"A buyer on findle.global asked for a mortgage introduction "
        f"({service}, {property_type}) and consented to be contacted."
    )
    lines.append("")
    lines.append(f"Name: {name}")
    lines.append(f"Email: {email}")
    lines.append(f"Phone: {phone or '-'}")
    lines.append(f"Service: {service}")
    lines.append(f"Property type: {property_type}")
    lines.append(f"Project: {(row.get('project_title') or '-').strip()}")
    lines.append(f"Source: {(row.get('source') or 'Findle Finance').strip()}")
    lines.append("")
    lines.append("Consent record:")
    lines.append(f"  Service-contact consent: {'yes' if row.get('contact_consent') else 'no'}")
    lines.append(f"  Marketing opt-in: {'yes' if row.get('marketing_consent') else 'no'}")
    lines.append(f"  Consent given at: {row.get('consent_at') or '-'}")
    lines.append(f"  Disclosure version: {row.get('disclosure_version') or '-'}")
    lines.append(f"  Consent version: {row.get('consent_version') or '-'}")
    lines.append(f"  Submission id: {row.get('submission_id') or '-'}")
    lines.append("")
    lines.append(
        "Only the contact details above were shared — no financial "
        "details, scenarios or chat history."
    )
    lines.append("")
    lines.append("Findle Finance · Sam Sharma Realty")
    body = "\n".join(lines)

    lowered = body.lower()
    for word in FORBIDDEN_WORDS:
        if word in lowered:
            raise ValueError(f"payload tripped forbidden-words guard: {word}")
    return subject, body, test


def send_email(subject, body):
    """Send one email via the Gmail CLI. Returns (ok, error_text).
    NOTE (2026-11-06, verified): the CLI can time out client-side AFTER
    Gmail has accepted the send. A timeout therefore means "delivery
    state unknown", never "definitely not sent" — callers must record
    that explicitly and never blindly re-send."""
    result = subprocess.run(
        ["/opt/hatch/bin/hatch_gws_cli", "gmail",
         "--account", CONNECT_ACCOUNT_ID, "+send",
         "--to", PROVIDER_EMAIL, "--subject", subject, "--body", body],
        capture_output=True, text=True, timeout=120)
    if result.returncode != 0:
        return False, (result.stderr or result.stdout or "gmail send failed")[:300]
    return True, ""


def build_buyer_confirmation(row):
    """Buyer confirmation: contact/project/source only, no financials."""
    name = (row.get("contact_name") or "").strip()
    email = (row.get("contact_email") or "").strip()
    if not email or "@" not in email:
        raise ValueError("missing contact email")
    first = name.split()[0] if name else "there"
    project = (row.get("project_title") or "").strip()
    subject = "Your Findle Finance request is received"
    if is_test_row(row):
        subject = "[TEST] " + subject
    body = "\n".join([
        f"Hi {first},",
        "",
        f"Your mortgage introduction request{' for ' + project if project else ''} is received.",
        "Nidhi Sharma, Mortgage Agent Level 2 at Mortgage Alliance Company of Canada Inc. "
        "(FSRA Brokerage Licence #10530), will contact you about next steps.",
        "",
        "This was not a mortgage application and implies no approval.",
        "Questions: 437-580-0999",
    ])
    return subject, body


def send_buyer_email(row):
    subject, body = build_buyer_confirmation(row)
    result = subprocess.run(
        ["/opt/hatch/bin/hatch_gws_cli", "gmail",
         "--account", CONNECT_ACCOUNT_ID, "+send",
         "--to", row["contact_email"], "--subject", subject, "--body", body],
        capture_output=True, text=True, timeout=120)
    if result.returncode != 0:
        return False, (result.stderr or result.stdout or "gmail send failed")[:300]
    return True, ""


def patch_row(key, submission_id, patch):
    """PATCH one intro row, guarded to only flip rows still 'received'.
    Returns True on success."""
    url = (
        f"{SUPABASE_URL}/rest/v1/finance_intro_requests"
        f"?submission_id=eq.{urllib.parse.quote(submission_id, safe='')}"
        f"&status=eq.received"
    )
    req = urllib.request.Request(
        url,
        data=json.dumps(patch).encode(),
        method="PATCH",
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "Prefer": "return=representation",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            rows = json.loads(resp.read())
        return len(rows) == 1
    except Exception as e:
        print(f"PATCH_FAIL {submission_id}: {e}", file=sys.stderr)
        return False


def process_pending_rows(rows, send_fn, patch_fn, now_iso, buyer_send_fn=None):
    """Core delivery loop, driven by injectable send/patch functions so
    tests can exercise it without sending mail or touching Supabase.
    Returns {'delivered': [...], 'failed': [...], 'skipped': [...]}
    of submission ids. Never re-sends a row that is not 'received'."""
    outcome = {"delivered": [], "failed": [], "skipped": []}
    for row in rows:
        sid = row.get("submission_id") or "?"
        if row.get("status") != "received":
            outcome["skipped"].append(sid)
            continue
        attempts = int(row.get("delivery_attempts") or 0) + 1
        # Buyer confirmation fallback: only when still queued. A buyer
        # failure is recorded on the row but never blocks provider delivery.
        buyer_patch = {}
        if buyer_send_fn is not None and row.get("buyer_confirmation_status") in (None, "queued"):
            try:
                buyer_ok, buyer_err = buyer_send_fn(row)
            except Exception as e:
                buyer_ok, buyer_err = False, str(e)[:300]
            buyer_patch = {
                "buyer_confirmation_status": "sent" if buyer_ok else "failed",
                "buyer_confirmation_at": now_iso if buyer_ok else None,
                "buyer_confirmation_error": None if buyer_ok else buyer_err[:300],
            }
        try:
            subject, body, _test = build_intro_email(row)
        except ValueError as e:
            patch_fn(sid, {"status": "failed", "delivery_error": str(e)[:500],
                           "delivery_attempts": attempts,
                           "last_delivery_attempt_at": now_iso, **buyer_patch})
            outcome["failed"].append(sid)
            continue
        try:
            ok, err = send_fn(subject, body)
        except Exception as e:
            # Send raised (e.g. CLI timeout AFTER Gmail accepted the
            # message): delivery state is UNKNOWN. Mark failed with an
            # explicit note so a human verifies in Sent before any
            # resend — never leave it 'received' to be auto re-sent.
            patch_fn(sid, {
                "status": "failed",
                "delivery_attempts": attempts,
                "last_delivery_attempt_at": now_iso,
                **buyer_patch,
                "delivery_error": (
                    "send raised before confirmation — delivery state "
                    f"unknown, verify in Sent before resending: {e}"[:500]
                ),
            })
            outcome["failed"].append(sid)
            continue
        if ok:
            if patch_fn(sid, {"status": "delivered", "delivered_at": now_iso,
                              "delivery_error": None,
                              "delivery_attempts": attempts,
                              "last_delivery_attempt_at": now_iso,
                              **buyer_patch}):
                outcome["delivered"].append(sid)
            else:
                # Email went out but the state flip failed — record it as
                # failed with an explicit note so the row is inspected,
                # not silently left 'received' to be re-sent.
                patch_fn(sid, {"status": "failed",
                               "delivery_attempts": attempts,
                               "last_delivery_attempt_at": now_iso,
                               **buyer_patch,
                               "delivery_error": "email sent but delivered-state PATCH failed; verify before resending"})
                outcome["failed"].append(sid)
        else:
            patch_fn(sid, {"status": "failed", "delivery_error": err[:500],
                           "delivery_attempts": attempts,
                           "last_delivery_attempt_at": now_iso, **buyer_patch})
            outcome["failed"].append(sid)
    return outcome


def fetch_pending_rows(key):
    url = (
        f"{SUPABASE_URL}/rest/v1/finance_intro_requests"
        f"?select={','.join(PERMITTED_COLUMNS)}"
        f"&status=eq.received&recipient=eq.mortgage-alliance"
        f"&order=created_at.asc"
    )
    req = urllib.request.Request(url, headers={
        "apikey": key, "Authorization": f"Bearer {key}"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read())


def main():
    dry_run = "--dry-run" in sys.argv[1:]
    try:
        key = get_service_key()
        rows = fetch_pending_rows(key)
    except Exception as e:
        print(f"QUERY_FAIL: {e}", file=sys.stderr)
        return 1

    if not rows:
        print("no pending intro requests")
        return 0

    if dry_run:
        # SAFE-PROCESS TEST MODE (added 2026-11-10 after the Phase E
        # incident): validate every pending row's payload and report
        # what WOULD be sent — never send mail, never PATCH a row.
        # The cron runs without this flag, so live behaviour is unchanged.
        for row in rows:
            sid = row.get("submission_id") or "?"
            try:
                subject, _body, test = build_intro_email(row)
            except ValueError as e:
                print(f"DRY-RUN {sid}: payload INVALID — {e}")
                continue
            print(f"DRY-RUN {sid}: would send "
                  f"{'[TEST] ' if test else ''}subject={subject!r} "
                  f"to {PROVIDER_EMAIL} (no mail sent, no row patched)")
        print(f"dry-run complete: {len(rows)} pending row(s), 0 sent, 0 patched")
        return 0

    now_iso = datetime.now(timezone.utc).isoformat()
    outcome = process_pending_rows(
        rows,
        send_fn=send_email,
        buyer_send_fn=send_buyer_email,
        patch_fn=lambda sid, patch: patch_row(key, sid, patch),
        now_iso=now_iso,
    )
    print(
        f"delivered={len(outcome['delivered'])} "
        f"failed={len(outcome['failed'])} "
        f"skipped={len(outcome['skipped'])}"
    )
    for sid in outcome["delivered"]:
        print(f"delivered {sid}")
    for sid in outcome["failed"]:
        print(f"failed {sid} (see delivery_error on the row)", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
