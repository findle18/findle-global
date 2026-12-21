# Findle.global QA Stage 3+4 — DATA / BRAND / SEO workstream report

**Date:** Thu Nov 5, 2026 (work done ~11:30–12:45 EST)
**Scope:** FND-001, FND-002, FND-005a/b/c/d/e, FND-006, DUP-001, BRAND-001, SEO-001/002/003
**Rules obeyed:** NO deploy to Vercel. No destructive tests on production data. No invented prices/data. No merges of conflicting-price pairs. No touches to finance files, security files, or tests/. DB writes only via `sb_api.py` (`/v1/projects/dtmgulknjiogxnrcutgl/database/query`).

## 0. Baseline counts (live DB, Nov 5)
- `c21_portal_listings` total: **763** (exact count query)
- Brampton: **51** — resolves the audit drift (51 live / 52 local Phase-2 / 53 memory): **51 is the DB truth now**, confirmed on the live-rendered page too.
- Distinct `selling_status` values: 29 (unchanged from audit).

## 1. DB rows changed (6 rows, before/after dumps in this folder)

| # | Row id | Field | Before | After | Evidence |
|---|---|---|---|---|---|
| 1 | `2f6744a0-edcd-49ba-b835-e79dd35897b3` South Banks (Deco, Mississauga) | selling_status | `ACTIVE` | `Coming soon` | `q-active-comingsoon.json` → `w-status-after.json` |
| 2 | `866a63b5-d9e6-439e-9d18-eba65ca48356` Heartlake Collection (Comcos, Brampton) | selling_status | `ACTIVE` | `Coming soon` | same files; price+beds were "Coming soon", sqft null |
| 3 | `e952536d-2758-4184-97d8-9be0e85490f2` Avenue Towns (Camcos, Markham) | selling_status | `ACTIVE` | `Coming soon` | same files; price was "Coming soon", beds 3, sqft "2,100 to 2,600" (real values kept) |
| 4 | `3168d383-6e77-43fe-b891-514ca2beb484` | price_text | `$0` | `Pricing TBA` | `q-zero-price-rows-full.json` → `w-branthaven-after.json` |
| 4b | same row | title | `BRANTHAVEN CLASIC DR` | `Classic Drive` | Verified from source: condoshq "Classic Drive in Brampton, Branthaven Homes, $1,579,990–$1,892,990" + precondo "Classic Drive Homes by Branthaven Homes, 8930 Creditview Rd, Brampton". Price NOT copied from sibling row `fc9afd3a` ($1,579,900) — that would be assuming identity; row is flagged for Sam below. |
| 5 | `4fd4fa3d-393e-4b1b-b808-bf517c7b2b28` EMPIRE AVALON 42′ (Caledonia) | price_text | `$0` | `Pricing TBA` | `w-avalon-after.json`. No verifiable 42′-specific price found: Empire's own site lists 42′ as a collection with no price; portals give community ranges only (towns from $564,990; detached from low $600s). |
| 6 | `8830f20e-d0ae-4823-ac5a-203bedfcea60` The Gateway of Lindsay | document_links | 84 single-char elements | 1 URL: `https://drive.google.com/drive/folders/1jdPJ1L7KtG0bySMmjovy-6ArbNGYsRYt?usp=sharing` | `q-gateway-docs.json` → `w-gateway-after.json`. The 84 chars were RECOVERABLE — joined in-DB via `array_to_string(document_links,'')`, verified length 84, valid Drive folder URL. |

**DB status values written as `Coming soon`** (the existing DB convention, 16 rows), which `displayStatus()` maps to enum `COMING_SOON`. No new distinct status value introduced.

## 2. DUP-001 — NO merges performed (audit claim did not survive verification)
- Full-field exact-duplicate check (normalized title + city + developer + price + beds + sqft + status): **0 groups** (`q-exact-dups.json` = `[]`).
- Title+city groups: **8 groups / 16 rows** (`q-dup-title-city.json`). Every same-title+city+developer pair conflicts on price, so none is a proven exact duplicate:
  - Mayfield Village/RP (Royal Pine, Brampton): $800000 vs $750000
  - Milton Village (Great Gulf, Milton): $974990 vs $900000 — plus a 3rd near-dup `MILTON VILLAGE | GREATGULF` (`e93b0543…`) at $830000
  - Nomi Urbantowns (Fusion, Kitchener): $500000 vs $549,990
  - Orchard South (Treasure Hill, Bowmanville): $600000 vs $769000
  - Tidra (Fusion, Woodstock): "From $594,990 (incl. HST)" vs $589,990
  - Whitehorn Woods (National, Mississauga): $900000 vs $999,990
  - Joshua Creek Montage (Oakville): different developers (Hallett vs RARE), $859000 vs $926,008
  - Whitby Meadows (Whitby): different developers (Fieldgate vs Great Gulf), $1,200,000 vs $839,990
- **All 8 pairs flagged for Sam — see §7.** Total stays 763.

## 3. Files changed
**New:** `lib/counts.ts` (canonical `getListingCount()`, React-cached, exact count of `c21_portal_listings`), `lib/status.ts` (`displayStatus()` → COMING_SOON | REGISTRATION | SELLING | SOLD_OUT | ON_HOLD | CANCELLED | RESALE + `status_note`), `lib/format.ts` (`formatPrice`, `formatSqft`, `formatBeds`, `cleanSpecField`, `documentLabel`), `app/ask/layout.tsx`, `app/my-move/layout.tsx`, `app/sign-in/layout.tsx`, `app/talk-to-sam/layout.tsx` (SEO-003 metadata).
**Edited:** `app/page.tsx` (live count in `generateMetadata` + hero; journey card "Findle Finance"→"Findle"), `app/layout.tsx` (780 removed from description), `app/directory/page.tsx` (live-count metadata, city description, canonical normalisation, dynamic H1, breadcrumbs, `toListing` formatting), `app/directory/layout.tsx` (780 removed from title), `app/directory/[id]/page.tsx` (displayStatus badge + Status row, `formatPrice` price/answers, og:image + twitter fallback to `/og-cover.jpg`, "Ask Findle Finance"→"Ask Findle", document labels + broken-link guard; HstCalculator import/prop lines untouched), `app/components/ListingCard.tsx` (displayStatus + formatters), `app/components/SiteNavbar.tsx`, `app/components/HeroSearch.tsx`, `app/ask/page.tsx`, `app/api/ask/route.ts`, `app/api/chat/route.ts`, `app/components/explore/AiNeighbourhoodPanel.tsx`, `app/my-move/page.tsx` (6 renames + closing-costs item re-pointed to `/FindleFinance`), `app/sign-in/page.tsx`, `app/talk-to-sam/page.tsx`, `app/components/ChatWidget.tsx` ("Findle AI"→"Findle"), `app/sitemap.ts` (c21- project URLs), `app/blog-1/page.tsx` (removed dead `/tools/hst-calculator` link item — no standalone HST tool exists; HST calc lives only as the detail-page widget).

## 4. BRAND-001 grep evidence (repo-wide, excl. node_modules/.next/.git)
- Before: 24× "Findle Finance" outside `app/FindleFinance/`, 3× "Findle AI".
- After: **0× "Findle Finance" outside `app/FindleFinance/`** except the intentional my-move closing-costs item (now links to `/FindleFinance`); **0× "Findle AI"**; **14× inside `app/FindleFinance/` untouched** (incl. FSRA disclosure).
- One stale reference found OUTSIDE my scope: `e2e/a11y.spec.ts:24` selects `input[aria-label="Ask Findle Finance"]` — that selector now fails. Tests/ is owned by another agent; **flagged for the test owner, not edited**.

## 5. Verification (local dev server, port 3100 — NO production deploy)
- Homepage: hero "Tracking **763+** new-build projects across Ontario"; metadata description "763 new-build condos…"; journey card "Findle". `/directory` title "Browse **763+** Pre-Construction Developments in Ontario" — same live number.
- `/directory?city=Brampton`: H1 "Pre-Construction Homes in Brampton"; "Browse **51** new-build projects in Brampton"; title same; canonical `https://www.findle.global/directory?city=brampton` (lowercase city, page param after city); breadcrumb Home / Listings / Brampton.
- South Banks detail: badge "Coming soon", Status "Coming soon", price "Pricing TBA", beds/sqft "—"; **0 visible "ACTIVE" badges** (2 "ACTIVE" strings remain only inside the RSC flight payload for related listings' raw data, not rendered). Heartlake + Avenue Towns also verified "Coming soon".
- Status-note rendering verified: Bridgelands "Coming soon · broker release Nov 10, 2026"; Balmoral "Selling · VIP grand opening Nov 7, 2026"; NOMI Towns "Coming soon · Selling".
- Formatting verified: WILDFLOWER CROSSING detail renders "$500,000" (DB `$500000`); 0 visible "$500000" on checked pages. Classic Drive + Empire Avalon 42′ render "Pricing TBA", 0 visible "$0".
- Gateway of Lindsay detail: exactly 1 document link, labelled "Google Drive folder", pointing at the recovered URL.
- /ask: 0× "Findle Finance"; title "Ask Findle — Pre-Construction Answers | Findle Global". /my-move, /sign-in, /talk-to-sam titles + canonicals verified in HTML.
- Sitemap: **763** `/directory/c21-…` URLs, **0** raw-UUID project URLs, 795 `<loc>` total.
- Screenshots (viewed): `~/workspace/your_files/findle-preview/09-home-count.png` (hero 763+, nav "✦ Findle"), `10-south-banks.png` (Coming soon + Pricing TBA), `11-ask-findle.png` ("✦ Findle" heading/nav).

## 6. BUILD — BLOCKED by a pre-existing error outside my scope (NOT clean)
`npm run build` fails at type-check:
- `app/blogs/page.tsx:125,132` — `post.disabled` does not exist on the post type. **Pre-existing in HEAD** (the `disabled` field is commented out at line 56 in HEAD too); it only surfaces now because the sibling Stage-4 agent removed `typescript.ignoreBuildErrors` from `next.config.ts`. `app/blogs/page.tsx` is NOT in my file list, so I did not fix it. One-line fix for whoever owns it: add `disabled?: boolean` to the posts item type.
- Remaining 11 `tsc` errors are all in `e2e/*.spec.ts` / `playwright.config.ts` (tests, another agent's scope).
- **`npx tsc --noEmit` shows ZERO errors in any file I touched.** Verification above was therefore done on the dev server (`next dev`, port 3100, since stopped).

## 7. Flagged for Sam (needs his decision — do not merge/fix without him)
1. **8 conflicting-price duplicate pairs (16 rows)** — §2. In particular the 6 named in the audit (Joshua Creek Montage, Mayfield Village/RP, Milton Village, Orchard South, Tidra, Whitby Meadows) + Nomi Urbantowns + Whitehorn Woods. Which row of each pair is the live price?
2. **Classic Drive `3168d383…`** — now titled "Classic Drive", price "Pricing TBA". Is it the same project as sibling `fc9afd3a…` ("Classic Drive", $1,579,900, Selling Now)? If yes, merge them and the price becomes $1,579,900; if it's a separate phase, what is its price?
3. **Empire Avalon 42′ `4fd4fa3d…`** — price "Pricing TBA". What is the 42′ detached starting price? (Builder price list needed; portals only give community ranges.)
4. **METRO PARK `b7dedda6…` (Toronto, DBS)** — `selling_status` is empty; the site now defaults it to "Selling". What is its real status?
5. **Gateway of Lindsay documents** — recovered URL restored; Sam may want to confirm the folder is the right builder package.

## 8. Remaining work (not done — recorded, not hidden)
- **Sqft/beds DB cleanup**: render-time normalisation only. The 44 distinct sqft patterns and beds misuse ("Condos"/"Towns"/"TBA"/"See documents") still sit in the DB; `cleanSpecField` hides them at render instead. A DB-level normalisation pass (with builder sources) is still needed.
- **Labelless Drive URLs**: now labelled "Google Drive folder/file" generically — real document titles (price list vs floor plans) are not in the data; only the builder folders can supply them.
- **Directory pagination links** still emit `city=BRAMPTON` (uppercase) in `pageHref`; only the canonical was normalised to lowercase per the task. DirectoryInteractive filter URLs are untouched (file not in scope).
- **`/ask` server-rendered shell (FND-007)** was not in this workstream's scope; only its metadata + brand strings were fixed.
- **Blog-1 also links to `/corridors`, `/guides/pre-con-vs-resale`, `/guides/appraisal-gap`** — not verified/fixed (only the HST link was assigned).
- **Build gate**: see §6 — needs the `blogs/page.tsx` type fix (and e2e fixes) before `npm run build` goes green.
