#!/usr/bin/env python3
"""Findle Experts Phase B — saved-search + price-drop alert checker.

Reads the owner's own saved_searches / price_drop_alerts, matches them
against LIVE c21_portal_listings rows only (one canonical query — never
a second copy of the data), records each triggered alert in
public.saved_search_alerts, and emails the owner a summary from
connect@findle.global via the Gmail CLI.

Matching rules — MUST stay in sync with lib/alerts.ts:
- "Pricing TBA" (or any unparseable price) is NEVER treated as zero:
  a null live price can never satisfy a price filter or a threshold.
- A price band ("From the $700s") is not an exact price and never
  satisfies a price filter.
- Beds come from beds_text (bedroom-attached numbers only); an unknown
  bedroom count never satisfies a min-beds filter.
- Home type is a case-insensitive substring over title + highlights;
  an empty home-type filter matches everything.

SAFETY (findle_release_checks):
- DRY-RUN IS THE DEFAULT. The script sends nothing and writes no alert
  rows unless --send is passed. Dry-run prints exactly what WOULD be
  recorded/sent.
- NO cron is created by this build. Run it by hand (or on Sam's approved
  schedule later); a --send run only ever emails the owner of the
  search/watch, never anyone else.
- Idempotency: a new-match alert is recorded once per
  (saved_search, listing); a price-drop alert is recorded only when the
  live price CHANGES below the threshold, so one drop is never
  re-alerted every run (last_known_price_cents on the watch row).
- Only real auth emails are mailed. Example/test domains are skipped.
- A payload that trips the forbidden-words guard is refused, not sent.
- Sends from connect@findle.global, NOT Sam's personal realty@.

Exit codes: 0 = run completed (per-alert failures are printed);
1 = the Supabase query itself failed.
"""
import http.client
import json
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

SUPABASE_URL = "https://dtmgulknjiogxnrcutgl.supabase.co"
SITE_URL = "https://www.findle.global"
CONNECT_ACCOUNT_ID = "e81b007b18834ce1a5859946b5f3fc40"

TEST_DOMAINS = ("example.invalid", "example.com", "example.org", "example.net")
FORBIDDEN_WORDS = ("commission", "co-op", "coop", "co op")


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


def _urlopen_with_retry(req, timeout=30, attempts=5):
    """urlopen with retries for the egress proxy's transient drops
    ('Remote end closed connection', 502s, truncated chunked reads).
    A truncated read whose partial body still parses as JSON is
    salvaged — the proxy usually drops the connection after the full
    body has already arrived."""
    last = None
    for attempt in range(attempts):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except http.client.IncompleteRead as e:
            # Proxy truncated a chunked response mid-read; the partial
            # body is usually the complete JSON already. Salvage it only
            # when it is non-empty and actually parses — otherwise retry
            # the request (an empty salvage would fake an empty page).
            try:
                body = e.partial or b""
                if not body:
                    raise ValueError("empty partial body")
                json.loads(body)
                return body
            except Exception:
                last = e
                if attempt + 1 < attempts:
                    time.sleep(2 * (attempt + 1))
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
        if e.code == 409:
            return [{"_already_exists": True}]
        raise


def rest_patch(key, path, payload):
    req = urllib.request.Request(
        f"{SUPABASE_URL}{path}",
        data=json.dumps(payload).encode(),
        method="PATCH",
        headers={"apikey": key, "Authorization": f"Bearer {key}",
                 "Content-Type": "application/json",
                 "Prefer": "return=representation"})
    return json.loads(_urlopen_with_retry(req, attempts=1))


def rest_get_paged(key, base_path, page_size=25):
    """GET all rows, page by page (offset). One giant listing fetch is
    too big for the flaky egress proxy — small pages survive it."""
    out = []
    offset = 0
    while True:
        sep = "&" if "?" in base_path else "?"
        page = rest_get(key, f"{base_path}{sep}limit={page_size}&offset={offset}")
        if not isinstance(page, list):
            return page
        out.extend(page)
        if len(page) < page_size:
            return out
        offset += page_size


def fetch_listings(key):
    """All live c21_portal_listings rows (the one canonical inventory).
    REST first, paged small; if the egress proxy keeps truncating the
    responses, fall back to sbq.py (Management API query path), which
    has proved reliable for the same rows all day. Either way the
    checker reads the live table once — never a second copy."""
    base = ("/rest/v1/c21_portal_listings?select=id,slug,title,city,price_text,"
            "price_basis,beds_text,highlights,created_at&order=created_at.desc")
    try:
        return rest_get_paged(key, base)
    except Exception as e:
        print(f"REST listings fetch failed ({e}); falling back to sbq.py", file=sys.stderr)
    # Fallback path, paged: sbq.py output is capped at ~20 KB, so the
    # fallback reads 25 rows at a time (measured: 25 rows ≈ 16 KB, valid;
    # 50 rows ≈ 20 KB, truncated mid-string). Same cap logic applies to
    # the REST pages above (page_size=25).
    rows = []
    offset = 0
    while True:
        page = None
        last_err = None
        for _attempt in range(3):
            sql = ("select id, slug, title, city, price_text, price_basis, beds_text, "
                   "highlights, created_at from c21_portal_listings "
                   f"order by created_at desc limit 10 offset {offset}")
            out = subprocess.run(
                ["python3", "/home/hatch/workspace/findle-qa/rls-check-2026-11-17/sbq.py", sql],
                capture_output=True, text=True, timeout=120)
            lines = [l for l in out.stdout.split("\n") if not l.startswith("userConfirmation")]
            try:
                # strict=False: a raw control character inside a listing
                # text field must not fail the whole fetch.
                page = json.loads("\n".join(lines), strict=False)
                break
            except Exception as e:
                last_err = e
                time.sleep(2)
        if page is None:
            raise RuntimeError(f"sbq listings fetch failed at offset {offset}: {last_err}")
        if isinstance(page, dict) and "http_error" in page:
            raise RuntimeError(f"sbq listings fetch failed: {page}")
        rows.extend(page)
        if len(page) < 10:
            return rows
        offset += 10


def get_auth_email(key, user_id):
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


# ---------------------------------------------------------------------------
# Matching logic — mirror of lib/alerts.ts. Keep the two in sync.
# ---------------------------------------------------------------------------

def parse_price_cents(price_text):
    """Integer cents for an exact published price, else None. Bands and
    'Pricing TBA' return None — never zero, never a band floor."""
    if not price_text:
        return None
    m = re.search(r"\$([\d,]+(?:\.\d{1,2})?)([A-Za-z]*)", price_text)
    if not m:
        return None
    if re.fullmatch(r"(s|ms)", m.group(2), flags=re.I):
        return None
    dollars = float(m.group(1).replace(",", ""))
    if dollars <= 0:
        return None
    return round(dollars * 100)


def parse_beds_range(beds_text):
    """(min, max) bedroom counts from beds_text, or None when unknown.
    Only numbers attached to a bedroom token count — '4 bedrooms,
    3 bathrooms' is (4, 4), never (3, 4)."""
    if not beds_text:
        return None
    if re.search(r"see documents?", beds_text, flags=re.I):
        return None
    pair = re.search(r"(\d+)\s*[-\u2013]\s*(\d+)\s*(?:bedrooms?|beds?|br)\b",
                     beds_text, flags=re.I)
    if pair:
        a, b = int(pair.group(1)), int(pair.group(2))
        return (min(a, b), max(a, b))
    values = []
    compound = re.search(r"(\d+)\s*\+\s*(\d+)\s*(?:bedrooms?|beds?|br)\b",
                         beds_text, flags=re.I)
    if compound:
        values += [int(compound.group(1)), int(compound.group(2))]
    for m in re.finditer(r"(\d+(?:\.\d+)?)\s*(?:\+)?\s*(?:bedrooms?|beds?|br)\b",
                         beds_text, flags=re.I):
        n = float(m.group(1))
        if n > 0:
            values.append(int(n))
    if not values:
        return None
    return (min(values), max(values))


def fmt_cents(cents):
    return f"${round(cents / 100):,}"


def matches_saved_search(row, filters):
    """(matches, reasons) — every active filter must pass; an unknown
    value never satisfies an active filter."""
    reasons = []
    city = (filters or {}).get("city")
    if city:
        if (row.get("city") or "").strip().lower() != city.strip().lower():
            reasons.append(f"city is {row.get('city') or 'unknown'}, not {city}")
    min_p = (filters or {}).get("min_price_cents")
    max_p = (filters or {}).get("max_price_cents")
    if min_p is not None or max_p is not None:
        price = parse_price_cents(row.get("price_text"))
        if price is None:
            reasons.append("starting price is unpublished (Pricing TBA), so no price filter can be confirmed")
        else:
            if min_p is not None and price < min_p:
                reasons.append(f"starting price {fmt_cents(price)} is below the minimum {fmt_cents(min_p)}")
            if max_p is not None and price > max_p:
                reasons.append(f"starting price {fmt_cents(price)} is above the maximum {fmt_cents(max_p)}")
    min_beds = (filters or {}).get("min_beds")
    if min_beds is not None:
        rng = parse_beds_range(row.get("beds_text"))
        if rng is None:
            reasons.append("bedroom count is unpublished, so the minimum-bedrooms filter cannot be confirmed")
        elif rng[1] < min_beds:
            reasons.append(f"at most {rng[1]} bedrooms, below the minimum {min_beds}")
    home_type = (filters or {}).get("home_type")
    if home_type:
        haystack = " ".join([row.get("title") or ""] + list(row.get("highlights") or [])).lower()
        if home_type.strip().lower() not in haystack:
            reasons.append(f"no mention of {home_type!r} in the project title or highlights")
    return (len(reasons) == 0, reasons)


def price_drop_triggered(live_cents, threshold_cents):
    """True only when the live price is known AND strictly below the
    threshold. Pricing TBA (None) never triggers."""
    if live_cents is None:
        return False
    if not isinstance(threshold_cents, int) or threshold_cents <= 0:
        return False
    return live_cents < threshold_cents


def build_alert_email(user_alerts):
    """One summary email per user. user_alerts: list of dicts with
    kind/project_title/project_slug/summary. Raises ValueError on a
    forbidden-words trip."""
    lines = []
    for a in user_alerts:
        title = a.get("project_title") or "A project"
        slug = a.get("project_slug")
        link = f"{SITE_URL}/projects/{slug}" if slug else SITE_URL
        kind = "Price drop" if a.get("kind") == "price_drop" else "New match"
        lines.append(f"- {kind}: {title}\n  {a.get('summary') or ''}\n  {link}")
    subject = f"Your Findle alerts: {len(user_alerts)} new update{'s' if len(user_alerts) != 1 else ''}"
    body_text = (
        "Here are your latest Findle alerts.\n\n"
        + "\n\n".join(lines)
        + "\n\nSee all your alerts: " + SITE_URL + "/alerts\n"
        + "Findle — Discover Tomorrow's Real Estate Today"
    )
    html_items = "".join(
        f"<li style=\"margin:0 0 12px;\"><strong>{'Price drop' if a.get('kind') == 'price_drop' else 'New match'}:</strong> "
        f"{(a.get('project_title') or 'A project')}"
        + (f" — <a href=\"{SITE_URL}/projects/{a.get('project_slug')}\" style=\"color:#0B63CE;\">View project</a>" if a.get("project_slug") else "")
        + f"<br /><span style=\"color:#33415C;\">{a.get('summary') or ''}</span></li>"
        for a in user_alerts
    )
    html = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8" /><title>{subject}</title></head>
<body style="margin:0;padding:0;background:#F2F4F8;font-family:system-ui,-apple-system,sans-serif;">
<div style="max-width:600px;margin:0 auto;background:#ffffff;">
<div style="background:#060D36;padding:24px 28px;">
<div style="color:#42E5F7;font-weight:800;font-size:22px;">Findle</div>
<div style="color:#8A94B8;font-size:13px;margin-top:4px;">Your alerts &middot; Discover Tomorrow&rsquo;s Real Estate Today</div>
</div>
<div style="padding:28px;">
<p style="font-size:16px;line-height:1.55;color:#0B1233;">Here are your latest Findle alerts.</p>
<ul style="font-size:15px;line-height:1.55;color:#0B1233;">{html_items}</ul>
<p style="margin:24px 0 0;text-align:center;">
<a href="{SITE_URL}/alerts" style="display:inline-block;background:#060D36;color:#ffffff;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:999px;">See all your alerts</a>
</p></div>
<div style="padding:20px 28px;border-top:1px solid #E6EAF2;font-size:13px;color:#8A94B8;">
<p style="margin:0;">You&rsquo;re receiving this because you saved a search or watch on Findle. Turn email alerts off on <a href="{SITE_URL}/alerts" style="color:#0B63CE;">your alerts page</a>.</p>
</div></div></body></html>"""
    lowered = (subject + html + body_text).lower()
    for word in FORBIDDEN_WORDS:
        if word in lowered:
            raise ValueError(f"payload tripped forbidden-words guard: {word}")
    return subject, html, body_text


def send_email(subject, html_body, to_email):
    """Send one HTML email via the Gmail CLI. Returns (ok, error_text);
    ok None means the CLI timed out AFTER Gmail may have accepted it."""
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


def main():
    argv = sys.argv[1:]
    send_live = "--send" in argv
    since_days = 7
    i = 0
    while i < len(argv):
        if argv[i] == "--since-days" and i + 1 < len(argv):
            since_days = int(argv[i + 1])
            i += 2
        else:
            i += 1

    now_utc = datetime.now(timezone.utc)
    window_start = now_utc - timedelta(days=since_days)

    try:
        key = get_service_key()
        searches = rest_get(
            key, "/rest/v1/saved_searches?select=id,user_id,name,filters,email_alerts")
        watches = rest_get(
            key, "/rest/v1/price_drop_alerts?select=id,user_id,listing_id,project_slug,"
                 "project_title,threshold_price_cents,threshold_price_basis,last_known_price_cents")
        listings = fetch_listings(key)
        recorded = rest_get(
            key, "/rest/v1/saved_search_alerts?select=saved_search_id,price_drop_alert_id,"
                 "listing_id,kind&limit=5000")
    except Exception as e:
        print(f"QUERY_FAIL: {e}", file=sys.stderr)
        return 1

    by_id = {row["id"]: row for row in listings}
    already_new = {
        (r.get("saved_search_id"), r.get("listing_id"))
        for r in recorded if r.get("kind") == "new_match"
    }

    # Triggered alerts, grouped by owner for one summary email each.
    triggered = {}  # user_id -> list of alert dicts (with DB row payload)
    counts = {"new_match": 0, "price_drop": 0, "skipped": 0}

    # 1) Saved searches — only listings created inside the window count
    #    as "new" (a search must not re-alert on the whole back catalogue).
    new_listings = []
    for row in listings:
        try:
            created = datetime.fromisoformat((row.get("created_at") or "").replace("Z", "+00:00"))
        except ValueError:
            continue
        if created >= window_start:
            new_listings.append(row)
    for s in searches:
        filters = s.get("filters") or {}
        for row in new_listings:
            if (s["id"], row["id"]) in already_new:
                continue
            ok, _reasons = matches_saved_search(row, filters)
            if not ok:
                continue
            price = parse_price_cents(row.get("price_text"))
            summary = (
                f"New project matching “{s.get('name')}”"
                + (f" — starting price {fmt_cents(price)}" if price is not None else " — pricing not published yet")
            )
            triggered.setdefault(s["user_id"], []).append({
                "kind": "new_match", "saved_search_id": s["id"],
                "price_drop_alert_id": None, "listing_id": row["id"],
                "project_slug": row.get("slug"), "project_title": row.get("title"),
                "detail": {"summary": summary,
                           "live_price_cents": price,
                           "search_name": s.get("name")},
                "summary": summary, "email_ok": bool(s.get("email_alerts", True)),
            })
            counts["new_match"] += 1

    # 2) Price-drop watches — trigger only when the live price CHANGED
    #    and is now below the threshold.
    watch_updates = []  # (watch id, new last_known) to write on --send
    for w in watches:
        row = by_id.get(w.get("listing_id"))
        if row is None:
            counts["skipped"] += 1
            print(f"SKIP watch {w['id']}: project no longer listed")
            continue
        live_cents = parse_price_cents(row.get("price_text"))
        if live_cents is not None and live_cents != w.get("last_known_price_cents"):
            watch_updates.append((w["id"], live_cents))
        if not price_drop_triggered(live_cents, w.get("threshold_price_cents")):
            continue
        if live_cents == w.get("last_known_price_cents"):
            continue  # same price as last seen — already alerted
        summary = (
            f"{row.get('title') or 'A project you watch'} fell to "
            f"{fmt_cents(live_cents)} — below your threshold of "
            f"{fmt_cents(w['threshold_price_cents'])}"
        )
        triggered.setdefault(w["user_id"], []).append({
            "kind": "price_drop", "saved_search_id": None,
            "price_drop_alert_id": w["id"], "listing_id": row["id"],
            "project_slug": row.get("slug"), "project_title": row.get("title"),
            "detail": {"summary": summary, "live_price_cents": live_cents,
                       "threshold_price_cents": w["threshold_price_cents"],
                       "threshold_price_basis": w.get("threshold_price_basis")},
            "summary": summary, "email_ok": True,
        })
        counts["price_drop"] += 1

    if not triggered and not watch_updates:
        print(f"no alerts triggered (searches={len(searches)} watches={len(watches)} "
              f"new_listings={len(new_listings)})" + ("" if send_live else " (dry-run: 0 sent, 0 rows written)"))
        return 0

    if not send_live:
        for uid, alerts in triggered.items():
            for a in alerts:
                print(f"DRY-RUN user={uid} {a['kind']} project={a['project_title']!r}: {a['summary']}")
        for wid, live_price in watch_updates:
            print(f"DRY-RUN watch {wid}: last_known would update to {fmt_cents(live_price)}")
        print(f"new_match={counts['new_match']} price_drop={counts['price_drop']} "
              f"skipped={counts['skipped']} (dry-run: 0 sent, 0 rows written)")
        return 0

    # --send: record rows, update last_known, then email one summary
    # per user (only the alerts that user opted into by email).
    recorded_ids = {}
    for uid, alerts in triggered.items():
        for a in alerts:
            rows = rest_post(key, "/rest/v1/saved_search_alerts", {
                "user_id": uid, "kind": a["kind"],
                "saved_search_id": a["saved_search_id"],
                "price_drop_alert_id": a["price_drop_alert_id"],
                "listing_id": a["listing_id"],
                "project_slug": a["project_slug"],
                "project_title": a["project_title"],
                "detail": a["detail"], "status": "queued",
            })
            if rows and rows[0].get("id"):
                recorded_ids.setdefault(uid, []).append((a, rows[0]["id"]))
                print(f"RECORDED {a['kind']} user={uid} project={a['project_title']!r}")
    for wid, live_price in watch_updates:
        rest_patch(key, f"/rest/v1/price_drop_alerts?id=eq.{wid}",
                   {"last_known_price_cents": live_price})

    sent, unknown, failed, skipped = [], [], [], []
    for uid, pairs in recorded_ids.items():
        emailable = [a for a, _rid in pairs if a["email_ok"]]
        if not emailable:
            skipped.append((uid, "email alerts off"))
            print(f"SKIP email user={uid}: email alerts off for these searches")
            continue
        email = get_auth_email(key, uid)
        if not email or "@" not in email:
            skipped.append((uid, "no email on file"))
            print(f"SKIP email user={uid}: no email on file")
            continue
        if is_test_email(email):
            skipped.append((uid, "test/example address"))
            print(f"SKIP email user={uid}: test/example address {email}")
            continue
        try:
            subject, html_body, _text = build_alert_email(emailable)
        except ValueError as e:
            failed.append((uid, str(e)))
            print(f"FAIL user={uid} to={email}: {e}", file=sys.stderr)
            continue
        ok, err = send_email(subject, html_body, email)
        status = "sent" if ok is True else ("send_unknown" if ok is None else "failed")
        for _a, rid in pairs:
            rest_patch(key, f"/rest/v1/saved_search_alerts?id=eq.{rid}", {"status": status})
        if ok is True:
            sent.append((uid, email))
            print(f"SENT user={uid} to={email} alerts={len(emailable)}")
        elif ok is None:
            unknown.append((uid, email))
            print(f"UNKNOWN user={uid} to={email}: {err} — marked send_unknown, verify in Sent before resending", file=sys.stderr)
        else:
            failed.append((uid, err))
            print(f"FAILED user={uid} to={email}: {err}", file=sys.stderr)

    print(f"new_match={counts['new_match']} price_drop={counts['price_drop']} "
          f"sent={len(sent)} unknown={len(unknown)} failed={len(failed)} skipped={len(skipped)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
