# Findle rectification — Phase D (data and content, §§16, 17, 19) — completion report

**Date:** 2026-11-10 · **Repo:** `/home/hatch/workspace/findle-site`
**Branch:** `uzi/audit-fixes-2026-11-03` · **Status:** implementation complete,
build green, suite at known baseline. **No deploy run** (never ran
`deploy.py` / `deploy-preview.py`).

Phase A report: `audit-2026-11-10/phase-a-report.md`. Phase B ran in parallel
by another worker — none of its files were touched (see §8). Phase C complete
before this phase started.

## 1. Cooling-off (§17, P1) — DONE

Verified against primary sources on Nov 10, 2026 (web search, verbatim URLs):

- **HCRA Directives & Advisories:** "The new information sheets, addenda and
  freehold cooling-off period now start **January 1, 2028**."
  `https://www.hcraontario.ca/conduct-requirements/hcra-directives-advisories/`
- **O. Reg. 290/26** (consolidation Nov 3, 2026): "THIS REGULATION IS NOT YET
  IN FORCE. It comes into force on January 1, 2028" — applies to purchase
  agreements entered into on or after that date; excludes vacant-land
  condominium homes and homes on a parcel of tied land for a common elements
  condominium corporation (s. 2(1)).
  `https://www.ontario.ca/laws/regulation/260290`
- The previously planned January 1, **2027** start date was revised to 2028 —
  that is why the due-diligence guide's "reported January 1, 2027" line was
  stale. (One secondary source, a realtor playbook updated Oct 27, 2026, still
  states 2027; HCRA + e-Laws are primary and current.)
- New-condominium right unchanged: 10-day rescission, Condominium Act, 1998,
  s. 73.

New single source of truth — `lib/cooling-off.ts` (new): `COOLING_OFF_CONDO`,
`COOLING_OFF_FREEHOLD_TODAY`, `COOLING_OFF_FREEHOLD_FROM_2028`,
`COOLING_OFF_SHORT_ANSWER`, `COOLING_OFF_SOURCES`,
`COOLING_OFF_CHECKED_DATE = 'November 10, 2026'`. The file states only what
the sources above establish; trigger mechanics beyond the agreement-date
rule are left to the buyer's lawyer.

| Surface | Change |
|---|---|
| `app/guide/page.tsx:5,81` | Generic "statutory 10-day window" answer replaced with `COOLING_OFF_SHORT_ANSWER` (condo/freehold split + Jan 1, 2028). |
| `app/faq/page.tsx:5,20` | "What is the 10-day cooling-off period?" now uses the same shared answer (flows into the FAQ JSON-LD automatically). |
| `app/learn/pre-construction-buying-process-ontario/page.tsx:14,176` | Added the 2028 forward paragraph with HCRA + O. Reg. 290/26 cites. Condo-only note already correct. |
| `app/learn/freehold-vs-condo-townhouse/page.tsx:14,148-151,253` | Comparison-table cells now read "No statutory cooling-off until Jan 1, 2028 (see §5)"; §5 gains the 2028 paragraph. |
| `app/learn/pre-construction-deposit-schedules/page.tsx:4,237` | "Homeowner Protection Act legislated one, but it has not been proclaimed in force" replaced with the dated 2028 statement + cites. |
| `app/learn/interim-occupancy-vs-final-closing/page.tsx:4,244` | "No statutory cooling-off period for a new freehold home" → "…today" + 2028 paragraph (s. 73 cite retained). |
| `app/learn/builder-due-diligence/page.tsx:230,342` | Red-flag item now says "no statutory cooling-off for new freehold homes until January 1, 2028"; the limitations item corrects the stale "reported January 1, 2027" to the confirmed Jan 1, 2028 date, noting the 2027 date came from secondary sources. |
| `app/tools/pre-construction-comparison/page.tsx:6,115` | Footnote now ends "…no statutory cooling-off period for new freehold homes today." + the 2028 sentence. |
| `lib/guides.tsx:21,26,28` | `SOURCES` gains `hcraDirectives` + `oReg290` (verified Nov 10, 2026, noted in the comment). |

No other "January 1, 2027" cooling-off statement remains on any surface
(pinned by tests D01/D06). **Still needs counsel review** — final wording,
and the exact trigger mechanics (which documents start the 10 days), were not
invented and remain for counsel + the pending qualified reviewer.

## 2. Map verification workflow (§16) — DONE

### Geo inventory, live DB, Nov 10, 2026 (`audit-2026-11-10/geo_inventory.py`,
full output `geo_inventory_2026-11-10.txt`, final re-run
`geo_inventory_2026-11-10_final.txt`)

`c21_portal_listings`, 758 rows:

| Geo state | Count | Meaning |
|---|---|---|
| `verified` (coords on file) | **18** | All 18 in the Ontario bbox, all with `address_text`, all with `geocode_verified_at` (Nov 5, 2026, Nominatim). Toronto 15, Mississauga 2, Markham 1. |
| `unverified` | **30** | No coords, no address on file. Titles often look like addresses (e.g. "1891 Eglinton Avenue East Condos", "4800 Yonge Street Condos", "Seatonville by Arista Homes") but no street address is on file — human research needed. Includes the 6 ambiguous names from the Nov 5 inventory. |
| `missing` | **708** | No address on file at all. Top cities: Toronto 108, Brampton 50, Oakville 43, Mississauga 36, Vaughan 34. |
| `failed` | **2** | Townhomes of Little Rouge (Markham), Merrydale Residences (Vaughan). |
| **Address-only (geocode candidates)** | **0** | No row has a street address on file without coordinates and without a failed attempt. The queue is empty today. |
| No address on file at all | **738** (97%) | 740 before the §2 fix below. |
| Coords outside Ontario bbox | **0** | No defect. |
| Verified-but-no-coords / coords-but-not-verified | **0 / 0** | No inconsistent states. |
| `geocode_source` | nominatim 20 (18 verified + 2 failed), null 738 | Source is recorded; schema has `latitude`, `longitude`, `geo_status`, `address_text`, `geocode_source`, `geocode_verified_at`. |

**Coordinate source / schema / map-provider config checked:** Nominatim
(OpenStreetMap) is the only geocoder (`lib/geo.ts`, 1 req/sec, identifying
User-Agent, house-number match + Ontario bbox validation). `/api/geo` serves
only `geo_status='verified'` rows with non-null coords — no city-centre
fallback anywhere. Public map is OpenStreetMap via `ExploreNeighbourhood`.
No verified import/render defect found in the pin path.

**One verified data defect, fixed:** the 2 `failed` rows recorded
`geocode_source='nominatim'` and a `geocode_verified_at` timestamp but their
`address_text` was NULL — the attempted address was lost from the DB (it
survived only as a hardcoded list in `app/admin/explore/page.tsx`,
transcribed from the Nov 5 geo inventory). Restored the two attempted
addresses with a guarded, audited update (script + pre/post output:
`audit-2026-11-10/geo_fix_failed_2026-11-10.py` /
`geo_fix_failed_2026-11-10.txt`): `9810 Bathurst St, Vaughan, Ontario,
Canada` (Merrydale Residences, id `939623b8-…`) and `14 Thomas Wakeling Way,
Markham, Ontario, Canada` (Townhomes of Little Rouge, id `aef39e54-…`).
`geo_status` stays `failed`; **no coordinates were written or invented**.
Post-check confirms both rows.

**Data-quality queue — small extension of the existing admin view, no new
platform:**

- `lib/geo.ts:99-136` — `geoQueueBucket()` pure classifier (verified /
  unverified / missing / failed / address-only). Failed rows are never
  re-queued as fresh candidates; verified-without-coords can never read as
  verified. Same classifier drives the API and the tests.
- `app/api/admin/geo/route.ts:4,20-22,55-59,99-133` — GET now also returns
  `byBucket`, `addressOnly`, `noAddress`, `topMissingCities`, and accepts
  `?bucket=address-only` (in-memory filter over the fetched rows; 758 rows
  < 1000 cap, so complete today — cap noted in a comment).
- `app/admin/explore/page.tsx:21,67-69,93-95,222-236,286,301,314` — new
  "Address only" stat card (geocode-candidate queue); the stale hardcoded
  Nov 5 figures replaced with live API values: "717 of 763 (94%) no address"
  → live `noAddress`/`total`; "Unverified — needs human check (26)" → live
  count; "Brampton (51) / Oakville (44)" → live `topMissingCities`; failed
  heading → live count. The Nov 5 inventory is now labelled history in the
  file comment; the named failed/ambiguous lists (verified against the live
  DB) are kept.

**Public fallback copy — buyer language, no admin terminology:**
`app/projects/[slug]/DetailClient.tsx:451` and
`app/components/explore/ExploreNeighbourhood.tsx:422` changed from "Location
not yet verified — flagged for admin review…" to "We're confirming this
project's location — the map, nearby places and routes will appear here once
we've verified it." (DetailClient:398 "· location not yet verified" in the
lead-request context is plain buyer language and was left as-is.)

## 3. Source / freshness labels (§5/§17) — DONE

- `lib/normalized-project.ts:137-181` — new `fieldFreshness()` helper:
  known + source date → "Source dated …"; known without one → "Last updated
  in our records <date> — source date not on file" (explicitly never called a
  verification); no dates → "Verification date not on file — pending
  verification"; unknown → "No source on file / Pending verification".
- `lib/normalized-project.ts` geo block — verified pins now carry their real
  geocode provenance (`method: 'nominatim geocode'`,
  `checkedAt: geocode_verified_at`) instead of generic "portal import".
- `app/projects/[slug]/page.tsx:17-20,42-48,255-310,672-695` — new
  server-rendered **"Source & freshness"** section (before "Crunch the
  numbers") using the Phase A adapter: Starting price, Price basis (HST),
  Bedrooms, Size, Deposit schedule, Status, Location — each with value (or
  "Not published"), source (method + column), and date label. Intro copy
  states plainly that per-field source dates are not on file yet and that
  "last updated" is a record change, not a builder re-verification.
- **Where the DB cannot yet carry provenance, the page shows what is
  available and marks the rest pending** — `sourceDate` stays null
  everywhere (never invented). This is the same limitation Phase A recorded
  as data-verification-pending; see §7 for the migration decision.

## 4. Privacy alignment (§17) — DONE

`app/privacy/page.tsx` rewritten (Last Updated: November 10, 2026), each
claim checked against code:

| Old copy | Problem found | New copy |
|---|---|---|
| "We do not currently use cookies…" | Inaccurate — Supabase auth uses session cookies (`app/auth/callback/route.ts:50` uses `cookies()`). | "We use cookies only where needed to keep you signed in. We do not use tracking pixels or third-party analytics tools." (Verified: no analytics library, pixel, or tracker in the codebase — grep for gtag/GA/plausible/posthog/hotjar returns nothing.) |
| No AI mention | Ask Findle sends questions to Groq (`app/api/ask`, `app/api/chat`, model `openai/gpt-oss-20b`). | §3/§4/§5 name Groq as the AI provider processing questions to interpret the search. No retention claim made (not verifiable from code). |
| No drafts/accounts | Guest drafts live in browser localStorage; signed-in plans are stored in the DB tied to the account; enquiries/VIP/talk requests are stored as `leads` records. | §3 lists all three; §6 notes clearing browser data removes guest drafts. |
| No mortgage-intro sharing | Introductions share contact details + project reference with Nidhi Sharma, Mortgage Alliance (FSRA #10530), consent required, never financial details (`IntroductionRequestForm.tsx`). | §5 names her, the brokerage, and the licence, with the consent + fields-only scope. |
| "across Canada and internationally" | Overstates scope — Ontario live, UAE/UK coming soon (audit §12). | "covering Ontario today, with more regions planned." |
| Contact `info@findle.global` | Not the site's published contact. | `connect@findle.global` (site contact, footer + memory). |

No tracking or breach is alleged anywhere — none was found.

## 5. Indexability (§19) — DONE (verified + one fix)

- **Tridel redirect (Phase A): verified live in code, not redone.**
  `next.config.ts:55` — `/developers/tridel-homes` → `/developers/tridel`,
  permanent. Also present in the built `.next/routes-manifest.json`.
- **Robots/sitemap/canonical foundations preserved:** `app/robots.ts`
  (`/api/`, `/admin/`, `/directory?*q=*` disallowed; AI bots allowed on
  public content), `app/sitemap.ts` (4-part index) + static
  `public/sitemap.xml`, canonicals on detail pages, directory, tools.
- **Parameterized pages checked (server-rendered vs hydrated):**
  - `/tools/pre-construction-comparison` — `generateMetadata` noindexes
    `?projects=`/`?ids=` views, canonical on the bare tool. Correct.
  - `/finance/test-my-purchase` — noindex. Correct, untouched.
  - `/directory` — filtered views noindex via `generateMetadata`. Correct.
  - `/ask` — client component; metadata lives in `app/ask/layout.tsx`
    with canonical to bare `/ask`. No noindex added (canonical handles
    query variants; the audit did not ask for one here).
  - **`/compare` — GAP FOUND AND FIXED.** It is a client component with
    **no metadata at all** (no title, no robots, no canonical), and it is
    always a parameterised view (`?ids=…`). New `app/compare/layout.tsx`
    (same pattern as `app/ask/layout.tsx`, confirmed against the Next.js
    metadata guide in `node_modules/next/dist/docs/`) exports static
    metadata: title, canonical `https://www.findle.global/compare`,
    `robots: { index: false, follow: true }`. Verified in the built
    `.next/server/app/compare.html`: `<meta name="robots"
    content="noindex, follow"/>` + canonical present. `/compare` is not in
    the sitemap (correct — not added).
- **No noindex directive was removed anywhere; no thin pages created.**
- Sitemap `lastModified` bumped to 2026-11-10 for the four pages whose copy
  changed: `/faq`, `/guide`, `/privacy`,
  `/tools/pre-construction-comparison` (`app/sitemap.ts:27,29,32,36`).
  Learn guides are noindex drafts and stay out of the sitemap.

## 6. HST / tax copy (§17) — VERIFIED, NO CHANGE NEEDED

- The cash-needed tool + calculator **already carry the corrected engine
  figures (Phase B's work — not touched):**
  `app/tools/pre-construction-cash-needed/page.tsx:124-135,208,216-296` and
  `CashNeededCalculator.tsx:52-55,223-226` — fixture A: $799,990 net, closing
  costs $20,079.80, total purchase cash $180,077.80 excl. reserve /
  $185,077.80 with reserve, closing-day $80,077.80, remaining down $59,998,
  deposits credited once.
- Grep for stale totals across `app/` + `lib/`: `$125,079.80`, `$4,271`,
  `$192,475`, `$194,475` — **zero hits**. No stale total remains anywhere.
- The guide's HST rebate tiers (`app/guide/page.tsx:62-71`) match the engine
  exactly (`lib/finance.ts:140-163` `ontarioHstRebateTiersCents`: ≤$1M full
  HST up to $130K; ≤$1.5M $130K cap; $1.5–$1.85M sliding to $24K; >$1.85M
  $24K). Illustrative rates stay separate from live offers (the worked
  example is labelled as the North Gate Trails 30' verified example; rates in
  the finance wizard are buyer-entered assumptions, not offers).

## 7. Migration 008 — NOT NEEDED (explicit decision)

**No migration was created.** Per-field provenance does not genuinely
require DB columns yet:

- Everything the detail page now surfaces comes from columns that already
  exist (`price_text`, `price_basis`, `beds_text`, `sqft_text`,
  `deposit_list`, `selling_status`, `latitude/longitude`, `geo_status`,
  `geocode_source`, `geocode_verified_at`, `created_at`, `updated_at`).
- The missing piece is per-field **source dates / verifier identity** —
  data that does not exist anywhere to backfill from. Adding empty nullable
  columns would add no information; the adapter already marks those dates
  null honestly and the page says so.
- The only DB write in this phase (2 `address_text` values on failed rows)
  needed no schema change.

If a future verification program starts recording per-field source dates,
that is the point to write migration 008 (additive, idempotent, dry-run
first, backup before mutation, following the `phase_a_dry_run.py` pattern).

## 8. Tests + verification

**New tests — `tests/phase-d.test.ts`, 25 tests, all passing:**

- D01 (6): cooling-off constants — s. 73 trigger, freehold-today wording,
  Jan 1, 2028 + O. Reg. 290/26 + "not yet in force" + HCRA + exclusions,
  no "January 1, 2027" anywhere, short answer carries the full split,
  exact source URLs.
- D02 (7): `geoQueueBucket` — verified, verified-without-coords → unverified,
  failed stays failed, address-only, unverified, missing, live-DB shapes.
- D03 (6): `fieldFreshness` — source date shown; record-update labelled
  honestly (never "verified on"); no dates → pending; unknown → pending;
  nominatim geocode provenance on verified pins; no-coords row stays unknown.
- D04 (1): `/compare` metadata — noindex + canonical.
- D05 (1): privacy page source — states Groq/Supabase/browser drafts/account
  saving/lead records/Nidhi + #10530 + connect@; drops the inaccurate lines.
- D06 (4): copy wiring — guide/FAQ use the shared answer; all learn pages +
  comparison tool use the shared 2028 sentence; no surface states Jan 1,
  2027; map fallback is buyer language.

**Commands run (Nov 10, 2026, ~20:05–20:10 EST):**

- `npx tsc --noEmit`: **clean**.
- `npm run build`: **passed** (compiled successfully; /compare renders
  `noindex, follow` + canonical in built HTML).
- Full vitest suite: **292 passed / 25 skipped / 7 failed (324 total)**.
  The 7 failures are exactly the known baseline 7 — DUP-001b; FND-002;
  FND-005a; FND-005f ×2 (images; coordinates); price sanity;
  finance-integration stale sender. **Zero new failures.** (Phase A
  baseline was 198 passed / 7 failed; the +94 passed includes Phase B's
  parallel additions and my 25.)

**Files changed in this phase (no Phase B files, no forbidden areas):**

- New: `lib/cooling-off.ts`, `app/compare/layout.tsx`, `tests/phase-d.test.ts`,
  `audit-2026-11-10/geo_inventory.py`, `geo_inventory_2026-11-10.txt`,
  `geo_inventory_2026-11-10_final.txt`, `geo_followup_2026-11-10.py`,
  `geo_followup_2026-11-10.txt`, `geo_fix_failed_2026-11-10.py`,
  `geo_fix_failed_2026-11-10.txt`, `audit-2026-11-10/phase-d-report.md`.
- Edited: `lib/guides.tsx`, `lib/geo.ts`, `lib/normalized-project.ts`,
  `app/guide/page.tsx`, `app/faq/page.tsx`, `app/privacy/page.tsx`,
  `app/sitemap.ts`, `app/admin/explore/page.tsx`,
  `app/api/admin/geo/route.ts`,
  `app/projects/[slug]/page.tsx`, `app/projects/[slug]/DetailClient.tsx`,
  `app/components/explore/ExploreNeighbourhood.tsx`,
  `app/tools/pre-construction-comparison/page.tsx`,
  `app/learn/pre-construction-buying-process-ontario/page.tsx`,
  `app/learn/freehold-vs-condo-townhouse/page.tsx`,
  `app/learn/pre-construction-deposit-schedules/page.tsx`,
  `app/learn/interim-occupancy-vs-final-closing/page.tsx`,
  `app/learn/builder-due-diligence/page.tsx`.
- DB writes: 2 `address_text` values on the failed geo rows only (see §2).
  No leads, plans, accounts, or records deleted; no records merged.
- Untouched per hard limits: `app/admin/crm`, `lib/crm-notes.ts`,
  migration 006, `crm_reminder.py`, the `/crm` redirect in
  `next.config.ts`, `/FindleFinance`, `/redesign-preview`; all Phase B files
  (`tests/phase-b.test.ts`, `lib/cash-needed.ts`, `lib/deposits.ts`,
  `lib/finance-engine.ts`, `CashNeededCalculator`, deposit-schedule page,
  `FinanceResults`/`ClosingShieldView`/`MyFinancePlan`/`TestMyPurchaseFlow`).
  Nothing committed, reset, stashed, or discarded; pre-existing uncommitted
  changes preserved. No deploy run.

## 9. Pending items (for parent / Sam / later phases)

1. **Cooling-off wording still needs counsel review** (audit §12) — the copy
   states only verified facts, but a lawyer should confirm the final wording
   and the exact trigger mechanics for the 2028 freehold period. The learn
   guides also still await the qualified reviewer (12 draft pages + 24
   flagged claims, per SEO plan).
2. **Geo queue is real work, not a code problem:** 738 rows have no street
   address at all; 30 unverified rows need human address research (titles
   suggest addresses for many, e.g. "1891 Eglinton Avenue East Condos",
   "4800 Yonge Street Condos"); the 2 failed rows need the builder/portal
   to confirm the real street address before any re-attempt. The admin queue
   at `/admin/explore` now lists all of this live — no geocoding was run in
   this phase (Nominatim batching is a separate, human-reviewed job).
3. **Per-field source dates remain unavailable** — the detail page labels
   them "not on file — pending verification" until a verification program
   records them. That is the trigger for migration 008, if ever needed.
4. **`/tools/deposit-schedule` (Phase B's file) has no metadata export** —
   it is a client component like `/compare` was; whether it should get a
   layout-level noindex/canonical is a Phase B call, not made here.
5. **`/ask?q=…` relies on canonical only** (no noindex) — matches the
   audit's treatment of search-query variants; flag if SEO review wants
   explicit noindex there.
6. **Live-browser verification still outstanding** (out of scope for this
   subagent): the new "Source & freshness" section, the admin queue UI, and
   the `/compare` noindex in a real browser; the 652 Google Drive
   destinations remain unverified (document-dependent repairs stay pending).
