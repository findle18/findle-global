# Open house sync — exact change needed (Dec 16 2026 preview)

## Verified feed reality
Bounded IDX read, Dec 16 2026: `GET https://query.ampre.ca/odata/OpenHouse`
returns 200 on the existing IDX credential. 1,233 records total; 1,230 with
`OpenHouseDate >= 2026-12-16`; 937 dated Sat 2026-12-19 to Sun 2026-12-20.
Fields present: `OpenHouseKey, ListingKey, OpenHouseDate, OpenHouseStartTime,
OpenHouseEndTime, OpenHouseStatus, OpenHouseType, OpenHouseFormat,
OpenHouseURL, ModificationTimestamp`. Sample of 100 future rows: all
`Active` / `Public` / `In Person`; `OpenHouseURL` empty.

Overlap check: of the first 100 future open houses (85 unique ListingKeys),
only 12 are in today's synced `mls_listings` sale set — the sync's per-city
quotas (freshest first) cover a fraction of open-house listings. The weekend
page therefore shows only open houses whose listing is synced; widening
coverage is a quota decision for Sam (inventory agent's lane), not assumed here.

## Why Findle shows none today
`custom.proptx-idx/bin/mls_sync.py` fetches only the `Property` resource with
a fixed `$select`; no open-house field is selected and `mls_listings` has no
open-house column. Remarks mention "open house" on 32 of 9,167 sale listings
(0 rentals) with no structured date/time — never parsed or displayed.

## Go-live steps (in order, each needs Sam's go)
1. Apply `supabase/migrations/20261216_open_houses.sql` (additive table,
   public-read RLS like `mls_listings`).
2. Extend `mls_sync.py` with an `openhouse` run: same IDX credential and
   redirect/429 handling; filter `OpenHouseDate ge <today> and
   OpenHouseDate le <today+14d> and OpenHouseStatus eq 'Active'`, `$select`
   the fields above, page `$top=100` (about 13 pages at current volume),
   upsert into `mls_open_houses` on `open_house_key`, then delete rows from
   older sync runs / past dates. Run it inside the existing 6h sync cadence
   (IDX refresh rule is at most 24h; open houses change faster).
3. Deploy this branch. No env or flag change: `lib/open-house.ts` detects
   the table; badges, the `oh=weekend` filter and `/open-houses` light up
   on the first synced rows. Until then they show the honest empty state.
4. Verify on Sam's phone: `/open-houses`, `/mls?oh=weekend`, a badged card.

## Not included / needs separate decisions
- Map pins do not yet honour unit/pets/utilities/open-house filters
  (`app/api/mls/pins` is the map agent's file this round); list and pins can
  differ while those filters are on. Follow-up: pass the same clauses there.
- WhatsApp reminders: draft text only in the planner. Sending needs Sam's
  go (human sends supervised; automated reminders are a new send path).
- Rental pets/utilities have no structured feed field (audit Dec 16:
  `condo_fee_includes` 0% populated for rentals). Filters match explicit
  remarks phrasing and are labelled "mentioned in the listing". If PropTx
  exposes lease-term fields (e.g. RESO `PetsAllowed`, `Utilities`) on this
  agreement, a bounded `$select` probe + sync columns would upgrade them;
  not probed in this preview to stay inside the bounded-read budget.
