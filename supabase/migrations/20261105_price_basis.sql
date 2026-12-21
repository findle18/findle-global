-- Findle QA Stage 3+4 — FINANCE workstream (FND-003).
-- Adds a typed `price_basis` column to c21_portal_listings and backfills ONLY
-- the 11 rows whose price_text mentions HST, with the basis derived from
-- their own price_text. No gross prices are invented; no other rows change.
--
-- Basis values (from lib/finance.ts parsePriceBasis):
--   net       — price already net of the HST rebate (e.g. "net of HST rebate",
--               "after HST rebate"): $0 additional rebate.
--   inclusive — HST is included in the price (e.g. "incl. HST"): rebate is the
--               HST component, price - price/1.13.
--   exclusive — HST is charged on top (e.g. "excl. HST"): rebate is price x 13%
--               tiered.
--   unknown   — basis not stated in the price text.
--
-- Backfill evidence (2026-11-05, live DB read before this migration):
--   net (7):       Derry Lane, Five Oaks, Meadowvale Brooks,
--                  Poet & Perth Towns, Preserve North ("after HST rebate"),
--                  St Davids Collection, Vallybrooke Townhomes
--   inclusive (3): Abacot Hill, North Hill ("incl. HST rebate"), TIDRA
--   exclusive (1): Founders Walk ("excl. HST")

alter table public.c21_portal_listings
  add column if not exists price_basis text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'c21_portal_listings_price_basis_check'
  ) then
    alter table public.c21_portal_listings
      add constraint c21_portal_listings_price_basis_check
      check (price_basis is null or price_basis in ('net', 'inclusive', 'exclusive', 'unknown'));
  end if;
end $$;

comment on column public.c21_portal_listings.price_basis is
  'HST price basis derived from price_text (FND-003): net = price already net of the HST rebate; inclusive = HST included in price; exclusive = HST on top; unknown = not stated. Drives the HST widget rebate math.';

update public.c21_portal_listings
set price_basis = case id
  when 'dfedf3af-a399-4818-877d-51eb7d042204' then 'net'       -- Derry Lane
  when 'cb979544-f156-4be2-ab72-07b14750ae4e' then 'net'       -- Five Oaks
  when 'db9cafb9-5297-4861-8bc3-6aaaba8f69c8' then 'net'       -- Meadowvale Brooks
  when '9e94853b-124c-49d1-86c0-3132e3c9272a' then 'net'       -- Poet & Perth Towns
  when '7d0e16e5-e702-4d8f-b0cd-cd73ede52265' then 'net'       -- Preserve North ("after HST rebate")
  when '3edf8641-ec7d-43f6-a03a-46c2cc252be8' then 'net'       -- St Davids Collection
  when '03064c2d-722e-4b3c-ac26-246b2a854285' then 'net'       -- Vallybrooke Townhomes
  when '98c43e62-bd5a-4f2f-989c-84e377d9bfd3' then 'inclusive' -- Abacot Hill
  when 'e71b8bad-9ea3-48f8-878b-ee29e3f03bd7' then 'inclusive' -- North Hill
  when '3a7e82e0-7d7c-4984-b09e-4fad9aa53197' then 'inclusive' -- TIDRA
  when '2f09688a-a685-4b81-a40b-447857fe5afa' then 'exclusive' -- Founders Walk
end
where id in (
  'dfedf3af-a399-4818-877d-51eb7d042204',
  'cb979544-f156-4be2-ab72-07b14750ae4e',
  'db9cafb9-5297-4861-8bc3-6aaaba8f69c8',
  '9e94853b-124c-49d1-86c0-3132e3c9272a',
  '7d0e16e5-e702-4d8f-b0cd-cd73ede52265',
  '3edf8641-ec7d-43f6-a03a-46c2cc252be8',
  '03064c2d-722e-4b3c-ac26-246b2a854285',
  '98c43e62-bd5a-4f2f-989c-84e377d9bfd3',
  'e71b8bad-9ea3-48f8-878b-ee29e3f03bd7',
  '3a7e82e0-7d7c-4984-b09e-4fad9aa53197',
  '2f09688a-a685-4b81-a40b-447857fe5afa'
)
and price_text ilike '%hst%';
