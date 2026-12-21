# MLS inventory + 15-min delta refresh — preview (Dec 16, 2026)

Production is untouched by this preview. The live 6h cron
(`findle-mls-sync`) still runs the old script at
`~/workspace/custom-connectors/custom.proptx-idx/bin/mls_sync.py`
(16 cities, quotas summing 9,300 sale / 5,600 rental).

## Evidence (PropTx IDX `$count`, Dec 16 2026 ~1:20 AM EST)

Same filters the sync uses (Active, display-eligible, Residential;
sale ≥ $50,000, rental For Lease $500–$20,000):

- 31-city feed: **22,079 sale / 16,522 rental**. Toronto alone:
  7,544 sale / 8,013 rental.
- Live DB then: 9,167 sale + 5,230 rentals (16 cities) — quotas were the cap.
- New quotas (31 cities, `lib/mls-coverage.ts` mirrors this script):
  only Toronto binds (freshest 5,000 sale / 4,000 rental); every other
  city quota exceeds its Dec 16 feed count.
  **Expected after first full run: ~19,535 sale + ~12,509 rentals.**
- Delta volume: 6h overnight window = 98 sale + 151 rental changed rows
  (dry-run, 12 s total). A 15-min delta is ~1 page per kind off-peak;
  daytime peak estimated tens of rows per kind per run (cap 2,000/kind).
- Full-run cost: measured ~3.7 s per 100-row page with media. Proposed
  full run ≈ 350 pages ≈ 22 min fetch + upserts ≈ **25–30 min**, 4×/day.
  DB: `mls_listings` 95 MB / 14,397 rows ≈ 6.6 KB/row → ~33k rows ≈
  **~220 MB** (+~125 MB). Check Supabase plan headroom before go-live.
- 429 from PropTx is now a hard stop (exit 3, no retry), both modes.

## Design

- **Full sync stays every 6h** (raised quotas + 15 new cities). It is the
  only run that deletes stale rows (sold/expired/terminated) and refreshes
  `synced_at` for unchanged rows (site hides rows older than 48h).
- **Delta every 15 min** (`--delta`): one query per kind across all 31
  cities, `ModificationTimestamp >= watermark − 5 min`, ascending,
  idempotent upsert, no deletes. Watermark + last-checked badge live in
  `mls_sync_state` (migration `20261216_mls_sync_state.sql`, public-read
  RLS, timestamps/counts only). Without the table, delta falls back to
  `--since-minutes 25` and the badge falls back to row `synced_at`.
- **Lock**: `/tmp/findle-mls-sync.lock` — a delta during the full run
  skips cleanly (exit 0) instead of interleaving.
- **Badge copy**: "19,535 active homes on Findle · checked 5 min ago ·
  updates every 15 min". The cadence claim renders only when
  `NEXT_PUBLIC_MLS_DELTA_REFRESH_MINS=15` is set (go-live step), and a
  check older than 2h reads "refresh delayed" instead.
- VOW sold is unchanged (full-only, members-only, never in delta/badge).

## Go-live steps (Sam's go required, in order)

1. Apply migration `supabase/migrations/20261216_mls_sync_state.sql`.
2. Copy this `mls_sync.py` over
   `~/workspace/custom-connectors/custom.proptx-idx/bin/mls_sync.py`
   (keep a dated backup of the old one).
3. Run one full sync manually and verify counts (~19.5k / ~12.5k) and
   duration; confirm no 429.
4. Deploy this branch to production (separate explicit go).
5. Set `NEXT_PUBLIC_MLS_DELTA_REFRESH_MINS=15` in Vercel Production env.
6. Cron changes (Muse scheduler, not Vercel):
   - Keep `findle-mls-sync` full run every 6h as-is.
   - Add new job `findle-mls-delta`: every 15 min
     (`*/15 * * * *` America/Toronto) running
     `python3 ~/workspace/custom-connectors/custom.proptx-idx/bin/mls_sync.py --delta`
     and reporting only on failure / exit 3 (rate limit) / capped=true.
7. Verify on phone: `/mls` + `/rentals` counter, new-city filters return
   rows, badge advances within 15 min.

Rollback: restore old `mls_sync.py`, disable `findle-mls-delta`, unset the
env var. Extra rows age out via the old quotas' cleanup on its next full
run (new-city rows: delete manually if a clean rollback is wanted).

## Changed-rows-only sync + state freshness — preview (Dec 16, 2026 PM)

Sam approved building the $0 fix on preview after the 6h full sync
saturated Supabase (Disk IO budget warning, `/mls` + Finance intro
timeouts). Production untouched by this preview; deploy needs Sam's go.

### What changed

- **Sync (`mls_sync.py`, synced from the live copy first — retry/backoff,
  100-row chunks, agent enrich)**: upserts now carry a null-safe
  full-content `IS DISTINCT FROM` guard excluding `sync_run`/`synced_at`.
  Unchanged rows are not updated at all (no new tuple, no index churn,
  no autovacuum debt). Feed-null `latitude`/`longitude`/`list_agent_name`
  are preserved (geocode + DLA enrich) and never count as a change.
  Applies to sale, rental, VOW sold, open houses, and the 15-min delta
  (overlap re-checks become no-op writes).
- **Stale deletes by seen-set per city/kind** (sync_run no longer marks
  seen rows): after every city fetches + upserts successfully, rows in a
  synced city/kind whose key the feed did not return are deleted. Same
  scope and `total > 0` guard as the old sync_run delete. Open houses
  reconcile the same way. Agent enrich only writes on a real difference.
- **Site freshness (`lib/mls-freshness.ts`)**: unchanged rows keep an old
  `synced_at` (= last changed), so display freshness now comes from
  `mls_sync_state.last_full_at` per kind (sale/rental/vow, 48h window).
  A full sync reconciles deletes, so rows left in the table were seen
  within that window. If state is missing/stale/unreadable, every caller
  falls back to the old per-row `synced_at` cutoff — pre-change
  behaviour. Wired into list/detail/VOW (`lib/proptx.ts`), pins, suggest,
  alerts, address-match, shared lists (create + revalidate).

### Evidence (Dec 16, 2026, all rolled back / read-only)

- Rollback SQL proof on the real schema: identical sale/rental/sold/
  open-house re-upserts did not rewrite (ctid + synced_at unchanged);
  a price change updated; latitude + agent name preserved; seen-set
  delete removed the unseen key and kept the seen one. Production
  counts/price verified restored after ROLLBACK.
- Live-feed measurement (Brampton, rolled back): see preview report —
  rewrites vs fetched, old behaviour = 100% rewritten.
- Tests: python 12/12, vitest freshness 6/6 (+ related MLS suites),
  tsc back to the 2 pre-existing baseline errors.

### Go-live steps (Sam's go required, in order)

1. Deploy this branch's site changes to production FIRST (or together):
   freshness must understand old `synced_at` before the sync stops
   refreshing it. The site change alone is safe with the old sync
   (state is already written every full run; fallback covers gaps).
2. Back up the live script, copy this `mls_sync.py` over
   `~/workspace/custom-connectors/custom.proptx-idx/bin/mls_sync.py`.
3. Run one full sync manually; verify counts, duration, no 429, and
   that `mls_sync_state.last_full_at` advanced for sale/rental/vow.
4. Watch the next 6h runs + Supabase Disk IO graph; only price a
   compute upgrade (Sam consent) if saturation persists.

Rollback: restore the old `mls_sync.py` (it rewrites everything and
refreshes `synced_at`/`sync_run` again on its next full run). The site
freshness change can stay — it is correct under both syncs.
