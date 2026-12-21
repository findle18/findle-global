# Findle.global — QA Stage 3+4 SECURITY / RLS / AUTH Report

**Workstream:** P0-1, P0-2, P0-3, P1-4, P1-5, P1-6, P1-7, P2-8/9/10/11/12
**Date:** Nov 5, 2026. **No deploy to Vercel. No production data destroyed.**
All probe evidence below was executed and recorded; nothing is claimed from
reading code alone except where explicitly marked "code-verified".

## 1. Files changed (this workstream only)

| File | Change |
|---|---|
| `supabase/migrations/20261105_security_rls_qa_stage34.sql` | NEW + APPLIED live. `is_admin()` (app_metadata only), RLS ON for `otp_codes` / `findle_geo_cache` / `findle_saved_places`, leads own-rows + admin policies, `leads.user_id` column, admin INSERT/UPDATE/DELETE on `c21_portal_listings`, anon guest INSERT on `service_requests` (user_id IS NULL only) + `map_context jsonb`, SECURITY DEFINER `has_recent_service_request(email, type)` |
| `lib/supabase.ts` | `isAdmin()` (app_metadata only), `authedClient()`, `serviceRoleClient()` (null when key missing), shared server-side `requireAdminUser()`; clients typed `createClient<any>` (no generated DB types — fixes the `never` insert/update type errors) |
| `lib/rate-limit.ts` | NEW. In-memory per-IP fixed-window limiter + 429/`Retry-After` response |
| `proxy.ts` | NEW. Next 16 renamed `middleware` → `proxy`: redirects cookie-less requests for `/admin/*`, `/crm` to `/admin/login`. Presence-only; role checks stay in pages/APIs |
| `next.config.ts` | Security headers (CSP-lite, nosniff, Referrer-Policy, X-Frame-Options DENY, Permissions-Policy) + `typescript.ignoreBuildErrors` REMOVED |
| `app/admin/add-listing`, `app/admin/crm`, `app/admin/explore`, `app/admin/login`, `app/crm`, `app/components/AdminNavLink` | Gates read `app_metadata.role` via `isAdmin()` |
| `app/api/admin/geo`, `app/api/admin/service-requests` | Shared server-side `requireAdminUser()`; service-requests 503 names the missing `SUPABASE_SERVICE_ROLE_KEY` |
| `app/api/otp/send`, `app/api/otp/verify` | Service-role client only; honest 503 when the key is missing (no anon fallback) |
| `app/api/service-request` | Rate limits; duplicate guard via `has_recent_service_request` rpc (fallback: old selects); guest insert WITHOUT `.select()` (see §5); header comments corrected |
| `app/api/ask` | Rate limit 30/min; input caps (20 msgs / 2000 chars); LLM city whitelisted vs GTA list + DB city list (P2-11) |
| `app/api/chat` | Rate limit 30/min; input caps; lead capture ONLY when `consentGiven === true`, else `consentRequired: true` (P2-10) |
| `app/api/parse-search` | Rate limit 60/min; query cap 500 chars |
| `app/api/explore-ai` | Rate limit 30/min |
| `app/api/places` | Rate limit 60/min |
| `app/api/geo` | Rate limits GET 60/min, POST 10/min |
| `app/portal/page.tsx` | P2-12: non-admin sign-in is signed out with "Admin access only" |

NOT touched (per brief): finance files, data/brand files, `tests/` + `e2e/`.

## 2. P0-1 Admin role — MIGRATED, admin preserved

- `connect@findle.global` (`f3942c56-…`): Auth Admin API PUT set
  `app_metadata = {provider: email, providers: [email], role: admin}`.
  The Admin API **merges** `user_metadata` (passing a dict without `role`
  does not delete the key), so `role` was removed with targeted SQL
  `raw_user_meta_data - 'role'`. Verified by re-read:
  `app_metadata.role = admin`, `user_metadata = {email_verified: true}`.
- Every gate in the repo now reads `app_metadata` only (grep: zero
  functional `user_metadata?.role` reads remain; only comments mention it).
- **Live probes (synthetic users, created + deleted in-script):**
  - Non-admin SELECT `leads` → HTTP 200, **0 rows** (4 real rows exist).
  - Synthetic admin (app_metadata role) SELECT `leads` → HTTP 200, **4 rows**.
  - Non-admin INSERT `c21_portal_listings` → **403** `new row violates row-level security policy`.
  - Admin INSERT listing → **201**; admin DELETE of that test row → 200.
  - Non-admin PATCH a real lead → 200, **0 rows changed**; admin PATCH (same value) → 200, 1 row.
  - Local dev `/api/admin/service-requests`: no token → **401**; non-admin → **403** `Admin role required.`; admin without service key → **503** (honest); admin WITH service key → **200** `{"requests":[]}`.
  - Local dev `/api/admin/geo`: non-admin → **403**; admin → **200**, `total: 763`.
  - Proxy: `/admin/crm` and `/crm` without cookie → **307 → /admin/login**; `/admin/login` → 200.
- **Still needs the parent/browser agent:** sign-in test as `connect@findle.global`
  in a real browser to confirm the admin UI still opens (password was never
  retrieved; do not attempt that here).

## 3. P0-2 OTP — RLS ON, hashes no longer anon-readable

- `otp_codes`: RLS enabled; only policy is `anon_insert_otp_codes` (INSERT, anon+authenticated).
- **Probes:** anon SELECT → 200, **0 rows** (1 row exists); non-admin SELECT → 0 rows.
  Anon INSERT (no `Prefer` header) → **201**, row present in DB.
  Anon DELETE → 204 with **0 rows deleted** (both test rows still present afterwards).
  Note: an anon INSERT *with* `Prefer: return=representation` returns 401/42501 —
  PostgREST applies the SELECT policy to RETURNING. The OTP send route does a
  plain insert (no select), so it is unaffected.
- **OTP flow, service-role path (dev server launched with a transient
  `SUPABASE_SERVICE_ROLE_KEY` in process env only — never written to disk):**
  verify correct code → **200 `{"verified":true}`**; wrong code → **400**;
  correct-after-wrong → 200; DB showed `verified=true`, `attempts=1` on the
  wrong-attempt row. Send with service key → **503** (Twilio creds in
  `.env.local` are placeholders) but the row WAS created first (count 1),
  proving the count/delete/insert DB path works.
- Without the key, send + verify answer **503** honestly.
- Test OTP rows (+15550000001/2/4/5/6) all deleted; `otp_codes` back to **1 row**.

## 4. P0-3 Leads — protected, 4 real leads intact

- Policies replaced: `own_read_leads` / `own_update_leads`
  (`user_id = auth.uid() OR is_admin()`); anon INSERT kept.
- `leads` has **no owner column in production**, so the migration ADDED
  `user_id uuid` (nullable). Existing 4 leads have `user_id = NULL` and are
  **admin-only by design** (recorded design decision per brief); future
  signed-in leads can be owner-scoped. Leads total verified **4** after all
  probes; the probed lead's status confirmed unchanged.
- Non-admin cannot SELECT (0 rows) or UPDATE (0 rows) — see §2.

## 5. P1-4 Geo / saved places — RLS ON

- `findle_geo_cache`: RLS ON, admin-only policy. Anon SELECT → **0 rows**
  (17 exist); admin SELECT → **17 rows**. No app code reads this table
  publicly (only the admin counts endpoint, server-side) — decision: **no
  anon read**.
- `findle_saved_places`: RLS ON, own-rows (`user_id = auth.uid()::text`)
  + admin. Table is empty (0 rows), so probes only confirm no-error empty
  results for both non-admin and admin.

## 6. P1-5 Admin writes + service-role key

- Admin INSERT/UPDATE/DELETE policies on `c21_portal_listings` applied and
  **live-verified** (admin 201 insert / 200 delete, non-admin 403) — admin
  add-listing and geo corrections now work with the admin JWT even without
  a service-role key.
- `/api/admin/service-requests` still answers **503 without the key** (admin
  gate passes, then honest 503) and **200 with the key**. The key EXISTS in
  the Supabase project (Management API lists it) but is **not in Vercel env
  and not in `.env.local`** — **still needs Sam**: add
  `SUPABASE_SERVICE_ROLE_KEY` to Vercel env (and Twilio creds for OTP SMS).
  The key value was never printed, logged, or stored by this workstream.

## 7. P1-6 Rate limiting — verified live (local dev :3100)

| Route | Limit | Burst result |
|---|---|---|
| `GET /api/geo` | 60/min | 65 req → **60×200, 5×429**, `retry-after: 40` |
| `POST /api/chat` | 30/min | 35 req → 28×200, 7×429 (2 prior calls had used the window; 28+2=30) |
| `POST /api/parse-search` | 60/min | 65 req → 60×500 (Groq 401, see §10), 5×429 |

Other wrapped routes (ask, explore-ai, service-request, places, geo POST)
share the same `checkRateLimit` code path; per-route limits are in the code.
In-memory only — per-instance under multi-instance Vercel, a brake not a
global quota.

## 8. P1-7 Headers + TypeScript

- Headers verified live on `GET /`: full CSP-lite string, `nosniff`,
  `strict-origin-when-cross-origin`, `X-Frame-Options: DENY`,
  `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`.
- `typescript.ignoreBuildErrors` removed. **Fixed in my files:**
  wrong relative import depths (otp/admin/service-request), AdminNavLink
  `isAdmin` state shadowing, `createClient<any>` typing (killed the
  `never`/`never[]` insert/update errors), `AdminCheck` sb type,
  `boolean | null` in the duplicate-guard fallback.
- `npx tsc --noEmit`: **zero errors in my files.** Remaining errors are
  outside this workstream — full list saved in
  `qa-audit/stage34-tsc-remaining-errors.txt`:
  `app/blogs/page.tsx:125,132` (`post.disabled` missing from the post type),
  `e2e/*.spec.ts` + `playwright.config.ts` (`Cannot find module
  '@playwright/test'` — `playwright` is installed, `@playwright/test` is
  not — plus implicit-`any` `page` bindings and an axe `ImpactValue` type
  mismatch). **Do not weaken assertions to clear these.**
- `npm run build`: compiles OK, then **fails type-check ONLY on
  `app/blogs/page.tsx:125`** (`post.disabled`). Not clean until the blogs
  owner fixes that (2-line type fix, outside this workstream).
- Note: `.next/dev/types/validator.ts` was found corrupted twice (truncated
  `import type` line) after concurrent builds by parallel agents; deleting
  `.next` restores a clean `tsc`. Build artifact only, not source.

## 9. P2-8 / P2-9 / P2-10 / P2-11 / P2-12

- **P2-8 duplicate guard — FIRES.** Guest POST then identical repeat:
  first → 200 `received:true, tracked:true`; repeat → **409**
  `You already sent this request in the last 24 hours`. Guard runs via the
  SECURITY DEFINER `has_recent_service_request` rpc (anon has no SELECT on
  either table). Fallback to direct selects kept if the rpc errors.
- **P2-9 guest rows stored — via the anon-insert policy** (not the
  service-role path): guest POST stored **1 row** in `service_requests`
  (verified by SQL count on the test email). Design catch found during
  probing: the route's `.select("id")` read-back fails under RLS for anon
  (PostgREST applies SELECT policy to RETURNING, same 42501 as OTP), so
  guest inserts now run WITHOUT `.select()` and report `tracked:true,
  id:null`; signed-in inserts still read the id back. Test rows deleted
  afterwards (`service_requests` back to 0, `leads` back to 4).
- **P2-10 chat consent — gate in place, live Groq path blocked (see §10).**
  `/api/chat` stores a lead only when `consentGiven === true`; otherwise
  returns `consentRequired: true` and stores nothing. Live test with an
  email in chat and no consent: **0 lead rows** for the test email (correct
  outcome), but the Groq completion failed first (invalid key), so
  `consentRequired:true` itself was not exercised live — code-verified only.
  `ChatWidget.tsx` (not in this workstream's files) still sends no consent
  flag and no consent UI exists — until it adds an explicit consent step,
  **no chat leads will be stored at all** (intended safe default).
- **P2-11 ask caps — verified live:** oversized message → **400**
  (`max 20 messages, 2000 characters each`); parse-search oversized query →
  **400** (max 500 chars). LLM-city whitelist is code-verified (GTA list +
  DB city list, drops anything else to null); live exercise blocked by the
  Groq key (§10).
- **P2-12 /portal — admin-only:** non-admin sign-in is signed out with
  "Admin access only" (code-verified; live browser sign-in is the parent's job).

## 10. Still needing Sam / parent / other owners

1. **Sam — `SUPABASE_SERVICE_ROLE_KEY` in Vercel env** (enables
   `/api/admin/service-requests` 200 in production + OTP send/verify).
   Key exists in the Supabase project; value never printed/stored here.
2. **Sam — Twilio credentials** (OTP SMS): `.env.local` holds placeholders;
   send returns honest 503 until real creds exist. Vercel env also lacks them
   (per Stage 1–2 audit).
3. **Parent/browser agent — `connect@findle.global` browser sign-in test**
   (admin UI still opens after the app_metadata migration) and `/portal`
   sign-in test. Password never retrieved.
4. **Groq key in `.env.local` is INVALID** (`401 Invalid API Key` in the dev
   server log — pre-existing, not caused here). Blocks live verification of
   `/api/ask`, `/api/chat` answers, `/api/parse-search` success path, the
   P2-10 `consentRequired:true` response, and the P2-11 city-whitelist live
   path. Needs a valid key (Sam/parent) before those can be live-verified;
   rate limits + input caps on those routes ARE live-verified (they run
   before the Groq call).
5. **Other owners — type errors blocking `npm run build`:**
   `app/blogs/page.tsx:125,132` (`post.disabled`); `e2e/*` +
   `playwright.config.ts` (`@playwright/test` missing).
6. **ChatWidget consent UI** (another workstream/parent): add an explicit
   consent step sending `consentGiven: true`, or chat leads stay paused.

## 11. Cleanup / safety attestation

- Synthetic users created for probes (4 non-admin + admin accounts across
  probe runs): **all deleted** (HTTP 200 each).
- Test rows created: 1 transient listing (inserted + deleted via API),
  OTP test rows for +15550000001/2/4/5/6 (deleted via SQL), 1 guest service
  request + its lead (deleted via SQL). Final counts: `leads` **4**,
  `otp_codes` **1** (the pre-existing row), `service_requests` **0**,
  test listings **0**. The 4 real leads were never modified except one
  same-value admin PATCH probe (status written back to its own value,
  verified unchanged).
- No secrets printed in any log or in this report. Service-role key used
  only in-process (probe scripts + transient dev-server env), never written
  to a file. `.env.local` was read programmatically only; its contents were
  never printed (one accidental key-material temp file was deleted
  immediately in the same step).
- No Vercel deploy made. No files outside this workstream's scope touched.
