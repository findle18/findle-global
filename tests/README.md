# Findle.global — Test infrastructure (QA Stage 3)

Test + CI files only. No application code was touched by this workstream.

## Run

```bash
npm run build            # required first: E2E serves the production build
npx vitest run           # Vitest: tests/*.test.ts (until `npm test` lands)
npm run test:e2e         # Playwright E2E, local server on port 3100
```

`npm test` does not exist yet — the finance agent owns adding the Vitest
`"test"` script (and `tests/finance.test.ts`, which this workstream must not
overwrite). CI (`.github/workflows/ci.yml`) calls `npm test` and will fail
with "Missing script" until that lands.

## Suites

| File | What it does | Needs |
| --- | --- | --- |
| `tests/api-contract.test.ts` | /api/cost-estimate, /api/service-request, /api/places, /api/geo against the local server | Local server on :3100 (skips if unreachable) |
| `tests/db-integrity.test.ts` | Read-only SELECTs on `c21_portal_listings` via anon key | `.env.local` (skips without it; CI needs the two Supabase secrets) |
| `e2e/journey-a.spec.ts` | Buyer journey, mobile 390px | Local production build |
| `e2e/journey-c.spec.ts` | VIP registration (render + validate only) | Local production build |
| `e2e/journey-d.spec.ts` | Guest save persistence + sign-in rejection | Local production build |
| `e2e/a11y.spec.ts` | axe-core on /, /directory, detail, /ask, /my-move | Local production build; writes `e2e/a11y-violations.json` |

## Deliberate skips (safety — local server talks to LIVE Supabase)

- **VIP submit (journey-c):** VipModal now submits via POST /api/vip-lead
  (server-side consent gate, 2026-11-05 fix), but the local server still
  talks to the LIVE Supabase `leads` table. No local DB path exists.
  Submit step is `test.skip`; the 400 paths are covered in api-contract.
- **Service-request duplicate 409 + valid POST (api-contract):** would insert
  a live lead. 409 needs a pre-existing recent lead; a read-only probe on
  2026-11-05 found none.
- **Compare step (journey-a):** the /compare table is client-side fetched
  from Supabase; this sandbox's browser cannot reach supabase.co
  (`ERR_TUNNEL_CONNECTION_FAILED`, while Node reaches it fine), so the test
  SKIPS with that evidence when the fetch fails. It runs for real in CI.
- **Signed-in save merge (journey-d):** needs a synthetic Auth account; none
  provisioned (no service-role key for the Admin API; UI sign-up would create
  a real live Auth row).
- **DB integrity tests** assert the CURRENT state and FAIL on known Stage 2
  defects (DUP-001, FND-002, FND-005a/b/c/f). That is the defect evidence —
  do not weaken them; fix the data.
- **E2E journey-d title test** FAILS on a real defect: guest saves reach My
  Move with `listing_title: null` and no DB title lookup, so the row renders
  the raw `c21-<uuid>` id instead of the project name
  (`app/my-move/page.tsx` `readLocalFavourites`). The persistence test next
  to it passes; only the title display fails.
- **API cost-estimate "abc" test** FAILS on P3-15 (unvalidated numerics —
  non-numeric price returns 200 with null figures).
- **a11y:** violations are recorded to `e2e/a11y-violations.json`, suite does
  not fail on pre-existing findings.

## Out of scope for this run

Firefox/WebKit Playwright projects, visual regression, AI evaluation suite,
post-deploy smoke tests (no deploy in this workstream).
