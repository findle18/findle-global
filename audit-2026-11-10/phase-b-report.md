# Findle rectification — Phase B (decision-critical defects, §§6–11) — completion report

**Date:** 2026-11-10 (evening) · **Repo:** `/home/hatch/workspace/findle-site`
**Branch:** `uzi/audit-fixes-2026-11-03` · **Status:** implementation complete,
**no deploy run** (never ran `deploy.py` / `deploy-preview.py`; nothing
deployed). No new DB migration (none needed). Nothing committed, reset,
stashed or discarded — the pre-existing uncommitted tree was left untouched
apart from the three edits below.

## 0. Starting state, as found

Phase A complete per `phase-a-report.md` (canonical resolver, normalized
facts, shared engine v1.2.0, snapshots, migration 007 applied). Phase B
engine + UI was already in the tree. `tests/phase-b.test.ts` (T05–T16)
stood at **39 passed / 2 failed (41 tests)** when this phase started —
not 101/103; the 101/103 figure in the handoff does not match any count
observed in this tree (the file holds 41 tests; the full suite held 299).
The two failures were exactly the ones assigned: T09 and T12.

## 1. The two failing tests — root causes and fixes

### T09 — plan report omitted the RESERVE_DEFINITION string

**Root cause:** `buildPlanReport` hand-wrote a paraphrase instead of using
the canonical constant. The report line read
`- Reserve definition: money you set aside and do not spend at closing. …`
while `RESERVE_DEFINITION` (`lib/cash-needed.ts:40`) reads
`Reserve: money you set aside and do not spend at closing. …` — the
prefix differs (`Reserve definition:` vs `Reserve:`), so
`expect(report).toContain(RESERVE_DEFINITION)` failed even though the
report carried the same meaning. The tool (`CashNeededCalculator.tsx:515,
718`) already used the constant; only the report builder did not.

**Fix** — `app/components/finance/finance-ui.ts`:
- Line 32: `import { RESERVE_DEFINITION } from '../../../lib/cash-needed';`
  (no import cycle: `lib/cash-needed.ts` imports `lib/finance-engine` and
  `lib/finance`, never `finance-ui`).
- Lines 1134–1138: the report line is now `L.push('- ' + RESERVE_DEFINITION);`
  with a comment naming the mismatch. The line stays unconditional, as
  before — every plan report carries the single reserve definition, and
  the tool, wizard results, saved plan and report now share one string.

### T12 — supplement `appliesTo` came back as `'lots 2–21,'`

**Root cause:** the lot-range capture in the supplement branch,
`/on\s+(lots?\s+[\d,\s–-]+)/i`, includes `,` in its character class, so
the source line `Additional $25,000 on lots 2–21, payable at 365 days`
captured the comma that introduces the next clause. The parser trimmed
whitespace but never trailing punctuation.

**Fix** — `lib/deposits.ts:301`:
`appliesTo: lots ? lots[1].trim().replace(/[,.\s]+$/, '') : null,`
with a comment naming the cause. The trim is at the parser (the root
cause); `lib/finance-engine.ts:488` only passes `appliesTo` through, so
no engine change was needed. `buildDepositMilestones` now also reports
`supplements[0].appliesTo === 'lots 2–21'`.

### Bonus fix found while verifying: pre-existing tsc error

`npx tsc --noEmit` reported one error, `tests/phase-b.test.ts:237`:
`Type 'FinancePlanSnapshot' is not assignable to type
'Record<string, unknown>'` — `ApiPlan.snapshot` is the loose JSON wire
type, but `buildPlanSnapshot` returns the typed snapshot, which had no
index signature. **Proven pre-existing, not caused by this phase's
edits:** reverting all three edits above and re-running tsc produced the
identical single error; restoring the edits kept it identical.

**Fix** — `app/components/finance/finance-ui.ts:886`: added
`[key: string]: unknown;` to `FinancePlanSnapshot`, with a comment. The
snapshot is a JSON record by nature (stored in the
`finance_plans.source_snapshot` jsonb column, round-tripped through the
API as `Record<string, unknown>`), so the index signature documents the
real shape rather than weakening any consumer. All fields are assignable
to `unknown`, so no other type changed. **tsc is now clean (0 errors).**

## 2. Phase B UI wiring — verified, no fixes needed

Each item below was read in the tree and checked against its engine
behaviour. Nothing was missing or broken, so no UI code was changed.

- **F01 total-down-payment field** —
  `app/tools/pre-construction-cash-needed/CashNeededCalculator.tsx`:
  the `plannedDown` state (line 75) renders as the "Planned total
  down payment" field (`id="cn-down"`, ~line 290) with a "Use 20% of the
  price" shortcut, feeds `plannedDownCents` into `calculateCashNeeded`
  (line 110), and the worked example loads `$159,998` (line 139). The
  results section credits deposits against it and shows the remaining
  down payment (lines 547–685).
- **Deposit calendar + ICS export** —
  `app/tools/deposit-schedule/page.tsx`: renders "Your payment calendar"
  from dated milestones (calendar days from the signing date, §8 fixture
  in the file header), and `downloadIcs` (lines 133–144) builds the file
  with `buildDepositCalendarIcs` and downloads
  `findle-deposit-calendar.ics`; the button is disabled/titled when there
  are no dated events ("event-based milestones without dates are
  excluded, never invented").
- **Scenario labels (F04)** — `app/components/finance/ClosingShieldView.tsx`:
  the "Monthly budget not entered." banner renders when no budget is set
  (lines 85–87), and the engine guarantees it: `closingShield`
  (`lib/finance-engine.ts:1655–1690`) returns `budgetLabel =
  'Monthly budget not entered'` and status `'information-missing'`
  (never `'within-budget'`) whenever `budgetCents === null`; `'within-budget'`
  requires an entered budget and a monthly figure at or below it. The
  "Within budget" label in the view's status map is therefore only ever
  reached on a genuine budget comparison. Fixture evidence in §3 below.
- **F06 self-reported-only checklist** —
  `app/components/finance/MyFinancePlan.tsx` + `finance-ui.ts:68–106`:
  `ChecklistState = 'todo' | 'self'` only; `cycleChecklistState` toggles
  to-do ↔ done (self-reported); `normalizeChecklistState` demotes any
  stored legacy `'confirmed'` to `'self'`; the UI carries the
  "Self-reported only — … No item on this list is confirmed by a
  professional." disclaimer (MyFinancePlan lines 272, 376). The
  `confirmation` field exists only for a future authorized
  professional/team action; no buyer UI sets it.
- **"Listing price has changed" update offer** —
  `app/components/finance/TestMyPurchaseFlow.tsx:355–359, 657–689` with
  `listingPriceUpdateOffer` / `applyListingPriceUpdate`
  (`finance-ui.ts:630–665`): the offer appears only for the same project
  whose snapshot price differs from the current listing price, shows the
  before/after amounts, and offers "Update my price to $X" (price only —
  basis, collection, rate and all other inputs preserved; snapshot
  refreshed so the offer does not reappear) vs "Keep my price". The
  price is never silently replaced.
- **F03 "Incomplete estimate" badges** —
  `app/components/finance/FinanceResults.tsx:190, 259`: the badge
  ("Incomplete estimate — excludes: …") renders directly beneath each
  primary total figure it qualifies and beside "Cash due on the actual
  closing day", not only in a banner or warnings list. The same qualifier
  is carried into the plan report (`finance-ui.ts`, "Key results").
- **TestMyPurchaseFlow lines ~772/784 `'confirmed'` values**: confirmed
  to be DATE certainty — "Occupancy date certainty" and "Final closing
  date certainty" selects (`confirmed` / `estimated` / `unknown`) — not
  checklist state. Left untouched, as instructed.
- **"Four steps" copy**: re-verified with a case-insensitive grep over
  `app/`, `lib/`, `public/` and `tests/` — **zero matches**. The wizard
  copy is three steps throughout.

## 3. Fixture outputs (actual outputs, run 2026-11-10 ~20:01 EST)

Engine v1.2.0. All values below were printed by executing the code
(temporary vitest dump, deleted after the run), and each is also asserted
in `tests/phase-b.test.ts`.

### Cash — fixture A (audit §08: $799,990 net · 20% down · $100,000 deposit · FTB · $2,000 legal · $9,605 dev · $5,000 reserve)

| Output | Value |
|---|---|
| Planned down payment | $159,998.00 |
| Deposits paid / future / total | $100,000.00 / $0.00 / $100,000.00 |
| Remaining down payment at closing | $59,998.00 |
| Closing costs (LTT $12,474.80 − FTB $4,000 = $8,474.80 + legal $2,000 + dev $9,605) | $20,079.80 |
| Total planned purchase cash (excl. reserve) | $180,077.80 |
| Cash still to pay from today | $80,077.80 |
| Cash due on the actual closing day | $80,077.80 |
| Reserve (earmarked, not spendable) | $5,000.00 |
| Cash to plan for, reserve included | $185,077.80 |
| Deposit conflict / incomplete total | false / false |

Fixture A identity check: total purchase cash == planned down +
closing costs ($159,998 + $20,079.80), and ≠ planned down + deposit +
closing costs — the $100,000 deposit is counted **once**.

### Cash — fixture B (same inputs; the deposit-once assertion)

Remaining cash **$80,077.80** with the deposit counted once
(`totalPurchaseCash ≠ plannedDown + $100,000 deposit + closingCosts`).

Contradictory-inputs guard (planned down $80,000 vs $100,000 paid +
$10,000 future deposits): `depositConflict = true`, excess **$30,000.00**,
remaining down floored at **$0.00**, closing-day cash **$20,079.80**
(closing costs only — never negative, excess never shown as a refund),
total purchase cash **$100,079.80**.

### Deposit calendar — §8 fixture ($1,000,000, signed 2026-11-10)

Total **$200,000.00** (20%):

| Due | Amount | Label |
|---|---|---|
| 2026-11-10 | $5,000.00 | At signing |
| 2026-12-10 | $45,000.00 | 30 days (top-up to 5%) |
| 2027-03-10 | $50,000.00 | 120 days |
| 2027-07-08 | $50,000.00 | 240 days |
| (undated) | $50,000.00 | 5% on occupancy — event, never dated |

Calendar-day offsets resolve exactly (`addCalendarDays`: +30 →
2026-12-10, +120 → 2027-03-10, +240 → 2027-07-08; DST cannot shift
them). The ICS export carries the four dated events as
`DTSTART;VALUE=DATE:` (no time-of-day, no `TZID`), payee line
"Cheques payable to: ESTATES OF NORTHGATE INC.", and **no** occupancy
event. Empty dated set → `buildDepositCalendarIcs` returns `null`; a
missing payee stays missing (no payee line invented).

### Mortgage — $639,992, 25yr, Canadian semi-annual compounding

| Rate | Monthly mortgage | + $850 assumed monthly costs |
|---|---|---|
| 5% | $3,722.23 | $4,572.23 |
| 6% | $4,094.71 | $4,944.71 |
| 7% | $4,482.60 | $5,332.60 |

$720,000 @ 4.79% / 25yr = **$4,101.90/mo**. Rate-rise scenarios reuse
the same mortgage and $850 costs (rate +1pp → $4,944.71/mo, +2pp →
$5,332.60/mo; additional closing cash unchanged). Appraisal gaps under
the explicitly illustrative 80% funding cap: −5% → **$31,999.60**,
−10% → **$63,999.20**, each labelled "ILLUSTRATIVE 80% funding cap …
This is not a lender commitment."

### Five Oaks supplement (T12, post-fix)

`parseDepositLines` on the Five Oaks lines: 2 schedules (Towns
`$80,000–$110,000`, Singles `$145,000–$170,000`) with `total: null`
(ranges never become scalars); 1 supplement, total **$25,000**,
`appliesTo: "lots 2–21"` (trailing comma gone). `buildDepositMilestones`
reports the supplement separately and never in any total; selecting the
supplement label yields no plan; selecting one collection applies only
that schedule.

### Shield with no budget (T15, post-fix verification)

All 7 scenarios carry `budgetLabel: 'Monthly budget not entered'` and
none has status `'within-budget'` (appraisal scenarios are
`'review-needed'` on the funding gap, the rest
`'information-missing'`). With a $5,000 budget against a $4,572.23
monthly figure, rate +1pp is `'within-budget'` /
'Within your monthly budget'; with a $4,000 budget it is
`'review-needed'` / 'Above your monthly budget'.

## 4. Verification evidence

- `npx vitest run tests/phase-b.test.ts`: **41 passed / 0 failed**
  (was 39 passed / 2 failed at phase start; T09 + T12 fixed).
- `npx tsc --noEmit`: **clean, 0 errors** (1 pre-existing error at phase
  start, fixed as described in §1).
- `npm run build` (production): **passed, exit 0** — full route table
  emitted including `/finance`, `/tools/deposit-schedule`,
  `/tools/pre-construction-cash-needed`, `/tools/pre-construction-comparison`,
  `/projects/[slug]`, `/compare`, `/my-move`.
- Full suite `npx vitest run`: **267 passed / 25 skipped / 7 failed
  (299 total)**. The 7 failures are exactly the known baseline 7, all
  unchanged from Phase A:
  1. `db-integrity` DUP-001b — Classic Drive Brampton pricing conflict
  2. `db-integrity` FND-002 — 671 rows outside `selling_status` enum
  3. `db-integrity` FND-005a — 59 raw unformatted prices
  4. `db-integrity` FND-005f — 12 rows without images
  5. `db-integrity` FND-005f — 740/758 rows without coordinates
  6. `db-integrity` price sanity — 11 unparseable non-TBA prices
  7. `finance-integration` — stale sender assertion (expects the
     pre-Nov-9 sender)
  **Zero new failures.** (Phase A final was 198 passed / 25 skipped /
  7 failed of 230; the +69 tests are the Phase B T05–T16 file and the
  Phase B engine/UI tests already in the tree, all passing.)

## 5. Files changed (this phase only)

| File | Change |
|---|---|
| `lib/deposits.ts:298–301` | T12: strip trailing `, .` / whitespace from supplement `appliesTo` |
| `app/components/finance/finance-ui.ts:32` | T09: import `RESERVE_DEFINITION` from `lib/cash-needed` |
| `app/components/finance/finance-ui.ts:1134–1138` | T09: plan report uses the constant verbatim |
| `app/components/finance/finance-ui.ts:886` | tsc: index signature on `FinancePlanSnapshot` |

No other files were modified by this phase. The temporary fixture-dump
test (`tests/__phase-b-fixtures.tmp.test.ts`) was deleted after its run.
The two revert/restore copies used for the tsc pre-existence check lived
in `/tmp` only.

## 6. Deliberately left / still pending

- **Not touched (hard limits):** Findle CRM Release 2 (`app/admin/crm`,
  `lib/crm-notes.ts`, migration 006, `crm_reminder.py`, the `/crm`
  redirect in `next.config.ts`), `/FindleFinance`, `/redesign-preview`.
  No deploy run. No broker commission/co-op wording anywhere on the
  site (none added). No data invented; no records merged, deleted or
  rewritten; no new migration.
- **Cosmetic nit observed, NOT fixed** (out of the assigned scope, and
  the passing ICS test does not cover it): the ICS event description
  renders the payee as `… ESTATES OF NORTHGATE INC..` — a doubled
  period, because the payee string already ends in `.` and the template
  appends one (`lib/deposits.ts`, `buildDepositCalendarIcs`). One-line
  fix for a later pass if wanted; left alone here per the minimal-fix
  instruction.
- **Carried from Phase A (unchanged):** per-field provenance (source
  dates, verifier) stays adapter-only — the DB cannot yet carry it;
  Classic Drive Brampton conflicting-price pair and Maya Towns vs Maya
  Urban Towns identity questions NOT merged; cooling-off guide
  correction still needs counsel-reviewed, date-qualified wording
  (HCRA freehold period starts Jan 1, 2028); S01 featured-strip
  filtering, S02/S04 shared matching policy, L04 label fixes and the
  L03 journey unification remain Phase C / later work (Phase C is
  complete per the handoff — these items were not in its scope either,
  so they stay open for a future phase).
- **Not resolved, needs a live browser (out of scope for this
  subagent):** rapid directory-filter race; live verification of the
  fixed compare links / guest save round-trip / VIP submit / save-home
  canonicalization and of the Phase B UI in a real browser (Phase E).
- **Handoff-figure note:** the task brief's "101/103 pass" does not
  match this tree — `tests/phase-b.test.ts` holds 41 tests (39 passing
  at phase start, 41 now) and the full suite holds 299. All observed
  counts above are from runs in this phase.
