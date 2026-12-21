# Findle.global — MASTER QA Stage 1 + 2 Initial Audit Report

**Baseline:** Nov 5, 2026, ~04:20 AM EST. Live deployment `dpl_8G971nHnE8nLiPXoD5UeePCYtxgv` (READY Nov 5 03:42 EST, 256 files). **No code was changed, no deploy was made, no records deleted, no real leads/emails created in this audit.** All findings are read-only unless stated as live-fetched.

## Executive summary

Findle is a real, working product on a sound stack (Next.js 16 / React 19 / Supabase / Vercel, Groq AI), and the Nov 5 deploy genuinely shipped Phase 2 (server-rendered directory, 24/page), Findle Finance, the Explore map, My Move and the incentives fix. But it is **not yet production-hardened for real buyers making major financial decisions**. The audit found **3 P0 security defects** (admin privilege escalation, OTP hashes exposed, all leads readable/writable by any signed-in user), **a live financial misrepresentation (FND-003, P1)** — the HST widget adds a $103,349 rebate to a price already net of that rebate — plus a deposit-schedule rounding error, a hardcoded 780-vs-763 count, un-enumerated statuses, and **zero automated tests and zero CI**. Nothing in the release gates (Section 17 of the mandate) is met yet: no test suite, no rate limiting, no middleware, `typescript.ignoreBuildErrors: true`.

**Verdict: DO NOT treat the current build as release-ready. Fix the P0s first (Stage 4), then the P1 financial/data defects, then build the test layers before any further feature work.**

## Architecture (Stage 1)

- Stack: Next.js 16.2.7 / React 19.2.4 / TypeScript (strict, but `next.config.ts` sets `typescript.ignoreBuildErrors: true`), Tailwind 4. Package name `precon-mvp` v0.1.0.
- Hosting: Vercel `findle-global` (`prj_fdvHxFNG7LQZ8ySFkGj7Q3IhBj2e`). Deploys are manual via `deploy.py` (Vercel API direct upload); no `vercel.json`, no Git auto-deploy.
- Database: Supabase `dtmgulknjiogxnrcutgl`. `c21_portal_listings` 763 rows; `leads` 4; `saved_homes`/`client_profiles`/`service_requests`/`comparisons`/`chat_sessions`/`findle_saved_places` 0; `findle_geo_cache` 17; `otp_codes` 1; legacy `projects` 0. Repo schema DDL covers only `projects`, `c21_portal_listings`, geo tables — no DDL for leads/service_requests/client_profiles/saved_homes/comparisons/chat_sessions/otp_codes.
- Auth: Supabase Auth email/password only; admin gate is `user_metadata.role === 'admin'`; **no `middleware.ts`** — guards are in-page `getUser()` checks only. Open signup, email confirmation ON, CAPTCHA off, password min 6, JWT 1h.
- AI: Groq only in code (`groq-sdk`, model `openai/gpt-oss-20b` in `/api/ask`, `/api/chat`, `/api/parse-search`, `/api/explore-ai`). Gemini is installed and keyed but **zero Gemini calls exist in `app/`/`lib/`** — UNVERIFIED whether used anywhere live.
- Maps: Leaflet + OSM (Overpass places, Nominatim geocode, OSRM routes). Google Maps stub only (`googleProviderReady: false`).
- Comms: Twilio SMS OTP; Gmail lead alerts outside the app (`lead-notify.py`, cron 15 min → `connect@findle.global` alerts, confirmations from realty@); contact via Formspree; Five Oaks form → Formspree `f/mrewyrnn`.
- Routes: 51 `page.tsx` routes; 16 API routes (see inventory). Journeys mapped for buyer (anon + signed-in), investor, agent/admin, builder/partner, geo-admin, mortgage seeker.
- Tests/CI: **NONE.** No test suite, no `tests/`/`e2e/`/cypress, no jest/vitest/cypress config, no `.github/`. Playwright 1.60.0 installed but unused (zero references, no config). Scripts only `dev/build/start/lint` — no `test` or `typecheck`.
- Unfinished/preview: Release 2/3 previews not working (`app/admin/crm/page.tsx:655`); demo resale not live MLS (`lib/demo-listings.ts`, 5 samples); Google Maps not ready; `VERIFIED_PLANNED_DEVELOPMENTS = []`; mapping usage logging not wired; guest service requests untrackable; "UAE & UK — Coming Soon" (`app/contact/page.tsx:75`).

Full inventory: [feature-inventory.csv](sandbox://workspace/findle-site/qa-audit/feature-inventory.csv) (28 features, fields per mandate).

## Stage 2 — FND-001 to FND-007

### FND-001 — Inventory count 780+ vs 763 — REPRODUCED, P1
- Root cause: hardcoded constant `app/page.tsx:18` — `const totalProperties = 780;`, rendered in hero + metadata. Same function fetches live 763 rows for cards but never uses it for the headline. Directory body is live (`app/directory/page.tsx:176-188`, `count: 'exact'`, no filter → 763) while its own `<title>` (`:142`), `app/directory/layout.tsx:4`, `app/layout.tsx:24` still hardcode "780+". Sitemap is correct-by-code (763 project URLs + 31 static = 794 entries; live fetch 795 URLs — 32 static + 763 projects). No API count endpoint exists.
- Scopes tested: 763+0 legacy = 763; ±16 sold-out/cancelled = 747/779; 763+24 featured = 787. Only exact match 763+17 `findle_geo_cache` = 780 is spurious (no code sums it). 780 is stale from before the Nov 4–5 migration (count was 782 then).
- Fix: derive every displayed count from one canonical DB query; label scopes if they ever differ.

### FND-002 — South Banks ACTIVE + duplicated "Coming soon" — REPRODUCED, P1
- Row `2f6744a0-edcd-49ba-b835-e79dd35897b3`: title `South Banks`, price_text `Coming soon`, beds_text `Coming soon`, sqft_text `Coming soon`, city Mississauga, developer Deco Homes, **selling_status `ACTIVE`**, geo_status `missing`. 1 of 3 rows ACTIVE while price/beds say "Coming soon".
- Rendering: detail `app/directory/[id]/page.tsx:217` `isComingSoon` only true if status starts with "coming soon" → false; `:293` badge renders raw status → "ACTIVE"; `:319-320` price verbatim → "Coming soon"; `:352` status "ACTIVE" again. `ListingCard.tsx` is worse: badge `:56-58` "ACTIVE", beds `:94` "Coming soon", sqft `:100` "Coming soon", price `:109` "Coming soon" — ACTIVE + "Coming soon" ×3. Card bypasses `cleanField()` (`page.tsx:48-53`, detail only).
- `selling_status` has **29 distinct free-text values** (Selling Now 495, ACTIVE 100, Launching Soon 64, Selling 39, Coming soon 16, Sold Out 14, 14 "Coming soon - …" variants totalling 31 rows, 1 empty string). No enum, no archived/hidden/published flag.
- Fix: normalise to enum `COMING_SOON | REGISTRATION | SELLING | SOLD_OUT | ON_HOLD | CANCELLED | RESALE`, dated suffixes to `status_note`, rule that price/beds/sqft never hold status phrases; use one shared `displayStatus()` in card + detail.

### FND-003 — Derry Lane HST double-rebate — REPRODUCED live, P1
- DB row `dfedf3af-a399-4818-877d-51eb7d042204` (Ballymore, Mississauga): price_text verbatim **"From $794,990 (net of HST rebate)"**. No gross price or rebate amount stored. No typed `price_basis` field anywhere (schema only `price_text text`; repo grep for `price_basis` = 0 hits). Only basis parser is display-only `hstNote()` (`app/directory/[id]/page.tsx:140-149`).
- Trace: detail renders `HstCalculator priceText={project.price_text}` (`page.tsx:533`); `HstCalculator` (`DetailClient.tsx:133-178`) never checks basis: `extractPrice` takes 794,990, `hst = price × 0.13`, price ≤ $1M → rebate = hst, displays **"Est. rebate + $103,349"**. Only eligibility input is Living-in-it/Investor toggle (investor capped at uncited $30,000); no APS-date, first-time-buyer, residency, or price-basis check. `/api/cost-estimate` has no HST logic at all — defect is confined to this widget.
- Worked: 794,990 × 0.13 = $103,348.70 → displayed $103,349. Correct additional rebate on an already-net price is **$0**. Live page shows both "Shown net of the HST rebate…" and "HST rebate check — Price $794,990 / HST (13%) $103,349 / Est. rebate + $103,349". Even under a gross reading the widget is wrong: HST component of $794,990 would be $91,459 (13/113), not $103,349.
- Blast radius: 11 projects mention HST in price_text; 6 are "net of HST rebate" (Derry Lane, Five Oaks, Meadowvale Brooks, Poet & Perth Towns, St Davids Collection, Vallybrooke Townhomes); Preserve North ("after HST rebate") is worse — `hstNote()` doesn't match that phrasing, so not even the warning renders; North Hill ("incl. HST rebate") gets mislabelled "inclusive of HST".
- Fix: immediately suppress/replace the rebate figure when price text matches net/after-rebate; add typed `price_basis` column, backfill the 11 rows, branch the widget (net → $0 with explanation; inclusive → `price − price/1.13`; exclusive → `price × 0.13`); gate on APS date/intent; cite rebate tiers (currently hard-coded, uncited, incl. $30K investor cap and $24K floor above $1.85M).

### FND-004 — Deposit schedule $165,000 vs $164,998 — REPRODUCED, P2
- Correction to premise: no per-project deposit arithmetic exists. Detail pages render `deposit_list` as verbatim text only. All deposit math lives in the Deposit Schedule Builder (`app/tools/deposit-schedule/page.tsx`), whose **own defaults** are price $799,990, 5 milestones ($5,000 signing + 4 × 5%).
- Reproduction (file's own `fmt`, `maximumFractionDigits: 0`): each 5% row = $39,999.50 raw → displayed **$40,000**. Sum of displayed rows = $5,000 + 4 × $40,000 = **$165,000**; displayed total (sum of unrounded amounts) = **$164,998** — $2 gap. Running totals inconsistent too ($84,999 vs $85,000 after row 3; $124,999 vs $125,000 after row 4). No rounding/residual rule exists — no `Math.round`, no final-row plug, no integer-cents/decimal arithmetic; percent rows are JS floats (`page.tsx:55`), rounding only at display.
- Related FND-004b (same file, P2): row 2 labelled "Balance to 5% — 30 days", comment says percent rows are "incremental top-ups", but code charges a full 5% ($39,999.50, not the $34,999.50 top-up). Schedule totals 20.6% ($164,998) instead of the labelled 20.0% ($159,998) — $5,000 overstatement against the label.
- Fix: round instalments to integer cents at computation; set final instalment to `total − sum(priors)`; fix row-2 top-up or relabel; add regression test at $799,990.

### FND-005 — Data formatting — REPRODUCED, P2 overall (P1/P0 items inside)
- Prices: formatted `$N,NNN` 561; raw unformatted `$500000`-style **71** (top `$500000` ×12, `$700000` ×7); `From $…` 33; ranges 2; `Coming soon` 3; other 93 (`TBA` 49, `Pricing TBA` 31). **`$0` on 2 rows (P1):** `3168d383…` "BRANTHAVEN CLASIC DR" (Brampton, also a title typo) and `4fd4fa3d…` "EMPIRE AVALON 42′" (Caledonia).
- "Coming soon" duplication: 3 rows have ≥2 fields containing it (the ACTIVE trio, FND-002).
- Documents: 574 rows have links (761 entries), but values are bare Drive URLs with no labels; UI renders generic repeated "📄 Document 1/2/…" (`app/directory/[id]/page.tsx:505-514`). Clean stats: 573 rows, 677 real entries, 668 distinct URLs; 9 URLs shared across 2 listings.
- **Corruption (P0/P1):** `8830f20e…` "The Gateway of Lindsay" has `document_links` stored as **84 single-character elements** (URL exploded into chars) → 84 broken "Document N" links live. Only row affected.
- Sqft: **44 distinct digit-masked patterns** (`#### - #### Sq.Ft` 218, `### - #### Sq.Ft` 154, `See Documents` 75, empty 66, `TBA Sq.Ft` 44, plus double-space/lowercase/en-dash variants). Beds field misuse: `TBA` 94, `See documents` 72, `Condos` 16, `Towns` 15.
- Missing: image 73 rows (9.6%), sqft 66, video **0 of 763 populated**, neighbourhood present on only 66, address/coords on 18, geo verified 18/763 (717 `geo_status` "missing"), highlights on 85, incentives 16, deposits 14.
- Formatting utilities: **NONE.** No `lib/format*`, no `utils/` dir, zero `formatPrice`/`formatCurrency` hits, zero `toLocaleString` on the listing render path. Only ad-hoc `priceNumber()` (`app/directory/page.tsx:88-91`, returns 0 for TBA/`$0`/word-prices so those rows silently pass max-price filters) and `cleanField()` (detail only).
- Duplicates: 11 near-duplicate title groups (22 rows, Title Case vs UPPER CASE pairs from two import batches); 6 title+city groups with conflicting prices (12 rows: Joshua Creek Montage, Mayfield Village/RP, Milton Village, Orchard South, Tidra, Whitby Meadows). 6 groups are almost certainly true duplicates (same title+city+developer, seconds apart); Joshua Creek/Whitby Meadows conflict on developer too — verify before merging. Deduping the 6 clear pairs → 757 rows; duplicates do NOT explain 780.

### FND-006 — Brampton directory generic H1 — REPRODUCED, Medium (P2)
- Live: title `Pre-Construction Homes in Brampton | Findle Global` ✅, self-referencing canonical `https://www.findle.global/directory?city=Brampton` ✅, "Browse 51+ new-build projects" ✅, 24 crawlable detail links ✅, pagination preserves city, Brampton p.2 title gains "(Page 2)" ✅.
- Still generic: H1 is "New homes, towns & condos" (identical to generic `/directory`); meta description is the generic Ontario-wide string; no breadcrumbs on directory pages.
- Root cause (`app/directory/page.tsx`): `generateMetadata` (129–150) parameterises title/canonical for city only; description is a hardcoded constant (145–146); H1 is static JSX (281–283). Minor: pagination uppercases city (`city=BRAMPTON`); p.2 canonical orders params page-first (`?page=2&city=Brampton`).
- Count drift: live Brampton count **51**, vs 52 (local Phase-2 check) vs 53 (post-cleanup memory) — unexplained; re-verify against DB before quoting.
- Fix: dynamic H1 + city-specific description + breadcrumb (detail pages already have the pattern at `app/directory/[id]/page.tsx:250`); normalise canonical param order/case.

### FND-007 — /ask minimal text extraction — REPRODUCED (extraction), functionality UNVERIFIED live
- Proved: fetched `/ask` (15,456 B) contains zero indexable content — no `<h1>`/`<h2>`, no greeting "Ask anything…", none of the six starter questions; body is only RSC flight payload plus nav chrome. `/ask?q=Five%20Oaks` returns the identical shell with no "Five Oaks" string. No `generateMetadata` — inherits generic homepage title/description, no canonical, despite being sitemapped.
- Why (`app/ask/page.tsx`): line 1 `'use client'`; all copy renders client-side after hydration; `?q=` deep-linking works only via a `useEffect` (94–104) that reads `searchParams.get('q')` and auto-sends — JS-only, nothing crawlable.
- NOT proved: whether the chat actually works — `/api/ask/route.ts` is a real Groq+Supabase route; runtime behaviour needs a live-browser check. **Needs a browser-capable agent:** load `/ask?q=Five Oaks` and confirm an answer + cards render.
- Fix: server-render the shell (heading, greeting, starters, FAQ) + add `generateMetadata`; keep the chat as a client island.

## Defect register (consolidated)

| ID | Severity | Route / area | Defect |
|---|---|---|---|
| P0-1 | P0 | Auth/admin | Admin role = user-editable `user_metadata`; any self-registered user can `updateUser({data:{role:'admin'}})` and pass every admin gate (pages + API). Fix: `app_metadata` / server-side role + RLS enforcement. |
| P0-2 | P0 | OTP | `otp_codes` RLS OFF: anon can read unsalted SHA-256 hashes of 6-digit codes, delete, or mark verified. |
| P0-3 | P0 | CRM/leads | `leads` RLS: any authenticated user can SELECT/UPDATE every lead (names, emails, phones, consent notes). |
| FND-003 | P1 | Detail / HST widget | Double HST rebate: $103,349 shown on a price already net of the rebate. |
| FND-001 | P1 | Homepage/directory | Hardcoded 780+ vs 763 live. |
| FND-002 | P1 | South Banks / status | ACTIVE + "Coming soon" ×3; 29-value un-enumerated status. |
| FND-005b | P1 | DB prices | Two `$0` prices (BRANTHAVEN CLASIC DR; EMPIRE AVALON 42′). |
| FND-005c | P0/P1 | DB documents | Gateway of Lindsay `document_links` exploded into 84 single chars → 84 broken links. |
| DUP-001 | P1 | DB duplicates | 11 near-dup groups; 6 conflicting-price title+city pairs. |
| P1-4 | P1 | Geo/saved places | `findle_geo_cache` + `findle_saved_places` RLS OFF — anon full CRUD, all users' saved places exposed. |
| P1-5 | P1 | Admin writes | No write policy on `c21_portal_listings` → add-listing inserts/deletes and geo corrections RLS-denied; `/api/admin/service-requests` 503 without service-role key. |
| P1-6 | P1 | APIs | No rate limiting on /api/ask, /api/chat, /api/parse-search, /api/explore-ai, /api/service-request, /api/places, /api/geo (only OTP send has 3/hr). Groq-cost + lead-spam exposure. |
| P1-7 | P1 | App shell | No middleware, no security headers in `next.config.ts`, `typescript.ignoreBuildErrors: true`. |
| BRAND-001 | P1 | Branding | "Findle Finance" over-applied to the AI assistant (24 occurrences, 12 files — see below); Findle Finance is the mortgage vertical only, assistant reverts to "Findle". Fix AFTER this audit report. |
| FND-004 | P2 | Deposit tool | Displayed rows sum $165,000 vs total $164,998; row-2 top-up overstates by $5,000. |
| FND-005a | P2 | DB prices | 71 raw `$500000`-style prices; no shared formatter. |
| FND-005d | P2 | Documents | Labelless Drive URLs → repeated "Document N" labels. |
| FND-005e | P2 | Sqft/beds | 44 sqft patterns; beds field misuse. |
| FND-006 | P2 | City SEO | Brampton H1/description generic, no breadcrumbs. |
| P2-8 | P2 | Service requests | 24h duplicate guard dead (anon client has no SELECT policy on either table — never fires). |
| P2-9 | P2 | Service requests | Guest requests have no stored `service_requests` row; admin can't read them at all. |
| P2-10 | P2 | Chat leads | `/api/chat` stores chat-typed emails/phones as leads with no consent step; dedupe flag client-controlled. |
| P2-11 | P2 | /api/ask | No input caps; LLM-returned city interpolated into `ilike` unwhitelisted (low impact); prompt-injection defence is system prompt only. |
| P2-12 | P2 | /portal | Accepts any authenticated user (no role check). |
| FND-005f | P2/P3 | DB coverage | 73 missing images, 0 videos, geo verified 18/763. |
| SEO-001 | P2 | Sitemap | All 763 project URLs are raw UUIDs, 0 with `c21-` prefix (308 hop each). |
| SEO-002 | P2 | Detail OG | `og:image` missing when `image_url` empty (Derry Lane verified); ~73 rows affected. Fall back to `/og-cover.jpg`. |
| SEO-003 | P2/P3 | Canonicals | `/ask`, `/my-move`, `/sign-in`, `/talk-to-sam`: no canonical, shared homepage title/description. |
| P3-13/14/15 | P3 | Misc | `dangerouslySetInnerHTML` only in 2 JSON-LD scripts (static, low risk); `/api/cost-estimate` unvalidated numerics; stale cron-file text (says realty@, script sends to connect@); alert links to legacy `/crm`; GEMINI key unused; `/crm` CSV export unescaped; OTP verify's `leads.phone_verified` update silently RLS-denied. |

### BRAND-001 detail — "Findle Finance" on non-mortgage surfaces (Sam, Nov 5 ~04:10 EST)
Findle Finance = mortgage vertical only (Nidhi Sharma Mortgages), on mortgage surfaces (/FindleFinance page, mortgage calculator, mortgage referral / financing content), purpose = mortgage-broker lead generation. AI assistant reverts to "Findle". 24 occurrences on non-mortgage surfaces across 12 files (38 total in repo; 14 are correct mortgage-vertical uses in `app/FindleFinance/`):
- Nav/homepage (3): `app/components/SiteNavbar.tsx:10`, `app/page.tsx:116`, `app/components/HeroSearch.tsx:149` (aria-label)
- /ask (3): `app/ask/page.tsx:241` (H1), `:248` (nav), `:374` (input aria-label)
- API prompts/copy (5): `app/api/chat/route.ts:116`, `app/api/ask/route.ts:336` (system prompts), `:297` (empty-state), `:469`, `:487` (nextAction)
- Detail page (1): `app/directory/[id]/page.tsx:426` ("Ask Findle Finance" → WhatsApp)
- Explore AI (1): `app/components/explore/AiNeighbourhoodPanel.tsx:109`
- My Move (7): `app/my-move/page.tsx:27,463,471,495,636,920,957` — `:27` ("Review closing costs with Findle Finance") is borderline/financing-adjacent; Sam's call (rename to "Findle" vs re-point to `/FindleFinance`)
- Sign-in / Talk to Sam (4): `app/sign-in/page.tsx:93`; `app/talk-to-sam/page.tsx:28,187,210`
- Correct, do-not-touch: `app/FindleFinance/layout.tsx:4-5,7`, `app/FindleFinance/page.tsx` (incl. FSRA disclosure, `findle-finance.vercel.app` links). Related: `ChatWidget.tsx:44,99,111` calls itself "Findle AI" — align to "Findle" on revert. Footer already says "Findle" (`Footer.tsx:67`).

## Production baseline + rollback plan
- Baseline (Nov 5 ~04:06–04:20 EST, deployment `dpl_8G971nHnE8nLiPXoD5UeePCYtxgv`): 11 URLs checked, all HTTP 200, no errors — `/`, `/directory`, `/directory?page=2`, Derry Lane detail, `/ask`, `/my-move`, `/sign-in`, `/talk-to-sam`, `/FindleFinance`, `/sitemap.xml` (111 KB, 795 URLs: 32 static + 763 projects), `/robots.txt` (`Allow: /` + sitemap on www host). Directory/detail genuinely server-rendered (24 unique detail links p.1, distinct set p.2; Derry Lane price, breadcrumb, JSON-LD, WhatsApp link in HTML). Raw-UUID detail URL returns **308 → canonical `c21-` URL**. OG: homepage/directory/Finance fine (`og-cover.jpg` live, 63 KB). JSON-LD `RealEstateListing` on detail ✅; none on homepage/directory (optional). Single "| Findle Global" title suffix everywhere (double-suffix fix holds).
- **Rollback target: `dpl_EhvEXT3iLKu5aFspCMuKPQaohzuT`** (latest READY before `dpl_8G971…`, confirmed from memory 2026-11-05; no deployment id between it and `dpl_8G971…`). Mechanism: Vercel Dashboard → Deployments → `dpl_EhvEXT3iLKu5aFspCMuKPQaohzuT` → Promote to Production, or `vercel promote dpl_EhvEXT3iLKu5aFspCMuKPQaohzuT`. No rebuild/file upload, so the `/v2/files` quota is irrelevant. Trade-off: restores the Phase 1 build (client-rendered directory, no server pagination/filters, old hero copy, old 905 number, realty@ email). Verify post-promote by checking `/directory` HTML has no SSR cards.

## What Stage 3+ needs
- **Staging + synthetic data:** no staging environment exists; destructive tests must use an isolated local/staging copy with synthetic leads/accounts — never production. Synthetic test accounts needed (buyer + admin) since live auth has open signup and user-editable admin role.
- **Test layers to build (none exist today):** unit tests for the financial library (cost-estimate, HST, deposit schedule — extract to a deterministic lib first), API contract tests, DB integrity tests (duplicates, $0 prices, status enum), Playwright E2E for journeys A–E (Chromium/Firefox/WebKit), accessibility checks, visual regression, AI evaluation suite (80+ scenarios incl. prompt injection), security scans, post-deploy smoke tests, CI gate that blocks deploy on critical-test failure.
- **Live-browser verification still needed (parent/browser agent):** /ask?q=Five Oaks renders an answer + cards; Explore map tiles/places on a real connection (Overpass was 502ing; sandbox tiles failed); mobile layouts (320px+), keyboard/screen-reader checks.
- **Data work:** repair Gateway of Lindsay docs, the two `$0` prices, South Banks status, confirm the 6 duplicate pairs with Sam before merging; backfill `price_basis` for the 11 HST rows; street addresses for 717 missing-geo projects (builder price lists/portals — address data, not geocoding, is the blocker).
- **What still needs Sam:** broker sponsorship for live resale (IDX/VOW/DLA via dataagreements@trreb.ca — resale stays demo-only); decision on `SUPABASE_SERVICE_ROLE_KEY` in Vercel env (or anon-insert migration) for guest request tracking + admin writes; Google Cloud key + billing only if Google Maps is wanted; Search Console access for indexing evidence; Apple/Google developer accounts only if the native app is ever revived (cancelled Nov 5); PR #1 merge; og-cover.jpg already live (verified 200, 63 KB — upload item is done).
- **UNVERIFIED in this audit:** /ask chat actually working live (needs browser); whether the Nov 5 geo migration is applied to the live DB beyond the geo agent's check; `findle-finance.vercel.app` live state; dependency vulnerabilities (`npm audit` blocked by registry policy, 403); live Brampton count drift (51/52/53) and imageless-row count (~73) against the DB; empty-`selling_status` row id and the other two ACTIVE-but-"coming soon" row ids (queries not captured).

## Working notes
- Subagent detail files: `/tmp/qa_stage1_architecture.md`, `/tmp/qa_stage2_db.md`, `/tmp/qa_stage2_finance.md`, `/tmp/qa_stage2_seo_live.md`, `/tmp/qa_stage1_security.md`.
- Working tree was dirty at audit time (104 changed files vs HEAD `0b46e5d` on `uzi/audit-fixes-2026-11-03`); line numbers are working-tree as of ~04:10 EST Nov 5.

---

## Stage 3 + 4 — Fixes + tests (Nov 5, 2026, ~07:13–08:00 EST; Sam approved "Ok")

**NO deploy made in this run. All fixes verified locally only.**

### Build status — GREEN after coordinator fix
- `npx tsc --noEmit`: 0 errors (coordinator fixed the last 2 blockers: `app/blogs/page.tsx` — added `disabled: false` to the 3 posts, pre-existing type error in HEAD; `e2e/a11y.spec.ts` — narrowed the `impact` type to the axe `ImpactValue` union).
- `npm run build`: ✓ Compiled successfully in 21.5s, 66/66 pages.
- `npm test` (Vitest, against local production server): **74 passed, 8 failed, 1 skipped (83 total)**. The 8 failures are intentional defect-evidence tests, not regressions: 7× `tests/db-integrity.test.ts` (DUP-001 duplicates + conflicting prices; FND-002 status enum — 682/763 DB rows still hold free-text statuses, code now normalises at render; FND-005a 69 raw prices; FND-005f missing images/coords; price sanity 11 unparseable non-TBA prices) and 1× `tests/api-contract.test.ts` (P3-15: `POST /api/cost-estimate {price:"abc"}` returns 200 with null figures instead of 400).
- E2E (Playwright, Chromium headless shell, dev server): 9 tests — 5 passed, 3 skipped, 1 failed (new defect: My Move guest-saved home renders raw id `c21-…` instead of its title — see below).

### Defect register — Stage 4 outcomes
| ID | Severity | Outcome |
|---|---|---|
| P0-1 | P0 | FIXED + VERIFIED. Role moved to `app_metadata`; connect@findle.global verified admin; `role` removed from `user_metadata`; all 8 gates read `app_metadata`; synthetic non-admin blocked (403s). |
| P0-2 | P0 | FIXED + VERIFIED. RLS on `otp_codes`: anon SELECT 0 rows, anon DELETE 0 rows, anon INSERT 201; verify end-to-end (correct → 200, wrong → 400). |
| P0-3 | P0 | FIXED + VERIFIED. Leads RLS own-rows + admin; non-admin SELECT/UPDATE 0 rows; 4 real leads intact, admin-only. |
| P1-4 | P1 | FIXED. RLS on `findle_geo_cache` (admin-only) + `findle_saved_places` (own-rows). |
| P1-5 | P1 | FIXED. Admin write policies on listings verified (201 insert / 200 delete); `/api/admin/service-requests` 200 with key, honest 503 without. |
| P1-6 | P1 | FIXED + VERIFIED. Rate limits on all 7 API routes; burst tests return 429 + Retry-After. |
| P1-7 | P1 | FIXED. 5 security headers verified live; `proxy.ts` (Next 16) with /admin/crm + /crm → 307 to /admin/login; `ignoreBuildErrors` removed. |
| FND-003 | P1 | FIXED + VERIFIED. `lib/finance.ts` (integer cents); Derry Lane widget now "Included in price", Est. rebate + $0, "103,349" 0× in SSR HTML; `price_basis` migration applied (11 rows: 7 net, 3 inclusive, 1 exclusive). |
| FND-001 | P1 | FIXED + VERIFIED. `lib/counts.ts` canonical count; 763 everywhere; Brampton 51. |
| FND-002 | P1 | FIXED at render (code) — `lib/status.ts` shared `displayStatus()` in card + detail; South Banks + 2 other ACTIVE rows → "Coming soon". DB values still free-text (682/763 outside enum) — DB normalisation remains. |
| FND-005b | P1 | FIXED. 2 × $0 → "Pricing TBA"; 0 $0 rows remain (test-verified). |
| FND-005c | P0/P1 | FIXED. Gateway of Lindsay docs recovered to the single real Drive URL. |
| DUP-001 | P1 | NOT MERGED — verified 0 exact-duplicate groups; 8 pairs / 16 rows flagged for Sam (conflicting prices). |
| BRAND-001 | P1 | FIXED + VERIFIED. Grep: 0× "Findle Finance" outside `app/FindleFinance/`, 0× "Findle AI"; assistant is "Findle" again. |
| FND-004 | P2 | FIXED + VERIFIED. Integer-cents deposit schedule; $799,990 → rows sum exactly $159,998.00 (20.0%); row-2 true top-up $34,999.50. |
| FND-005a/d/e | P2 | PARTIAL. `lib/format.ts` shared formatter on render paths; DB still holds 69 raw prices, 44 sqft patterns, beds misuse. |
| FND-006 | P2 | FIXED. Brampton dynamic H1 + description + breadcrumbs; canonical `?city=brampton`. |
| SEO-001/002/003 | P2 | FIXED. Sitemap 763× `c21-` URLs; og:image fallback to `/og-cover.jpg`; canonicals for /ask, /my-move, /sign-in, /talk-to-sam; dead blog-1 HST-calculator link removed. |
| P2-8/9/10/11/12 | P2 | FIXED. Duplicate guard fires (409) via SECURITY DEFINER rpc; guest requests stored (`tracked:true`); chat leads require `consentGiven`; ask/chat input caps; /portal admin-only. |

### New defects found in Stage 3 (not in the Stage 1+2 register)
- **NEW (P2): My Move guest title** — guest-saved home renders raw id `c21-76e1059a-…` instead of its title (`readLocalFavourites()` sets `listing_title: null`, never resolves titles from DB).
- **NEW (P1): VIP modal has NO consent checkbox** — ~~name/email/phone only, writes straight to live `leads`; contrast /talk-to-sam which requires service-contact consent. (VIP submit E2E was skipped for this reason — no staging DB path exists.)~~ **FIXED 2026-11-05 (QA Stage 4 follow-up, Sam approved):** modal now has required service-contact + optional marketing checkboxes (Talk to Sam wording), submits via new `POST /api/vip-lead` which returns 400 with no lead row when service consent is absent; consent stored as `leads.contact_consent` / `marketing_consent` / `consent_at` (migration `20261105_vip_consent.sql`, applied live) + a `Consent:` line in notes so the CRM detail view shows it. Verified: 5/5 new `/api/vip-lead` contract tests pass; manual synthetic probe (service-only → marketing=no; both → marketing=yes; rows deleted after, 0 remaining); Journey C E2E passes; screenshot `12-vip-consent.png`. No staging DB path yet — positive-path E2E still skipped.
- **P3-15 confirmed live:** `POST /api/cost-estimate {price:"abc"}` → 200 with null (NaN) figures, should be 400.
- **A11y:** 17 violations recorded (`e2e/a11y-violations.json`), colour contrast dominates (homepage 43 nodes, directory 79, detail 31).
- **Cost-estimate intentional numeric change (flag):** monthly mortgage payment now uses Canadian semi-annual compounding ($640k @4.79%/25yr: $3,646.13 vs old monthly-compounded $3,663.49). Same response shape otherwise; all other figures verified identical.

### Test infrastructure delivered
- Vitest (`npm test`), `tests/finance.test.ts` 54/54, `tests/api-contract.test.ts`, `tests/db-integrity.test.ts` (read-only), Playwright E2E (`e2e/journey-a/c/d`, `e2e/a11y.spec.ts`), `.github/workflows/ci.yml` (npm ci → build → server → npm test → test:e2e, fails on failure, no deploy step; YAML validated). `npm audit` blocked (registry 403, same as Stage 1).

### Remaining — who must resolve
- **Sam:** 8 conflicting-price duplicate pairs (which row is the live price?); Branthaven "Classic Drive" vs sibling $1,579,900 (merge or price separately?); Empire Avalon 42′ starting price (builder price list); METRO PARK empty `selling_status`; confirm Gateway of Lindsay Drive folder is the right builder package; `SUPABASE_SERVICE_ROLE_KEY` in Vercel env (+ Twilio creds for OTP SMS); broker sponsorship for live resale; Google key only if Google Maps wanted.
- **Parent/browser agent:** live sign-in test as connect@findle.global (password never retrieved); /ask live-browser check (`/ask?q=Five Oaks` answer + cards); Explore map tiles/places on a real connection; mobile/keyboard/screen-reader checks.
- **Engineering (next run):** DB normalisation — 682 rows' `selling_status` to the enum, 69 raw prices, 11 unparseable prices, 73 missing images, 745 missing coords; My Move guest-title fix; ~~VIP modal consent checkbox +~~ staging DB path; cost-estimate input validation (P3-15); a11y contrast fixes; Firefox/WebKit E2E, visual regression, AI evaluation suite (80+ scenarios), post-deploy smoke tests — not built in this run.
- **Known limitation:** Groq key in `.env.local` is INVALID (401, pre-existing) — blocks live verification of ask/chat answers. `npm audit` unobtainable from this sandbox (registry 403).

### Evidence
- Finance: [08-hst-fixed.png](sandbox://workspace/your_files/findle-preview/08-hst-fixed.png) (Derry Lane $0 rebate, viewed)
- Data: [09-home-count.png](sandbox://workspace/your_files/findle-preview/09-home-count.png), [10-south-banks.png](sandbox://workspace/your_files/findle-preview/10-south-banks.png), [11-ask-findle.png](sandbox://workspace/your_files/findle-preview/11-ask-findle.png) (viewed)
- Detail reports: `qa-audit/stage3-4/stage3-4-data-brand-seo-report.md`, `qa-audit/stage3-4/stage3-4-security-rls-auth-report.md`, `qa-audit/stage34-tsc-remaining-errors.txt`
- Rollback target unchanged: `dpl_EhvEXT3iLKu5aFspCMuKPQaohzuT`.
