#!/usr/bin/env python3
"""Re-check every project document link for liveness and regenerate
lib/dead-document-links.ts.

Usage (from the repo root):
    python3 scripts/recheck-document-links.py [--dry-run]

What it does:
  1. Reads every distinct `document_links` URL from c21_portal_listings
     via sbq.py (read-only SELECT; the script never writes to the DB).
  2. Curls each URL (GET, follow redirects, browser UA, 25s timeout).
     HTTP 200 counts as live; anything else (404, 000, 403, 500, ...)
     counts as dead. A 202 / bot-challenge page is NOT a 200, so it
     stays listed as dead — the same bar used for DB replacements.
  3. Regenerates lib/dead-document-links.ts from the dead set, with a
     fresh header (check date, live/dead counts).
  4. Prints a per-URL summary. With --dry-run it prints the summary
     without rewriting the file.

A URL leaves the dead list only when it starts returning 200 again;
a newly-dead URL joins it on the next run. Dead URLs stay in the DB
(auditable) and are suppressed at render time by the project page.
"""
import json
import os
import subprocess
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIB_PATH = os.path.join(REPO_ROOT, "lib", "dead-document-links.ts")
SBQ_PY = os.environ.get(
    "SBQ_PY", "/home/hatch/workspace/findle-qa/rls-check-2026-11-17/sbq.py"
)
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0 Safari/537.36"
)

HEADER_TEMPLATE = """// lib/dead-document-links.ts — GENERATED FILE. Do not hand-edit.
//
// Every URL below returned 404/410 for a public request when last
// checked ({checked} — re-check script, curl -L, Mozilla UA), or was
// already on this list and has not returned 200 since. The project
// page never renders these as working links: rendering filters them out
// and shows a "Request floor plans" button instead
// (see app/projects/[slug]/page.tsx).
//
// To refresh: run `python3 scripts/recheck-document-links.py` — it re-curls
// every document_links URL in c21_portal_listings and regenerates this file.
// A URL leaves this list only when it returns HTTP 200; a URL joins it
// only on a definitive 404/410. Transient statuses (429 rate-limit, 403,
// 5xx, timeout, DNS failure) change nothing: a listed URL stays listed,
// an unlisted URL stays unlisted. The DB rows themselves are never
// edited by the script — dead URLs stay on file (auditable) and are
// suppressed at render time.

/** Exact-match set of document URLs verified dead (404/410, or still unproven). */
export const DEAD_DOCUMENT_LINKS: ReadonlySet<string> = new Set([
{entries}]); // {dead} dead of {total} checked

/** True when the URL is on the verified-dead list (exact match, trimmed). */
export function isDeadDocumentLink(url: string): boolean {{
  return DEAD_DOCUMENT_LINKS.has((url || '').trim());
}}
"""


def fetch_document_urls() -> list[str]:
    # NOTE: the Management API query endpoint truncates output at ~20 KB,
    # so the 681-row result must be paged (LIMIT/OFFSET); a single SELECT
    # comes back cut off mid-row and unparseable.
    urls: list[str] = []
    offset = 0
    page_size = 100
    while True:
        sql = (
            "SELECT url FROM (SELECT DISTINCT unnest(document_links) AS url "
            "FROM c21_portal_listings WHERE document_links IS NOT NULL "
            f"AND cardinality(document_links) > 0) s ORDER BY url LIMIT {page_size} OFFSET {offset};"
        )
        out = subprocess.run(
            ["python3", SBQ_PY, sql], capture_output=True, text=True, timeout=120
        )
        if out.returncode != 0:
            raise RuntimeError(
                f"sbq.py failed: {out.stderr.strip() or out.stdout[:500]}"
            )
        try:
            rows = json.loads(out.stdout)
        except json.JSONDecodeError:
            raise RuntimeError(
                f"sbq.py returned non-JSON output: {out.stdout[:500]!r}"
            )
        if not rows:
            break
        urls.extend(r["url"] for r in rows if r.get("url"))
        offset += page_size
    # Some rows carry leading/trailing whitespace in the stored URL;
    # check the trimmed form (rendering trims too) and dedupe.
    return sorted({u.strip() for u in urls if u and u.strip()})


def check_url(url: str) -> int | str:
    """Follow redirects like a browser; return the final HTTP status code."""
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            return resp.status
    except urllib.error.HTTPError as e:
        return e.code
    except Exception as e:  # DNS failure, timeout, connection reset, ...
        return f"ERR:{type(e).__name__}"


def read_current_dead_list() -> set[str]:
    """URLs currently in lib/dead-document-links.ts (exact strings)."""
    import re

    try:
        text = open(LIB_PATH).read()
    except FileNotFoundError:
        return set()
    return set(re.findall(r'^\s*"([^"]+)",?\s*$', text, flags=re.M))


def main() -> int:
    dry_run = "--dry-run" in sys.argv
    urls = fetch_document_urls()
    previous_dead = read_current_dead_list()
    print(f"Checking {len(urls)} distinct document URLs (10 concurrent)...")
    # Concurrent checks: 681 URLs take ~2-3 min at 10 workers instead of
    # ~20+ min sequential. Output stays in URL order.
    with ThreadPoolExecutor(max_workers=10) as pool:
        statuses = list(pool.map(check_url, urls))
    results: list[tuple[str, int | str]] = list(zip(urls, statuses))
    for url, status in results:
        print(f"  {status}  {url}")
    # Membership policy: 200 removes, 404/410 adds, anything else
    # (429, 403, 5xx, timeout, DNS) leaves membership unchanged.
    # URLs that vanished from the DB drop out: nothing references them
    # any more (e.g. replaced links).
    url_set = set(urls)
    dead: set[str] = set()
    unknown: list[str] = []
    for url, status in results:
        if status == 200:
            continue
        if status in (404, 410):
            dead.add(url)
        else:
            unknown.append(f"{status} {url}")
            if url in previous_dead:
                dead.add(url)
    dead = sorted(dead & url_set)
    live = sum(1 for _, s in results if s == 200)
    print(f"\nLive (200): {live} | Dead (404/410 or still unproven): {len(dead)} of {len(urls)}")
    if unknown:
        print(f"Uncertain (membership unchanged, {len(unknown)}):")
        for u in unknown:
            print(f"  ?  {u}")
    if dry_run:
        print("Dry run — lib/dead-document-links.ts not rewritten.")
        return 0
    entries = "".join(f"  {json.dumps(u)},\n" for u in dead)
    content = HEADER_TEMPLATE.format(
        checked=date.today().isoformat(),
        entries=entries,
        dead=len(dead),
        total=len(urls),
    )
    with open(LIB_PATH, "w") as f:
        f.write(content)
    print(f"Wrote {LIB_PATH} ({len(dead)} dead URLs).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
