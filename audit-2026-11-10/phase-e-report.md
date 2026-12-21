# Findle rectification — Phase E (delivery and release, §§18–23) — completion report

**Date:** 2026-11-10 (evening) · **Repo:** `/home/hatch/workspace/findle-site`
**Branch:** `uzi/audit-fixes-2026-11-03` · **Status:** verification complete,
**preview deployed, production NOT deployed** (never ran `deploy.py`).

Phase A report: `audit-2026-11-10/phase-a-report.md`. Phase B:
`phase-b-report.md`. Phase D: `phase-d-report.md`. (No phase-c report is on
file in this repo; Phase C's work is evidenced by `tests/phase-c.test.ts`,
`lib/project-matching.ts`, `lib/saved-homes.ts`, `lib/enquiry-intent.ts`.)

## 0. Starting state, as found

Phases A–D complete per their reports. Full suite last reported 292 passed /
25 skipped / 7 failed (324 total). Production deploy
`dpl_EZQUkDP93pkCsfCwajbBxDryXC2Q`. Nothing deployed by this rectification
work before this phase. CRM Release 2 built and preview-verified separately;
its files confirmed intact at phase start (`app/admin/crm`,
`lib/crm-notes.ts`, `crm_reminder.py`, the `/crm` redirect in
`next.config.ts:56-60`) and **not modified** in this phase — their git
status is byte-identical to the start of the phase (pre-existing uncommitted
state, untouched).

**Master-prompt gap (flagged, not assumed):** the master prompt §§18–23 text
is not present anywhere in this repo or workspace (searched for the T01–T26
matrix, "regression matrix", "§21"). T01–T03, T05–T22 are defined by the
phase-a/b/c test-file headers. **T04, T23, T24, T25 have no definition on
file.** This report reconstructs them transparently from audit §11 + the
task brief (T23 = §18 form delivery, T24 = §17 legal/privacy/indexability,
T25 = §19 link report) and marks them as reconstructed — the parent should
confirm the labels against the master prompt. Nothing in this phase depends
on the reconstruction: every behaviour was verified on its own evidence.

## 1. Build + full suite

- `npx tsc --noEmit`: **clean, 0 errors**.
- `npm run build` (production): **passed, exit 0** (full route table emitted).
- Full vitest suite, server DOWN (same conditions as Phase D):
  **292 passed / 25 skipped / 7 failed (324 total)** — exactly the known
  baseline 7, zero new failures:
  1. `db-integrity` DUP-001b — Classic Drive Brampton pricing conflict
  2. `db-integrity` FND-002 — 671 rows outside `selling_status` enum
  3. `db-integrity` FND-005a — 59 raw unformatted prices
  4. `db-integrity` FND-005f — 12 rows without images
  5. `db-integrity` FND-005f — 740/758 rows without coordinates
  6. `db-integrity` price sanity — 11 unparseable non-TBA prices
  7. `finance-integration` — stale sender assertion (expects the pre-Nov-9 sender)
- Full suite, server UP (local build on :3100, run once to exercise
  api-contract): **314 passed / 2 skipped / 8 failed**. The +22 passes are
  the `api-contract` tests executing instead of skipping; the 8th failure
  is the known, documented P3-15 defect (`/api/cost-estimate` non-numeric
  price `"abc"` returns 200 with null figures instead of 400 —
  `tests/README.md` documents it as a known failing test). It is
  pre-existing, not a regression from this rectification work, and it is
  NOT fixed here (out of the rectification scope; needs a Sam decision —
  see release-candidate.md §12).

## 2. Regression matrix T01–T26

Unit-testable items ran in the suite above (phase-a 34, phase-b 41,
phase-c 28, phase-d 25 tests, all passing). Browser items ran in Playwright
(`e2e/phase-e.spec.ts`, new in this phase) against the LOCAL production
build on :3100. Four Playwright runs were needed: run 1 exposed 9 failures,
all but two of which were test-selector bugs (see §2b); runs 2–4 re-ran the
fixed tests to a clean result. Final per-item results:

| # | Item | Method | Result |
|---|---|---|---|
| T01 | Same-record resolution across ID forms | unit (phase-a) | **PASS** |
| T02 | Project compare link populates comparison | browser | **PARTIAL — verification blocked (sandbox)**. The link carries the canonical `c21-<uuid>` id (asserted in the browser; never a slug). The `/compare` table itself loads client-side from Supabase and this VM's Chromium cannot reach supabase.co (`ERR_TUNNEL_CONNECTION_FAILED`), so the populated table could not be observed here. Re-run in CI / live browser. |
| T03 | Invalid + valid IDs (valid survive) | unit (phase-a) | **PASS** |
| T04 | — | — | **NOT DEFINED** — no T04 in any file in this repo; no coverage found. Parent to confirm against the master prompt. |
| T05 | Guest draft $799,990 + net basis survives reopening | unit + browser | **PASS** (browser: price edited to 799990 in the wizard, reload keeps 799990) |
| T06 | Late fetch / listing-price update offer (never silent) | unit (phase-a/b) | **PASS** |
| T07 | Schema migration + guest/account conflict | unit (phase-a/b) | **PASS** |
| T08 | Cash fixtures A+B via the cash-needed tool | unit (phase-b) | **PASS** — $185,077.80 / $180,077.80 / $80,077.80 (see §5) |
| T09 | Reserve included/excluded (ledger + report) | unit (phase-b) | **PASS** |
| T10 | Unknown levy/basis/collection → "Incomplete estimate" | unit (phase-b) | **PASS** |
| T11 | Fixed/percentage/top-up deposits + date-only ICS | unit (phase-b) | **PASS** (nit recorded, not fixed — §7) |
| T12 | Collection range + lot supplement | unit (phase-b) | **PASS** — supplement `appliesTo: 'lots 2–21'` |
| T13 | No signing date / event-only occupancy | unit (phase-b) | **PASS** |
| T14 | Mortgage + rate-rise + appraisal gaps | unit (phase-b) | **PASS** — $3,722.23 / $4,094.71 / $4,482.60; gaps $31,999.60 / $63,999.20 |
| T15 | No budget → no "Within budget" | unit (phase-b) | **PASS** |
| T16 | Checklist cannot create professional confirmation | unit (phase-b) | **PASS** |
| T17 | Sequential + rapid filter changes; Back/Forward | unit + browser | **PASS** (browser run 3, 11.7s). Sequential: city/beds/maxPrice accumulate in the URL. Rapid: all three survive. Back/Forward: the three rapid changes coalesce into ONE history entry, so one Back returns to bare `/directory` and Forward restores all three filters — recorded as the observed behaviour, not a defect. |
| T18 | Featured cards under a constrained search | unit + browser | **PASS** (browser run 2). Brampton ≤$700K 3+ beds returns 3 projects; featured strip shows only matching cards, labelled "matches your filters"; Navera/Ossington absent. |
| T19 | AI candidate missing bedrooms/type → unknown | unit + browser | **PASS** (browser run 2 + live `/api/ask` curl). The prompt returns Maya Urban Towns (confirmed) + Heartlake Collection and Classic Drive as "Possible match — budget, bedrooms, home type not published". No unknown attribute is ever a confirmed match. |
| T20 | Pre-con / no-demo request → no demo resale | unit + browser | **PASS**. Filters parse to tenure pre-con, excludeDemo true; zero demo rows in the response; no "Sample match" text. |
| T21 | Save in directory → open in My Move → remove | unit + browser | **PASS** (browser run 2, 3.4s). Directory save renders in My Move with its readable name and detail link; removing clears it. |
| T22 | Legacy finance route + repaired developer route | unit + browser | **PASS** (browser run 2). `/developers/tridel-homes` → 308 → `/developers/tridel`; `/crm` → 308 → `/admin/crm`; `/FindleFinance` live with its mortgage-introduction explanation; `/compare` serves `noindex, follow` + canonical in HTML. Note: Next.js permanent redirects are **308**, not 301 — earlier reports saying "301" describe the same permanent redirect. |
| T23 | Form delivery (§18) — reconstructed label | browser + DB (§3) | **PASS with named boundaries** (see §3). |
| T24 | Legal/privacy/indexability (§17) — reconstructed label | unit (phase-d D01–D06) | **PASS** (copy + metadata). Counsel review of cooling-off wording still pending. |
| T25 | Fresh link report (§19) — reconstructed label | curl (§4) | **PASS** — 816 URLs: 812×200, 3 redirects, 1 unlinked 404. |
| T26 | Mobile (390px) | browser | **PASS** (browser run 3, 4.6s). Homepage, directory filters, Seatonville detail page, VIP modal all render and work at 390×844 with touch. |

### 2b. Test bugs found and fixed during the runs (all in the spec, none in app code)

1. Directory city param is lowercase in the URL (`city=brampton`), not `BRAMPTON` as the spec first asserted.
2. `getByText(/projects in Brampton/)` matches two elements (intro copy + result count) — narrowed to the count text.
3. VIP modal and marketInsights labels are unassociated siblings — `getByLabel` cannot resolve them; placeholders/selects used instead.
4. The valuation assertion matched a STATIC explainer line ("Request received — awaiting confirmation" also appears in the page's how-it-works list, line 310) and passed vacuously while the form's own validation blocked the submit (property type/size/beds/baths were unfilled). Fixed by filling all required fields and asserting the done-state **heading**. The first "pass" is retracted in this report; the re-run with the fixed test is the real evidence (DB row verified, §3).
5. Intro form `getByLabel('Email')` matches two elements (the email input and the marketing checkbox whose label contains "email") — switched to `#fin-enq-email`.
6. Back/Forward expectation corrected to the observed coalesced-navigation behaviour (§2, T17).
7. `getByText('Seatonville')` / `getByText(/on the VIP list/)` match multiple elements — switched to role/heading locators.

## 3. Controlled form-delivery tests (§18)

All submissions used synthetic data only (name "Phase E Test",
`@example.invalid` addresses). The lead-notify script skips those domains,
so no alert emails fired. Submissions DO create rows in the live Supabase
tables (the local server talks to live Supabase); every row is listed below
with its id. Counts before → after: leads 14 → 21, service_requests 9 → 14,
finance_intro_requests 3 → 4.

| Form | UI result | DB rows created (verified by read-only SQL) |
|---|---|---|
| VIP modal (Seatonville, no phone, service consent ON, marketing OFF) | "You're on the VIP list" | `leads` aef5b285 (vip_modal, Seatonville by Arista Homes, BUYER, New). Project context + separate consents recorded. Submitted twice across re-runs → a second identical lead b7334317 (see observation below). |
| VIP without required consent | Client-side refusal ("Please agree to be contacted…") | **0 rows** for phase-e-noconsent@example.invalid — verified. |
| Talk to Sam — consultation | "Request received — awaiting confirmation" (heading) | `service_requests` 26e1f2ca (consultation, received) + `leads` b2e1f28b (talk_to_sam, "Contact requested"). Notes carry "Consent: service=yes (talk_to_sam, …); marketing=no". |
| Talk duplicate (same email + type, <24h) | API 409 (asserted in the test) | No second row — duplicate guard works. |
| Contact form (callback) | "Thank you for reaching out" | `service_requests` 6f037893 + `leads` f95d5630 (message + consent in notes). Two further re-run copies: contact2 (83b867ce / b8962099) and contact3 (7c9c884e / fc018390) — same content, fresh addresses, each legitimately created. |
| Valuation request (Market Insights) | "Request received — awaiting confirmation" (heading) | `service_requests` 53ee0060 (valuation, received, contact_consent true / marketing_consent false) + `leads` 5ac58b55 (target "1 Phase E Test Lane", notes carry City/Type/3 bed/2 bath/2000 sq ft + "request only — no value or range given" + consent line). |
| Mortgage introduction (local) | **Local 503** — see boundary below | No local row. |
| Mortgage introduction (preview, Vercel env) | HTTP 201 `{"id":"48137e62-d775-4e23-b111-b5d176c0675d","status":"received"}` | `finance_intro_requests` 48137e62 (mortgage-alliance, Purchase/residential, contact_consent true, marketing_consent false, status received). |

### Observations (not defects to fix in this phase)

- **VIP has no idempotency key** (preflight already recorded this): my two
  identical VIP submissions created two identical leads (aef5b285,
  b7334317). Pre-existing behaviour; Sam decision in release-candidate §12.
- **Lead consent booleans stay false:** the `leads.contact_consent` /
  `marketing_consent` columns are `false` on the talk/contact/valuation
  leads even though the `notes` field records "Consent: service=yes (…);
  marketing=no". Consent IS recorded (in notes), but the boolean columns
  are not populated by the service-request path. Pre-existing; flag for a
  data-cleanliness decision, not fixed here.
- **Intro delivery to Nidhi is async and unobserved end-to-end:** the
  preview intro row sits at status `received`. The 15-minute
  `finance_intro_delivery.py` cron will pick it up; the script marks
  `@example.invalid` rows as `[TEST] … please ignore` (subject + first
  body line), so Nidhi receives a clearly-marked test mail, not a real
  intro. No email was sent by this phase itself.
- **Idempotency:** intro `submissionId` is the idempotency key (a repeat
  POST with the same id returns the existing row — covered by
  `finance-integration` tests, not re-exercised in the browser here);
  service-request duplicate guard verified live (409); VIP has no guard
  (above); finance-plan idempotency covered by unit tests.

### Delivery boundaries NOT tested

1. **VIP phone OTP (SMS code delivery + verification):** the VIP modal
   moves to an OTP step when a phone is given. No synthetic phone can
   receive a code, and sending a code to a real number was out of scope.
   The lead itself is created by the submit BEFORE any OTP step, so lead
   creation is verified; OTP delivery/verification is not.
2. **Mortgage-introduction email delivery to Nidhi:** only the row
   creation (201) is verified; the cron's send was not observed live.
3. **Lead-notify alert emails:** skipped by design for `@example.invalid`
   (verified by code read — the script skips those domains; no mailbox
   access was used).
4. **Signed-in flows:** guest flows only. Signed-in save merge, account
   plan restore and cross-device restore need a synthetic Auth account
   (none provisioned) — unit tests T07 cover the merge logic.
5. **Downstream failure simulation:** the only failure path exercised is
   the duplicate 409 + the no-consent refusal + the local 503 (env gap).
   A Supabase-outage failure of `/api/vip-lead` / `/api/service-request`
   was not simulated (no fault-injection hook exists in those routes).

### Local 503 — mortgage introduction (environment gap, NOT an app defect)

POST `/api/finance/intro-requests` on the LOCAL server returns **503
"Finance storage is temporarily unavailable"** because this VM's
`.env.local` has no `SUPABASE_SERVICE_ROLE_KEY`
(`lib/finance-store.ts:167`). The same request against the Vercel preview
(which carries the project's env vars) returns **201** and creates the
row. Production behaviour is therefore verified via the preview, and the
local failure is a missing local env var. Do NOT "fix" by inventing a key
or weakening the gate.

## 4. Fresh link report (§19)

Finite check against the LOCAL production build: sitemap index + 4 sitemap
files (804 URLs) + 12 extra app routes = **816 URLs** checked with curl
(no redirects followed).

- **812 × HTTP 200**
- **3 × redirects:** `308 /crm → /admin/crm`; `308 /developers/tridel-homes
  → /developers/tridel`; `307 /admin/crm → /admin/login` (anonymous admin
  → login, expected).
- **1 × HTTP 404: `/research`.** No `app/research/page.tsx` exists (only
  the two sub-pages, both 200) and **nothing links to bare `/research`** —
  it is an unlinked route I added from the build table, not a sitemap URL
  and not a broken internal link. Minor: either add a research index page
  or leave it (no link points at it).
- **0 × other statuses, 0 × curl errors.**
- **Functional failures (200 but empty/broken): none found** by this
  check. The two audit-era functional failures are fixed at the link
  level (L02 compare link now carries the canonical id; the populated
  table itself is sandbox-blocked, T02) and the Tridel 404 is fixed
  (308 verified).
- **Untested:** the 652 Google Drive destinations (NOT bulk-opened, per
  the standing rule); public external destinations were not re-checked in
  this phase (the audit checked 31 on Nov 10; no re-check run — external
  link health is a separate, bounded job if Sam wants it).

## 5. Calculation fixtures (actual outputs, re-verified this phase)

From the passing suite (phase-a/b tests, engine v1.2.0):

- **Mortgage:** $639,992 @ 5%/6%/7% (25yr, Canadian semi-annual) =
  **$3,722.23 / $4,094.71 / $4,482.60**; $720,000 @ 4.79%/25yr =
  **$4,101.90/mo**.
- **Fixture A** ($799,990 net, 20% down $159,998, $100,000 deposit, FTB,
  $2,000 legal, $9,605 dev, $5,000 reserve): closing costs **$20,079.80**;
  total purchase cash **$180,077.80** excl. reserve / **$185,077.80** with
  reserve; closing-day cash **$80,077.80**; remaining down $59,998.
- **Fixture B:** remaining cash **$80,077.80**, deposit counted once.
- **Deposit calendar (§8 fixture, $1,000,000, signed 2026-11-10):** total
  $200,000 (5,000 at signing; 45,000 @30d; 50,000 @120d; 50,000 @240d;
  50,000 undated occupancy event — never dated). NGT 30' parses as its
  real 6-instalment schedule totalling $100K with no $99,990 plug; Navera
  Legacy 14-instalment $120,000 schedule exact; Five Oaks ranges null +
  supplement $25,000 (lots 2–21).
- **Appraisal gaps** (illustrative 80% funding cap): −5% → **$31,999.60**,
  −10% → **$63,999.20**.

## 6. Data-quality report

Live DB counts, Nov 10, 2026 (~20:30 EST, read-only SQL; suite counts
where noted):

| Item | Count | Status |
|---|---|---|
| Total `c21_portal_listings` rows | 758 | — |
| Rows without any street address | 738 (97%) | Unresolved — human research queue at `/admin/explore` |
| Geo verified (coords on file) | 18 | — |
| Geo unverified (no coords/address) | 30 | Unresolved — needs human address research |
| Geo failed | 2 | Unresolved — builder/portal must confirm the real address before re-attempt |
| Geo missing | 708 | Unresolved |
| Rows without images | 12 | Unresolved (suite FND-005f) |
| Rows without coordinates | 740 | Unresolved (suite FND-005f; = S05) |
| TBA / contact / call pricing (price_text ilike %tba%/%contact%/%call%) | 84 | Unresolved — exact-unit price still to verify per project |
| Rows outside `selling_status` target enum | 671 | Unresolved (suite FND-002; 29 distinct values) |
| Raw unformatted prices ($500000-style) | 59 | Unresolved (suite FND-005a) |
| Unparseable non-TBA prices | 11 | Unresolved (suite price sanity) |
| Classic Drive, Brampton | 2 rows: "Pricing TBA" vs "$1,579,900" | **Unresolved — conflicting prices, NOT merged** |
| Maya Towns vs Maya Urban Towns | 2 rows, $619,990 vs $599,990, same beds/sqft/developer/city | **Unresolved — identity unverified, NOT merged** |
| 24 flagged claims / 12 draft guides | per SEO plan | Pending qualified-reviewer sign-off (not re-counted this phase) |
| Portal-verify mismatches awaiting Sam | 8 (per prior record) | Pending Sam's review (not re-counted this phase) |
| `finance_plans` rows / `project_aliases` rows | 0 / 0 | Migration 007 applied; no plans stored yet |

Nothing above was invented, merged, deleted or rewritten in this phase.
The only DB writes in Phase E are the 7 synthetic leads, 5 synthetic
service requests and 1 synthetic intro request listed in §3 (all
`@example.invalid`, all labelled synthetic in this report).

## 7. Known nit recorded, NOT fixed (out of scope)

ICS payee renders **"ESTATES OF NORTHGATE INC.."** (doubled period):
the payee string already ends in `.` and the ICS template appends one
(`lib/deposits.ts`, `buildDepositCalendarIcs`). One-line fix for a later
pass; left alone here per the task instruction. The passing ICS test does
not cover this rendering.

## 8. Preview deploy + curl verification

- **New preview:** `dpl_HgrKrMzf8kUkAt1xUSCuGW1x9n8k` →
  **https://findle-global-og4406mqx-findleai.vercel.app** (READY,
  `DEPLOY_OK` via `deploy-preview.py`; 117 files uploaded, 353 reused
  from manifest). This is a NEW preview — the CRM preview URL was not
  reused. `deploy.py` was never run.
- Curl verification against the preview (this VM's curl reaches the
  public internet; Chromium does not):
  - `/` → 200; `/projects/seatonville-by-arista-homes-pickering` → 200
  - `/developers/tridel-homes` → 308 → `/developers/tridel`
  - `/crm` → 308 → `/admin/crm`
  - `/admin/crm` (anon) → 307 → `/admin/login`
  - `/compare?ids=c21-…` → 200, contains `noindex, follow` + canonical
    `https://www.findle.global/compare`
  - `POST /api/finance/intro-requests` (synthetic) → 201, row 48137e62
- **Live-browser verification is BLOCKED, not passed:** this VM's
  Chromium cannot reach the public internet, so no live-URL (public
  preview) browser check was run. The exact live-browser checklist is in
  release-candidate.md §6 for the parent to run with browser access.

## 9. Rollback + rollout

- **Current production deploy (rollback target):**
  `dpl_EZQUkDP93pkCsfCwajbBxDryXC2Q`. Code rollback = promote/redeploy
  that deployment in Vercel; no data migration is needed for a code-only
  rollback (both migrations below are additive).
- **Migration 007 rollback** (additive: 3 nullable columns on
  `finance_plans` + `project_aliases` table + backup table
  `finance_plans_backup_20261110`): drop the added columns
  (`schema_version`, `engine_version`, `source_snapshot`) and drop
  `project_aliases`; restore rows from the backup table if any existed
  (it holds 0 rows — `finance_plans` itself holds 0 rows, so there is
  nothing to restore). Application code reads `inputs.snapshotMeta` when
  the columns are absent, so dropping them is safe (stated in the
  migration header).
- **Migration 006 rollback (CRM Release 2)** (additive: 9 nullable
  columns on `leads` + `lead_activity` table + index + RLS): drop the 9
  added columns and drop `lead_activity` (+ its index). `notes` was never
  modified by the migration or the backfill, so every backfilled value
  remains recoverable from `notes`.
- **Data-safe rollback rules:** never delete leads, plans, accounts or
  records created after the release; the 7 synthetic Phase E leads, 5
  service requests and 1 intro request stay in place (labelled synthetic
  in this report) unless Sam explicitly asks for cleanup; never merge
  similar project records as part of a rollback.
- **Rollout (for the parent, when Sam approves):** 1) Sam approves this
  release candidate (including CRM Release 2 riding along). 2) Run
  `deploy.py` (production) — this phase deliberately did not. 3) Curl-verify
  production the same way as §8 (homepage, Seatonville, Tridel 308,
  /crm 308, /admin/crm → login, /compare noindex). 4) Run the
  live-browser checklist (release-candidate.md §6) against production.
  5) Watch the finance-intro cron: the synthetic preview intro row will
  produce one `[TEST]`-marked email to Nidhi — expected, no action.

## 10. Files changed in this phase

- **New:** `e2e/phase-e.spec.ts` (regression + form-delivery browser
  tests), `audit-2026-11-10/phase-e-report.md` (this file),
  `audit-2026-11-10/release-candidate.md` (the §23 handoff).
- **No application code, migration, or CRM file was modified in this
  phase.** No records merged, deleted or rewritten (except the synthetic
  test rows created by the §18 tests, §3). The pre-existing uncommitted
  tree was left untouched apart from the three files above; nothing was
  committed, reset, stashed or discarded.
- Supporting scripts (in `/tmp`, not the repo): `phase-e-links.py`,
  `phase-e-data-quality.py`, `phase-e-delivery.py`, `phase-e-leads.py`,
  `phase-e-verify2.py`, `phase-e-val.py`, `phase-e-final.py`,
  `phase-e-list.py`; logs `/tmp/phase-e-build.log`,
  `/tmp/phase-e-vitest.log`, `/tmp/phase-e-vitest2.log`,
  `/tmp/phase-e-links.log`, `/tmp/phase-e-pw2.log`,
  `/tmp/phase-e-pw3.log`, `/tmp/phase-e-pw4.log`,
  `/tmp/phase-e-deploy.log`, `/tmp/phase-e-links.json`,
  `/tmp/phase-e-data-quality.json`, `/tmp/phase-e-delivery.json`.

## 11. Device / browser coverage + limits

- **Covered:** Chromium (Playwright) desktop + 390×844 mobile emulation,
  against the local production build; Node curl checks against the local
  build and the public preview.
- **NOT covered:** real iPhone Safari, real Android Chrome, Firefox,
  WebKit (no devices/browsers available here); live-URL browser
  verification (VM Chromium has no public-internet access — checklist
  supplied, not claimed); signed-in flows (no synthetic Auth account);
  Google Drive document access (652 destinations, not opened);
  external-link re-check (not run this phase).
