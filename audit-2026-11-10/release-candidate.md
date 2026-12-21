# Findle.global — Release candidate (rectification Phases A–E + integration re-run)

**Date:** November 10, 2026 (evening EST) · **Repo:**
`/home/hatch/workspace/findle-site`, branch `uzi/audit-fixes-2026-11-03`
**Preview:** https://findle-global-hud8cvvel-findleai.vercel.app
(deploy `dpl_9GxWyjPfCvQBBAdE2hMfizszzQu1`, READY)
**Production:** NOT deployed — current production deploy remains
`dpl_EZQUkDP93pkCsfCwajbBxDryXC2Q`. This document is the release
candidate for Sam's approval. CRM Release 2 rides with this candidate
(built and preview-verified separately; its production deploy was held
for this release).

> **Integration update (Nov 10, evening):** this candidate was
> re-built and re-verified after the three re-run workstreams
> (finance, routes + content, discovery + identity) and the /talk
> voice navigator landed in the tree. It supersedes the stopped
> Phase E preview (`dpl_HgrKrMzf8kUkAt1xUSCuGW1x9n8k`). Evidence:
> `audit-2026-11-10/rectification-evidence-2026-11-10.md`.

Detail: `audit-2026-11-10/phase-e-report.md` (Phase E),
`phase-a-report.md`, `phase-b-report.md`, `phase-d-report.md`, and the
audit itself (`report.md`).

---

## (1) What changed for a buyer, in plain language

- **Cash planning finally adds up.** The cash-needed tool now asks for the
  total down payment and credits builder deposits against it, instead of
  treating the deposit as the whole down payment. The worked example that
  used to say $125,079.80 now correctly says **$185,077.80** (including the
  $5,000 reserve), with the $59,998 still to pay shown separately.
- **Deposits are shown as they really are.** A stated total with no
  breakdown (Rolling Woods $80,000) is shown as a total, not dropped.
  Price ranges stay ranges — never a single invented number. A $25,000
  lot supplement is labelled as applying only to lots 2–21, not shown as
  a third deposit plan. Instalment schedules parse exactly (no more
  $99,990 mystery adjustment).
- **No more exact-looking totals built on missing numbers.** Where a cost
  is unknown, the figure carries an "Incomplete estimate" label right
  beside it, and the missing cost stays visible. Scenario labels no
  longer say "Within budget" unless you actually entered a monthly
  budget; cash still to pay is split from cash due on closing day.
- **Your saved plan comes back exactly as you left it.** Reopening a
  guest draft no longer resets the price to the listing's starting price
  or clears the collection and tax basis. If the listing price genuinely
  changed, you get a before/after offer — never a silent replacement.
  The checklist can only ever say "self-reported" — a tap can no longer
  claim a professional confirmed anything.
- **Search results stop overstating matches.** A project with unpublished
  bedrooms or home type is now a "Possible match", never "Matches your
  search". Featured cards respect your filters (or the strip disappears).
  Asking for pre-construction never returns demo resale listings.
- **Comparison links work.** A project page's "Compare Projects" link now
  opens the comparison with that project in it, instead of an empty page.
  The broken Tridel builder link is repaired. Saved homes in My Move show
  their real name, photo and a link to the project — not a raw ID.
- **Labels match what happens.** "Market Insights" is now labelled as a
  valuation request; the wizard says three steps (it has three); the
  finance journey explains the two routes instead of pretending there is
  one. The cooling-off guide now splits new condos (10-day rescission)
  from new freeholds (no statutory period today; one starts Jan 1, 2028).
- **Your enquiries reach the team.** VIP, Talk to Sam, contact,
  valuation and mortgage-introduction requests were each submitted with
  test data and verified as stored records with project context and
  separate service/marketing consent (see §7). The §18 re-run in the
  integration used the safe process (dry-run only) and created no new
  live rows.
- **Talk to Findle (new).** A voice-first AI navigator at `/talk`:
  tap to talk, ask in plain words, get a spoken + written answer with
  matching project cards, save / VIP / finance-plan handoffs. Answers
  come from the same verified project data. The navbar links it
  ("Talk to Findle"). Browser voice only — never Sam's voice.

What is NOT fixed in this candidate: conflicting project prices, missing
addresses/coordinates, unlabelled "TBA" pricing and other data gaps (§10)
— those need builder/human verification, and this release never invents
the missing facts to look complete.

---

## (2) Finding-by-finding status

Completion states: **Implemented and verified** · **Already correct** ·
**Implemented, verification blocked** · **Data verification pending** ·
**Not resolved**. Causes are reproduced from the preflight; changes and
evidence from Phases A–E.

| Finding | Cause (reproduced) | Change | Routes | Evidence | Status |
|---|---|---|---|---|---|
| **F01** — Cash-needed tool omits remaining down payment | Calculator had no total-down-payment input; deposit *was* the down payment by construction; worked example totalled $125,079.80 | Added "Planned total down payment" field (with 20% shortcut); deposits credited against it; remaining-down / closing-day cash / reserve split | `/tools/pre-construction-cash-needed` | Fixture A: $185,077.80 with reserve, $180,077.80 excl., closing-day $80,077.80, remaining down $59,998 (Phase B T08, 41-test file passing) | Implemented and verified |
| **F02** — Deposit wording doesn't become a plan | Rolling Woods stated total dropped (no instalments); Five Oaks ranges stored the high end as a scalar total and the $25K supplement parsed as a peer plan; NGT 30' `$10K` read as $10, then a $99,990 residual plug | Typed deposit model: stated total survives as a milestone; range totals never scalars; supplements typed with `appliesTo`; `K`/`×` segment parsing; residual plug guarded to ≤$1.00 | Detail pages, `/tools/deposit-schedule`, `/tools/pre-construction-comparison`, finance preview | NGT 30' 6-instalment $100K exact, no plug warning; Navera 14-instalment $120K exact; Five Oaks ranges null + supplement $25,000 lots 2–21 (Phase A/B tests) | Implemented and verified |
| **F03** — Missing figures need visible limits on totals | Unknown dev charges counted as $0 in totals and never entered `missing[]`, so totals could read "complete" | Unknown material costs enter the incomplete-total flag; "Incomplete estimate — excludes: …" badge sits beside each primary figure and beside closing-day cash, and in the plan report | Finance wizard results, detailed comparison, cash-needed tool | Phase B T10 tests; badge placement read in `FinanceResults.tsx` | Implemented and verified |
| **F04** — Scenario labels / time buckets | "Within budget" was a funds-sufficiency label that never consulted the buyer's monthly budget; "additional cash at closing" included future deposits | Status defined against an explicit criterion; "Monthly budget not entered" banner when no budget; cash still to pay (incl. future deposits) split from cash due on closing day | Finance wizard (`ClosingShieldView`, results) | T15: no budget → all scenarios `information-missing`, none `within-budget`; with a $5,000 budget, +1pp is `within-budget`; with $4,000 it is `review-needed` | Implemented and verified |
| **F05** — Reopening a guest draft resets assumptions | `applyPrefillToDraft` unconditionally overwrote price/basis and cleared the collection on every `?project=` open; autosave persisted the damage | Same-project prefill preserves buyer price/basis/priceSource/unitLabel/selectedDepositPlan; only genuinely absent fields filled; v1→v2 migration non-destructive; snapshot version/date kept | `/finance/test-my-purchase`, `/my-move` (Open this plan), saved plans | T05/T06 unit tests (identical snapshot hash on reopen); **browser:** price edited to 799990, reload keeps 799990 (Phase E, local build) | Implemented and verified |
| **F06** — Professional confirmation needs independent evidence | Checklist cycled todo → self → "Confirmed by a professional" on a bare tap, persisted with no confirmer/date/evidence | Two-state checklist only (`todo`/`self`); legacy `confirmed` demoted to `self`; "Self-reported only" disclaimer in the UI; `confirmation` field exists only for a future authorized professional action | My Move finance plan checklist | Phase B T16 tests; UI copy read in `MyFinancePlan.tsx` | Implemented and verified |
| **F07** — Bridgelands instalment collapse (re-audit finding) | Towns 20k + 4×15k collapsed to $20K signing + $60K at 180d; $45,000 final-instalment adjustment announced; pilot note said no deposit structure published | `parseDaySchedule` matches "with offer/signing" and expands grouped day lists into individual milestones; pilot note corrected; price-band floor returns null (tool leaves price blank for buyer entry) | `/projects/bridgelands-vaughan`, finance wizard | Integration: preview deposit table reads At signing $20,000 → 30/60/120/180d $15,000 each (cumulative $80,000); **no "$45,000" anywhere on the page**; browser F07 test passes; 31/31 rectification-finance unit tests | Implemented and verified |
| **S01** — Featured cards ignore the active brief | Featured strip fetched with no filter and rendered unconditionally above results | Strip filtered by the active brief (or hidden); labelled "matches your filters" when filtered; rapid filter changes merge via a pending queue instead of racing on a stale snapshot | `/directory` | T17/T18 unit tests; **browser:** Brampton ≤$700K 3+ beds returns 3 projects, strip shows only matching cards, Navera/Ossington absent; sequential + rapid filter changes keep all three params in the URL; Back/Forward round-trips (Phase E) | Implemented and verified |
| **S02** — "Matches your search" overstates unknown attributes | `/api/ask` stamped every surviving row "Matches your search"; unknown beds kept, no per-criterion verification | Shared matcher (`lib/project-matching`): matched / unknown / failed criteria shown separately; unknown beds/type → `possible-match`, never confirmed; project-level price caveat on confirmed matches | `/ask`, `/api/ask`, `/api/chat` | T19 unit tests; **browser + live API:** the audit prompt returns Maya Urban Towns (confirmed) + Heartlake/Classic Drive as "Possible match — budget, bedrooms, home type not published" (Phase E) | Implemented and verified |
| **S03** — Starting prices are project prices, not exact-unit quotes | Maya Towns ($619,990) vs Maya Urban Towns ($599,990): same developer/beds/sqft/city, distinct records; identity cannot be settled from these fields | No merge performed; confirmed-match cards carry the "Project starting price only" caveat | `/directory`, `/ask`, project detail | Maya pair re-queried live Nov 10 (still two distinct rows); Classic Drive pair still conflicting (see §10) | Data verification pending |
| **S04** — AI and directory need one matching policy | Three matchers, three policies (AI kept unknown beds, directory dropped them; opposite for unknown price) | One shared matching policy in `lib/project-matching`, used by directory, `/api/ask` and `/api/chat`; demo scope explicit before search | `/directory`, `/ask`, `/api/ask`, `/api/chat` | T19/T20 unit tests; `/api/chat` confirmed using `evaluateCandidate`; live `/api/ask` response parses the audit prompt to pre-con/town/Brampton/$700K/3+ beds/excludeDemo | Implemented and verified |
| **S05** — Neighbourhood exploration unavailable for many records | 740/758 rows have no coordinates; map/nearby cannot be the centrepiece | Public fallback copy is buyer language ("We're confirming this project's location…"); `/api/geo` serves verified rows only, no city-centre fallback; admin geo queue at `/admin/explore` (live counts, buckets, failed-row addresses restored) | Project detail, ExploreNeighbourhood, `/admin/explore` | Live DB Nov 10: 18 verified, 30 unverified, 2 failed, 708 missing, 738 no address; Phase D D02/D03 tests | Data verification pending |
| **L01** — Broken builder profile (Tridel 404) | Hardcoded wrong link `/developers/tridel-homes` in the project page | Link corrected to `/developers/tridel` + permanent redirect from the old slug | `/projects/[slug]`, `/developers/tridel` | **Browser + curl:** `/developers/tridel-homes` → 308 → `/developers/tridel` (local build and preview); T22 tests | Implemented and verified |
| **L02** — Project comparison links produce an empty state | Project pages built the link from a slug; `/compare` routed any non-`c21-` id to the legacy `projects` table (0 rows) | Canonical ID resolver (`lib/project-resolver.ts`) shared by directory, detail, compare, saved homes, AI, My Move, finance prefill; detail compare link carries the canonical `c21-<uuid>`; legacy table never consulted | `/compare`, `/projects/[slug]`, `/tools/pre-construction-comparison` | **Browser:** detail-page link href is `/compare?ids=c21-<uuid>` and navigates with it (Phase E + integration re-run). Table population itself is sandbox-blocked (below). Integration: a failed fetch now shows an honest load-error state ("We couldn't load these projects") instead of a silent empty view | Implemented, verification blocked |
| **L03** — Two finance experiences coexist | Header `/finance` vs My Move checklist `/FindleFinance` (separate legacy site) | Journey unified by explanation, never by retiring `/FindleFinance` (Nidhi's mortgage vertical, stays as-is per Sam's standing decision); `/FindleFinance` page explains the route and links to `/finance` | `/finance`, `/FindleFinance`, `/my-move` | T22 tests (no redirect rule mentions `/FindleFinance`; page contains the mortgage-introduction explanation); browser: `/FindleFinance` renders live | Implemented and verified |
| **L04** — Labels and actions don't always match | "Four steps" copy vs 3 steps; header "Get VIP Access" → generic Talk page vs project VIP modal; "Market Insights" opened a valuation-request form | Wizard copy is three steps throughout (zero "Four steps" matches in `app/`+`lib/`); VIP intent travels in the URL (`/talk-to-sam?type=vip&project=…&model=…`, no sensitive data); nav/footer relabelled "Request a Valuation" | `/finance/test-my-purchase`, `/talk-to-sam`, `/marketInsights`, header/footer | T22 tests (VIP URL round-trip, valuation label in layout + footer); browser: VIP modal opens from the project page | Implemented and verified |
| **L05** — Directory favourites lose their readable identity | Guest favourites stored bare ids only; My Move rendered `listing_title || listing_id` with no hydration, image or detail link | One shared saved-home representation (`lib/saved-homes.ts`): guest ids hydrated to title/slug/image from `c21_portal_listings`; every saved item has a detail link (or an honest "no longer listed" state); dedupe across id forms and across stores | `/directory`, `/my-move`, `/api/save-home` | T21 unit tests; **browser:** directory save appears in My Move named with a detail link; removing clears it (Phase E) | Implemented and verified |
| **P1 legal** — Buyer Guide cooling-off explanation | Generic "statutory 10-day window" with no property-type restriction; no mention of the Jan 1, 2028 freehold start | Single source of truth (`lib/cooling-off.ts`, checked Nov 10, 2026 against HCRA + O. Reg. 290/26): condo 10-day rescission (s. 73) vs freehold none today, starting Jan 1, 2028; wired into guide, FAQ, all learn pages, comparison tool | `/guide`, `/faq`, `/learn/*`, `/tools/pre-construction-comparison` | Phase D D01/D06 tests (no "January 1, 2027" remains anywhere); **counsel review still pending** — see §12 | Implemented and verified |
| **P2** — End-to-end form delivery | Audit never tested delivery; no controlled submission had been run | Controlled synthetic submissions against the local build + preview; records verified in the DB (see §7) | VIP modal, `/talk-to-sam`, `/contact`, `/marketInsights`, `/finance` intro | §7 table; duplicate 409, no-consent refusal, preview intro 201 | Implemented and verified |
| **P3-15** — `/api/cost-estimate` unvalidated numerics | Non-numeric price `"abc"` returns 200 with null figures instead of 400 | None in this rectification (out of scope) | `/api/cost-estimate` | Known failing test (`tests/api-contract.test.ts:106`); documented in `tests/README.md`; surfaces only when the local server is running | Not resolved |

---

## (3) Modified files + migrations

The tree is uncommitted as a whole (pre-existing state — nothing was
committed, reset, stashed or discarded in any phase). Files below are
grouped by phase from the phase reports.

**Phase A — shared foundations (new unless noted):**
`lib/project-resolver.ts`, `lib/normalized-project.ts`,
`lib/finance-engine.ts` (v1.1.0), `lib/deposits.ts`,
`app/components/finance/finance-ui.ts` (snapshots v2),
`lib/finance-store.ts`, `lib/developer-listings.ts`,
`app/projects/[slug]/page.tsx` (Tridel link),
`app/compare/page.tsx`, `app/directory/DirectoryInteractive.tsx`,
`app/my-move/page.tsx`, `app/components/finance/MyFinancePlan.tsx`,
`app/components/finance/SavedPlans.tsx`,
`app/finance/test-my-purchase/page.tsx`,
`app/api/save-home/route.ts`, all 22 `app/developers/*/page.tsx`
(now read `c21_portal_listings` only), homepage, `next.config.ts`
(Tridel redirect), `tests/phase-a.test.ts` (34 tests).
**Migration 007** `supabase/migrations/007_phase_a_snapshots.sql` —
**applied Nov 10**: backup table `finance_plans_backup_20261110`,
nullable `schema_version`/`engine_version`/`source_snapshot` on
`finance_plans`, new empty `project_aliases` table. Additive +
idempotent. Rollback: §11.

**Phase B — decision-critical defects:**
`lib/deposits.ts` (supplement `appliesTo` trim),
`app/components/finance/finance-ui.ts` (reserve constant, snapshot
index signature), `app/tools/pre-construction-cash-needed/CashNeededCalculator.tsx`
(total-down-payment field), `app/tools/deposit-schedule/page.tsx`
(deposit calendar + ICS), `app/components/finance/ClosingShieldView.tsx`,
`FinanceResults.tsx`, `MyFinancePlan.tsx`, `TestMyPurchaseFlow.tsx`
(price-update offer, F06 two-state checklist),
`lib/finance-engine.ts` (v1.2.0), `lib/cash-needed.ts`,
`tests/phase-b.test.ts` (41 tests). No new migration.

**Phase C — buyer journey (no phase-c report on file; evidenced by
`tests/phase-c.test.ts`, 28 tests):** `lib/project-matching.ts`
(shared matching policy), `lib/saved-homes.ts` (one saved-home
representation), `lib/enquiry-intent.ts` (VIP intent in URL),
`app/api/ask/route.ts`, `app/api/chat/route.ts`,
`app/directory/page.tsx` + `DirectoryInteractive.tsx` (featured-strip
filtering, filter-race queue), `app/FindleFinance/page.tsx`
(route explanation).

**Phase D — data and content:** `lib/cooling-off.ts` (new),
`app/compare/layout.tsx` (new: noindex + canonical),
`lib/geo.ts` (queue classifier), `app/api/admin/geo/route.ts`,
`app/admin/explore/page.tsx` (live geo queue),
`app/privacy/page.tsx` (rewritten Nov 10, 2026),
`app/guide/page.tsx`, `app/faq/page.tsx`, `app/sitemap.ts`
(lastModified bumps), `app/projects/[slug]/page.tsx` ("Source &
freshness" section), `app/projects/[slug]/DetailClient.tsx`,
`app/components/explore/ExploreNeighbourhood.tsx` (buyer-language
fallback), `app/tools/pre-construction-comparison/page.tsx`,
`lib/guides.tsx`, five `app/learn/*` pages, `tests/phase-d.test.ts`
(25 tests). DB writes: 2 `address_text` values restored on the failed
geo rows only. No migration (008 explicitly not needed).

**CRM Release 2 (rides with this candidate; built separately):**
`app/admin/crm/`, `lib/crm-notes.ts`, `crm_reminder.py`,
`supabase/migrations/006_crm_release_2.sql` (**applied**: 9 nullable
columns on `leads` + `lead_activity` table; additive), the `/crm`
redirect in `next.config.ts`, `crm-release-2/backfill.py`,
`tests/crm-backfill.test.ts`, `tests/crm-reminder.test.py`.
Verified intact in Phase E; not modified.

**Phase E — delivery and release (this phase):**
`e2e/phase-e.spec.ts` (new: regression + form-delivery browser tests),
`audit-2026-11-10/phase-e-report.md`, `audit-2026-11-10/release-candidate.md`
(this file). **No application code, migration, or CRM file changed.**

**Standing rules honoured throughout:** no broker commission/co-op
wording anywhere on the site; `/FindleFinance` never redirected or
retired; `/redesign-preview` untouched; no data invented, merged or
deleted; no prices, coordinates, fees or dates invented.

---

## (4) Calculation fixtures + actual outputs

Engine v1.2.0. All values printed by executing the code and asserted in
`tests/phase-a.test.ts` / `tests/phase-b.test.ts`.

| Fixture | Actual output |
|---|---|
| Mortgage $639,992, 25yr, Canadian semi-annual | 5% **$3,722.23/mo** · 6% **$4,094.71/mo** · 7% **$4,482.60/mo** (+ $850 assumed monthly costs: $4,572.23 / $4,944.71 / $5,332.60) |
| Mortgage $720,000 @ 4.79% / 25yr | **$4,101.90/mo** (old detail-page monthly compounding: $4,121.43, +$19.53 — gone) |
| Fixture A — $799,990 net, 20% down, $100K deposit, FTB, $2,000 legal, $9,605 dev, $5,000 reserve | Planned down **$159,998.00** · deposits $100,000 · remaining down **$59,998.00** · closing costs **$20,079.80** (LTT $12,474.80 − FTB $4,000 = $8,474.80 + $2,000 + $9,605) · total purchase cash **$180,077.80** excl. reserve / **$185,077.80** with reserve · closing-day cash **$80,077.80** · reserve $5,000 (earmarked, not spendable) |
| Fixture B — deposit counted once | Remaining cash **$80,077.80**; total ≠ planned down + deposit + closing costs |
| Contradictory inputs ($80K planned down vs $100K paid + $10K future) | `depositConflict = true`, excess **$30,000.00**, remaining down floored at **$0.00**, closing-day cash **$20,079.80** (never negative, excess never a refund) |
| Deposit calendar — $1,000,000, signed 2026-11-10 | Total **$200,000.00**: $5,000 at signing · $45,000 @30d (2026-12-10) · $50,000 @120d (2027-03-10) · $50,000 @240d (2027-07-08) · $50,000 undated (5% on occupancy — event, never dated). ICS: 4 dated events, `DTSTART;VALUE=DATE:`, no occupancy event, no invented payee |
| NGT 30' deposit schedule | Real 6 instalments [10K, 15K, 15K, 20K, 20K, 20K] totalling $100K, **no $99,990 plug** |
| Navera Legacy 38' (regression anchor) | 14 instalments totalling $120,000, exact |
| Five Oaks | Towns $80,000–$110,000 and Singles $145,000–$170,000 as **ranges (total null)**; supplement **$25,000, applies to lots 2–21** |
| Rolling Woods | $80,000 stated total represented as one undated milestone |
| Appraisal gaps (illustrative 80% funding cap) | −5% → **$31,999.60** · −10% → **$63,999.20** |
| Rate-rise scenarios | +1pp → $4,944.71/mo · +2pp → $5,332.60/mo; additional closing cash unchanged |

---

## (5) Saved-guest-plan retention evidence

- **Unit:** T05 — a draft with $799,990 + net basis + a selected
  collection survives reopening with an **identical snapshot hash**;
  T06 — a late project fetch preserves buyer values, a genuine project
  change replaces them, genuinely absent fields are still filled;
  T07 — v1 drafts migrate non-destructively, corrupt drafts are kept for
  recovery (never silently cleared), guest/account conflict resolves to
  the account plan's own values with the guest draft untouched.
- **Browser (Phase E, local build):** price edited to 799990 in
  `/finance/test-my-purchase`, page reloaded — the price field still
  reads 799990 (prefill did not reset it).
- **Saved homes:** T21 unit + browser — a directory save appears in My
  Move named with a detail link; removing clears both stores; a c21- save
  and a bare-UUID save of the same project are one home.
- **Scale note:** `finance_plans` holds **0 rows** and `project_aliases`
  holds **0 rows** (live DB, Nov 10) — retention so far is guest-side
  (localStorage drafts) plus the unit/browser evidence above; no
  account-side plan has been stored yet to re-verify against.

---

## (6) Browser evidence

### Local-build Playwright (this VM, Chromium) — `e2e/phase-e.spec.ts`

Local production build (`npm run build` + `next start -p 3100`).
Final state after fixing 7 spec bugs (all in the spec, none in app code —
see phase-e-report.md §2b): **12 of 14 tests pass; 2 skip by design**
(T02 sandbox block; intro local 503).

| Test | Result |
|---|---|
| T02 project compare link (canonical c21 id) | **Skipped — sandbox block.** Link href verified as `/compare?ids=c21-<uuid>`; the `/compare` table loads client-side from Supabase and this VM's Chromium cannot reach supabase.co. |
| T17 sequential + rapid filters; Back/Forward | **Pass** (11.7s) |
| T18 featured strip under a constrained brief | **Pass** |
| T19/T20 AI matching (pre-con prompt) | **Pass** (also verified by direct `/api/ask` curl: filters parse correctly; 1 confirmed + 2 possible matches; 0 demo rows) |
| T21 save → My Move → remove | **Pass** (3.4s) |
| T22 route continuity (Tridel 308, CRM 308, /FindleFinance live) | **Pass** |
| T22 `/compare` noindex + canonical in served HTML | **Pass** |
| T05 guest draft round-trip (price survives reload) | **Pass** |
| T26 mobile 390×844 (homepage, filters, detail, VIP modal) | **Pass** (4.6s) |
| VIP submit (synthetic) | **Pass** — lead verified in DB |
| VIP without consent | **Pass** — refused, 0 rows |
| Talk to Sam consultation + duplicate 409 | **Pass** — rows verified in DB |
| Contact + valuation | **Pass** — rows verified in DB |
| Mortgage introduction | **Skipped — local env gap by design.** Local server returns 503 (no `SUPABASE_SERVICE_ROLE_KEY` in this VM's `.env.local`); the same flow returns **201 on the preview** and the row is verified (§7). |

### Live-browser checklist — VERIFICATION BLOCKED, not passed

This VM's Chromium cannot reach the public internet, so **no live-URL
browser check was run and none is claimed**. The parent (with browser
access) should run this against the preview URL
`https://findle-global-hud8cvvel-findleai.vercel.app` before Sam approves
production:

1. `/` loads; hero search accepts a plain question.
2. `/directory?city=brampton&maxPrice=700000&beds=3` — 3 projects; no
   Navera/Ossington featured card; change filters rapidly, confirm the
   URL keeps all three; Back drops the filter set, Forward restores it.
3. Open Seatonville → "Compare Projects" → `/compare` shows Seatonville
   populated (not "Nothing to compare yet"). **This is the one check the
   sandbox could not do at all — it is the highest-value live check.**
4. `/ask?q=Only pre-construction townhomes in Brampton under $700,000
   with at least 3 bedrooms. Exclude demo listings.` — Maya Urban Towns
   confirmed; Heartlake/Classic Drive "Possible match"; no demo card.
5. Save a project in the directory → `/my-move` shows it named with a
   detail link → remove it.
6. `/finance/test-my-purchase?project=<Seatonville uuid>` — change the
   price, reload, confirm it sticks; open the deposit calendar and
   download the ICS (check the payee line reads "ESTATES OF NORTHGATE
   INC." — see the doubled-period nit in §12).
7. VIP modal on a project page (no phone) → "You're on the VIP list".
8. `/admin/crm` signed out → login redirect; `/crm` → `/admin/crm`.
9. Mobile 390px: homepage, directory filters, project page, VIP modal.
10. `/talk`: navbar "Talk to Findle" opens it; type "Towns under $800K
    in Brampton" → grounded reply + project card. On Sam's phone: tap
    the mic and ask — the mic itself was never live-tested (headless
    Chromium has no mic).

---

## (7) Form-delivery test results

Synthetic data only ("Phase E Test", `@example.invalid`). Lead-notify
skips those domains, so no alert emails fired. Counts before → after:
leads 14 → 21, service_requests 9 → 14, finance_intro_requests 3 → 4.

| Form | Result | Record(s) verified in the live DB |
|---|---|---|
| VIP modal — Seatonville, service consent ON, marketing OFF, no phone | "You're on the VIP list" | `leads` aef5b285 (vip_modal, Seatonville by Arista Homes, BUYER, New). A second identical lead b7334317 was created by a test re-run — VIP has no idempotency key (pre-existing; see §12). |
| VIP without required consent | Refused client-side | 0 rows for that address — verified |
| Talk to Sam — consultation | "Request received — awaiting confirmation" | `service_requests` 26e1f2ca + `leads` b2e1f28b (talk_to_sam, "Contact requested"); notes: "Consent: service=yes (talk_to_sam, …); marketing=no" |
| Talk duplicate (same email + type <24h) | API **409** | No second row — duplicate guard works |
| Contact form (callback) | "Thank you for reaching out" | `service_requests` 6f037893 + `leads` f95d5630 (message + consent in notes); re-run copies contact2 (83b867ce / b8962099), contact3 (7c9c884e / fc018390) |
| Valuation request (Market Insights) | "Request received — awaiting confirmation" | `service_requests` 53ee0060 (valuation, received, contact true / marketing false) + `leads` 5ac58b55 (target "1 Phase E Test Lane"; notes: City/Type/3 bed/2 bath/2000 sq ft + "request only — no value or range given" + consent line) |
| Mortgage introduction (preview) | HTTP **201** `{"id":"48137e62-…","status":"received"}` | `finance_intro_requests` 48137e62 (mortgage-alliance, Purchase/residential, consent true/false, status received) |
| Mortgage introduction (local) | HTTP **503** "Finance storage is temporarily unavailable" | No local row. Cause: this VM's `.env.local` lacks `SUPABASE_SERVICE_ROLE_KEY` (`lib/finance-store.ts:167`). Environment gap, not an app defect — the preview 201 proves the production path. |

**Integration §18 safe re-run (Nov 10 evening):** the delivery path
was re-verified WITHOUT creating live rows — `finance_intro_delivery.py
--dry-run` → "no pending intro requests", exit 0; the email payload
builder was exercised in-memory on a synthetic row (subject `[TEST] …
please ignore`, no financial details). The submission code paths are
byte-identical to what Phase E verified, so no new live form rows were
created. Live counts verified unchanged (leads 14, service_requests 9,
finance_intro_requests 3, 0 `received`). **The 13 Phase E synthetic
rows (7 leads, 5 service requests, 1 intro) were deleted in the Nov 10
~15:35 cleanup (verified 0 remain) — no `[TEST]` email to Nidhi will
fire.** See `rectification-evidence-2026-11-10.md` §7.

**Untested boundaries (named, not hidden):** VIP phone OTP (SMS code
delivery + verification — no synthetic phone can receive a code);
mortgage-introduction email delivery to Nidhi (row creation verified
in Phase E; the 15-min cron's send was not observed — the row
48137e62 was deleted in the Nov 10 ~15:35 cleanup, so no `[TEST]`
mail will fire; the delivery path was re-verified by dry-run in the
integration, §7 above); lead-notify
alert emails (skipped by design for test domains); signed-in flows (no
synthetic Auth account); Supabase-outage failure of the VIP /
service-request routes (no fault-injection hook exists).

**Observation:** the `leads.contact_consent` / `marketing_consent`
boolean columns stay `false` on service-request leads even though the
`notes` field records the consent — consent IS recorded, just not in the
boolean columns. Pre-existing; see §12.

---

## (8) Device / browser coverage + limits

- **Covered:** Chromium (Playwright) desktop + 390×844 mobile
  emulation, local production build; Node curl checks against the local
  build and the public preview.
- **NOT covered:** real iPhone Safari, real Android Chrome, Firefox,
  WebKit (no devices/browsers available here); live-URL browser
  verification (VM Chromium has no public-internet access — checklist in
  §6, not claimed); signed-in flows (no synthetic Auth account);
  Google Drive document access (652 destinations, not opened);
  external-link re-check (not run this phase).

---

## (9) Fresh link report (§19)

Finite check against the LOCAL production build: sitemap index + 4
sitemap files (804 URLs) + 12 extra app routes = **816 URLs**
(curl, no redirects followed).

- **812 × HTTP 200**
- **3 × redirects:** `308 /crm → /admin/crm` · `308
  /developers/tridel-homes → /developers/tridel` · `307 /admin/crm →
  /admin/login` (anonymous admin → login, expected)
- **1 × HTTP 404: `/research`.** No `app/research/page.tsx` exists
  (only the two sub-pages, both 200) and **nothing links to bare
  `/research`** — an unlinked route added from the build table, not a
  sitemap URL and not a broken internal link. Either add a research
  index page or leave it.
- **0 × other statuses, 0 × curl errors. No functional failures**
  (200-but-empty) found. The audit-era functional failures are fixed at
  the link level (L02 canonical compare link; Tridel 308).
- **Untested:** the 652 Google Drive destinations (NOT bulk-opened, per
  the standing rule); public external destinations were not re-checked
  in this phase (the audit checked 31 on Nov 10).

---

## (10) Data-quality report

Live DB, Nov 10, 2026 (~20:30 EST, read-only SQL; suite counts where
noted). Nothing here was invented, merged, deleted or rewritten.

| Item | Count | Status |
|---|---|---|
| Total `c21_portal_listings` rows | 758 | — |
| Rows without any street address | 738 (97%) | Unresolved — human research queue at `/admin/explore` |
| Geo verified / unverified / failed / missing | 18 / 30 / 2 / 708 | Unresolved (failed rows need the builder/portal to confirm the real address before re-attempt) |
| Rows without images | 3 | Unresolved (image rectification Nov 10 fixed 10; 3 NULL remain: 3836-3850 Major Mackenzie, North Hill, Vallybrooke — no legitimate image exists) |
| Rows without coordinates | 740 | Unresolved (= S05) |
| TBA / contact / call pricing | 84 | Unresolved — exact-unit price still to verify per project |
| Rows outside `selling_status` target enum | 671 | Unresolved (29 distinct values) |
| Raw unformatted prices | 59 | Unresolved |
| Unparseable non-TBA prices | 11 | Unresolved |
| Classic Drive, Brampton | "Pricing TBA" vs "$1,579,900" | **Unresolved — conflicting prices, NOT merged** |
| Maya Towns vs Maya Urban Towns | $619,990 vs $599,990, same beds/sqft/developer/city | **Unresolved — identity unverified, NOT merged** |
| 24 flagged claims / 12 draft guides | per SEO plan | Pending qualified-reviewer sign-off (not re-counted this phase) |
| Portal-verify mismatches awaiting Sam | 8 (per prior record) | Pending Sam's review (not re-counted this phase) |
| `finance_plans` / `project_aliases` rows | 0 / 0 | Migration 007 applied; nothing stored yet |

---

## (11) Preview / release candidate, rollout steps, data-safe rollback

**Release candidate:** preview deploy `dpl_9GxWyjPfCvQBBAdE2hMfizszzQu1`
→ https://findle-global-hud8cvvel-findleai.vercel.app (READY). New
preview created by `deploy-preview.py` (41 files uploaded, 445 reused);
the CRM preview URL was not reused; `deploy.py` was never run. This
supersedes the stopped Phase E preview
`dpl_HgrKrMzf8kUkAt1xUSCuGW1x9n8k`.
Curl-verified on the preview: `/` 200 · Seatonville 200 ·
`/developers/tridel-homes` 308 → `/developers/tridel` · `/crm` 308 →
`/admin/crm` · `/admin/crm` (anon) 307 → `/admin/login` · `/compare`
200 with `noindex, follow` + canonical · `/talk` 200 with navbar link
· Bridgelands deposit table exact (20k + 4×15k, no $45,000) ·
`/api/chat` 200 grounded reply · `/api/ask` strict audit prompt 200
(REVA absent, 2 possible-match, 0 demo).

**Quality gates passed:** `tsc` clean · production build passed
(twice — before and after the navbar edit) · full suite **382 passed
/ 25 skipped / 7 failed (414)** — exactly the known baseline 7, zero
new failures (env-loaded run; see
`rectification-evidence-2026-11-10.md` §1) · browser regression
**44 passed, 2 skipped, 0 failed** (local production build,
Playwright Chromium).

**Rollout steps (parent, when Sam approves):**
1. Sam approves this candidate (including CRM Release 2 riding along).
2. Run `deploy.py` (production) — deliberately not run in this phase.
3. Curl-verify production the same way as the preview (§11 above).
4. Run the live-browser checklist (§6) against production — above all
   the populated `/compare` table (item 3), which the sandbox could not
   verify.
5. No `[TEST]` email to Nidhi is expected: the Phase E synthetic intro
   row was deleted in the Nov 10 ~15:35 cleanup (verified 0 remain).

**Rollback — data-safe:**
- **Code:** promote/redeploy the current production deploy
  `dpl_EZQUkDP93pkCsfCwajbBxDryXC2Q` in Vercel. No data migration is
  needed for a code-only rollback (both migrations are additive).
- **Migration 007:** drop the 3 added columns (`schema_version`,
  `engine_version`, `source_snapshot`) from `finance_plans` and drop
  `project_aliases`; restore from `finance_plans_backup_20261110` if
  needed (it holds 0 rows — `finance_plans` holds 0 rows). App code
  reads `inputs.snapshotMeta` when the columns are absent, so dropping
  them is safe.
- **Migration 006 (CRM):** drop the 9 added `leads` columns and drop
  `lead_activity` (+ index). `notes` was never modified, so every
  backfilled value remains recoverable from `notes`.
- **Never** delete leads, plans, accounts or records created after the
  release; the 7 synthetic Phase E leads, 5 service requests and 1
  intro request were already deleted in the Nov 10 ~15:35 cleanup
  (verified 0 remain) — nothing of theirs is left to clean; never merge
  similar project records as part of a rollback.

---

## (12) Remaining decisions Sam must make

Each with a proposed default and the consequence of the alternative.

1. **Approve this release candidate for production (with CRM Release 2
   riding along)?** — *Proposed default: approve.* The P1 fixes are
   verified and the suite is at baseline. *If declined / delayed:* the
   audit's P1 defects stay live on the public site (wrong cash totals,
   empty compare links, draft resets, overstated matches).
2. **Classic Drive, Brampton — "Pricing TBA" vs "$1,579,900"?** —
   *Default: keep both rows listed and flag for builder verification; do
   not merge or pick a price.* *If merged without verification:* a buyer
   could be shown the wrong price for the project.
3. **Maya Towns vs Maya Urban Towns — one project or two?** — *Default:
   keep separate.* *If merged without builder/phase verification:* two
   distinct records (possibly distinct phases) collapse into one, losing
   a real listing.
4. **Cooling-off wording — ship now, counsel review to follow?** —
   *Default: ship as-is* (verified against HCRA + O. Reg. 290/26, dated
   Nov 10, 2026). *If held for counsel:* the current live guide keeps
   the old generic wording in the meantime. Counsel should confirm final
   wording + the exact 2028 trigger mechanics.
5. **Summerlyn Village price update (towns from $693,796 net vs listed
   $1,457,990)?** — *Default: hold until Sam approves the update*
   (carried from before this rectification). *If published without
   approval:* Findle would advertise a price Sam hasn't signed off.
6. **24 flagged claims / 12 draft guides — qualified-reviewer
   sign-off?** — *Default: keep drafts unindexed until a qualified
   reviewer signs them.* *If published unsigned:* unverified claims go
   live under Findle's name.
7. **Portal-verify 8 mismatches — review them?** — *Default: Sam
   reviews; no auto-change* (the tracker only auto-marks
   builder-confirmed Sold Out). *If ignored:* stale prices/details stay
   live.
8. **Geo queue — 738 rows with no address, 30 unverified, 2 failed?**
   — *Default: no bulk geocoding; human research via `/admin/explore`.*
   *If bulk-geocoded without review:* wrong pins on buyer maps.
9. **P3-15 — `/api/cost-estimate` returns 200 with null figures for
   garbage input (`"abc"`)?** — *Default: ship this RC and fix in a
   follow-up* (the route is a secondary path; the wizard/engine are
   correct). *If fixed now:* one more code + test cycle before release.
10. **VIP duplicate submissions create repeat leads (no idempotency
    key)?** — *Default: accept for now* (pre-existing behaviour; the
    CRM dedupes on review). *If a guard is wanted:* add the same
    email+project 24h guard the service-request route already has.
11. **Lead consent booleans stay `false` while consent is recorded in
    notes?** — *Default: leave; consent is recorded and auditable in
    notes.* *If the columns matter for reporting:* a small backfill +
    route change to populate them.
12. **Homepage title is 66 chars (over the 60-char limit) — title-map
    decision?** — *Default: leave for now* (SEO plan item, carried).
    *If retitled:* needs Sam's call on the new title.
13. **The 7 synthetic Phase E test leads / 5 service requests / 1 intro
    request in the live DB?** — *Already resolved:* all 13 were deleted
    in the Nov 10 ~15:35 cleanup (verified 0 remain by re-query). No
    `[TEST]` email to Nidhi will fire. Nothing to decide.
14. **ICS payee nit — "ESTATES OF NORTHGATE INC.." (doubled period)?**
    — *Fixed in the re-run* (`lib/deposits.ts:423–426` strips a
    trailing period; the export now reads "ESTATES OF NORTHGATE INC.").
    Nothing to decide.
15. **`/api/ask` hung twice (HTTP 000) shortly after the new preview
    deployed; the same prompt then succeeded in 2.0s.** — *Default:
    ship; re-check once from a real browser.* `parseFiltersLLM` makes
    its Groq call with no timeout — a slow provider call can hang the
    request. If it recurs, add a timeout + degrade to deterministic
    filters (the route already degrades on Groq *errors*).

---

## Appendix — known nit (fixed in the re-run)

ICS export used to render the payee as "ESTATES OF NORTHGATE INC.." —
the payee string already ends in `.` and the template appended one
(`lib/deposits.ts`, `buildDepositCalendarIcs`). **Fixed Nov 10
evening:** the template now strips a trailing period from the payee
(`lib/deposits.ts:423–426`), so the export reads "ESTATES OF
NORTHGATE INC." (one period).
