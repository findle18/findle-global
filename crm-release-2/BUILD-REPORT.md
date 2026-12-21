# Findle CRM Release 2 — Build Report

**Status: BUILT + PREVIEW-DEPLOYED. Production deploy HELD pending a real-browser verification (see §7).**
**Date:** Nov 10, 2026. **Plan:** `crm-release-2/plan.md` (Sam approved "Go ahead — build Release 2", Nov 10 ~11:49 EST).
**Branch:** `uzi/audit-fixes-2026-11-03` (working-tree deploys, no git integration).
**Current production deploy (unchanged):** `dpl_EZQUkDP93pkCsfCwajbBxDryXC2Q` (Nov 10 ~11:07 EST, blog-link fix).

## 1. Migration — applied + verified

- File: `supabase/migrations/006_crm_release_2.sql` (006 was free; applied via `sb_api.py`).
- 9 new columns on `public.leads`: `next_action` (text), `next_action_due` (date),
  `assigned_agent` (text), `follow_up_task` (text), `budget` (text), `areas` (text),
  `financing` (text), `requested_action` (text), `campaign` (text).
- New table `public.lead_activity` (`id`, `lead_id` FK → leads ON DELETE CASCADE,
  `actor`, `action`, `detail`, `created_at`) + RLS policies `admin_read_lead_activity`
  (SELECT) + `admin_insert_lead_activity` (INSERT), both `authenticated` + `public.is_admin()`.
- Verified live: all 9 columns present with the right types; `lead_activity` columns
  in order; both policies present. No policy change needed on `leads` (existing
  `own_read_leads` / `own_update_leads` cover the new columns automatically).

## 2. Backfill — done, 12 leads read, 8 rows updated

- Script: `crm-release-2/backfill.py` (dry-run first, then real run). Report: `crm-release-2/backfill-report.json`.
- **12 leads read, 8 rows updated** (follow_up_task 8, requested_action 2, 0 unparseable lines).
- `notes` column verified **unchanged on all 12 rows** (SHA-256 before/after identical).
- No lead row or note deleted. No data invented — only text already in `notes` was moved to columns.

## 3. CRM page rewrite — done

- File: `app/admin/crm/page.tsx` (rewritten; parsers + stage map extracted to `lib/crm-notes.ts`).
- Columns-first reads; notes-parse kept as a read fallback until the backfill is verified (it is — §2).
- Kanban board toggle (10 stage columns; unknown stages get their own column, never dropped);
  per-card stage select reuses the existing save path; **clicking a board card selects the lead
  and switches to list view, where the detail panel opens** (the board has no detail panel of its own).
- Activity timeline panel: `lead_activity` written on every save (audit-only — a failed
  insert never fails the save); timeline fetched on selection.
- Finance intros merged via the existing `GET /api/admin/finance` (read-only, linked by email);
  no new route. Service requests merged the same way (existing route).
- Notes are now append-only (no more rewriting "Next:" lines). CSV export uses columns first.
- `next_action` edits in the detail editor write to the **columns**, not to notes.

## 4. Tests — full suite matches the known baseline, zero new failures

- New: `tests/crm-backfill.test.ts` — **16/16 pass** (parsers against the 8 real notes shapes,
  column-precedence, stage map, reminder selection incl. Closed exclusion + 50-cap).
- New: `tests/crm-reminder.test.py` — **10/10 pass** (unittest).
- Full suite: `npx vitest run` → **155 passed / 25 skipped / 7 failed**.
  The 7 are exactly the known baseline: 6 pre-existing db-integrity failures
  (DUP-001b, FND-002, FND-005a, FND-005f ×2, price sanity) + 1 stale finance-integration
  assertion from the Nov 9 sender switch. **Zero new failures.**
- `npx tsc --noEmit` — clean. Production build — exit 0 (one retry: the known transient
  Turbopack `next/font/google` build error, which clears on retry; never debugged the font code).

## 5. Reminder script + cron — done

- Script: `crm_reminder.py` (read-only: reads leads with a due date via curl + service-role key,
  selects due-today/overdue excluding Closed + synthetic test domains, cap 50 oldest-first,
  one Gmail CLI email to `realty@samsharma.homes`, 120s timeout, silent when nothing due,
  writes NOTHING to the DB; state file `hidden_files/crm-reminder-state.json` skips a second
  send the same day unless `--force`; `--dry-run` prints without sending or writing state).
- Dry-run evidence: `python3 crm_reminder.py --dry-run` → **"no follow-ups due", exit 0**
  (correct — no lead has a `next_action_due` yet).
- Cron: **`findle-crm-followup-reminder`**, daily **09:00 America/Toronto**, owner
  `goal:lead-follow-up-system`, enabled. First run **Wed Nov 11, 2026, 09:00 EST**
  (next_run_in 21h01m at creation). Schedule/scope/rotation/auto-change-nothing were
  approved in the plan before creation.

## 6. Redirect — added; legacy page NOT yet deleted

- `next.config.ts` `redirects()`: `/crm` → `/admin/crm` (permanent) + `/crm/:path*` → `/admin/crm`.
- `app/crm/page.tsx` is **still present** — deletion waits for preview verification, per the plan.
  (Note: it carries a 2-line uncommitted isAdmin fix — dead code once the redirect lands.)

## 7. Preview deploy — READY; interactive verification BLOCKED on this VM

- **Preview deploy: `dpl_H6QcC9MNtEwxNfnKPTtCcrNXHXfW` — READY.**
  URL: https://findle-global-mdvm1o3nu-findleai.vercel.app (17 files uploaded, 417 reused).
- Preview curl evidence (Nov 10): `/` → 200; `/crm` → **308 → /admin/crm**; `/admin/crm`
  (anon) → **307 → /admin/login**. Middleware + redirect live on preview.
- Local curl evidence (identical production build, `scripts/check-crm-auth.py`):
  `/crm` → 308 → /admin/crm; `/admin/crm` anon → 307 → /admin/login;
  `/admin/crm` with a real cookie session → **200, 21,329 bytes, H1 "CRM — Leads" + "Release 2" in HTML**.
- Local Playwright (`scripts/test-crm-r2.js`, synthetic admin + synthetic lead, both deleted after):
  **7/7 runnable checks pass, exit 2 = BLOCKED (environment).**
  Middleware accepts the cookie; SSR shell renders (H1 + "Release 2"); mobile 0px overflow.
- **Why the interactive checks cannot run from this VM (diagnosed, not a code defect):**
  This VM's Chromium cannot reach the public internet — `ERR_TUNNEL_CONNECTION_FAILED`
  on every attempt (default, env proxy, no-proxy). The CRM page's own auth guard
  (`supabase.auth.getUser()` → `router.push('/admin/login')`, the Release 1 pattern,
  also in add-listing/finance/explore) therefore redirects, because the token cannot be
  validated from Chromium. Server-side validation works fine (curl proves it). In a real
  browser with internet access the guard passes and the page loads — the Nov 6 admin-login
  fix was proven exactly that way.
- **Production deploy + `app/crm/page.tsx` deletion are HELD** until a real-browser
  verification passes. Do not deploy to production on the strength of this report alone.

## 8. What the parent needs to do next (browser task)

Against the preview URL above, signed in as an admin (synthetic admin or Sam's own sign-in):

1. Open `/admin/crm` — lead list renders (12 leads), stats row visible, "Release 2" label visible.
2. Click **Board** — 10 stage columns render; move a lead via its per-card stage select;
   confirm the stage persists (reload) and an activity row appears in its timeline.
3. Click a board card — detail panel opens (list view) with the activity timeline.
4. Open the **Sam Sharma** lead (Nov 10) — "Linked finance intros" section shows his test intro.
5. Set a next action + due date on a lead, save, reload — the columns persist.
6. Open `/crm` — lands on `/admin/crm`.
7. Mobile 390px — no horizontal overflow; board toggle visible.
8. If all pass: run `deploy.py` (production, no arguments), live-verify
   (`/admin/crm` 200, `/crm` 301, new data present), then delete `app/crm/page.tsx`
   and re-verify. If anything fails: stop, do not deploy to production.

## 9. Files changed (Release 2 only)

- NEW: `supabase/migrations/006_crm_release_2.sql`, `lib/crm-notes.ts`,
  `crm_reminder.py`, `tests/crm-backfill.test.ts`, `tests/crm-reminder.test.py`,
  `scripts/test-crm-r2.js`, `scripts/check-crm-auth.py`,
  `crm-release-2/backfill.py`, `crm-release-2/backfill-report.json`, this report.
- MODIFIED: `app/admin/crm/page.tsx` (rewrite), `next.config.ts` (redirect only).
- NOT TOUCHED: NovaCRM, the 500-contact workbook, any lead row/note, `app/crm/page.tsx`
  (deletion pending §8), production deploy (unchanged: `dpl_EZQUkDP93pkCsfCwajbBxDryXC2Q`).
- Commission scan on changed files: **0 hits**.

## 10. Housekeeping notes

- `scripts/test-crm-r2.js` is runnable where Chromium has internet access; on this VM it
  exits 2 with the BLOCKED explanation. It creates + deletes its own synthetic admin + lead.
- Orphaned `next-server` processes survive SIGTERM to their `npx` parent — kill the
  `next-server` PID itself (the script now spawns detached + kills the process group).
- One retry was needed on `npm run build` for the known transient Turbopack font error.
