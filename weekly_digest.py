#!/usr/bin/env python3
"""Findle Experts weekly digest — one email per follower per agent per
week, covering that agent's posts from the past 7 days.

Runs on a weekly schedule (day/time is Sam's call — no cron is created
by this build). Modelled on finance_intro_delivery.py: same service-key
lookup (sb_api.py), same Gmail CLI invocation (hatch_gws_cli gmail
+send), same honest delivery states.

SAFETY:
- DRY-RUN IS THE DEFAULT. The script sends nothing unless --send is
  passed. Dry-run prints exactly who WOULD receive a digest and renders
  a sample HTML file — no mail, no database writes.
- One digest per (agent, follower, week): public.agent_digest_sends
  carries a unique (agent_id, follower_user_id, week_start) guard, so a
  re-run can never double-send the same week's digest.
- Only followers with a real email on file (Supabase auth users via the
  service role). Example/test domains are skipped, never mailed.
- Followers who unsubscribed (public.agent_digest_unsubscribes) are
  skipped, forever, until they ask to be added back.
- Every email carries a signed one-click unsubscribe link
  (/agents/unsubscribe?token=...). The token is an HMAC over
  follower_user_id + agent_id — see lib/digest.ts, mirrored here.
- Content is built ONLY from real agent_posts rows. Nothing is ever
  invented. A payload that trips the forbidden-words guard is refused,
  not sent.
- Sends from connect@findle.global, NOT Sam's personal realty@.

DELIVERY STATES (honest, never silent):
- sent         -> Gmail accepted the send; a row is recorded in
                  agent_digest_sends so the week is never re-sent.
- send_unknown -> the CLI timed out AFTER Gmail may have accepted the
                  send. A row with status 'send_unknown' is recorded so
                  the next run skips it; a human checks Sent before any
                  resend — never blindly re-sent.
- failed       -> CLI returned non-zero: no row is recorded, so the next
                  run retries it. The error is printed.

Exit codes: 0 = run completed (per-recipient failures are printed);
1 = the Supabase query itself failed.
"""
import base64
import hashlib
import hmac as hmac_mod
import html as html_mod
import json
import os
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

SUPABASE_URL = "https://dtmgulknjiogxnrcutgl.supabase.co"
SITE_URL = "https://www.findle.global"
# Sends from the Findle mailbox (connect@findle.global), NOT Sam's
# personal realty@ — same sender as the finance-intro delivery.
CONNECT_ACCOUNT_ID = "e81b007b18834ce1a5859946b5f3fc40"
TORONTO = ZoneInfo("America/Toronto")

# Reserved example domains (RFC 2606) — synthetic test addresses only.
TEST_DOMAINS = ("example.invalid", "example.com", "example.org", "example.net")

# Words that must never appear in a digest email. The payload builder
# only ever emits agent names, taglines and real post bodies, so this is
# a belt-and-braces guard: if a post body ever carried one, that digest
# is refused, not sent.
FORBIDDEN_WORDS = ("commission", "co-op", "coop", "co op")

# Token construction — MUST match lib/digest.ts exactly.
TOKEN_DOMAIN = "findle-digest-unsubscribe-v1"
SAMPLE_DIR = "/home/hatch/workspace/your_files/findle-platform-plan"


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


def derive_key(service_key):
    """Domain-separated HMAC key — identical to lib/digest.ts."""
    return hashlib.sha256(f"{TOKEN_DOMAIN}:{service_key}".encode()).hexdigest()


def make_unsubscribe_token(service_key, follower_user_id, agent_id):
    derived = derive_key(service_key)
    payload = f"{follower_user_id}:{agent_id}"
    sig = hmac_mod.new(derived.encode(), payload.encode(), hashlib.sha256).hexdigest()
    raw = f"{payload}:{sig}"
    return base64.urlsafe_b64encode(raw.encode()).decode().rstrip("=")


def verify_unsubscribe_token(service_key, token):
    """Mirror of lib/digest.ts verify — returns (follower, agent) or None."""
    try:
        padded = token + "=" * (-len(token) % 4)
        raw = base64.urlsafe_b64decode(padded.encode()).decode()
    except Exception:
        return None
    parts = raw.split(":")
    if len(parts) != 3:
        return None
    follower_user_id, agent_id, sig = parts
    if not follower_user_id or not agent_id or len(sig) != 64:
        return None
    try:
        int(sig, 16)
    except ValueError:
        return None
    derived = derive_key(service_key)
    expected = hmac_mod.new(
        derived.encode(), f"{follower_user_id}:{agent_id}".encode(),
        hashlib.sha256).hexdigest()
    if not hmac_mod.compare_digest(sig, expected):
        return None
    return (follower_user_id, agent_id)


def unsubscribe_url(service_key, follower_user_id, agent_id):
    token = make_unsubscribe_token(service_key, follower_user_id, agent_id)
    return f"{SITE_URL}/agents/unsubscribe?token={token}"


def week_start_for(today):
    """Monday of the week containing `today` (Toronto calendar)."""
    return today - timedelta(days=today.weekday())


def fmt_post_date(created_at):
    try:
        dt = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
        return dt.astimezone(TORONTO).strftime("%b %-d, %Y")
    except Exception:
        return created_at[:10]


def media_label(kind):
    return {"video": "Watch the video", "image": "View the image"}.get(kind, "View the link")


def build_digest_email(agent, posts, follower_user_id, service_key,
                       unsubscribe_url_override=None):
    """Build (subject, html, text) for one agent's weekly digest from
    real post rows only. Raises ValueError on a forbidden-words trip."""
    name = (agent.get("display_name") or "Your agent").strip()
    handle = (agent.get("handle") or "").strip()
    tagline = (agent.get("tagline") or "").strip()
    avatar = (agent.get("avatar_url") or "").strip()
    agent_url = f"{SITE_URL}/agents/{handle}" if handle else f"{SITE_URL}/agents"

    unsub = unsubscribe_url_override or unsubscribe_url(
        service_key, follower_user_id, agent["id"])

    subject = f"Your weekly update from {name} on Findle"

    esc = html_mod.escape
    post_html = []
    post_text = []
    for p in posts:
        body = (p.get("body") or "").strip()
        date = fmt_post_date(p.get("created_at") or "")
        media_url = (p.get("media_url") or "").strip()
        kind = (p.get("media_kind") or "link").strip()
        slug = (p.get("project_slug") or "").strip()
        title = (p.get("project_title") or "").strip()
        body_html = esc(body).replace("\n", "<br />")
        block = [
            f'<div style="border-top:1px solid #E6EAF2;padding:18px 0;">',
            f'<p style="margin:0 0 6px;color:#8A94B8;font-size:13px;">{esc(date)}</p>',
            f'<p style="margin:0 0 10px;color:#0B1233;font-size:16px;line-height:1.55;">{body_html}</p>',
        ]
        if media_url:
            block.append(
                f'<p style="margin:0 0 8px;"><a href="{esc(media_url, quote=True)}" '
                f'style="color:#0B63CE;">{media_label(kind)} &nearr;</a></p>')
        if slug and title:
            block.append(
                f'<p style="margin:0 0 8px;color:#33415C;font-size:14px;">About: '
                f'<a href="{esc(SITE_URL + "/projects/" + slug, quote=True)}" '
                f'style="color:#0B63CE;">{esc(title)}</a></p>')
        block.append(
            f'<p style="margin:0;"><a href="{esc(agent_url, quote=True)}" '
            f'style="color:#0B63CE;font-size:14px;">View on Findle &nearr;</a></p>')
        block.append('</div>')
        post_html.append("\n".join(block))

        lines = [f"{date}", "", body]
        if media_url:
            lines += ["", f"{media_label(kind)}: {media_url}"]
        if slug and title:
            lines += ["", f"About: {title} — {SITE_URL}/projects/{slug}"]
        lines += ["", f"View on Findle: {agent_url}", "", "---"]
        post_text.append("\n".join(lines))

    avatar_img = (
        f'<img src="{esc(avatar, quote=True)}" alt="" width="56" height="56" '
        f'style="border-radius:50%;object-fit:cover;display:block;" />'
        if avatar else "")

    html = f"""<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8" />
<title>{esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#F2F4F8;font-family:system-ui,-apple-system,sans-serif;">
<div style="max-width:600px;margin:0 auto;background:#ffffff;">
<div style="background:#060D36;padding:24px 28px;">
<div style="color:#42E5F7;font-weight:800;font-size:22px;letter-spacing:0.04em;">Findle</div>
<div style="color:#8A94B8;font-size:13px;margin-top:4px;">Weekly digest &middot; Discover Tomorrow&rsquo;s Real Estate Today</div>
</div>
<div style="padding:28px;">
<table role="presentation" cellspacing="0" cellpadding="0"><tr>
<td style="vertical-align:middle;padding-right:14px;">{avatar_img}</td>
<td style="vertical-align:middle;">
<div style="font-size:20px;font-weight:700;color:#0B1233;">{esc(name)}</div>
<div style="font-size:14px;color:#33415C;">{esc(tagline)}</div>
</td></tr></table>
<p style="font-size:16px;line-height:1.55;color:#0B1233;">Here&rsquo;s what {esc(name)} shared this week.</p>
{''.join(post_html)}
<p style="margin:24px 0 0;text-align:center;">
<a href="{esc(agent_url, quote=True)}" style="display:inline-block;background:#060D36;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:999px;">See {esc(name)} on Findle</a>
</p>
</div>
<div style="padding:20px 28px;border-top:1px solid #E6EAF2;font-size:13px;line-height:1.6;color:#8A94B8;">
<p style="margin:0 0 8px;">You&rsquo;re receiving this because you follow {esc(name)} on Findle.</p>
<p style="margin:0;"><a href="{esc(unsub, quote=True)}" style="color:#0B63CE;">Unsubscribe from {esc(name)}&rsquo;s weekly emails</a> &middot; <a href="{esc(SITE_URL, quote=True)}" style="color:#0B63CE;">findle.global</a></p>
</div>
</div>
</body>
</html>"""

    text_lines = [
        f"Your weekly update from {name} on Findle",
        "",
        f"{name}" + (f" — {tagline}" if tagline else ""),
        f"See {name} on Findle: {agent_url}",
        "",
        f"Here's what {name} shared this week.",
        "",
    ]
    text_lines.extend(post_text)
    text_lines += [
        "",
        f"You're receiving this because you follow {name} on Findle.",
        f"Unsubscribe from {name}'s weekly emails: {unsub}",
        f"Findle — {SITE_URL}",
    ]
    text = "\n".join(text_lines)

    lowered = (subject + html + text).lower()
    for word in FORBIDDEN_WORDS:
        if word in lowered:
            raise ValueError(f"payload tripped forbidden-words guard: {word}")
    return subject, html, text


def _urlopen_with_retry(req, timeout=30, attempts=3):
    """urlopen with retries for the egress proxy's transient drops
    ('Remote end closed connection', 502s). GETs are safe to retry;
    callers with non-idempotent POSTs handle conflicts themselves."""
    import time
    last = None
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as e:
            last = e
            if attempt + 1 < attempts:
                time.sleep(2 * (attempt + 1))
    raise last


def rest_get(key, path):
    req = urllib.request.Request(
        f"{SUPABASE_URL}{path}",
        headers={"apikey": key, "Authorization": f"Bearer {key}"})
    return json.loads(_urlopen_with_retry(req))


def rest_post(key, path, payload):
    req = urllib.request.Request(
        f"{SUPABASE_URL}{path}",
        data=json.dumps(payload).encode(),
        method="POST",
        headers={"apikey": key, "Authorization": f"Bearer {key}",
                 "Content-Type": "application/json",
                 "Prefer": "return=representation"})
    try:
        return json.loads(_urlopen_with_retry(req, attempts=1))
    except urllib.error.HTTPError as e:
        # 409 = the unique (agent, follower, week) row already exists:
        # a previous attempt landed server-side before the connection
        # dropped. Treat as already recorded, never double-insert.
        if e.code == 409:
            return [{"_already_exists": True}]
        raise


def get_auth_email(key, user_id):
    """Email for one Supabase auth user (service role, Admin API)."""
    try:
        req = urllib.request.Request(
            f"{SUPABASE_URL}/auth/v1/admin/users/{urllib.parse.quote(user_id, safe='')}",
            headers={"apikey": key, "Authorization": f"Bearer {key}"})
        return (json.loads(_urlopen_with_retry(req)) or {}).get("email")
    except Exception as e:
        print(f"AUTH_LOOKUP_FAIL {user_id}: {e}", file=sys.stderr)
        return None


def is_test_email(email):
    domain = (email or "").strip().lower().rsplit("@", 1)[-1] if "@" in (email or "") else ""
    return domain in TEST_DOMAINS


def send_email(subject, html_body, to_email):
    """Send one HTML email via the Gmail CLI. Returns (ok, error_text).
    NOTE (mirrors finance_intro_delivery.py): the CLI can time out
    client-side AFTER Gmail has accepted the send. A timeout therefore
    means 'delivery state unknown', never 'definitely not sent' — callers
    must record that explicitly and never blindly re-send."""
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


def record_send(key, agent_id, follower_user_id, week_start, status, subject):
    rows = rest_post(key, "/rest/v1/agent_digest_sends", {
        "agent_id": agent_id,
        "follower_user_id": follower_user_id,
        "week_start": week_start,
        "status": status,
        "subject": subject,
    })
    return len(rows) == 1


def fetch_eligible_agents(key, window_start_iso, handle_filter=None):
    """Agents with at least one post since window_start, with their posts."""
    q = urllib.parse.quote(window_start_iso, safe="")
    posts = rest_get(
        key,
        f"/rest/v1/agent_posts?select=id,agent_id,body,media_url,media_kind,"
        f"project_slug,project_title,created_at&created_at=gte.{q}"
        f"&order=created_at.desc")
    by_agent = {}
    for p in posts:
        by_agent.setdefault(p["agent_id"], []).append(p)
    if not by_agent:
        return []
    ids = ",".join(sorted(by_agent))
    profiles = rest_get(
        key,
        f"/rest/v1/agent_profiles?select=id,handle,display_name,tagline,"
        f"avatar_url&id=in.({ids})")
    out = []
    for prof in profiles:
        if handle_filter and prof.get("handle") != handle_filter:
            continue
        out.append((prof, by_agent[prof["id"]]))
    return out


def main():
    argv = sys.argv[1:]
    live = "--send" in argv
    handle_filter = None
    week_override = None
    since_days = 7
    i = 0
    while i < len(argv):
        if argv[i] == "--agent" and i + 1 < len(argv):
            handle_filter = argv[i + 1]
            i += 2
        elif argv[i] == "--week-start" and i + 1 < len(argv):
            week_override = argv[i + 1]
            i += 2
        elif argv[i] == "--since-days" and i + 1 < len(argv):
            since_days = int(argv[i + 1])
            i += 2
        else:
            i += 1

    now_utc = datetime.now(timezone.utc)
    today_toronto = now_utc.astimezone(TORONTO).date()
    week_start = week_override or week_start_for(today_toronto).isoformat()
    window_start = now_utc - timedelta(days=since_days)

    try:
        key = get_service_key()
        agents = fetch_eligible_agents(
            key, window_start.isoformat(), handle_filter)
    except Exception as e:
        print(f"QUERY_FAIL: {e}", file=sys.stderr)
        return 1

    if not agents:
        print("no agents with posts in the window — nothing to send")
        return 0

    outcome = {"sent": [], "unknown": [], "failed": [], "skipped": []}
    sample_written = None

    for agent, posts in agents:
        aid = agent["id"]
        handle = agent.get("handle") or aid
        try:
            follows = rest_get(
                key, f"/rest/v1/agent_follows?select=follower_user_id&agent_id=eq.{aid}")
            unsubs = rest_get(
                key, f"/rest/v1/agent_digest_unsubscribes?select=follower_user_id&agent_id=eq.{aid}")
            sent = rest_get(
                key, f"/rest/v1/agent_digest_sends?select=follower_user_id,status"
                     f"&agent_id=eq.{aid}&week_start=eq.{week_start}")
        except Exception as e:
            print(f"QUERY_FAIL agent {handle}: {e}", file=sys.stderr)
            return 1
        unsub_ids = {r["follower_user_id"] for r in unsubs}
        sent_ids = {r["follower_user_id"]: r["status"] for r in sent}

        for f in follows:
            fid = f["follower_user_id"]
            if fid in unsub_ids:
                outcome["skipped"].append((handle, fid, "unsubscribed"))
                print(f"SKIP {handle} follower={fid}: unsubscribed")
                continue
            if fid in sent_ids:
                outcome["skipped"].append(
                    (handle, fid, f"already sent ({sent_ids[fid]})"))
                print(f"SKIP {handle} follower={fid}: already sent this week ({sent_ids[fid]})")
                continue
            email = get_auth_email(key, fid)
            if not email or "@" not in email:
                outcome["skipped"].append((handle, fid, "no email on file"))
                print(f"SKIP {handle} follower={fid}: no email on file")
                continue
            if is_test_email(email):
                outcome["skipped"].append((handle, fid, "test/example address"))
                print(f"SKIP {handle} follower={fid}: test/example address {email}")
                continue

            try:
                subject, html_body, _text = build_digest_email(
                    agent, posts, fid, key)
            except ValueError as e:
                outcome["failed"].append((handle, fid, str(e)))
                print(f"FAIL {handle} to={email}: {e}", file=sys.stderr)
                continue

            if not live:
                print(f"DRY-RUN {handle} to={email}: would send "
                      f"subject={subject!r} posts={len(posts)} "
                      f"(no mail sent, no row written)")
                if sample_written is None:
                    _s, sample_html, _t = build_digest_email(
                        agent, posts, fid, key,
                        unsubscribe_url_override=(
                            f"{SITE_URL}/agents/unsubscribe?token=SAMPLE"
                            " — each follower gets their own signed link"))
                    sample_path = os.path.join(SAMPLE_DIR, "weekly-digest-sample.html")
                    os.makedirs(SAMPLE_DIR, exist_ok=True)
                    with open(sample_path, "w") as fh:
                        fh.write(
                            "<!-- SAMPLE — rendered from Sam Sharma's real posts; "
                            "the unsubscribe link here is a placeholder. "
                            "Each follower's live email carries their own "
                            "signed link. -->\n" + sample_html)
                    sample_written = sample_path
                    print(f"DRY-RUN sample digest written: {sample_path}")
                continue

            ok, err = send_email(subject, html_body, email)
            if ok is True:
                if record_send(key, aid, fid, week_start, "sent", subject):
                    outcome["sent"].append((handle, email))
                    print(f"SENT {handle} to={email} posts={len(posts)}")
                else:
                    record_send(key, aid, fid, week_start, "send_unknown", subject)
                    outcome["unknown"].append((handle, email))
                    print(f"UNKNOWN {handle} to={email}: email sent but "
                          f"sent-state row failed; marked send_unknown — "
                          f"verify in Sent before resending", file=sys.stderr)
            elif ok is None:
                record_send(key, aid, fid, week_start, "send_unknown", subject)
                outcome["unknown"].append((handle, email))
                print(f"UNKNOWN {handle} to={email}: {err} — marked "
                      f"send_unknown, verify in Sent before resending",
                      file=sys.stderr)
            else:
                outcome["failed"].append((handle, email, err))
                print(f"FAILED {handle} to={email}: {err}", file=sys.stderr)

    print(f"agents={len(agents)} sent={len(outcome['sent'])} "
          f"unknown={len(outcome['unknown'])} failed={len(outcome['failed'])} "
          f"skipped={len(outcome['skipped'])}"
          + ("" if live else " (dry-run: 0 sent, 0 rows written)"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
