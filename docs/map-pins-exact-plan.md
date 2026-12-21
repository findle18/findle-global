# MAP PINS EXACT — plan + cost analysis (preview, Dec 16 2026)

Production untouched. No paid geocoding run. Numbers measured Dec 16 ~1:20 AM EST
(read-only SQL, active + synced <48h).

## Measured state
- Sale: 9,167 active, 332 exact (3.6%), 8,835 ungeocoded.
- Rental: 5,230 active, 135 exact (2.6%), 5,095 ungeocoded.
- Total ungeocoded 13,930 rows = **10,753 distinct buildings** after unit-strip
  normalization (sale 7,581 + rental 3,915, ~743 shared). One building geocode
  serves every unit — this is the main lever.
- Live job (`custom.proptx-idx/bin/mls_geocode.py`, 300/run, 1.1s pacing):
  cache 464 hits / 904 misses = 33.9% hit rate. Flaws: keys cache on full
  unit address, accepts first Nominatim hit with **no house-number check**
  (street/city hit could be labelled exact), caches misses forever, swallows
  HTTP errors as permanent misses, and 1.1s pacing on a recurring job exceeds
  Nominatim policy (recurring scripts: 4 req/min).
- Postal-centroid fill from existing exact rows: only +179 rows share a full
  postal code with an exact row. Free but small; still worth it as mid-tier.

## Tiers (implemented in preview)
exact (`geo_source='address'`, solid navy) · postal (`'postal'`, amber ring ~)
· city (no coords / `'city'`, dashed grey ~). Legend, pin info, Draw counts
and Search-this-area all include every tier with counts. Previously the
fallback basis claimed the FSA while coords were the city centre — fixed to
"City area". Sold/VOW stays exact-only, gated, never in public pins.

## Test batch (Dec 16, no DB writes)
30 random ungeocoded buildings, unit-stripped + house-number/FSA-validated
Nominatim, 1.1s one-time pacing: **16/30 = 53.3% validated hits** (vs live
job's 33.9% unvalidated cache hit rate). Misses are mostly new-subdivision
streets OSM lacks. Projected Nominatim ceiling ≈ 467 + 53%×13,930 ≈ 54%
exact — **Nominatim alone cannot reach 90%**. Exact % unchanged by the test
(no writes): sale 3.6%, rental 2.6%. If applied, those 30 buildings would
have added 30 rows.

## Options to reach ~90% exact
Backlog = 10,753 buildings. 90% of 14,397 rows exact needs ~12,490 more exact
rows ≈ 9,600 buildings at the observed rows/building ratio, assuming hits.

| Path | Cost | Time to ~90% | Rights / risk |
|---|---|---|---|
| Google Geocoding (Essentials) | 10,000 free/mo, then US$5.00/1,000. Backlog fits ~1 free month; overflow ~753 = ~US$3.77. Steady state: lat/lng cache expires in 30 days, so ~10.7k/mo re-geocode ≈ US$3.77/mo over free cap + new listings, unless place_id refresh is cheaper | Hours (API throughput), once server key + API enablement confirmed | Lat/lng cache max 30 days, place_id indefinite. Needs separate **server** key (browser key is domain-restricted; do not reuse), Geocoding API enabled on project findle-515904 (unverified — Sam/console check), quota cap + budget alert. **Any spend needs Sam's explicit consent**; credits ($421 to Feb 24 2027) would cover it but that is still his call |
| Nominatim public (recurring, compliant 4/min) | $0 | 10,753 / 240 per hour ≈ 45h continuous; at 300/run every 6h with compliant 15s pacing (75 min/run) ≈ 36 runs ≈ 9 days, hit rate TBD by test batch | Bulk discouraged; single thread/machine, cache required, access can be withdrawn. Current 1.1s recurring pacing is non-compliant — fix regardless |
| Nominatim one-time batch 1.1s | $0 | ~3.3h for backlog | Policy allows smaller one-time tasks single-thread/machine; 10.7k may exceed "smaller" — grey area, ban risk to the app's Nominatim access |
| Self-host Nominatim / OSM extract | $0 licence; infra (disk/RAM/ops) unknown, needs Sam approval if paid hosting | Days to set up, then unlimited local | Full storage rights (ODbL attribution). Best permanent free path if Google terms (30-day) are a problem |
| StatCan National Address Register (open licence) | $0 | Download + local match; coverage/hit rate unverified | Open licence with attribution; address-register match could be permanent and free. Evaluate before paying anyone |
| Postal/FSA centroids (StatCan FSA boundaries, open licence) | $0 | 229 FSAs present; one centroid each | Mid-tier only (~postal-area), never exact. Full postal codes are Canada Post licensed — do not scrape |

Recommendation: (1) ship tiers + Draw/Search inclusion now (no cost);
(2) fix live geocoder to building-normalized + validated + compliant pacing;
(3) Sam decides: Google server-key route within free cap (fastest, ~$0–3.77,
30-day refresh duty) vs StatCan NAR / self-host evaluation (free, permanent,
slower to prove). Do not enable billing/quota changes without his go.

## Go-live steps needing Sam
1. Approve preview → production deploy (separate go).
2. Apply `supabase/migrations/20261216_mls_geo_tiers.sql` (additive).
3. Replace/retire `mls_geocode.py` pacing+validation with
   `scripts/mls-geocode.mjs` logic in the sync job.
4. If Google: Sam enables Geocoding API + creates server key in console,
   sets daily quota cap (e.g. 12,000/mo equivalent) + budget alert, pastes
   key via secure form into Vercel env (never chat). Consent for any charge
   beyond free cap/credits.
5. Bounded first apply batch (≤300 buildings), verify exact% + spot-check
   pins on phone/desktop, then scale.
