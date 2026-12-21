# Findle.global — Rectification evidence (integration run)

**Date:** November 10, 2026 (evening EST) · **Repo:**
`/home/hatch/workspace/findle-site`, branch `uzi/audit-fixes-2026-11-03`
**New preview:** https://findle-global-hud8cvvel-findleai.vercel.app
(deploy `dpl_9GxWyjPfCvQBBAdE2hMfizszzQu1`, READY, `DEPLOY_OK` via
`deploy-preview.py`; 41 files uploaded, 445 reused from manifest)
**Production:** NOT deployed — current production deploy remains
`dpl_EZQUkDP93pkCsfCwajbBxDryXC2Q`. `deploy.py` was never run.

This document is the integration evidence for the re-run after the
November 10 production re-audit (`re-audit-2026-11-10.md`). It
supersedes the stopped Phase E run's unverified claims where they
differ: the three re-run workstreams (finance, routes + content,
discovery + identity) and the /talk voice navigator landed in the tree
after Phase E, and this run re-verified the whole composition —
build, typecheck, full unit suite, browser regression against a fresh
local production build, a §18 safe-process re-run, a commission scan,
and curl + API checks against the new preview.

Companion: `release-candidate.md` (updated to this preview),
`phase-e-report.md` (stopped run — its §7 form-delivery evidence
cited rows deleted in the Nov 10 ~15:35 cleanup; see §18 below),
`test-data-process.md` (the safe process this run followed).

---

## 0. What this preview contains (and does not)

**In the preview:**
- All rectification fixes: F01–F07, S01/S02/S04, L01–L05, C01
  (cooling-off), privacy rewrite, shared resolver/matcher/saved-home
  representations, typed deposit model, snapshot persistence.
- **/talk voice navigator v1** ("Talk to Findle") + a navbar link
  (`Talk to Findle` → `/talk`, desktop + mobile menu). New files:
  `app/talk/page.tsx`, `app/components/TalkNavigator.tsx`,
  `app/api/talk-projects/route.ts`, `lib/talk-helpers.ts`,
  `tests/talk-navigator.test.ts`. No existing file was touched by the
  /talk builder except `app/components/SiteNavbar.tsx` (this
  integration, one NAV_ITEMS entry).
- **CRM Release 2** rides along (`/crm` → `/admin/crm`; migration 006
  already applied). Its production deploy stays held for Sam's
  approval of this candidate.
- Migrations 006 + 007 already applied (additive, no data migration
  needed for a code-only rollback).

**Not in this preview (no change made here):**
- No production deploy. No rows merged, deleted or created by this
  integration (live counts verified unchanged before and after all
  browser testing: leads 14, service_requests 9,
  finance_intro_requests 3, 0 with status `received`).
- No Summerlyn price update, no portal-verify mismatch fixes, no
  title-map changes — all still pending Sam.
- No Demo 2 (separate, blocked on the reference folder).

---

## 1. Quality gates (recorded runs)

| Gate | Result |
|---|---|
| `npm run build` (production) | **exit 0, twice** — once before the navbar edit, once after (`/tmp/integration-build.log`, `/tmp/integration-build2.log`). Route table includes `/talk`, `/api/talk-projects`, `/compare`, `/crm`, `/FindleFinance`, `/my-move`. Zero errors. |
| `npx tsc --noEmit` | **clean, 0 errors.** |
| Full vitest suite (env-loaded) | **382 passed / 7 failed / 25 skipped (414 total)** (`/tmp/integration-vitest-env.log`). The 7 failures are exactly the known baseline — 6 db-integrity (DUP-001b Classic Drive conflict; FND-002 selling_status enum; FND-005a raw prices; FND-005f missing images; FND-005f missing coordinates; price sanity) + 1 stale finance-integration assertion (delivery-job sender string, broken by the Nov 9 sender switch). Zero new failures. |
| Vitest without env (first run) | 351 passed / 7 failed / 25 skipped + 1 suite collection error: `tests/rectification-finance.test.ts` throws `supabaseUrl is required` at import because `vitest.config.ts` does not load `.env.local`. **Invocation gap, not a code defect** — re-ran with env loaded: the file passes **31/31**. Recorded so the next run loads env first. |
| Commission / co-op scan | **Zero user-visible commission/co-op text.** Full-tree grep over `app/` + `lib/` (`*.ts`/`*.tsx`): 4 matches, all code comments stating the rule itself ("Never add broker commission / co-op text"). Nothing rendered on any site surface. |
| Live DB counts | Before browser testing: leads 14, service_requests 9, intros 3, intros_received 0. After: identical. No test rows created by this run. |

---

## 2. Browser regression (local production build, Playwright Chromium)

Server: `npm run build` + `next start -p 3100`. All specs run
against that build. No form was submitted; no live row was created
(all saves/drafts are guest `localStorage` only).

| Spec | Result |
|---|---|
| `e2e/rect-finance.spec.ts` | **5/5 pass** — F05 reopen fixture, F01 worked example, F07 Bridgelands towns, F04 blank budget, F03 incomplete-estimate label. |
| `e2e/rect-discovery.spec.ts` | **10/10 pass** — L02/T02 canonical compare links (incl. bare UUID, invalid-id explanation, mixed valid+invalid), T04 directory compare, S01/T18 featured under constraints, S02/T19/T20 strict prompt, T17 filters, L05/T21 save → My Move → remove, S05/T23 map fallback. |
| `e2e/rect-content.spec.ts` | **17/17 pass** — L01 Tridel 308 + link, L03 /FindleFinance explanation + My Move link, L04 labels + VIP intent, C01 FAQ/guide cooling-off split, T26 mobile 390px (7 pages, no overflow) + mobile menu VIP. |
| `e2e/talk-nav.spec.ts` (new, this integration) | **3/3 pass** — navbar exposes `Talk to Findle` → `/talk` on desktop; mobile menu exposes it at 390px; `/talk` renders H1, mic control, typed fallback, no overflow at 390px. |
| `e2e/phase-e.spec.ts` (non-writing tests only; the 4 live-writing form tests excluded by `--grep-invert`) | **9 passed, 2 skipped.** T17, T18, T19/T20, T21, T22 (×2), T05, T26, VIP-no-consent all pass. T02 skipped by design (sandbox block — see §5). The intro test is the grep exclusion, not a skip in the spec. T17 flaked once in an earlier run (Back/Forward timing) and passed twice after — timing flake, not a regression; the newer rect-discovery T17 passed on its first run. |

**Browser totals: 44 passed, 2 skipped, 0 failed.**

---

## 3. Finding-by-finding before / after

Before = re-audit (production, Nov 10, 3:58–4:09 PM ET). After =
this integration (local build + new preview). Verdicts:
**PASS** (reproduced fixed) · **PARTIAL** (fixed at the layer
verified; one layer still blocked) · **QUEUE** (unresolved, in §6).

| Finding | Before (re-audit) | After (this run) | Evidence | Verdict |
|---|---|---|---|---|
| **F01** — Cash-needed omits remaining down payment | Worked example $125,079.80; no total-down-payment field | Worked example **$185,077.80 with reserve** ($180,077.80 excl.; closing-day $80,077.80; remaining down $59,998) | Browser `rect-finance` F01 test (local build); unit T08; field present `CashNeededCalculator.tsx:290` | PASS |
| **F02** — Deposit wording doesn't become a plan | Rolling Woods $80K dropped; Five Oaks ranges "Not published"; $25K supplement as "Deposit alternative" | Stated totals survive; ranges stay ranges (total null); supplement typed `appliesTo: 'lots 2–21'`; NGT 30' 6-instalment $100K exact, no $99,990 plug; Navera 14-instalment $120K exact | Unit (phase-a/b); `lib/deposits.ts` | PASS |
| **F03** — Missing figures need visible limits | Exact headline while adjustments blank/counted $0 | "Incomplete estimate — excludes: …" badge beside the headline cash figure and beside closing-day cash, and in the plan report | Browser `rect-finance` F03 test; `FinanceResults.tsx:190,259`; engine `:1322` | PASS |
| **F04** — Scenario labels / time buckets | "Within budget" with budget blank; closing-day cash conflated remaining vs closing-day | Scenarios say **"Monthly budget not entered"**, never "Within budget" without a budget; remaining purchase cash split from closing-day cash | Browser `rect-finance` F04 test; unit T15; engine `:1592–1620` | PASS |
| **F05** — Guest draft resets on reopen | Reopen reset $799,990 → $559,990, HST unknown, collection none; My Move $4,572.23 → $3,176.37 | Saved $799,990 / net / 30ft restores through reopen + refresh with identical snapshot hash; genuine price changes get a before/after offer, never a silent replacement | Browser `rect-finance` F05 test + phase-e T05; unit T05/T06/T07 | PASS |
| **F06** — Professional confirmation integrity | Tap cycled todo → self → "Confirmed by a professional" | Two-state checklist only (`todo`/`self`); legacy `confirmed` demoted to `self`; "Self-reported only" disclaimer; `confirmation` field exists only for a future authorized professional action | Unit T16 (this run); UI copy read in Phase E | PASS (unit; browser copy read in Phase E, not re-read here) |
| **F07** — Bridgelands instalment collapse | 5 instalments collapsed to $20K signing + $60K at 180d; $45,000 final-instalment adjustment announced; pilot note said no deposit structure published | Towns parse as **$20,000 signing + $15,000 at 30/60/120/180 = $80,000, no adjustment**; pilot note corrected; price-band floor returns null (tool leaves price blank for buyer entry) | Browser `rect-finance` F07 test; preview project page deposit table (see §4); `lib/deposits.ts:93,165–167`; `lib/finance-pilot.ts:129` | PASS |
| **S01** — Featured cards ignore the brief | Navera $999,999 + Ossington $1,450,000 featured under Brampton/3+bed/≤$700K | Featured strip server-filtered by the active brief (or hidden); labelled "matches your filters"; Navera/Ossington absent | Browser `rect-discovery` S01 test + phase-e T18 | PASS |
| **S02** — "Matches your search" overstates unknowns | REVA "Matches your search" with blank home types/size, 1/6 core questions | REVA **does not appear at all** for the strict audit prompt on the preview; 3 confirmed + 2 "Possible match — … not published"; 0 demo rows; "Demo listings excluded as requested" | Preview `/api/ask` strict prompt (see §4); browser `rect-discovery` S02 test + phase-e T19/T20 | PASS |
| **S03** — Maya Towns vs Maya Urban Towns | $619,990 vs $599,990, same beds/sqft/developer/city | **No merge performed.** Confirmed-match cards carry the "Project starting price only" caveat. Identity still unverified. | Live DB (both rows still distinct) | QUEUE |
| **S04** — One matching policy | Three matchers, three policies | One shared policy (`lib/project-matching.ts`) used by directory, `/api/ask`, `/api/chat`; demo scope explicit before search | Unit T19/T20; browser S02 tests | PASS |
| **S05** — Neighbourhood exploration unavailable | 740/758 "Location not yet verified" | Fallback copy is buyer language ("We're confirming this project's location…"); `/api/geo` serves verified rows only; admin geo queue at `/admin/explore`. Coordinates still missing on 740 rows — nothing invented. | Browser `rect-discovery` S05 test; live DB counts | QUEUE (data) |
| **L01** — Tridel 404 | `/developers/tridel-homes` 404 | **308 → `/developers/tridel`** (local build + preview curl); project pages link the correct slug | Browser `rect-content` L01 tests + phase-e T22; preview curl | PASS |
| **L02** — Comparison handoff empty | Bare-UUID links rendered "Nothing to compare yet" | Detail compare link carries canonical `c21-<uuid>`; bare UUIDs, slugs and mixed valid+invalid resolve; invalid ids are explained, never silently emptied | Browser `rect-discovery` L02 tests (10/10 incl. T01/T03); `lib/project-resolver.ts` | PARTIAL — populated table sandbox-blocked (see §5) |
| **L03** — Two finance experiences | My Move linked `/FindleFinance` (separate legacy site) | `/FindleFinance` stays as-is (Nidhi's mortgage vertical, per Sam) and **explains itself** with an onward link to `/finance`; My Move closing-costs link points at `/finance` with an honest label | Browser `rect-content` L03 tests | PASS |
| **L04** — Labels and actions | "Four steps" vs 3; header VIP → generic Talk; "Market Insights" = valuation form | Zero "Four steps" matches in `app/`+`lib/`; VIP intent travels in the URL (`/talk-to-sam?type=vip&project=…&model=…`); nav/footer relabelled "Request a Valuation" | Browser `rect-content` L04 tests; grep | PASS |
| **L05** — Saved homes lose identity | My Move showed raw `c21-<uuid>` + "directory" | Saved Rolling Woods renders as a **readable named project with a working detail link**, then removes cleanly; dedupe across id forms and stores | Browser `rect-discovery` L05 test + phase-e T21; `lib/saved-homes.ts` | PASS |
| **C01** — Cooling-off guidance | Generic 10-day window, no property-type limit | Condo 10-day rescission (s. 73) vs freehold none today, starting **Jan 1, 2028**; single source of truth (`lib/cooling-off.ts`, checked Nov 10 against HCRA + O. Reg. 290/26); wired into guide, FAQ, learn pages, comparison | Browser `rect-content` C01 tests (FAQ + guide); Phase D D01/D06 | PASS (counsel review still pending — §6) |
| **C02** — Privacy scope | July 2026 copy didn't explain AI, local drafts, account saving, mortgage handoff | Privacy page rewritten Nov 10, 2026 (Phase D). No new verification in this run. | Phase D | QUEUE (review pending) |
| **P3-15** — `/api/cost-estimate` unvalidated numerics | `"abc"` → 200 with null figures | **Not fixed** (out of scope; needs Sam's decision). Known failing test `tests/api-contract.test.ts:106`, documented in `tests/README.md`. | Suite (server-up only) | QUEUE |

### Regression matrix T01–T26 (this run)

| # | Result | # | Result |
|---|---|---|---|
| T01 canonical/imported/bare IDs | PASS (browser) | T14 mortgage/rate-rise fixture | PASS (unit: $3,722.23/$4,094.71/$4,482.60; gaps $31,999.60/$63,999.20) |
| T02 project-page compare action | PARTIAL — link + URL verified; populated table sandbox-blocked (§5) | T15 no monthly budget | PASS (browser) |
| T03 mixed invalid + valid IDs | PASS (browser) | T16 professional confirmation | PASS (unit) |
| T04 directory comparison | PASS (browser: two ticks) | T17 sequential/rapid filters | PASS (browser; flaked once on timing, passed twice after) |
| T05 guest draft reopen | PASS (browser + unit) | T18 featured under constraints | PASS (browser) |
| T06 delayed fetch / price-update offer | PASS (unit) | T19 AI candidate with missing criteria | PASS (browser + preview API) |
| T07 migration + guest/account conflict | PASS (unit) | T20 pre-con / no-demo | PASS (browser + preview API) |
| T08 cash fixtures A+B | PASS (unit: $185,077.80/$180,077.80/$80,077.80) | T21 save → My Move → remove | PASS (browser) |
| T09 reserve ledger | PASS (unit) | T22 legacy finance / developer routes | PASS (browser + preview curl) |
| T10 unknown costs → incomplete | PASS (browser + unit) | T23 form delivery (§18) | PASS with named boundaries (§18 below) |
| T11 deposits + date-only ICS | PASS (unit; ICS payee nit fixed — see §7) | T24 legal/privacy/indexability | PASS (unit/copy; counsel review pending) |
| T12 collection range + lot supplement | PASS (unit) | T25 link report | NOT RE-RUN this integration (Phase E 816-URL report stands; new routes curl-checked individually) |
| T13 undated deposits / event occupancy | PASS (unit) | T26 mobile 390px | PASS (browser, Chromium emulation; real iPhone/Android not run) |

---

## 4. New-preview verification (curl + live APIs)

Preview: `https://findle-global-hud8cvvel-findleai.vercel.app`
(`dpl_9GxWyjPfCvQBBAdE2hMfizszzQu1`, READY).

| Check | Result |
|---|---|
| `/` | 200 |
| `/talk` | 200; HTML contains "Talk to Findle" (18×) incl. H1; homepage HTML contains `href="/talk"` (navbar link live) |
| `/developers/tridel-homes` | 308 → `/developers/tridel` |
| `/crm` | 308 → `/admin/crm` |
| `/admin/crm` (anon) | 307 → `/admin/login` |
| `/compare` | 200; `<meta name="robots" content="noindex, follow">` + canonical `https://www.findle.global/compare` |
| `/projects/bridgelands-vaughan` | 200; deposit table reads **At signing $20,000 → 30d $15,000 → 60d $15,000 → 120d $15,000 → 180d $15,000 (cumulative $80,000)**; detached schedules exact (26'/32' $110K, 38' $150K, 42' $170K); **no "$45,000" anywhere on the page**; pilot note corrected ("Deposit structure published (OPUS + DECO schedules, Nov 9–10, 2026…)"). |
| `/tools/pre-construction-cash-needed`, `/finance/test-my-purchase`, `/my-move`, `/FindleFinance` | 200 each |
| `POST /api/chat` "Towns under $800K in Brampton" | **200 in 1.6s** — grounded reply: "Mayfield Village is a townhome under $800k" + project link. The /talk answer path works on the preview with the production Groq key. |
| `POST /api/ask` simple prompt "Towns under $700,000 in Brampton" | **200 in 1.5s** — 6 options; answer carries the possible-match caveat ("2 of these are a possible match — bedrooms or home type not published yet…"). |
| `POST /api/ask` strict audit prompt | **200 in 2.0s** — 5 options, **0 demo rows**, "Demo listings excluded as requested"; Rolling Woods / Maya Towns / Maya Urban Towns "Matches your search"; Westfield Grand Semis + Countryside Urban Towns "Possible match — … not published"; **REVA absent**. S02 does not reproduce. |
| `GET /api/ask` | 405 (route alive, method guard works) |

**Transient anomaly (recorded, not hidden):** the first two
`POST /api/ask` calls to the preview (strict prompt) hung — HTTP 000
at the 90s and 120s curl timeouts, no response bytes. The same prompt
then succeeded in 2.0s, and the simple prompt in 1.5s. A control POST
to **production** `/api/ask` returned 200 in 2.0s during the same
window, so this is not a VM-egress failure. Cause undetermined —
possibly a cold function / transient Groq slowness shortly after
deploy. Note: `parseFiltersLLM` (`app/api/ask/route.ts:81`) makes its
Groq call with **no timeout**; a slow provider call can hang the
request until Vercel kills it. Robustness item for a later pass (§6).
The route's try/catch degrades to deterministic filters on a Groq
*error*, but a *hang* is not caught.

---

## 5. What the sandbox could NOT verify (blocked, not passed)

1. **Populated `/compare` table (L02/T02).** The compare link, the
   canonical `c21-<uuid>` in the URL, and the invalid-id explanations
   are all verified in the browser. The table itself loads project
   data client-side from Supabase, and this VM's Chromium cannot reach
   `supabase.co` (`ERR_TUNNEL_CONNECTION_FAILED`). On the local build
   the page now shows the honest load-error state — "We couldn't load
   these projects — Your comparison link is fine — the project data
   didn't load. Check your connection and try again." — instead of a
   silent empty view. The phase-e T02 spec was fixed in this
   integration to treat that state as the sandbox block (test-only
   change, `e2e/phase-e.spec.ts`). **Highest-value live check for the
   parent: open Seatonville → Compare Projects on the preview and
   confirm Seatonville populates.**
2. **Live-URL browser verification.** VM Chromium has no public
   internet access, so no live-URL browser check was run and none is
   claimed. The parent's live checklist (release-candidate.md §6)
   applies to this preview URL.
3. **Mic / spoken replies on /talk.** Headless Chromium has no mic
   and 0 voices (established by the /talk builder). Listening state +
   Stop control were verified; the mic itself needs Sam's phone on the
   preview.
4. **Real iPhone Safari / Android Chrome, Firefox, WebKit.** Chromium
   emulation only (390×844).

---

## 6. Verification queue (unresolved — do not claim as done)

1. **L02/T02 populated `/compare` table** — needs a real browser on
   the preview (parent checklist item 3).
2. **`/api/ask` transient hangs** (2× HTTP 000 shortly after deploy;
   same prompt OK on retry) + `parseFiltersLLM` has no Groq timeout.
   Robustness item; re-check once from a real browser.
3. **S03 Maya Towns vs Maya Urban Towns** ($619,990 vs $599,990) and
   **Classic Drive Brampton** ("Pricing TBA" vs "$1,579,900") —
   identity/price conflicts, NOT merged, need builder verification
   (Sam's call).
4. **S05 — 740/758 rows without coordinates** (18 verified, 30
   unverified, 2 failed, 708 missing, 738 no address). Human research
   via `/admin/explore`; no bulk geocoding, nothing invented.
5. **C01 — counsel review** of the cooling-off wording still pending
   (copy verified against HCRA + O. Reg. 290/26, dated Nov 10, 2026).
6. **C02 — privacy scope review** pending.
7. **F06** — unit-verified this run; browser UI copy was read in
   Phase E, not re-read here.
8. **T25 — fresh link report not re-run** this integration (Phase E
   816-URL report stands; new routes verified individually).
9. **T26 — real devices not run** (Chromium emulation only).
10. **VIP phone OTP** delivery/verification untested (no synthetic
    phone can receive a code). Lead creation before the OTP step was
    verified in Phase E.
11. **Signed-in flows** untested (no synthetic Auth account).
12. **P3-15** `/api/cost-estimate` `"abc"` → 200 (known, out of
    scope; Sam decision).
13. **Pre-existing behaviours, unchanged:** VIP has no idempotency
    key (repeat submissions create repeat leads); service-request
    leads record consent in `notes` while the `contact_consent` /
    `marketing_consent` boolean columns stay `false`.
14. **Portal-verify 8 mismatches** awaiting Sam; **Summerlyn Village**
    price update held for Sam; **title-map** (homepage title 66 chars)
    undecided; **24 flagged claims / 12 draft guides** pending
    qualified-reviewer sign-off.

---

## 7. §18 safe-process re-run (this integration)

Process followed (per `test-data-process.md` + the
`findle_release_checks` skill):

- **Finance-intro delivery — dry-run only.** `python3
  finance_intro_delivery.py --dry-run` → **"no pending intro
  requests", exit 0.** The script reads the live table, finds 0 rows
  with status `received`, sends nothing, patches nothing.
- **Payload composition — in-memory only.** `build_intro_email`
  exercised against a synthetic row in-process (no DB write, no
  email): subject `[TEST] Findle Finance introduction request —
  please ignore`, `is_test=True`, **no financial details in the
  body**, contact fields present. The delivery path is verified
  end-to-end in dry-run mode without touching live state.
- **Form submissions — NOT re-run live.** Rationale, recorded:
  the submission code paths (`app/api/vip-lead`,
  `app/api/service-request`, `app/api/finance/*`) are **byte-identical
  to what Phase E verified** (untracked files, unmodified since —
  no diff). Phase E's delivery evidence stands for the submission
  half; its rows were deleted in the Nov 10 ~15:35 cleanup (verified
  0 remain — see below), so the evidence now rests on the recorded
  Phase E results + this run's dry-run + the unchanged code. Creating
  a new live intro row was **not** unavoidable, so per rule 1 no
  `status='received'` row was created. No VIP/talk/contact/valuation
  rows were created either — nothing needed re-proving at the cost
  of live-table pollution.
- **Cleanup verification.** Live counts before and after all browser
  testing: leads **14**, service_requests **9**,
  finance_intro_requests **3**, 0 `received`. Identical. Zero live
  rows created by this run; zero emails sent; zero rows deleted
  (none were created).
- **Correction to the old release candidate:** its §12 item 13 said
  the 7 synthetic Phase E leads / 5 service requests / 1 intro
  request "stay in place" and its §11 rollout step 5 said to watch
  for one `[TEST]`-marked email to Nidhi. **Both are now wrong:**
  all 13 rows were deleted in the Nov 10 ~15:35 cleanup (verified by
  re-query: 0 remain), so **no `[TEST]` email will fire**. The
  updated `release-candidate.md` corrects this.
- **ICS payee nit — FIXED in the re-run** (was "fix in a later pass"
  in the old RC): `lib/deposits.ts:423–426` strips a trailing period
  from the payee, so the export reads "ESTATES OF NORTHGATE INC."
  (one period).

---

## 8. Files changed in this integration

- **New:** `e2e/talk-nav.spec.ts` (3 tests: navbar /talk link +
  /talk render), `audit-2026-11-10/rectification-evidence-2026-11-10.md`
  (this file).
- **Modified:** `app/components/SiteNavbar.tsx` (one NAV_ITEMS entry:
  `Talk to Findle` → `/talk`); `e2e/phase-e.spec.ts` (test-only:
  T02 skip-branch also treats the "We couldn't load these projects"
  load-error state as the sandbox block); `audit-2026-11-10/release-candidate.md`
  (updated to this preview — see its header).
- **No application logic, migration, or CRM file was changed in this
  integration.** No records merged, deleted or rewritten. Nothing was
  committed, reset, stashed or discarded. `deploy.py` (production)
  was never run.
- Supporting logs (in `/tmp`, not the repo):
  `/tmp/integration-build.log`, `/tmp/integration-build2.log`,
  `/tmp/integration-vitest.log`, `/tmp/integration-vitest-env.log`,
  `/tmp/integration-server3100.log`, `/tmp/ask-preview*.json`,
  `/tmp/chat-preview.json`, `/tmp/bridgelands-preview.html`,
  `/tmp/dryrun-payload-test.py`.

---

## 9. Rollback + rollout (unchanged from Phase E, restated)

- **Current production deploy (rollback target):**
  `dpl_EZQUkDP93pkCsfCwajbBxDryXC2Q`. Code rollback =
  promote/redeploy that deployment in Vercel; no data migration is
  needed for a code-only rollback (migrations 006 + 007 are additive).
- **Migration 007 rollback:** drop the 3 added columns
  (`schema_version`, `engine_version`, `source_snapshot`) from
  `finance_plans` and drop `project_aliases`; restore from
  `finance_plans_backup_20261110` if needed (0 rows).
- **Migration 006 rollback (CRM):** drop the 9 added `leads` columns
  and drop `lead_activity` (+ index). `notes` was never modified, so
  every backfilled value remains recoverable from `notes`.
- **Data-safe rollback rules:** never delete leads, plans, accounts
  or records created after the release; never merge similar project
  records as part of a rollback.
- **Rollout (parent, when Sam approves):** 1) Sam approves this
  candidate (including CRM Release 2 riding along). 2) Run `deploy.py`
  (production) — deliberately not run here. 3) Curl-verify production
  the same way as §4. 4) Run the live-browser checklist
  (release-candidate.md §6) against production — above all the
  populated `/compare` table. 5) No `[TEST]` email to Nidhi is
  expected (the Phase E intro row was deleted; §7).
