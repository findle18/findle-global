# Test-data process fix — 2026-11-10 (Phase E leak)

## What happened
- Phase E's §18 form-delivery test submitted a mortgage introduction through the
  NEW preview (https://findle-global-og4406mqx-findleai.vercel.app) with synthetic
  data ("Phase E Test", phase-e-intro-preview@example.invalid). The API returned
  201 and inserted a row into the LIVE `public.finance_intro_requests` table:
  id `48137e62-d775-4e23-b111-b5d176c0675d`, submission `phase-e-preview-001`,
  `status='received'`, created 15:27 EST.
- The 15-minute finance-intro cron picked it up and EMAILED it to the real
  Nidhi Sharma (nisharma@mortgagealliance.com) at 15:31 EST (Gmail
  `1a1c7283cdd57085`). The subject was marked `[TEST] ... please ignore`, so
  she can tell it is not real. The row flipped to `delivered`, so it will
  not re-send. The email itself cannot be unsent.
- Root cause: the test exercised the real delivery path against the live
  table. The preview deployment shares the production Supabase project, so a
  "preview" form submit is a LIVE database write — and any `received` intro
  is a LIVE email within 15 minutes.

## Cleanup (done 2026-11-10 ~15:35 EST, verified by re-query: 0 rows remain)
- Deleted 1 `finance_intro_requests` row: `48137e62` (the leaked intro).
- Deleted 7 `leads` rows ("Phase E Test", `@example.invalid`): `b2e1f28b`,
  `f95d5630`, `aef5b285`, `b8962099`, `b7334317`, `fc018390`, `5ac58b55`.
  (These were skipped by lead-notify's synthetic-email filter, so no alert
  emails fired — but they would have polluted the live CRM.)
- Deleted 5 `service_requests` rows (same tests): `26e1f2ca`, `6f037893`,
  `83b867ce`, `7c9c884e`, `53ee0060`.
- `finance_plans`: no test rows. No other live-table test rows from this
  program exist (checked all rows created after 20:00 UTC Nov 10).

## The rule from now on (also recorded in the findle_release_checks skill)
1. NEVER insert a test row into a live table with a status/shape a cron acts
   on. `finance_intro_requests` + `status='received'` = a real email to
   Nidhi within 15 minutes. `leads` rows are read by lead-notify unless the
   email is synthetic-skipped.
2. Test delivery paths with the script in dry-run (add a `--dry-run` flag to
   `finance_intro_delivery.py` if it lacks one), or against a separate test
   table with the same shape, or with a recipient/status the cron skips.
3. If a live-table test row is unavoidable, delete it in the SAME task run
   immediately after verification — never leave it for the next cron run.
4. Form tests against a preview must use a status the crons ignore, or the
   dry-run/test-table route above. A preview submit is a live DB write.

## Open follow-ups
- Phase E was stopped mid-run: its `release-candidate.md` and
  `phase-e-report.md` exist on disk but are UNVERIFIED (the worker was
  closed before delivering). Its §7 evidence cites the now-deleted intro
  row `48137e62` — that evidence must be re-run under the new safe process
  before the release candidate is presented to Sam.
- The new preview deploy `dpl_HgrKrMzf8kUkAt1xUSCuGW1x9n8k`
  (https://findle-global-og4406mqx-findleai.vercel.app) is live (home 200,
  /crm 308). It is NOT production; production is still
  `dpl_EZQUkDP93pkCsfCwajbBxDryXC2Q`.
- Consider telling Nidhi the test email was Uzi's (Sam's call — do not
  message her without his say-so).
