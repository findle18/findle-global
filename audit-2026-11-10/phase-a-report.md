# Findle rectification — Phase A (shared foundations) — completion report

**Date:** 2026-11-10 · **Repo:** `/home/hatch/workspace/findle-site`
**Branch:** `uzi/audit-fixes-2026-11-03` · **Status:** implementation complete,
migration 007 **applied**, build green, suite at known baseline. **No deploy
run** (never ran `deploy.py`; no preview deploy in this phase).

## What was built

### 1. Canonical project ID resolver (§4) — `lib/project-resolver.ts` (new)
- `parseProjectId` — kinds `c21` / `bare-uuid` / `slug` / `demo` / `unknown`;
  UUIDs lower-cased for lookup, case preserved where required. Demo ids are
  a labelled namespace, never a project.
- `canonicalRouteId` / `routeIdForUuid` / `bareUuidFor`, `normalizeCompareIds`
  (order preserved, dedupe by canonical identity, max 3 = `COMPARE_MAX`,
  invalid/demo reported not dropped), `compareUrl` (only normalized ids
  emitted — no placeholder strings), `findDemoListing`,
  `resolveProjectRow` / `resolveCompareSelection` (UUID forms by `id`, slugs
  by `slug`, **only against `c21_portal_listings`**; the legacy `projects`
  table — 0 rows live — is never consulted).
- Wired at every boundary: `/compare`, comparison tool, `ComparePanel`,
  `DirectoryInteractive`, My Move, detail-page compare link, finance
  prefill (`/finance/test-my-purchase`), My Move favourites hydration,
  `/api/save-home` (UUID forms canonicalized to the bare UUID on POST/DELETE
  so one project saved from two surfaces is one row; unknown ids rejected
  with the resolver's explanation; demo/slug ids pass through).
- My Move favourites (L05): guest ids-only saves are hydrated to
  title + slug + image from `c21_portal_listings`; a saved home renders as
  a link to its detail page when a slug exists; an unresolvable id keeps its
  stored title and is never dropped or given an invented title.
- `/api/ask` and `/api/chat` take natural-language queries, not project ids,
  and already read `c21_portal_listings` directly — no id-form boundary to
  resolve there. Shared matching policy (S02/S04) is Phase B work.
- Legacy-table switch: all 22 `app/developers/*/page.tsx` + homepage now read
  `c21_portal_listings` only via new `lib/developer-listings.ts`. Zero
  remaining `from('projects')` reads in `app/` or `lib/`. L01: Tridel link
  corrected to `/developers/tridel` + permanent redirect from
  `/developers/tridel-homes` in `next.config.ts`.

### 2. Normalized facts (§5) — `lib/normalized-project.ts` (new)
- `Knowledge<T>` (`known` / `unknown` / `not_applicable` + `Provenance
  {sourceRef, sourceDate, checkedAt, method}`), `NormalizedPriceBasis`
  (`net_of_rebate` / `hst_included` / `hst_extra` / `unknown`) with
  bridges to `lib/finance.ts` PriceBasis. `buyerAssumption()` labels
  buyer-entered values as never builder-verified.
- `normalizeProjectRow()` maps `c21_portal_listings` rows (price, basis —
  typed `price_basis` column wins, else price-text parse — beds/sqft,
  deposits via `parseDepositLines`, status + `statusKind`, geo, ownership).
  Unknown source → `unknown` state; known $0 stays distinct from
  unpublished; raw wording preserved in `rawText`. Per-field source dates
  stay null — **data-verification-pending** (DB cannot yet carry provenance;
  adapter-only).

### 3. Shared calculation contract (§6 engine half)
- `lib/finance-engine.ts` (ENGINE_VERSION 1.0.0 → **1.1.0**): deposit
  segment parser handles `K` notation (`$10K` = $10,000), `+`-separated
  multi-instalment segments, `$X × N` expansion (max 24 repeats;
  unparseable part fails the segment, never drops an instalment). A day in
  a multi-instalment segment is the schedule SPAN — drafts get
  `dueDays: null` with label "Within N days of signing — exact day per
  instalment not published". **Residual plug guarded:** only diffs ≤ $1.00
  are plugged; larger diffs are flagged in warnings, instalments kept as
  listed (kills the $99,990 NGT plug). Stated-total-only plans (Rolling
  Woods shape) emit one undated milestone for the full stated total.
  Supplements are filtered out of schedules and exposed as
  `DepositMilestonesResult.supplements`. Undated unpaid deposits are
  subtracted from the closing-row running balance with an explicit warning
  (fixes the $100K overstatement for undated milestones).
- `lib/deposits.ts`: range totals are never scalars (`effectiveTotal =
  range ? null : total`); `Additional $<n>` lines become `kind:
  'supplement'` with `appliesTo` (e.g. "lots 2–21"), never a peer plan.
- Detail-page `MortgageCalculator` now uses `monthlyMortgagePaymentCents`
  from `lib/finance.ts` (Canadian semi-annual compounding) — the
  $4,121.43/mo monthly-compounding figure is gone.

### 4. Versioned finance-plan snapshots (§9) — `app/components/finance/finance-ui.ts`
- `DRAFT_VERSION` 1 → **2**; `PLAN_SCHEMA_VERSION = 2`. Drafts carry
  `snapshotVersion`, `planUpdatedAt`, `sourceSnapshot` (project id/title,
  price text/cents/basis, deposit plan labels, fetchedAt, engine/rules
  versions). `parseDraft` / `readDraftWithStatus` / `readDraft` migrate
  v1 → v2 non-destructively (every v1 field preserved); unsupported/corrupt
  drafts return `draft: null` WITH `rawForExport` + warning — never
  silently cleared. `sanitizeDraftNumbers` nulls bad/negative money fields,
  never throws.
- **F05 gating — `applyPrefillToDraft`:** same project → buyer price /
  basis / priceSource / unitLabel / selectedDepositPlan PRESERVED; only
  genuinely absent fields filled (no price → listing price; basis unknown →
  listed basis); deposit plans refresh but selection stays. Different
  project (or `{force: true}` for an explicit buyer action) → full prefill
  as before. `buildSourceSnapshot` / `buildPlanSnapshot` keep raw `inputs`
  separate from recalculated `results` (schemaVersion, canonical project
  id `c21-<uuid>`, engine/rules versions, snapshotHash, sourceSnapshot).
  `savePlanToApi` stamps `snapshotMeta` into stored inputs.
  `lib/finance-store.ts` validates `inputs.snapshotMeta` when present
  (object, schemaVersion 1 or 2; payloads without it still accepted).
- Ownership: `/api/finance/plans` enforces ownership server-side via
  Bearer JWT (`requireUser` → `sb.auth.getUser()` → `user.id`); no
  client-supplied account ID is accepted — verified, no change needed.
- `MyFinancePlan.tsx` + `SavedPlans.tsx`: opening a saved API plan now
  writes `draftFromApiPlan(plan)` into the guest draft before navigating,
  so the flow reopens exactly what was saved. Server prefill in
  `app/finance/test-my-purchase/page.tsx` resolves via the resolver
  (c21- / bare-UUID / slug).

### 5. Migration 007 (§22) — **applied**
- `supabase/migrations/007_phase_a_snapshots.sql` (additive + idempotent):
  backup table `finance_plans_backup_20261110` (copy first); nullable
  `schema_version integer`, `engine_version text`, `source_snapshot jsonb`
  on `finance_plans` + comments; backfill derives metadata from `inputs`
  only, never rewrites inputs/snapshot/checklist JSON; new empty
  `project_aliases` table (alias PK, `canonical_id uuid` FK to
  `c21_portal_listings(id)` ON DELETE CASCADE, kind check, index, RLS
  select-all policy); rollback note in header.
- Dry-run record: `supabase/migrations/007_phase_a_snapshots.dry-run.md`.
  Pre-apply: `finance_plans` 0 rows, 0 snapshot columns, no
  `project_aliases`, no backup table, `c21_portal_listings` 758, legacy
  `projects` 0. **Applied 2026-11-10** via `python3 phase_a_dry_run.py
  --apply` (Supabase Management API, no error). Post-apply: 3 snapshot
  columns present, `project_aliases` exists (0 rows), backup table exists
  (0 rows), `finance_plans` still 0 rows. Idempotency verified by a second
  apply with identical counts.

## F05 gating evidence (before / after)
- **Before:** "Open this plan" → `?project=` → server prefill →
  `applyPrefillToDraft` unconditionally overwrote buyer price/basis and
  cleared the collection (`finance-ui.ts:387`), then autosave persisted it.
- **After:** the same-project path preserves every buyer-entered field and
  the selected collection; only genuinely absent fields are filled; a late
  project fetch cannot reset buyer values (tests T05/T06 below). The
  "update to current listing price" UI for a genuine change is still to be
  built — gating exposes `{force: true}` for it.

## Fixture outputs (all verified in `tests/phase-a.test.ts`, 34 tests)
- **Mortgage:** $639,992 @ 5%/6%/7% (25yr) = **$3,722.23 / $4,094.71 /
  $4,482.60**; $720,000 @ 4.79%/25yr Canadian semi-annual = **$4,101.90/mo**
  (old detail-page monthly compounding: $4,121.43, +$19.53).
- **Fixture A** ($799,990 net, 20% down $159,998, $100,000 deposit, FTB,
  $2,000 legal, $9,605 dev, $5,000 reserve): closing costs **$20,079.80**;
  total purchase cash **$180,077.80** excl. reserve / **$185,077.80** with
  reserve; closing-day cash **$80,077.80**; remaining down $59,998.
  (LTT $12,474.80 − FTB $4,000 = $8,474.80.)
- **Fixture B:** remaining cash **$80,077.80**, deposit counted once.
- **Deposit parser:** NGT 30' parses as its real 6-instalment schedule
  [10K, 15K, 15K, 20K, 20K, 20K] totalling $100K with **no $99,990
  warning**; NGT 37' 6-instalment totalling $120K; lone "$10K at signing"
  = $10,000; cumulative top-ups 5%→10%→15% of $800K = $40K × 3; large
  residual gap flagged, not plugged; Rolling Woods $80,000 undated
  milestone; Five Oaks ranges null + supplement $25,000 (lots 2–21).
  Navera Legacy 14-instalment $120,000 schedule parses exactly (regression
  anchor).
- **Snapshots:** T05 $799,990 + net basis + collection survives reopening
  with identical snapshot hash; T06 late fetch preserves values, genuine
  project change replaces them, absent fields still filled; T07 v1
  migration (migratedFrom 1, values preserved), unsupported/corrupt drafts
  kept for recovery, guest/account conflict (account plan restores its own
  values, guest draft untouched until explicit open), `snapshotMeta`
  validation, `buildPlanSnapshot` inputs/results separation + re-run
  reproduces planned down.

## Verification
- `npx tsc --noEmit`: **clean**.
- `npm run build` (production): **passed first attempt** (no Turbopack
  font error this time).
- Full suite (final run 2026-11-10 ~19:30 EST): **198 passed / 25 skipped /
  7 failed (230 total)** — the 7 failures are exactly the known baseline 7
  (DUP-001b Classic Drive Brampton pricing conflict; FND-002 671 rows
  outside selling_status enum; FND-005a 59 raw unformatted prices;
  FND-005f 12 rows without images; FND-005f 740/758 rows without
  coordinates; price sanity 11 unparseable non-TBA prices; finance-
  integration stale sender assertion expecting the pre-Nov-9 sender).
  Preflight baseline was 164 passed / 25 skipped / 7 failed (196 total);
  +34 new Phase A tests, all passing.
- **Not touched** (hard limits): `app/admin/crm`, `lib/crm-notes.ts`,
  migration 006, `crm_reminder.py`, the `/crm` redirect in
  `next.config.ts`, `/redesign-preview`, `/FindleFinance` (stays as-is).
  Nothing committed, reset, stashed or discarded. No deploy run.

## Deliberately left for Phase B / recorded as pending
- Deposit calendar UI, unknown-value labelling, scenario language,
  checklist integrity (F06), F01 total-down-payment field on the
  cash-needed tool (engine already has `plannedDownCents`; fixtures prove
  it — the tool UI itself was not changed), F03 incomplete-total
  qualifiers, F04 scenario labels/time buckets, S01 featured-strip
  filtering, S02/S04 shared matching policy, L04 label fixes, cooling-off
  guide correction (HCRA freehold period starts Jan 1, 2028 — needs
  counsel-reviewed, date-qualified wording), the "update to current
  listing price" before/after offer UI (gating has `{force: true}` for it;
  no UI built yet).
- **Data-verification-pending:** per-field provenance (source dates,
  verifier) stays adapter-only — the DB cannot yet carry it; nothing
  invented. Classic Drive Brampton conflicting-price pair and Maya Towns
  vs Maya Urban Towns identity questions are NOT merged (S03).
- **Not resolved, needs a live browser (out of scope for this subagent):**
  rapid directory-filter race (S01 sub-item); live verification of the
  fixed compare links / guest save round-trip / VIP submit / save-home
  canonicalization in a real browser (Phase E).
