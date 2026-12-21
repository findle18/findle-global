# Rectification resumption — frozen-state inventory
Date: 2026-11-10 (evening EST) · Repo: /home/hatch/workspace/findle-site · Branch: uzi/audit-fixes-2026-11-03

## What was verified at resumption (not assumed)

- **Branch + tree:** 169 changed paths vs HEAD, all uncommitted. Nothing
  committed, reset, stashed or discarded by any phase. Production deploy
  untouched: `dpl_EZQUkDP93pkCsfCwajbBxDryXC2Q`.
- **Previous preview (stopped run):** `dpl_HgrKrMzf8kUkAt1xUSCuGW1x9n8k` →
  https://findle-global-og4406mqx-findleai.vercel.app (home 200, /crm 308).
  A NEW preview will be made for this round; the old preview URL is not reused.
- **Phase reports on file:** `preflight.md`, `phase-a-report.md`,
  `phase-b-report.md`, `phase-d-report.md`, `phase-e-report.md`,
  `release-candidate.md` (§23 handoff), `test-data-process.md`,
  `re-audit-2026-11-10.md`. No phase-c report exists; Phase C is
  evidenced by `tests/phase-c.test.ts`, `lib/project-matching.ts`,
  `lib/saved-homes.ts`, `lib/enquiry-intent.ts`.
- **Migrations applied:** 006 (CRM R2, held — do not touch) and 007
  (Phase A snapshots — `finance_plans` + `project_aliases`, both 0 rows).
- **Suite baseline (Phase E, server down):** 292 passed / 25 skipped /
  7 failed (324) — the 7 are known: 6 db-integrity + 1 stale
  finance-integration sender assertion. Server up: 314/2/8 (8th = known
  P3-15 `/api/cost-estimate` `"abc"` → 200, out of scope, needs Sam).

## What Phases A–D claim complete (verify on preview, do not assume)

F01 total-down-payment field · F02 typed deposits (NGT 30' exact $100K,
Navera 14× $120K, Five Oaks ranges null + $25K supplement lots 2–21) ·
F03 "Incomplete estimate" badges · F04 "Monthly budget not entered" +
cash split · F05 draft restore (identical snapshot hash) · F06 two-state
checklist · S01 featured-strip filtering · S02 possible-match policy ·
S04 one shared matcher · L01 Tridel 308 · L02 canonical c21 compare link ·
L03 /FindleFinance explained, never retired · L04 labels (zero "Four
steps" matches) · L05 shared saved-home record · cooling-off single
source (`lib/cooling-off.ts`, counsel review PENDING).

## What is half-done / unverified (this round's work)

- **Phase E §18 delivery evidence:** cited the now-DELETED intro row
  48137e62 — must be re-run under the safe process (see below).
- **T02 compare-table population:** link href verified; the populated
  table was never observed (sandbox block). See "Live-browser block".
- **T04/T23/T24/T25 labels:** Phase E reconstructed them (T23=form
  delivery, T24=legal, T25=link report). The re-audit matrix defines
  them differently — T23=map coverage, T24=enquiry delivery,
  T25=report/calendar export, T26=mobile. **The re-audit definitions
  govern this round.**
- **F07 (NEW, from the re-audit):** Bridgelands deposit parsing
  collapses 5 instalments into $20K + $60K with a $45,000 adjustment;
  stale pilot note; finance tool initializes $700,000 vs the $711,496
  net highlight. Root cause traced at resumption: `parseDaySchedule`
  does not match "with offer/signing" as a signing milestone, so the
  schedule fails the sum check and falls to the segment path, which
  collapses the repeated-day group. See lib/deposits.ts +
  lib/finance-engine.ts `buildMilestonesFromDrafts` (plug guard is
  already ≤$1.00 — the $45K figure comes from the segment-path
  collapse, to be traced exactly by the finance worker).
- **ICS payee nit:** "ESTATES OF NORTHGATE INC.." (doubled period) in
  `buildDepositCalendarIcs` — one-line fix, not yet done.
- **P3-15:** `/api/cost-estimate` `"abc"` → 200 (known, needs Sam).
- **VIP idempotency:** no duplicate guard (pre-existing; Sam decision).
- **Lead consent booleans:** stay false on service-request leads while
  notes record consent (pre-existing; Sam decision).

## Verification queue (unresolved source facts — do not invent)

- S03 Maya Towns vs Maya Urban Towns identity (two rows, keep separate).
- S05 map coordinates (740/758 without coords; honest fallback only).
- F06 professional confirmation (no authorized professional flow exists).
- C02 privacy scope (align copy with actual processing).
- Classic Drive conflicting prices; 8 portal-verify mismatches; 24
  flagged claims / 12 draft guides (qualified reviewer pending);
  Summerlyn price update (Sam approval pending).

## Live-browser verification: BLOCKED (tested Nov 10)

This VM's Chromium cannot reach the public internet. Tested with the
proxy correctly configured (credentials split into Playwright proxy
fields): `ERR_TUNNEL_CONNECTION_FAILED` for vercel.app, findle.global
AND supabase.co. Curl reaches all three. Consequence: local-build
Playwright (localhost :3100) + curl against the preview are the
verification paths here; the live-browser checklist (esp. the populated
`/compare` table, T02) stays open for the parent agent with browser
access. Never present a local-build render as live verification.

## Safe test process (HARD RULE — see findle_release_checks skill)

- NEVER insert a test row into a live table with a status/shape a cron
  acts on. `finance_intro_requests` + `status='received'` = a real email
  to Nidhi within 15 minutes (incident Nov 10, 15:31 EST).
- Delivery-path tests: dry-run flag (add `--dry-run` to
  `finance_intro_delivery.py` if it lacks one), a separate test table,
  or a recipient/status the cron skips. If a live-table test row is
  unavoidable, delete it in the SAME task run immediately after
  verification and re-query to confirm 0 remain.
- Synthetic test data only. The mortgage-intro 201 path is re-run ONLY
  by the coordinator (atomic create-verify-delete in one script, timed
  clear of cron boundaries) — workers must NOT submit a valid intro.
- Form tests (VIP / talk / contact / valuation): `@example.invalid`
  addresses only (lead-notify skips them), delete created rows by id in
  the same run, re-query to confirm 0 remain.

## Hard limits for this round

PREVIEW ONLY via `deploy-preview.py` (a NEW preview, not the CRM preview
URL, not production). NO production deploy. CRM R2 untouched
(`app/admin/crm`, `lib/crm-notes.ts`, `crm_reminder.py`, migration 006,
`/crm` redirect). `/FindleFinance` stays, never redirected/retired.
No commission/co-op wording anywhere on the site. SEO/AI standing rule
on every change. Never invent data; never delete records (own test rows
excepted, deleted immediately per the safe process). No bulk Drive
opening (656 destinations stay inventory-only). Migrations
additive/idempotent/dry-run with counts + backups. Do not claim
completion from a successful build or HTTP 200.
