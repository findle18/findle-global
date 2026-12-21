# Findle CRM — Release 2 Build Plan

**Status:** Plan complete, awaiting Sam's go-ahead to build.
**Decision behind it:** Sam chose Nov 10, 2026 — let NovaCRM lapse Dec 1, build up the Findle CRM instead.
**Working files:** `~/workspace/findle-site/` (branch `uzi/audit-fixes-2026-11-03`, working-tree deploys via `deploy.py`).

## 1. Audit — verified Nov 10, 2026 (read-only)

**What exists today — `/admin/crm` (Release 1, live, admin-gated via `isAdmin` / `app_metadata.role = 'admin'`):**
- Lead list + search, 10 pipeline stages, duplicate detection by email, stats row.
- Lead detail: stage/status update, dated notes, next action + due date, assigned agent + follow-up task, consent record, linked service requests, CSV export.
- Legacy `/crm` (dark "LEAD_ROUTING_MATRIX" page) still live — a second surface for the same leads.

**Verified gaps (from live schema + code, not assumptions):**
- `leads` has 18 columns. There is **no** `next_action`, `next_action_due`, `assigned_agent`, `follow_up_task`, `budget`, `areas`, `financing`, `requested_action` or `campaign` column — the CRM stores all of these as parsed lines inside the `notes` text field. Fragile: one bad note edit can break parsing, and "what's due today" cannot be queried.
- No follow-up reminders anywhere. No activity timeline (stage changes are not logged). No Finance intros in the CRM (they live only in `/admin/finance`).
- No CRM tests exist (`tests/` has api-contract, db-integrity, finance-* only).
- RLS on `leads` (verified live): `anon_insert_leads` (INSERT, public), `own_read_leads` (SELECT, authenticated), `own_update_leads` (UPDATE, authenticated). New columns are covered by the existing UPDATE policy automatically — no policy change needed for the migration. (Code comments call them `auth_read_leads`/`auth_update_leads` — actual names are `own_*`; doc drift only.)
- `finance_intro_requests` has 19 columns (no `project_reference` — project link is via `plan_id`). The existing `GET /api/admin/finance` (service-role, admin-only, 30/min rate limit) already returns intros with contact fields + service/property type + consent + status, limit 50, no financial values. **Reuse it — no new API route needed for the merge.**
- `next.config.ts` `redirects()` already has the pattern (`/listings` → `/directory`, permanent). `/crm` → `/admin/crm` follows it exactly.
- **Backfill size is tiny:** 12 leads total. 8 have notes. Of those: 8 carry a `[Task]` line, 2 carry `Requested action:`, 0 carry `Next:`, `Agent:`, `Budget:`, `Areas:`, `Financing:` or `Campaign:` lines. The migration backfills at most 8 rows.

## 2. Scope — Release 2 (5 items, in build order)

1. **Real columns (migration `006_crm_release_2.sql`).** Add to `leads`: `next_action text`, `next_action_due date`, `assigned_agent text`, `follow_up_task text`, `budget text`, `areas text`, `financing text`, `requested_action text`, `campaign text`. New table `lead_activity` (id, lead_id FK → leads, actor, action, detail, created_at) with RLS (authenticated SELECT + INSERT; app gates by `isAdmin`, same pattern as `leads`). CRM reads/writes the new columns; the notes-parsing functions stay as a read fallback for legacy lines until the backfill is verified, then the write path moves to columns.
2. **Daily follow-up reminder (new cron + script).** `~/workspace/findle-site/crm_reminder.py`, cron `findle-crm-followup-reminder`. Reads only. Emails Sam (realty@) each morning with next actions due today or overdue. No DB writes.
3. **Finance intros in the CRM.** `/admin/crm` fetches `GET /api/admin/finance` (existing route) and shows intro requests linked to the selected lead by email, beside the existing linked service requests. Read-only display; full detail stays in `/admin/finance`.
4. **Kanban board + activity timeline.** Board view toggle in `/admin/crm` (columns = the 10 stages; per-card stage select reusing the existing save path; click a card to open the detail panel). Timeline panel in the detail view, fed by `lead_activity` — one row written per save action (stage/status/note/next-action/agent-task). No backfill of history; history stays in `notes`.
5. **Retire legacy `/crm`.** Add `{ source: '/crm', destination: '/admin/crm', permanent: true }` (+ `/crm/:path*`) to `next.config.ts` redirects; delete `app/crm/page.tsx` after the redirect is verified on preview.

## 3. Migration statement — stated separately (DB-write behaviour)

- **What it does:** Adds 9 columns to `leads` + creates `lead_activity`. One-off backfill script copies parsed values out of `notes` lines into the new columns, using the exact regexes the CRM already uses (`parseNextAction`, `parseField`, `parseTask`).
- **What will be auto-changed:** At most 8 rows get new-column values (see counts above). The `notes` column itself is **never modified** by the backfill.
- **What will be flagged, never auto-changed:** Any notes line that does not parse cleanly is reported (count + lead id) and left untouched; no lead row and no note is ever deleted.
- **What it does NOT do:** No rows deleted, no prices/statuses changed, no commission/co-op content anywhere.
- **Rollback:** Before go-live, drop the added columns + `lead_activity`. After go-live, rollback is a code revert; columns stay (harmless).
- **Verification:** Column list re-read from the live schema + row counts before/after backfill, recorded in the completion note.

## 4. Cron statement — stated separately (scheduled behaviour)

- **Job:** `findle-crm-followup-reminder`, **daily 09:00 America/Toronto**, starting the morning after deploy.
- **Scope:** Reads `leads` only. Selects rows where `next_action_due <= today` AND stage/status is not Closed. Sends **one** email per run to **realty@samsharma.homes only**, listing at most 50 due/overdue items (then "and N more"). **Silent when nothing is due** (same pattern as `lead-notify.py`).
- **Rotation limit:** One run per day; one email per run; no re-send of the same item within the same day (the run happens once, so no duplicate risk).
- **What will be auto-changed:** **Nothing.** The script writes nothing to the database — read + email only.
- **What will be flagged:** Due-today and overdue next actions, listed in the email with lead name, property, action and due date. No auto-escalation, no auto-stage-change, no messages to leads.
- **Failure mode:** If the script errors, the cron reports the failure; the next day's run still fires. No retries that re-send.

## 5. Tests, deploy, verification (same discipline as every Findle change)

- **Tests (new):** `tests/crm-backfill.test.ts` (notes → columns parser against the 8 real shapes), `tests/crm-reminder.test.py` (due/overdue selection incl. Closed exclusion + 50-cap), kanban stage-map unit test. Full suite run: known baseline is 6 db-integrity failures (pre-existing intentional data failures) + 1 stale finance-integration assertion (Nov 9 sender switch) — both documented, not blocking.
- **Build:** `tsc` clean + production build exit 0, local Playwright pass on `/admin/crm` (desktop + 390px), commission scan 0 hits on changed files.
- **Deploy:** preview first (`deploy-preview.py`), verify in a real browser against the identical local production build (VM cannot render live URLs), then production `deploy.py`, then live verify: `/admin/crm` 200 + board toggle + finance intros visible + `/crm` 301 → `/admin/crm` + reminder cron's first dry run output.
- **Audit → approval → build → deploy → live verification.** No audit-fix-deploy single push.

## 6. Out of scope for Release 2 (not built, not promised)

- NovaCRM anything (lapsing Dec 1 — no export/sync built unless Sam asks separately; note: its 760 contacts + 356 follow-ups live only there today).
- Importing the 500-contact lead-follow-up workbook into Findle leads (separate data decision + approval).
- Team roles/multi-user, lead scoring, bulk actions, WhatsApp/call logging, email templates, drag-and-drop (board uses click + select in R2).
