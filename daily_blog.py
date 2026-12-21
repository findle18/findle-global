#!/usr/bin/env python3
"""Findle Journal — daily blog generator (2026-11-24).

Writes ONE new post per run into public.blog_posts as status='published'
(Sam approved the daily blog and authorized auto-publish on 2026-11-24 —
there is deliberately no approval step) and renders the Instagram-story
card Sam shares: ~/workspace/your_files/findle-blog/story-<slug>.jpg.

GROUNDING RULES (hard, enforced in code):
- Every price, size, date and figure in a post comes from a row in
  public.c21_portal_listings or from the verified-facts bank below
  (facts already verified on file: the HST-rebate rules and the Ontario
  land-transfer-tax brackets in lib/finance-engine.ts). Nothing is
  invented; where a builder has not published a figure, the post says so.
- Projects whose own record carries an uncertainty flag ("uncertain",
  "verify with builder", "status conflict", "not a fresh launch",
  "expired/parked") are NEVER spotlighted.
- The words for broker remuneration never appear: a scan of the title,
  description and body refuses the insert if they do.
- SEO caps from lib/blog.ts are mirrored here: headline <= 44 chars so
  headline + " | Findle Global" <= 60; description <= 155 chars.

TOPIC ROTATION (by published-post count, with data-availability
fallback): project-spotlight -> city-roundup -> buyer-education.
--topic forces one; --dry-run composes and prints without inserting
(and without writing the story card or llms.txt).

Modelled on finance_intro_delivery.py: same service-key lookup
(sb_api.py), same urllib REST pattern.

Exit codes: 0 = post published (JSON summary on stdout);
1 = no eligible topic/data or a failed step (nothing inserted).
"""
import argparse
import json
import os
import re
import subprocess
import sys
import urllib.parse
from datetime import date, datetime, timedelta, timezone

SUPABASE_URL = "https://dtmgulknjiogxnrcutgl.supabase.co"
SB_API = "/home/hatch/workspace/custom-connectors/custom.supabase/bin/sb_api.py"
REPO = os.path.dirname(os.path.abspath(__file__))
STORY_DIR = os.path.expanduser("~/workspace/your_files/findle-blog")
SITE = "https://www.findle.global"

HEADLINE_MAX = 44          # + " | Findle Global" (16) = 60-char title cap
DESCRIPTION_MAX = 155
FORBIDDEN = ("commission", "co-op", "coop ")
UNCERTAIN_MARKERS = (
    "uncertain", "verify with builder", "status conflict",
    "not a fresh launch", "expired/parked",
)
ROTATION = ("project-spotlight", "city-roundup", "buyer-education")

FONT_BOLD = "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"
FONT_SEMI = "/usr/share/fonts/truetype/noto/NotoSans-SemiBold.ttf"
FONT_REG = "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"
NAVY = (6, 13, 54)         # #060D36
CYAN = (66, 229, 247)      # #42E5F7
WHITE = (255, 255, 255)
MUTED = (178, 190, 214)


# ---------------------------------------------------------------------------
# Supabase REST (service role — the only writer of blog_posts)
# ---------------------------------------------------------------------------

def get_service_key():
    out = subprocess.run(
        ["python3", SB_API, "GET", "/v1/projects/dtmgulknjiogxnrcutgl/api-keys"],
        capture_output=True, text=True, timeout=30)
    lines = [l for l in out.stdout.split("\n") if not l.startswith("userConfirmation")]
    d = json.loads("\n".join(lines))
    keys = d if isinstance(d, list) else d.get("api_keys", [])
    return next(k["api_key"] for k in keys
                if k.get("name") == "service_role" and k.get("api_key", "").startswith("eyJhbGciOi"))


def rest(method, path, key, payload=None):
    """Supabase REST via curl. urllib's chunked reads truncate on this
    network path for payloads over ~35 KB (verified 2026-11-24: the same
    104 KB listings query completes via curl, IncompleteRead via
    urllib); curl is the reliable transport here."""
    cmd = ["curl", "-sS", "-X", method,
           "-H", f"apikey: {key}",
           "-H", f"Authorization: Bearer {key}",
           "-H", "Content-Type: application/json",
           "-H", "Prefer: return=representation",
           "-w", "\n%{http_code}"]
    if payload is not None:
        cmd += ["-d", json.dumps(payload)]
    cmd.append(SUPABASE_URL + path)
    last_err = None
    for _attempt in range(3):
        out = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
        if out.returncode != 0:
            last_err = RuntimeError(out.stderr.strip() or "curl failed")
            continue
        body, _, code = out.stdout.rpartition("\n")
        if int(code) >= 400:
            raise RuntimeError(f"REST {method} {path} -> {code}: {body[:300]}")
        return json.loads(body) if body.strip() else None
    raise last_err


LISTING_COLS = ("id,title,slug,city,developer,price_text,beds_text,sqft_text,"
                "selling_status,neighborhood,highlights,deposit_list,"
                "incentives_list,created_at")


def fetch_listings(key, days=None, limit=200):
    q = f"/rest/v1/c21_portal_listings?select={LISTING_COLS}&order=created_at.desc&limit={limit}"
    if days is not None:
        since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
        q += "&created_at=gte." + urllib.parse.quote(since)
    return rest("GET", q, key) or []


def fetch_posts(key):
    q = ("/rest/v1/blog_posts?select=slug,title,topic,source_project_ids,published_at"
         "&order=published_at.desc&limit=200")
    return rest("GET", q, key) or []


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def slugify(text):
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return s[:80].rstrip("-")


def clamp_description(text):
    clean = re.sub(r"\s+", " ", text).strip()
    if len(clean) <= DESCRIPTION_MAX:
        return clean
    cut = clean[: DESCRIPTION_MAX - 1]
    last_space = cut.rfind(" ")
    if last_space > 40:
        cut = cut[:last_space]
    return cut.strip() + "…"


def unique_slug(base, existing):
    if base not in existing:
        return base
    n = 2
    while f"{base}-{n}" in existing:
        n += 1
    return f"{base}-{n}"


def parse_price(text):
    """Numeric starting price from 'From $699,990' style text, else None."""
    if not text:
        return None
    m = re.search(r"\$\s?([\d,]{5,})", text)
    return int(m.group(1).replace(",", "")) if m else None


def money(n):
    return f"${n:,}"


def source_lines(row):
    return [h for h in (row.get("highlights") or []) if h.strip().lower().startswith("source:")]


def fact_lines(row):
    return [h for h in (row.get("highlights") or [])
            if not h.strip().lower().startswith("source:")]


def checked_date(row):
    """Verification date from the record's own source note, else created date."""
    for line in source_lines(row):
        m = re.search(r"(?:checked|verified|updated)\s+([A-Z][a-z]{2}\s+\d{1,2},\s+\d{4})", line)
        if m:
            return datetime.strptime(m.group(1), "%b %d, %Y").date()
    return datetime.fromisoformat(row["created_at"].replace("Z", "+00:00")).date()


def status_phrase(status):
    s = (status or "").lower()
    if "coming soon" in s:
        return "coming soon — registration is open"
    if "registration" in s:
        return "open for registration"
    if "selling" in s:
        return "now selling"
    return (status or "listed").lower()


def guard(post):
    """Refuse anything that breaks the grounding/SEO rules."""
    blob = (post["title"] + " " + post["description"] + " " + post["body_md"]).lower()
    for word in FORBIDDEN:
        if word in blob:
            raise ValueError(f"forbidden term in post: {word!r}")
    if len(post["title"]) > HEADLINE_MAX:
        raise ValueError(f"headline over {HEADLINE_MAX} chars: {post['title']!r}")
    if len(post["description"]) > DESCRIPTION_MAX:
        raise ValueError("description over cap after clamp (bug)")


# ---------------------------------------------------------------------------
# Topic composers — each returns a post dict or None when data is missing.
# ---------------------------------------------------------------------------

def eligible_spotlight(row):
    blob = " ".join(row.get("highlights") or []).lower()
    return not any(marker in blob for marker in UNCERTAIN_MARKERS)


def spotlight_score(row):
    score = min(len(fact_lines(row)), 3)
    if parse_price(row.get("price_text")):
        score += 2
    if row.get("sqft_text"):
        score += 2
    if row.get("beds_text") and row["beds_text"] != "See floor plans":
        score += 1
    if row.get("deposit_list"):
        score += 2
    if row.get("incentives_list"):
        score += 1
    return score


def compose_spotlight(listings, used_ids):
    # Spotlight = a NEWLY added project (last 7 days), never a stale row.
    cutoff = datetime.now(timezone.utc) - timedelta(days=7)
    fresh = [r for r in listings
             if r["id"] not in used_ids and eligible_spotlight(r)
             and datetime.fromisoformat(r["created_at"].replace("Z", "+00:00")) >= cutoff]
    if not fresh:
        return None
    row = max(fresh, key=lambda r: (spotlight_score(r), r["created_at"]))
    title, city, dev = row["title"], row["city"], row.get("developer") or ""
    status = status_phrase(row.get("selling_status"))
    price = row.get("price_text") or "Pricing TBA"
    facts = fact_lines(row)
    verified = checked_date(row)

    if "now selling" in status:
        headline = f"{title} in {city}: Now Selling"
    elif "registration" in status:
        headline = f"{title} in {city}: Registration Open"
    else:
        headline = f"{title} in {city}: What We Know"
    if len(headline) > HEADLINE_MAX:
        headline = f"{title}: What We Know"
    if len(headline) > HEADLINE_MAX:
        headline = headline[:HEADLINE_MAX].rstrip(" -:")

    nb = row.get("neighborhood")
    where = nb if (nb and city.lower() in nb.lower()) else (f"{nb}, {city}" if nb else city)
    price_sentence = (
        f"Prices start at {price[5:] if price.startswith('From ') else price}."
        if parse_price(price) else
        "The builder has not published pricing yet."
    )
    lede = (f"{title} is {status} in {where}"
            + (f", by {dev}." if dev else ".")
            + f" {price_sentence} "
              "Here is what is actually on the record so far — and what has not been published yet.")

    lines = [lede, "", "## What we know", ""]
    bullets = []
    if dev:
        bullets.append(f"**Builder:** {dev}")
    bullets.append(f"**Status:** {row.get('selling_status')}")
    bullets.append(f"**Price:** {price}")
    if row.get("sqft_text"):
        bullets.append(f"**Home sizes:** {row['sqft_text']}")
    if row.get("beds_text") and row["beds_text"] != "See floor plans":
        bullets.append(f"**Bedrooms:** {row['beds_text']}")
    for fact in facts:
        fact = fact.strip()
        if fact in (price, "Price not yet published"):
            continue  # already carried by the Price bullet above
        bullets.append(fact)
    lines += [f"- {b}" for b in bullets]
    if row.get("deposit_list"):
        lines += ["", "## The deposit schedule", "",
                  "The builder's published deposit schedule for this project:"]
        lines += [f"- {d}" for d in row["deposit_list"]]
    if row.get("incentives_list"):
        lines += ["", "## Published incentives", ""]
        lines += [f"- {i}" for i in row["incentives_list"]]
    lines += [
        "", "## Findle's Read", "",
        (f"The straight answer: {title} is a real, current option in {city} — "
         f"{status}, with the facts above taken from the builder's own published material. "
         + ("The price is published, so the next step is the deposit schedule and closing costs, not a guess. "
            if parse_price(price) else
            "Pricing is not published yet, so anyone quoting you a number today is guessing — register, and wait for the builder's release. ")
         + f"See the full record: [{title}](/projects/{row['slug']})."),
    ]
    sources = [{
        "label": f"Findle project record — {title}, {city}",
        "detail": ("Facts as recorded on Findle from the builder's published material. "
                   + " ".join(source_lines(row))
                   + f" Record added to Findle {row['created_at'][:10]}.").strip(),
    }]
    return {
        "slug_base": slugify(headline),
        "title": headline,
        "description": clamp_description(
            f"{title} by {dev} in {city}: {status}. {price_sentence} "
            "Verified facts, deposits and Findle's Read."),
        "body_md": "\n".join(lines),
        "topic": "project-spotlight",
        "source_project_ids": [row["id"]],
        "sources": sources,
        "verified_on": verified.isoformat(),
    }


def compose_roundup(listings, used_ids):
    cutoff = datetime.now(timezone.utc) - timedelta(days=14)
    fresh = [r for r in listings
             if datetime.fromisoformat(r["created_at"].replace("Z", "+00:00")) >= cutoff]
    by_city = {}
    for r in fresh:
        by_city.setdefault(r["city"], []).append(r)
    candidates = [(c, rs) for c, rs in by_city.items() if len(rs) >= 3]
    if not candidates:
        return None
    city, rows = max(candidates, key=lambda kv: len(kv[1]))
    rows = sorted(rows, key=lambda r: r["created_at"], reverse=True)
    # The post renders at most 8 projects (rows[:8] below), so slice
    # FIRST: every count in the post — headline, lede, TBA sentence,
    # sources, source_project_ids — must come from the rendered list,
    # never from the full city batch. (Toronto, Nov 25, 2026: 11 fresh
    # rows, 8 rendered, headline said 11 and "10 of 11 TBA" while the
    # visible 8 were 7 TBA.)
    rows = rows[:8]
    priced = [parse_price(r.get("price_text")) for r in rows]
    priced = [p for p in priced if p]
    tba = sum(1 for r in rows if not parse_price(r.get("price_text")))
    verified = max(checked_date(r) for r in rows)

    headline = f"{city} Pre-Con: {len(rows)} New Projects to Know"
    if len(headline) > HEADLINE_MAX:
        headline = f"{city}: {len(rows)} New Projects This Month"
    if len(headline) > HEADLINE_MAX:
        headline = headline[:HEADLINE_MAX].rstrip(" -:")

    if len(priced) >= 2:
        floor_sentence = f"Published starting prices run from {money(min(priced))} up."
    elif len(priced) == 1:
        floor_sentence = f"Only one has published pricing so far — from {money(priced[0])}."
    else:
        floor_sentence = "Most builders have not published pricing yet."
    lede = (f"{len(rows)} new pre-construction projects landed on Findle in {city} "
            f"in the last two weeks. {floor_sentence} "
            "Here they are — only what the builders have actually published.")
    lines = [lede, "", "## The new projects", ""]
    for r in rows[:8]:
        price = r.get("price_text") or "Pricing TBA"
        lines.append(f"- **[{r['title']}](/projects/{r['slug']})** — {price} · "
                     f"{r.get('selling_status')} · {r.get('developer') or 'Builder TBA'}")
    lines += ["", "## Findle's Read", "",
              (f"The straight answer: {city} is where the new supply is landing right now. "
               + (f"{tba} of these {len(rows)} projects still show pricing as TBA — "
                  "on those, the honest move is to register and wait for the builder's number, "
                  "not to work off anyone's estimate. " if tba else "")
               + "Every project above links to its full record with the published facts.")]
    sources = [{
        "label": f"Findle project records — {city}",
        "detail": (f"{len(rows)} projects added to Findle between {rows[-1]['created_at'][:10]} "
                   f"and {rows[0]['created_at'][:10]}; prices and statuses as recorded from "
                   "builder-published material."),
    }]
    return {
        "slug_base": slugify(headline),
        "title": headline,
        "description": clamp_description(
            f"{len(rows)} new pre-con projects landed in {city} in the last two weeks. "
            "Names, prices and statuses — only what builders have published."),
        "body_md": "\n".join(lines),
        "topic": "city-roundup",
        "source_project_ids": [r["id"] for r in rows],
        "sources": sources,
        "verified_on": verified.isoformat(),
    }


# --- Buyer education: verified facts only (on file) -------------------------

def ontario_ltt(price):
    """Ontario land transfer tax — marginal brackets exactly as encoded in
    lib/finance-engine.ts (0.5% to $55k; 1% to $250k; 1.5% to $400k;
    2% to $2M; 2.5% above)."""
    brackets = [(55_000, 0.005), (250_000, 0.01), (400_000, 0.015),
                (2_000_000, 0.02), (float("inf"), 0.025)]
    tax, prev = 0.0, 0
    for cap, rate in brackets:
        if price <= prev:
            break
        tax += (min(price, cap) - prev) * rate
        prev = cap
    return round(tax)


def education_bank(listings):
    bank = []

    headline = "Ontario's New-Home HST Rebate, Explained"
    body = "\n".join([
        "If you buy a newly built home in Ontario, you may get a large share of the HST back — "
        "up to $130,000 combined on a home up to $1 million under the current temporary program. "
        "Here is how the pieces actually fit together.",
        "", "## The federal piece", "",
        "Bill C-4 received Royal Assent on March 12, 2026. For first-time buyers, it rebates "
        "100% of the 5% federal part of HST — up to $50,000 — on new homes priced up to "
        "$1 million, phasing out by $1.5 million. It covers agreements signed on or after "
        "March 20, 2025 and before 2031.",
        "", "## The Ontario piece", "",
        "Ontario's first-time buyer rebate matches up to $80,000 on the provincial part. "
        "On top of that, a temporary enhancement covers agreements signed between "
        "April 1, 2026 and March 31, 2027 for ANY buyer: the full 13% HST back on homes "
        "up to $1 million — up to $130,000 combined.",
        "", "## Findle's Read", "",
        "The straight answer: on a qualifying new home at or under $1 million, the HST line "
        "that used to sit in your closing costs can largely disappear — but only inside the "
        "windows above, and the agreement date is what counts. Run the numbers on any project "
        "with [Findle Finance](/finance) before you sign, and confirm eligibility with your "
        "lawyer — this post is education, not tax advice.",
    ])
    bank.append({
        "slug_base": "ontario-new-home-hst-rebate-explained",
        "title": headline,
        "description": clamp_description(
            "Up to $130,000 of HST back on a new Ontario home: the federal first-time buyer "
            "rebate, Ontario's match, and the temporary window ending March 31, 2027."),
        "body_md": body,
        "topic": "buyer-education",
        "source_project_ids": [],
        "sources": [{
            "label": "Program rules on file with Findle",
            "detail": ("Federal first-time home buyers' GST/HST rebate (Bill C-4, Royal Assent "
                       "March 12, 2026) and Ontario's matching + temporary enhanced rebates, as "
                       "recorded in Findle's verified program notes (public/llms.txt) and the "
                       "Findle Finance rules."),
        }],
        "verified_on": date.today().isoformat(),
    })

    example_price = 800_000
    tax = ontario_ltt(example_price)
    headline = "Land Transfer Tax: What Ontario Buyers Pay"
    body = "\n".join([
        f"Ontario land transfer tax is a closing cost every buyer pays — on an {money(example_price)} "
        f"home it comes to {money(tax)} before any rebate. Here is the actual schedule, "
        "and the one rebate that cuts it.",
        "", "## The brackets", "",
        "The tax is marginal — each slice of the price is taxed at its own rate:",
        "- **0.5%** on the first $55,000",
        "- **1%** on the portion from $55,000 to $250,000",
        "- **1.5%** on the portion from $250,000 to $400,000",
        "- **2%** on the portion from $400,000 to $2,000,000",
        "- **2.5%** on anything above $2,000,000",
        "", "## The first-time buyer rebate", "",
        "First-time buyers get up to $4,000 back against the provincial tax. On the "
        f"{money(example_price)} example above, that brings the bill from {money(tax)} "
        f"to {money(tax - 4000)}. Buying in Toronto? The city charges its own municipal "
        "land transfer tax on the same brackets, on top of the provincial one.",
        "", "## Findle's Read", "",
        "The straight answer: land transfer tax is not a surprise cost — it is a knowable "
        "number, and it belongs in your closing budget from day one. Findle's "
        "[closing cash estimator](/tools/pre-construction-cash-needed) runs it for any "
        "price in seconds.",
    ])
    bank.append({
        "slug_base": "ontario-land-transfer-tax-what-buyers-pay",
        "title": headline,
        "description": clamp_description(
            "Ontario land transfer tax brackets, a worked $800,000 example, the $4,000 "
            "first-time buyer rebate, and Toronto's extra municipal tax — plainly explained."),
        "body_md": body,
        "topic": "buyer-education",
        "source_project_ids": [],
        "sources": [{
            "label": "Ontario land transfer tax rules, as encoded in Findle Finance",
            "detail": ("Marginal brackets and the $4,000 first-time buyer rebate per "
                       "lib/finance-engine.ts; Toronto municipal land transfer tax uses the "
                       "same schedule, charged in addition."),
        }],
        "verified_on": date.today().isoformat(),
    })

    example = next((r for r in listings if r.get("deposit_list")), None)
    if example:
        headline = "How to Read a Pre-Con Deposit Schedule"
        lines = [
            "A pre-construction deposit schedule looks like a list of dates and dollar "
            "amounts — and it decides whether a project fits your cash flow long before "
            "closing day does. Here is how to read one, using a real published schedule.",
            "", "## The example", "",
            f"[{example['title']}](/projects/{example['slug']}) in {example['city']} "
            f"({example.get('developer') or 'builder on record'}) publishes this schedule:",
        ]
        lines += [f"- {d}" for d in example["deposit_list"]]
        lines += [
            "", "## How to read it", "",
            "- **Add it up.** The total across all instalments is your real deposit — "
            "compare totals between projects, not just the first payment.",
            "- **Watch the clock, not the calendar.** Most instalments are due a set "
            "number of days after signing, so the schedule is a countdown from YOUR "
            "signing date.",
            "- **The last instalment is not the end.** Whatever of your down payment is "
            "not covered by deposits is still due at closing, on top of closing costs.",
            "", "## Findle's Read", "",
            "The straight answer: a low first payment with a heavy back end can be harder "
            "to carry than a bigger deposit spread evenly. Findle shows the published "
            "schedule on every project record that has one, and the "
            "[deposit schedule builder](/tools/deposit-schedule) lays any schedule out "
            "date by date.",
        ]
        bank.append({
            "slug_base": "how-to-read-a-pre-con-deposit-schedule",
            "title": headline,
            "description": clamp_description(
                f"A real published deposit schedule — from {example['title']} in "
                f"{example['city']} — and the three things to check before you sign."),
            "body_md": "\n".join(lines),
            "topic": "buyer-education",
            "source_project_ids": [example["id"]],
            "sources": [{
                "label": f"Findle project record — {example['title']}, {example['city']}",
                "detail": ("Deposit schedule as published by the builder and recorded on "
                           "Findle. " + (" ".join(source_lines(example)) or "")),
            }],
            "verified_on": checked_date(example).isoformat(),
        })
    return bank


def compose_education(listings, posts):
    done = {p["slug"] for p in posts}
    for item in education_bank(listings):
        if item["slug_base"] not in done:
            return item
    return None


# ---------------------------------------------------------------------------
# Story card (1080x1920) — Findle navy/cyan
# ---------------------------------------------------------------------------

def render_story_card(post, slug):
    from PIL import Image, ImageDraw, ImageFont

    os.makedirs(STORY_DIR, exist_ok=True)
    img = Image.new("RGB", (1080, 1920), NAVY)
    d = ImageDraw.Draw(img)
    bold = lambda s: ImageFont.truetype(FONT_BOLD, s)
    semi = lambda s: ImageFont.truetype(FONT_SEMI, s)
    reg = lambda s: ImageFont.truetype(FONT_REG, s)

    d.rectangle([0, 0, 1080, 14], fill=CYAN)
    d.text((72, 84), "FINDLE", font=bold(64), fill=WHITE)
    d.text((72, 168), "Discover Tomorrow's Real Estate Today.", font=reg(30), fill=MUTED)
    d.rectangle([72, 248, 240, 254], fill=CYAN)

    d.text((72, 560), "N E W   O N   T H E   F I N D L E   B L O G", font=semi(34), fill=CYAN)

    words, lines, cur = post["title"].split(), [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        if d.textlength(trial, font=bold(96)) <= 936:
            cur = trial
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    y = 660
    for line in lines[:5]:
        d.text((72, y), line, font=bold(96), fill=WHITE)
        y += 118

    topic_labels = {"project-spotlight": "Project Spotlight",
                    "city-roundup": "Market Roundup",
                    "buyer-education": "Buyer Guide"}
    meta = f"{topic_labels[post['topic']]} · {date.today().strftime('%B %d, %Y')}"
    d.text((72, y + 36), meta, font=reg(36), fill=MUTED)

    d.rectangle([72, 1690, 1008, 1696], fill=CYAN)
    url_text = f"findle.global/blogs/{slug}"
    url_size = 40
    while url_size > 24 and d.textlength(url_text, font=semi(url_size)) > 936:
        url_size -= 2
    d.text((72, 1736), url_text, font=semi(url_size), fill=CYAN)
    d.text((72, 1800), "Read it on the Findle Journal", font=reg(32), fill=MUTED)

    path = os.path.join(STORY_DIR, f"story-{slug}.jpg")
    img.save(path, "JPEG", quality=90)
    return path


# ---------------------------------------------------------------------------
# llms.txt — keep the "Latest journal posts" section current (latest 10)
# ---------------------------------------------------------------------------

def update_llms(posts):
    path = os.path.join(REPO, "public", "llms.txt")
    with open(path) as fh:
        text = fh.read()
    entries = ["", "<!-- daily_blog.py maintains this section: newest first, latest 10. -->", ""]
    for p in posts[:10]:
        entries.append(f"- [{p['title']}]({SITE}/blogs/{p['slug']})")
    entries.append("")
    block = "## Latest journal posts\n" + "\n".join(entries) + "\n## Notes"
    new = re.sub(r"## Latest journal posts\n.*?## Notes", block, text, flags=re.S)
    if new != text:
        with open(path, "w") as fh:
            fh.write(new)


# ---------------------------------------------------------------------------

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--topic", choices=ROTATION, default=None)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    key = get_service_key()
    listings = fetch_listings(key, days=30, limit=150)
    posts = fetch_posts(key)
    used_ids = set()
    for p in posts:
        used_ids.update(p.get("source_project_ids") or [])

    if args.topic:
        order = [args.topic] + [t for t in ROTATION if t != args.topic]
    else:
        start = len(posts) % len(ROTATION)
        order = [ROTATION[(start + i) % len(ROTATION)] for i in range(len(ROTATION))]

    composers = {
        "project-spotlight": lambda: compose_spotlight(listings, used_ids),
        "city-roundup": lambda: compose_roundup(listings, used_ids),
        "buyer-education": lambda: compose_education(listings, posts),
    }
    post = None
    for topic in order:
        post = composers[topic]()
        if post:
            break
    if not post:
        print(json.dumps({"ok": False, "error": "no eligible topic with verified data"}))
        return 1

    guard(post)
    existing_slugs = {p["slug"] for p in posts}
    slug = unique_slug(post.pop("slug_base"), existing_slugs)

    if args.dry_run:
        print(json.dumps({"ok": True, "dry_run": True, "slug": slug, **post}, indent=2))
        return 0

    row = {
        "slug": slug,
        "title": post["title"],
        "description": post["description"],
        "body_md": post["body_md"],
        "topic": post["topic"],
        "source_project_ids": post["source_project_ids"],
        "sources": post["sources"],
        "verified_on": post["verified_on"],
        "status": "published",
        "published_at": datetime.now(timezone.utc).isoformat(),
    }
    inserted = rest("POST", "/rest/v1/blog_posts", key, row)
    if not inserted:
        print(json.dumps({"ok": False, "error": "insert returned no row"}))
        return 1

    card = render_story_card(post, slug)
    update_llms(fetch_posts(key))
    print(json.dumps({
        "ok": True,
        "slug": slug,
        "title": post["title"],
        "topic": post["topic"],
        "url": f"{SITE}/blogs/{slug}",
        "story_card": card,
        "post_id": inserted[0]["id"],
    }, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
