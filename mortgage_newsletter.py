#!/usr/bin/env python3
"""Mortgage newsletter — follow-up + renewal engine Phase 3
(spec §6). Drafts a monthly newsletter edition and, once the broker
has approved it, sends it by email to consenting clients.

DRY-RUN IS THE DEFAULT for --send. --draft without --live only
prints what would be created. NOTHING sends unless BOTH --send and
--live are passed, AND the edition is 'approved' — a draft edition
is NEVER sent (the script refuses with a clear error). No cron is
enabled for this script — run it by hand (or add the cron line below
only on Sam's separate go).

Modelled on weekly_digest.py: same service-key lookup (sb_api.py),
same Gmail CLI invocation (hatch_gws_cli gmail +send), same HMAC
unsubscribe token pattern (mirrored in
lib/mortgage-newsletter.ts — domain 'findle-mortgage-unsubscribe-v1',
token binds one client to one edition). Sends from
connect@findle.global, NOT Sam's personal realty@. One email per
recipient, each carrying its own per-client unsubscribe link.

Recipients: mortgage_clients with marketing_consent = true and an
email on file, for the broker. Test/example addresses are skipped,
never mailed. --send --live with zero recipients is a no-op (the
edition is left 'approved' so it can send later).

SAFETY (same as weekly_digest.py): the Gmail CLI can time out
client-side AFTER Gmail has accepted the send. A timeout therefore
means 'delivery state unknown', never 'definitely not sent' — those
recipients are reported UNKNOWN and must be checked in Sent before
any resend; the edition is still marked 'sent' so a re-run can never
double-send the same edition.

Usage:
  python3 mortgage_newsletter.py --draft --subject X --market-note Y [--launch-ref Z] [--body B]
  python3 mortgage_newsletter.py --draft --subject X --market-note Y --live
  python3 mortgage_newsletter.py --send <edition-id>            # dry-run: list recipients + render
  python3 mortgage_newsletter.py --send <edition-id> --live     # send (approved editions only)
  [--broker-id <uuid>] pins the broker; otherwise the single active
  broker is used (today: Nidhi Sharma, finance@findle.global).

Exit codes: 0 = run completed (per-recipient failures are printed);
1 = bad arguments, the edition was not found, or the Supabase query
itself failed; 2 = refused (edition not approved for send).
"""
import base64
import hashlib
import hmac as hmac_mod
import html as html_mod
import json
import subprocess
import sys
from datetime import datetime, timezone

SUPABASE_URL = "https://dtmgulknjiogxnrcutgl.supabase.co"
SITE_URL = "https://www.findle.global"
# Sends from the Findle mailbox (connect@findle.global), NOT Sam's
# personal realty@ — same sender as the finance-intro delivery and
# the weekly digest.
CONNECT_ACCOUNT_ID = "e81b007b18834ce1a5859946b5f3fc40"

# Reserved example domains (RFC 2606) — synthetic test addresses only.
TEST_DOMAINS = ("example.invalid", "example.com", "example.org", "example.net")

# Token construction — MUST match lib/mortgage-newsletter.ts exactly.
TOKEN_DOMAIN = "findle-mortgage-unsubscribe-v1"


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
    mortgage_renewal_generator.py. Retries on transport failure;
    HTTP errors are not retried."""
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


def derive_key(service_key):
    """Domain-separated HMAC key — identical to lib/mortgage-newsletter.ts."""
    return hashlib.sha256(f"{TOKEN_DOMAIN}:{service_key}".encode()).hexdigest()


def make_unsubscribe_token(service_key, client_id, edition_id):
    derived = derive_key(service_key)
    payload = f"{client_id}:{edition_id}"
    sig = hmac_mod.new(derived.encode(), payload.encode(), hashlib.sha256).hexdigest()
    raw = f"{payload}:{sig}"
    return base64.urlsafe_b64encode(raw.encode()).decode().rstrip("=")


def unsubscribe_url(service_key, client_id, edition_id):
    token = make_unsubscribe_token(service_key, client_id, edition_id)
    return f"{SITE_URL}/finance/unsubscribe?token={token}"


def verify_unsubscribe_token(service_key, token):
    """Mirror of lib/mortgage-newsletter.ts verify — returns
    (client_id, edition_id) or None. Pure; unit tested."""
    try:
        padded = token + "=" * (-len(token) % 4)
        raw = base64.urlsafe_b64decode(padded.encode()).decode()
    except Exception:
        return None
    parts = raw.split(":")
    if len(parts) != 3:
        return None
    client_id, edition_id, sig = parts
    if not client_id or not edition_id or len(sig) != 64:
        return None
    try:
        int(sig, 16)
    except ValueError:
        return None
    derived = derive_key(service_key)
    expected = hmac_mod.new(
        derived.encode(), f"{client_id}:{edition_id}".encode(),
        hashlib.sha256).hexdigest()
    if not hmac_mod.compare_digest(sig, expected):
        return None
    return (client_id, edition_id)


def split_recipients(recipients):
    """Split a recipient list into (mailable, test_skipped): test /
    example addresses are never mailed. Pure; unit tested."""
    mailable = [r for r in recipients if not is_test_email(r.get("email"))]
    skipped = [r for r in recipients if is_test_email(r.get("email"))]
    return mailable, skipped


def build_newsletter_body(edition, unsubscribe_link=None):
    """Build (subject, html, text) from an edition row only. Mirrors
    lib/mortgage-newsletter.ts buildNewsletterBody — same content,
    same order. The unsubscribe link is appended only when the caller
    passes one; senders MUST pass a per-recipient token URL."""
    subject = (edition.get("subject") or "").strip()
    market_note = (edition.get("market_note") or "").strip()
    launch_ref = (edition.get("launch_ref") or "").strip()
    body = (edition.get("body") or "").strip()

    text_lines = [subject, "", market_note, ""]
    if launch_ref:
        text_lines += [f"From Findle this month: {launch_ref}", ""]
    text_lines.append(body)
    if unsubscribe_link:
        text_lines += ["", "---", f"Unsubscribe from Findle Finance emails: {unsubscribe_link}"]
    text_lines += ["", "Nidhi Sharma, Findle Finance — findle.global/finance"]
    text = "\n".join(text_lines)

    esc = html_mod.escape
    launch_html = (
        f'<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#33415C;">'
        f"From Findle this month: {esc(launch_ref)}</p>"
        if launch_ref else ""
    )
    unsub_html = (
        f'<p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#8A94B8;">'
        f'<a href="{esc(unsubscribe_link, quote=True)}" style="color:#0B63CE;">'
        f"Unsubscribe from Findle Finance emails</a></p>"
        if unsubscribe_link else ""
    )
    html = f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" />
<title>{esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#F2F4F8;font-family:system-ui,-apple-system,sans-serif;">
<div style="max-width:600px;margin:0 auto;background:#ffffff;">
<div style="background:#060D36;padding:24px 28px;">
<div style="color:#42E5F7;font-weight:800;font-size:22px;letter-spacing:0.04em;">Findle Finance</div>
<div style="color:#8A94B8;font-size:13px;margin-top:4px;">Nidhi Sharma &middot; Mortgage Agent Level 2, Mortgage Alliance</div>
</div>
<div style="padding:28px;">
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.4;color:#0B1233;">{esc(subject)}</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#0B1233;">{esc(market_note).replace(chr(10), "<br />")}</p>
{launch_html}<p style="margin:0;font-size:15px;line-height:1.6;color:#0B1233;">{esc(body).replace(chr(10), "<br />")}</p>
{unsub_html}
</div>
<div style="padding:20px 28px;border-top:1px solid #E6EAF2;font-size:13px;line-height:1.6;color:#8A94B8;">
<p style="margin:0;">Nidhi Sharma, Findle Finance &middot; <a href="{SITE_URL}/finance" style="color:#0B63CE;">findle.global/finance</a></p>
</div>
</div>
</body>
</html>"""
    return subject, html, text


def is_test_email(email):
    domain = (email or "").strip().lower().rsplit("@", 1)[-1] if "@" in (email or "") else ""
    return domain in TEST_DOMAINS


def send_email(subject, html_body, to_email):
    """Send one HTML email via the Gmail CLI. Returns (ok, error_text)
    — ok is True (sent), False (failed) or None (timed out, delivery
    state unknown). Mirrors weekly_digest.py exactly."""
    try:
        result = subprocess.run(
            ["/opt/hatch/bin/hatch_gws_cli", "gmail",
             "--account", CONNECT_ACCOUNT_ID, "+send",
             "--to", to_email, "--subject", subject,
             "--body", html_body, "--html"],
            capture_output=True, text=True, timeout=120)
    except subprocess.TimeoutExpired:
        return None, "gmail send timed out — delivery state unknown"
    if result.returncode != 0:
        return False, (result.stderr or result.stdout or "gmail send failed")[:300]
    return True, ""


def resolve_broker(key, broker_id_arg):
    """The newsletter's broker: --broker-id when given, else the
    single active broker, else the finance@findle.global broker."""
    brokers = rest_get(key, "mortgage_brokers",
                       "select=id,display_name,email&status=eq.active")
    if broker_id_arg:
        match = [b for b in brokers if b["id"] == broker_id_arg]
        if not match:
            raise RuntimeError(f"no active broker with id {broker_id_arg}")
        return match[0]
    if len(brokers) == 1:
        return brokers[0]
    for b in brokers:
        if (b.get("email") or "").lower() == "finance@findle.global":
            return b
    raise RuntimeError(f"cannot resolve broker: {len(brokers)} active brokers — pass --broker-id")


def list_recipients(key, broker_id):
    """Consenting clients with an email on file (test addresses kept
    in the list but flagged, so dry-run shows the skip)."""
    rows = rest_get(
        key, "mortgage_clients",
        "select=id,first_name,last_name,email"
        f"&broker_id=eq.{broker_id}&marketing_consent=eq.true"
        "&email=not.is.null&order=created_at.asc")
    return [r for r in rows if "@" in (r.get("email") or "")]


def parse_args(argv):
    args = {"live": "--live" in argv, "draft": "--draft" in argv,
            "send": None, "broker_id": None, "subject": None,
            "market_note": None, "launch_ref": None, "body": ""}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--send" and i + 1 < len(argv):
            args["send"] = argv[i + 1]
            i += 2
        elif a == "--broker-id" and i + 1 < len(argv):
            args["broker_id"] = argv[i + 1]
            i += 2
        elif a == "--subject" and i + 1 < len(argv):
            args["subject"] = argv[i + 1]
            i += 2
        elif a == "--market-note" and i + 1 < len(argv):
            args["market_note"] = argv[i + 1]
            i += 2
        elif a == "--launch-ref" and i + 1 < len(argv):
            args["launch_ref"] = argv[i + 1]
            i += 2
        elif a == "--body" and i + 1 < len(argv):
            args["body"] = argv[i + 1]
            i += 2
        else:
            i += 1
    return args


def main():
    args = parse_args(sys.argv[1:])
    if not args["draft"] and not args["send"]:
        print("usage: mortgage_newsletter.py --draft --subject X --market-note Y [--launch-ref Z] [--body B] [--live]",
              file=sys.stderr)
        print("   or: mortgage_newsletter.py --send <edition-id> [--live] [--broker-id <uuid>]",
              file=sys.stderr)
        return 1
    if args["draft"] and args["send"]:
        print("pass either --draft or --send, not both", file=sys.stderr)
        return 1
    try:
        key = get_service_key()
        broker = resolve_broker(key, args["broker_id"])
    except Exception as e:
        print(f"QUERY_FAIL: {e}", file=sys.stderr)
        return 1

    if args["draft"]:
        if not args["subject"] or not args["market_note"]:
            print("--draft needs --subject and --market-note", file=sys.stderr)
            return 1
        edition = {
            "broker_id": broker["id"],
            "subject": args["subject"],
            "market_note": args["market_note"],
            "launch_ref": args["launch_ref"],
            "body": args["body"],
            "status": "draft",
        }
        if not args["live"]:
            subject, _html, text = build_newsletter_body(edition)
            print(f"DRY-RUN broker={broker.get('display_name') or broker['id']}: would create draft edition")
            print(f"  subject={subject!r}")
            print(f"  market_note={edition['market_note']!r}")
            print(f"  launch_ref={edition['launch_ref']!r}")
            print(f"  body={edition['body']!r}")
            print("--- rendered text (unsubscribe link is per-recipient at send time) ---")
            print(text)
            print("dry-run complete: 0 created — pass --live to create the draft")
            return 0
        try:
            row = rest_post(key, "mortgage_newsletter_editions", edition)
        except Exception as e:
            print(f"CREATE_FAIL: {e}", file=sys.stderr)
            return 1
        print(f"LIVE draft edition created: id={row['id']} subject={args['subject']!r} status=draft "
              f"(broker {broker.get('display_name') or broker['id']}) — needs broker approval before any send")
        return 0

    # --send ------------------------------------------------------------
    try:
        rows = rest_get(key, "mortgage_newsletter_editions",
                        f"select=*&id=eq.{args['send']}")
        recipients = list_recipients(key, broker["id"])
    except Exception as e:
        print(f"QUERY_FAIL: {e}", file=sys.stderr)
        return 1
    if not rows:
        print(f"SEND_FAIL: no newsletter edition with id {args['send']}", file=sys.stderr)
        return 1
    edition = rows[0]
    if edition.get("broker_id") != broker["id"]:
        print(f"SEND_FAIL: edition {args['send']} belongs to another broker", file=sys.stderr)
        return 1
    mailable, skipped_test = split_recipients(recipients)
    for r in skipped_test:
        print(f"TEST-SKIP {r.get('email')}: synthetic test address — never mailed")
    print(f"edition {args['send']}: status={edition.get('status')} subject={edition.get('subject')!r} "
          f"recipients={len(mailable)} (+{len(skipped_test)} test skipped)")

    if not args["live"]:
        _subject, _html, text = build_newsletter_body(
            edition, unsubscribe_link=f"{SITE_URL}/finance/unsubscribe?token=<per-recipient>")
        print("--- rendered text (dry-run: unsubscribe token is per-recipient at send time) ---")
        print(text)
        for r in mailable:
            name = f"{(r.get('first_name') or '').strip()} {(r.get('last_name') or '').strip()}".strip() or "(No name recorded)"
            print(f"DRY-RUN to={r.get('email')} ({name}): would send subject={edition.get('subject')!r}")
        print(f"dry-run complete: {len(mailable)} recipient(s) listed, 0 sent — pass --live to send "
              f"(approved editions only)")
        return 0

    # Live send: approved editions only. A draft is never sent.
    if edition.get("status") != "approved":
        print(f"REFUSED: edition {args['send']} is status={edition.get('status')!r} — "
              f"only 'approved' editions send. Approve it in the broker UI first.", file=sys.stderr)
        return 2
    if not mailable:
        print(f"no-op: 0 recipients with marketing consent — nothing sent, edition left 'approved'")
        return 0
    sent = 0
    unknown = 0
    failed = 0
    for r in mailable:
        email = r["email"]
        name = f"{(r.get('first_name') or '').strip()} {(r.get('last_name') or '').strip()}".strip() or "(No name recorded)"
        unsub = unsubscribe_url(key, r["id"], edition["id"])
        subject, html_body, _text = build_newsletter_body(edition, unsubscribe_link=unsub)
        ok, err = send_email(subject, html_body, email)
        if ok is True:
            sent += 1
            print(f"SENT to={email} ({name})")
        elif ok is None:
            unknown += 1
            print(f"UNKNOWN to={email} ({name}): {err} — verify in Sent before resending", file=sys.stderr)
        else:
            failed += 1
            print(f"FAILED to={email} ({name}): {err}", file=sys.stderr)
    # Mark sent so a re-run can never double-send this edition. Unknown
    # recipients are a human check (see header), not a silent retry.
    try:
        rest_patch(key, "mortgage_newsletter_editions", f"id=eq.{edition['id']}", {
            "status": "sent",
            "sent_at": datetime.now(timezone.utc).isoformat(),
            "recipient_count": sent,
        })
    except Exception as e:
        print(f"RECORD_FAIL: emails sent={sent} but edition could not be marked sent: {e}", file=sys.stderr)
        return 1
    print(f"live complete: sent={sent} unknown={unknown} failed={failed} "
          f"edition={edition['id']} marked sent (recipient_count={sent})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
