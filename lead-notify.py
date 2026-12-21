#!/usr/bin/env python3
"""Findle VIP lead notifier — checks for new leads and emails Sam.
Runs via cron every 15 minutes.

Phase 2 (Dec 3, 2026): idempotency is leads.notified_at in the DB, not a
watermark file — a checkout/rsync can no longer re-fire alerts. State/lock
live in ~/workspace/findle-state (outside the git tree). Sender pinned to
connect@findle.global. Test leads (is_test) get no alert/confirmation and
are marked notified to clear the queue — except explicit verification rows
(source='phase2_test', e.g. delivered@resend.dev) which alert Sam once,
labelled TEST, with no confirmation to the test address. Hard-bounced
addresses in public.email_suppressions never get a confirmation.
"""
import fcntl, json, os, subprocess, sys, time, urllib.parse
from collections import Counter
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from spam_flag import likely_spam

STATE_DIR = "/home/hatch/workspace/findle-state"
LOCK_FILE = os.path.join(STATE_DIR, "lead-notify.lock")
SAM_EMAIL = "connect@findle.global"
# connect@findle.global Gmail account — pinned sender (Phase 2).
CONNECT_ACCOUNT_ID = "e81b007b18834ce1a5859946b5f3fc40"

PROJECT_LINKS = {
    "North Gate Trails": "https://drive.google.com/drive/folders/1aD4tNG3uPT6gNuxPlHhMeCNFNxHZqirw",
    "UpTown Woodbridge": "https://drive.google.com/drive/folders/1Lt3yKfePXSpfJCSHjPi50mAJMDpWtUEa",
    "Navera": "https://drive.google.com/drive/folders/1csdiPLN7bjo9Oz259vE0CXXGGcnhx6CP",
}
SUPABASE_URL = "https://dtmgulknjiogxnrcutgl.supabase.co"

SYNTHETIC_DOMAINS = {"example.com", "example.invalid", "example.net",
                     "example.org", "test.invalid", "localhost"}


def curl_json(key, method, path, body=None):
    cmd = ["curl", "-sS", "--max-time", "15", "-X", method,
           "-H", f"apikey: {key}", "-H", f"Authorization: Bearer {key}",
           "-H", "Content-Type: application/json",
           "-H", "Prefer: return=representation"]
    if body is not None:
        cmd += ["-d", json.dumps(body)]
    cmd.append(f"{SUPABASE_URL}/rest/v1/{path}")
    # Dec 19 2026 free stagger fix: max 2 short attempts. Priority job,
    # but next staggered run is the retry; do not hammer a saturated DB.
    for attempt in range(2):
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=25)
        if r.returncode == 0:
            try:
                return json.loads(r.stdout) if r.stdout.strip() else []
            except json.JSONDecodeError as e:
                print(f"QUERY_FAIL: bad JSON {method} {path}: {e}", file=sys.stderr)
        else:
            print(f"QUERY_FAIL: curl attempt {attempt + 1} {method} {path}: {r.stderr[:200]}",
                  file=sys.stderr)
        if attempt < 1:
            time.sleep(3)
    return None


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


def send_gmail(to, subject, body):
    # 120s timeout — Gmail CLI can exceed 60s after Gmail accepts the send.
    return subprocess.run(
        ["/opt/hatch/bin/hatch_gws_cli", "gmail",
         "--account", CONNECT_ACCOUNT_ID, "+send",
         "--to", to, "--subject", subject, "--body", body],
        capture_output=True, text=True, timeout=120)


def mark_notified(key, ids):
    if not ids:
        return True
    now = datetime.now(timezone.utc).isoformat()
    id_list = ",".join(ids)
    res = curl_json(key, "PATCH",
                    f"leads?id=in.({id_list})&notified_at=is.null",
                    {"notified_at": now})
    return res is not None


DRY_RUN = "--dry-run" in sys.argv


def main():
    os.makedirs(STATE_DIR, exist_ok=True)
    lock_fh = open(LOCK_FILE, "w")
    try:
        fcntl.flock(lock_fh, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print("another lead-notify run in progress — skipping")
        return 0

    key = get_service_key()
    leads = curl_json(
        key, "GET",
        "leads?select=id,full_name,email,phone,target_property,buyer_type,source,created_at,is_test,contact_consent,marketing_consent,implied_consent_until"
        "&notified_at=is.null&order=created_at.asc&limit=500")
    if leads is None or not isinstance(leads, list):
        print("QUERY_FAIL: could not fetch unnotified leads", file=sys.stderr)
        return 1
    if DRY_RUN:
        sup = curl_json(key, "GET", "email_suppressions?select=email,channel,scope,reason&scope=eq.global&limit=5000") or []
        blocked = {}; allowed = 0
        sup_emails = {(r.get("email") or "").lower() for r in sup if r.get("channel") in ("email", "finance")}
        for l in leads:
            e = (l.get("email") or "").strip().lower()
            if l.get("is_test") or e.rsplit("@", 1)[-1] in SYNTHETIC_DOMAINS:
                r = "test/synthetic"
            elif e in sup_emails:
                r = "suppressed (global)"
            elif not l.get("contact_consent") and not l.get("marketing_consent"):
                r = "no service/contact consent"
            else:
                allowed += 1; continue
            blocked[r] = blocked.get(r, 0) + 1
        print(f"DRY-RUN VIP package gate: total={len(leads)} allowed={allowed} blocked={blocked}")
        return 0
    if not leads:
        print("no new leads")
        return 0

    alert, skip = [], []
    for l in leads:
        domain = (l.get("email") or "").rsplit("@", 1)[-1].lower()
        verification = l.get("source") == "phase2_test"
        if verification:
            alert.append(l)
        elif l.get("is_test") or domain in SYNTHETIC_DOMAINS:
            skip.append(l)
        else:
            alert.append(l)
    if skip:
        print(f"skipping {len(skip)} test lead(s) (no alert)")
        if not mark_notified(key, [l["id"] for l in skip]):
            print("MARK_FAIL: could not mark test leads notified", file=sys.stderr)
            return 1

    if not alert:
        print("no new leads")
        return 0

    # Sam Dec 14, 2026: likely spam = silent log only. No Sam alert,
    # no confirmation/rejection email. Real leads unchanged.
    email_counts = Counter((l.get("email") or "").strip().lower() for l in alert)
    dup_counts = Counter(
        ((l.get("full_name") or "").strip().lower(),
         (l.get("email") or "").strip().lower(),
         (l.get("target_property") or "").strip().lower()) for l in alert)
    # Dec 18: an email already silently logged as spam (last 14 days)
    # stays silent — bots reuse harvested addresses across runs, and
    # the 3 emailed that day shared an email with 4 flagged minutes
    # earlier. Sam's own addresses are never suppressed this way.
    recent_spam_emails = set()
    try:
        from datetime import timedelta
        cutoff = datetime.now(timezone.utc) - timedelta(days=14)
        with open(os.path.join(STATE_DIR, "spam-silent.log")) as fh:
            for line in fh:
                try:
                    rec = json.loads(line)
                    at = datetime.fromisoformat(rec.get("at", ""))
                    if at >= cutoff and rec.get("email"):
                        recent_spam_emails.add(rec["email"].strip().lower())
                except (ValueError, TypeError):
                    continue
    except OSError:
        pass
    recent_spam_emails -= {"realty@samsharma.homes", "connect@findle.global"}
    for l in alert:
        flagged, reasons = likely_spam(
            l.get("full_name"), l.get("email"),
            same_email_in_batch=email_counts[(l.get("email") or "").strip().lower()],
            project=l.get("target_property"),
            duplicate_in_batch=dup_counts[
                ((l.get("full_name") or "").strip().lower(),
                 (l.get("email") or "").strip().lower(),
                 (l.get("target_property") or "").strip().lower())])
        if (l.get("email") or "").strip().lower() in recent_spam_emails:
            flagged, reasons = True, reasons + ["recent_flagged_email"]
        l["_likely_spam"] = flagged and not l.get("is_test")
        l["_spam_reasons"] = reasons if l["_likely_spam"] else []
    # Same-email propagation within the batch: if any lead from an
    # email is spam, the rest from that email in this run are too.
    flagged_emails = {(l.get("email") or "").strip().lower()
                      for l in alert if l["_likely_spam"]}
    for l in alert:
        if (not l["_likely_spam"] and not l.get("is_test")
                and (l.get("email") or "").strip().lower() in flagged_emails):
            l["_likely_spam"] = True
            l["_spam_reasons"] = ["same_email_as_flagged"]

    spam = [l for l in alert if l["_likely_spam"]]
    if spam:
        with open(os.path.join(STATE_DIR, "spam-silent.log"), "a") as fh:
            for l in spam:
                fh.write(json.dumps({"at": datetime.now(timezone.utc).isoformat(), "kind": "lead", "email": l.get("email"), "name": l.get("full_name"), "reasons": l["_spam_reasons"]}) + "\n")
        print(f"silently logged {len(spam)} likely-spam lead(s) (no alert, no confirmation)")
        if not mark_notified(key, [l["id"] for l in spam]):
            print("MARK_FAIL: could not mark spam leads notified", file=sys.stderr); return 1
        alert = [l for l in alert if not l["_likely_spam"]]
        if not alert:
            print("no new leads"); return 0
    spam_n = 0
    lines = [f"New VIP lead(s) on findle.global — {len(alert)}"
             + (f" ({spam_n} likely spam)" if spam_n else ""), ""]
    for l in alert:
        tag = " [TEST — verification, excluded from CRM counts]" if l.get("is_test") else ""
        if l["_likely_spam"]:
            tag += (f" [LIKELY SPAM — {', '.join(l['_spam_reasons'])};"
                    " no confirmation email sent]")
        lines.append(f"• {l.get('full_name','?')} ({l.get('buyer_type','?')}){tag}")
        lines.append(f"  Email: {l.get('email','-')}")
        lines.append(f"  Phone: {l.get('phone') or '-'}")
        lines.append(f"  Project: {l.get('target_property','-')}")
        lines.append(f"  At: {l.get('created_at','-')}")
        lines.append("")
    lines.append("View all in your CRM: https://findle.global/crm")
    n = len(alert)
    subject = f"🔥 {n} new VIP lead{'s' if n > 1 else ''} — findle.global"
    if spam_n == n:
        subject = f"⚠️ {n} likely-spam VIP lead{'s' if n > 1 else ''} — findle.global"
    elif spam_n:
        subject += f" ({spam_n} likely spam)"

    # Claim first: mark notified BEFORE sending. Gmail CLI can time out
    # client-side after Gmail accepts (verified Dec 3: alert landed, CLI
    # hung 120s) — claim-first means a timeout never duplicates. A definite
    # send failure rolls the claim back so the next run retries.
    if not mark_notified(key, [l["id"] for l in alert]):
        print("MARK_FAIL: could not claim leads — not sending", file=sys.stderr)
        return 1
    try:
        result = send_gmail(SAM_EMAIL, subject, "\n".join(lines))
    except subprocess.TimeoutExpired:
        print("SEND_UNKNOWN: Gmail CLI timed out; claim kept (alert may have landed)")
        return 0
    if result.returncode != 0:
        print(f"SEND_FAIL: {result.stderr[:300]}", file=sys.stderr)
        ids = ",".join(l["id"] for l in alert)
        curl_json(key, "PATCH", f"leads?id=in.({ids})", {"notified_at": None})
        return 1

    # Bounce suppression: never confirm to a hard-bounced address.
    suppressed = set()
    rows = curl_json(key, "GET", "email_suppressions?select=email,channel,scope,reason&scope=eq.global&limit=5000")
    if isinstance(rows, list):
        suppressed = {(r.get("email") or "").lower() for r in rows if r.get("channel") in ("email", "finance")}

    for l in alert:
        if l.get("is_test"):
            continue
        if l.get("_likely_spam"):
            print(f"confirmation suppressed (likely spam): {l.get('email')}")
            continue
        lead_email = (l.get("email") or "").strip()
        if not lead_email or "@" not in lead_email:
            continue
        if lead_email.lower() in suppressed:
            print(f"confirmation suppressed (hard bounce): {lead_email}")
            continue
        # Phase 4 send gate: VIP package is transactional (requested),
        # but only with service/contact consent on the lead row.
        if not l.get("contact_consent") and not l.get("marketing_consent"):
            print(f"confirmation blocked by send gate (no consent): {lead_email}")
            continue
        project = l.get("target_property") or "your selected project"
        drive_link = ""
        for name, link in PROJECT_LINKS.items():
            if name.lower() in project.lower():
                drive_link = link
                break
        first = (l.get("full_name") or "there").split()[0]
        confirm_body = (f"Hi {first},\n\nYou're on the VIP list for {project}.\n\n"
                        f"Here's your VIP package:\n")
        if drive_link:
            confirm_body += f"Floor plans & price lists: {drive_link}\n"
        confirm_body += (f"\nEarly access. Maximum value.\n\n"
                         f"Questions? Reply to this email or call/text {SAM_EMAIL}.\n\n"
                         f"Sam Sharma | Sam Sharma Realty\n"
                         f"Century 21 Property Zone Realty Inc., Brokerage\n"
                         f"437-432-0003 | www.findle.global\n\n"
                         f"—\nYou are receiving this because you asked Findle for this update.\n"
                         f"Findle · Century 21 Property Zone Realty Inc., Brokerage\n"
                         f"5 Montpelier Street, Unit 313, Brampton, ON L6Y 6H4\n"
                         f"Unsubscribe from marketing: https://www.findle.global/unsubscribe")
        try:
            r = send_gmail(lead_email, f"Your VIP package: {project}", confirm_body)
        except subprocess.TimeoutExpired:
            print(f"confirmation unknown (timeout) for {lead_email}")
            continue
        if r.returncode != 0:
            print(f"confirmation failed for {lead_email}: {r.stderr[:200]}", file=sys.stderr)
        else:
            print(f"confirmation sent to {lead_email}")

    print(f"sent alert for {n} lead(s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
