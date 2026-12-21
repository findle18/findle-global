#!/usr/bin/env python3
"""Price-basis / deposit / occupancy acquisition list (read-only).

Ranks builders and projects missing price basis, deposit schedule or
occupancy so outreach can target the gaps that unlock the most pages.
Also emits a builder canonical-merge PROPOSAL (variant groups) — a
proposal only: this script never writes to the DB and never sends
anything.

Usage:
    python3 scripts/price-basis-acquisition.py [--out report.md]
    python3 scripts/price-basis-acquisition.py --canonical-proposal [--out proposal.md]

Env: NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY, read
from the environment or ./.env.local (same convention as
scripts/data-qa-report.py). Anon-key public read only.

Definitions (mirroring site code):
- Price basis missing: price_basis column empty/unknown AND
  lib/finance.ts parsePriceBasis(price_text) would return 'unknown'.
- Deposit missing: deposit_list empty / all blank.
- Occupancy missing: no highlights line passes the lib/project-meta.ts
  occupancyLine keyword + date-token + exclusion checks.
- Active = selling_status 'Selling Now' / 'Selling' (local-seo audit
  definition); ranking weights active projects first.
"""
import argparse
import collections
import datetime
import json
import os
import re
import subprocess
import sys

COLS = ("id,slug,title,city,developer,price_text,price_basis,deposit_list,"
        "highlights,incentives_list,selling_status,created_at")

OCC_KEYWORDS = re.compile(r"occupancy|completion|closing|closings|move-in|possession", re.I)
OCC_EXCLUDE = re.compile(
    r"tba|not confirmed|not yet|not published|no\s+[^.;]*?dates?\s+[^.;]*?published|"
    r"closing credit|closing cost|timing not confirmed|differs from|note:|"
    r"sources conflict|verify against", re.I)
DATE_TOKEN = re.compile(
    r"(spring|summer|fall|autumn|winter)\s+20\d\d|"
    r"(january|february|march|april|may|june|july|august|september|october|november|december|"
    r"jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)[.]?\s+20\d\d|"
    r"Q[1-4]\s+20\d\d|20\d\d|\d+\s*[-–]\s*\d+\s*days|move-in ready|possession available now", re.I)


def load_env():
    env = dict(os.environ)
    if not env.get("NEXT_PUBLIC_SUPABASE_URL"):
        try:
            with open(os.path.join(os.getcwd(), ".env.local")) as f:
                for line in f:
                    m = re.match(r"\s*([A-Z_]+)=(.*)", line)
                    if m:
                        env.setdefault(m.group(1), m.group(2).strip().strip('"').strip("'"))
        except FileNotFoundError:
            pass
    return env


def fetch_rows(url, key):
    rows, offset = [], 0
    while True:
        # curl, not urllib (see data-qa-report.py note).
        out = subprocess.run(
            ["curl", "-sS", "--retry", "3", "--max-time", "60",
             "-H", f"apikey: {key}", "-H", f"Authorization: Bearer {key}",
             f"{url}/rest/v1/c21_portal_listings?select={COLS}&limit=500&offset={offset}"],
            capture_output=True, text=True, timeout=200,
        )
        if out.returncode != 0:
            raise RuntimeError(f"curl failed: {out.stderr[:300]}")
        batch = json.loads(out.stdout)
        rows.extend(batch)
        if len(batch) < 500:
            return rows
        offset += 500


def basis_known(row):
    col = (row.get("price_basis") or "").strip().lower()
    if col and col != "unknown":
        return True
    p = (row.get("price_text") or "").lower()
    needles = ("net of hst", "net of the hst", "after hst rebate",
               "after the hst rebate", "net hst", "excl", "excluding hst",
               "plus hst", "+ hst", "hst extra", "hst on top", "incl",
               "inclusive of hst", "hst included")
    return any(n in p for n in needles)


def deposit_known(row):
    return any(str(s).strip() for s in (row.get("deposit_list") or []))


def occupancy_known(row):
    for raw in row.get("highlights") or []:
        line = (raw or "").strip()
        if not line or OCC_EXCLUDE.search(line):
            continue
        if OCC_KEYWORDS.search(line) and DATE_TOKEN.search(line):
            return True
    return False


def is_active(row):
    return (row.get("selling_status") or "").strip().lower() in ("selling now", "selling")


def gaps(row):
    out = []
    if not basis_known(row):
        out.append("price basis")
    if not deposit_known(row):
        out.append("deposit")
    if not occupancy_known(row):
        out.append("occupancy")
    return out


def acquisition_report(rows, today):
    active = [r for r in rows if is_active(r)]
    lines = [
        "# Price-basis / deposit / occupancy acquisition list",
        "",
        f"Generated {today} by scripts/price-basis-acquisition.py (read-only, anon-key "
        f"public read). {len(rows)} listings, {len(active)} active-selling "
        "('Selling Now'/'Selling'). No DB writes, no sends — outreach list only.",
        "",
        "Definitions: price basis missing = price_basis column empty/unknown and no basis "
        "words in price_text (lib/finance.ts parsePriceBasis); deposit missing = empty "
        "deposit_list; occupancy missing = no highlights line passes the "
        "lib/project-meta.ts occupancyLine checks.",
        "",
    ]
    for label, pool in (("active-selling", active), ("all", rows)):
        n = len(pool)
        lines.append(
            f"- Missing among {label} ({n}): price basis "
            f"{sum(1 for r in pool if not basis_known(r))}, deposit "
            f"{sum(1 for r in pool if not deposit_known(r))}, occupancy "
            f"{sum(1 for r in pool if not occupancy_known(r))}, all three "
            f"{sum(1 for r in pool if len(gaps(r)) == 3)}.")
    lines += ["", "## Builders ranked by active-selling gaps", "",
              "Score = active projects missing price basis + deposit + occupancy "
              "(each gap counts 1; max 3 per project). Ask each builder for the "
              "missing items across all their active projects in one outreach.", "",
              "| Rank | Builder (as listed) | Active projects | Missing basis | "
              "Missing deposit | Missing occupancy | Score |",
              "|---:|---|---:|---:|---:|---:|---:|"]
    by_builder = collections.defaultdict(list)
    for r in active:
        by_builder[(r.get("developer") or "").strip() or "(blank)"].append(r)
    ranked = []
    for name, pool in by_builder.items():
        mb = sum(1 for r in pool if not basis_known(r))
        md = sum(1 for r in pool if not deposit_known(r))
        mo = sum(1 for r in pool if not occupancy_known(r))
        if mb + md + mo:
            ranked.append((-(mb + md + mo), name, len(pool), mb, md, mo))
    for i, (neg, name, n, mb, md, mo) in enumerate(sorted(ranked)[:50], 1):
        lines.append(f"| {i} | {name} | {n} | {mb} | {md} | {mo} | {-neg} |")
    lines += ["", "## Active-selling projects missing all three", "",
              "| Project | City | Builder (as listed) | Slug |",
              "|---|---|---|---|"]
    triple = [r for r in active if len(gaps(r)) == 3]
    triple.sort(key=lambda r: ((r.get("developer") or ""), (r.get("title") or "")))
    for r in triple[:100]:
        lines.append(f"| {r.get('title') or ''} | {r.get('city') or ''} | "
                     f"{(r.get('developer') or '').strip()} | {r.get('slug') or ''} |")
    if len(triple) > 100:
        lines.append(f"\n… and {len(triple) - 100} more active projects missing all three "
                     "(raise the cap in the script for the full list).")
    lines.append("")
    return "\n".join(lines)


# --- Builder canonical-merge proposal -------------------------------------

SUFFIXES = {"homes", "home", "developments", "development", "inc", "ltd",
            "corp", "corporation", "group", "groups", "communities",
            "company", "limited", "the"}


def core_key(name):
    words = re.sub(r"[^a-z0-9 ]", " ", name.lower().replace("&", " and ")).split()
    while words and words[-1] in SUFFIXES:
        words.pop()
    while words and words[0] == "the":
        words.pop(0)
    return " ".join(words)


def alias_table():
    """Parse lib/developer-aliases.ts CANONICAL map (repo-relative)."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                        "..", "lib", "developer-aliases.ts")
    table = {}
    try:
        text = open(path).read()
    except FileNotFoundError:
        return table
    for key, canon in re.findall(r"'([^']+)':\s*'([^']+)'", text):
        table[key] = canon
    return table


def canonical_proposal(rows, today):
    counts = collections.Counter(
        (r.get("developer") or "").strip() for r in rows if (r.get("developer") or "").strip())
    aliases = alias_table()

    def norm(name):
        return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ",
                      name.lower().replace("&", " and "))).strip()

    # Group 1: reviewed alias table (code-layer canonical already exists).
    alias_groups = collections.defaultdict(list)
    for raw, n in counts.items():
        canon = aliases.get(norm(raw))
        if canon:
            alias_groups[canon].append((raw, n))
    alias_groups = {c: v for c, v in alias_groups.items()
                    if len(v) > 1 or v[0][0] != c}

    # Group 2: unreviewed core-key collisions (suffix/case/punct variants
    # not covered by the alias table) — candidates needing human review.
    core_groups = collections.defaultdict(list)
    for raw, n in counts.items():
        if norm(raw) in aliases:
            continue
        core_groups[core_key(raw)].append((raw, n))
    core_groups = {c: v for c, v in core_groups.items() if c and len(v) > 1}

    total_groups = len(alias_groups) + len(core_groups)
    multi_variant_alias = sum(1 for v in alias_groups.values() if len(v) > 1)
    lines = [
        "# Builder canonical-merge proposal",
        "",
        f"Generated {today} by scripts/price-basis-acquisition.py --canonical-proposal "
        "(read-only). PROPOSAL ONLY — no DB merge, no code merge has been performed. "
        f"{len(counts)} distinct developer strings across {len(rows)} listings; "
        f"{total_groups} variant groups found "
        f"({len(alias_groups)} already covered by the reviewed code-layer alias table "
        f"in lib/developer-aliases.ts — {multi_variant_alias} of them with more than one "
        f"raw variant in the DB, the rest single-variant renames — plus "
        f"{len(core_groups)} unreviewed core-key collisions).",
        "",
        "## A. Already aliased at the code layer (DB strings still variant)",
        "",
        "Merging these in the DB would make stored data match the canonical display "
        "name the site already renders. Counts are listings per raw string.",
        "",
        "| Proposed canonical | Raw variants (listings) |",
        "|---|---|",
    ]
    for canon in sorted(alias_groups):
        variants = ", ".join(f"{raw} ({n})" for raw, n in
                             sorted(alias_groups[canon], key=lambda x: -x[1]))
        lines.append(f"| {canon} | {variants} |")
    lines += ["", "## B. Unreviewed variant candidates (human check required)", "",
              "Same core name after stripping corporate suffixes/case/punctuation, but "
              "NOT in the reviewed alias table. Some may be distinct firms or "
              "joint-venture credits — do not merge without external evidence "
              "(see the flagged-only list in lib/developer-aliases.ts).", "",
              "| Core key | Raw variants (listings) |",
              "|---|---|"]
    for core in sorted(core_groups):
        variants = ", ".join(f"{raw} ({n})" for raw, n in
                             sorted(core_groups[core], key=lambda x: -x[1]))
        lines.append(f"| {core} | {variants} |")
    lines += ["", "## Recommended next step", "",
              "Sam approves group by group; approved groups merge in the DB with the "
              "raw string retained in an audit note, then the alias table entries for "
              "merged groups can be retired. Nothing here authorizes a merge.", ""]
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--canonical-proposal", action="store_true",
                    help="emit builder canonical-merge proposal instead")
    ap.add_argument("--out", help="write markdown to this path (default stdout)")
    args = ap.parse_args()
    env = load_env()
    url = (env.get("NEXT_PUBLIC_SUPABASE_URL") or "").rstrip("/")
    key = env.get("NEXT_PUBLIC_SUPABASE_ANON_KEY") or ""
    if not url or not key:
        print("NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY not set",
              file=sys.stderr)
        return 2
    rows = fetch_rows(url, key)
    today = datetime.date.today().isoformat()
    text = (canonical_proposal(rows, today) if args.canonical_proposal
            else acquisition_report(rows, today))
    if args.out:
        os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
        with open(args.out, "w") as f:
            f.write(text)
        print(f"wrote {args.out} ({len(rows)} listings read)")
    else:
        print(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
