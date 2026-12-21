# Findle SEO indexing system — runbook

Implemented Dec 21, 2026 on Sam's "Complete all" (merging his
automated-indexing prompt with the same-day index-everything rule).

## Root cause of the 1,677 → 45 collapse

The SEO round-2 "Truth-7" gate went live Dec 21, 2026: a project
needed 4 of 7 key facts on file before it could index. Of 2,017
catalogue projects only 45 passed, so 1,972 project pages served
`noindex, follow` and left the sitemap (Brampton city page: 12 of 14
linked projects noindex). It was not a sitemap/pagination/database
failure — it was an eligibility rule. Index-everything removed the
gate the same day (sitemap back to 4,016 URLs); this system makes
that permanent and self-monitoring.

Before/after project eligibility:

| State | Indexable projects | Projects sitemap |
|---|---|---|
| Pre-gate (Dec 21 morning) | 1,677 listed (of ~1,994) | 1,677 |
| Truth-7 gate live | 45 | 45 |
| Index-everything + this system | every legitimate public project (2,017 at capture) | 2,017 |

## The one decision

`lib/project-indexability.ts` — `evaluateProjectIndexing(row)` is the
only eligibility function. Project metadata (`projectRobots`), XML
sitemaps (`app/sitemap.ts`), the admin dashboard/API
(`/admin/seo`, `/api/admin/seo`), the content queue and health checks
all consume it, so they cannot disagree. Statuses: `INDEXABLE`,
`NEEDS_CONTENT` (genuinely empty shell only), `DUPLICATE`, `PRIVATE`,
`DRAFT`, `RESTRICTED` (MLS/IDX/VOW until indexing permission is
confirmed in writing), `REMOVED`, `TEMPORARY_ERROR` (DB read failed —
never treated as deletion). Every decision carries a human-readable
reason and the exact missing-field list.

Policy: every legitimate public unique page indexes. Missing price,
floor plans, occupancy, image or deposit never individually triggers
noindex — it enters the content-improvement queue
(`buildProjectContentQueue` in `lib/seo-queues.ts`, shown in
`/admin/seo`) with verified-data-only improvements. Sold-out/cancelled
projects index. `/truth/*` stays `noindex,follow` + canonical to the
project page. MLS/rentals/foreclosures/open-houses/my-listings stay
noindex (IDX permission unclear). Eligibility reassesses automatically
on every catalogue read — no manual step when project data updates.

## Sitemaps + last-known-good

Eight parts (`projects cities landings developers guides blog tools
pages`) under the static index `public/sitemap.xml`, generated live
with correct 1,000-row pagination and real `lastmod` dates.
`lib/sitemap-snapshot.ts` guards every part: DB failure, empty
result, or ≥20% shrink serves the validated snapshot
(`data/seo-sitemap-snapshot.json`, captured from verified production)
instead of a silently reduced sitemap. Override for documented
intentional removals / urgent privacy exclusions:
`SEO_ALLOW_SITEMAP_SHRINK=1`. Refresh snapshot + baseline only after a
verified production deploy: `node scripts/seo-snapshot-refresh.mjs`
(it refuses to snapshot a ≥20%-shrunk site without `--force`).
Protocol limit 50,000 URLs/part; health check warns at 40,000 and
`chunkSitemapEntries` (lib/seo-regression.ts) is the splitter.

## Regression protection (pre-deploy)

`data/seo-baseline.json` = last verified production counts
(Dec 21, 2026: projects 2,017 · cities 1,037 · landings 19 ·
developers 850 · guides 13 · blog 24 · tools 27 · pages 29 = 4,016).
Per category: ≥5% unexpected decline warns, ≥10% requires review
(exit 1), ≥20% blocks (exit 2).

```bash
node scripts/seo-regression-check.mjs --base https://<preview-or-local>
node scripts/seo-regression-check.mjs --base <url> --removals removals.json
```

`removals.json` documents intentional removals
(`category,count,reason,approvedBy,date` — all required).
CI runs the gate against the local production build on every push/PR
(`.github/workflows/ci.yml`), plus `tests/seo-indexing-system.test.ts`
(global-noindex, canonical, sitemap/metadata agreement, duplicate,
empty/private/draft/restricted, DB-failure, pagination-chunk and
count-collapse cases).

## Monitoring

- Every deployment: CI regression gate + vitest suite.
- Daily 11:15 UTC (`/api/cron/seo-health`, vercel.json): robots,
  sitemap index/parts, counts vs baseline (5/10/20), key + named
  project routes (Cornerstone, Queensville, Elements Towns, Arbor
  Grove, Navera) indexable with canonical, Brampton hub, MLS-derived
  routes still noindex, `/admin/seo` gated, IndexNow key file.
- Weekly (Mondays UTC or `?weekly=1`): sampled crawl of
  pages/projects/cities sitemap URLs — HTTP 200, indexable,
  self-canonical, no duplicate titles.
- `/admin/seo`: status breakdown + reasons, eligible vs
  actually-indexed-by-Google (unknown until GSC), duplicate slugs,
  missing metadata, regression vs baseline, content queue,
  city/builder/status/reason filters, CSV export, rerun validation.
- Alerts: cron response + dashboard failures. External notifications
  (email/WhatsApp) stay off until Sam approves a channel — no sends
  are wired.

## GSC / GA4 (honest disconnected prep)

`lib/seo-integrations.ts`. No credentials wired; nothing is
fabricated. To connect (account-owner action, secrets never in chat):
verify the Search Console property + GA4 property, grant a Google
service account read access, set `GSC_SITE_URL`, `GA4_PROPERTY_ID`,
`GOOGLE_SERVICE_ACCOUNT_JSON` as server-only Vercel env vars, then
complete the official-API client (endpoints/scopes documented in the
file). Until then indexed-by-Google, queries, CTR, position and
conversions are reported as unknown — never estimated.

## AI search visibility

Server-rendered factual project/city/builder pages with visible Q&A,
Organization + BreadcrumbList JSON-LD matching visible content,
consistent builder/project entities, source/dated facts, internal
links, `public/llms.txt` kept current, and explicit AI crawler
allowance (GPTBot, OAI-SearchBot, PerplexityBot, ClaudeBot, Bingbot,
Google-Extended) with the same private disallows (`app/robots.ts`).
No AI citations or rankings are promised.

## Performance

Monitoring/admin code is server-only or behind `/admin` — nothing was
added to the public homepage bundle. The sitemap snapshot JSON is
imported only by the sitemap route. Lighthouse baseline from Sam's
prompt (mobile 99 / desktop 97 / a11y 100 / BP 100 / SEO 100) was not
re-measured in this change; verify on the deployed build before
quoting it.

## Rollback

1. Fastest: redeploy the previous production deployment in Vercel
   (the pre-change deployment ID is in the Dec 21, 2026 report under
   `~/workspace/proactivity/findle-seo-indexing-system-2026-12-21/`).
2. Code: revert the merge commit on `main` and redeploy; sitemap
   counts then return to the previous generator (still
   index-everything, without the snapshot guard).
3. If only the snapshot guard misfires (serving stale URLs after a
   documented mass removal): set `SEO_ALLOW_SITEMAP_SHRINK=1`, or
   refresh the snapshot from verified production and redeploy.
Never roll back by re-adding a facts/thinness gate — that is the
1,677 → 45 root cause.
