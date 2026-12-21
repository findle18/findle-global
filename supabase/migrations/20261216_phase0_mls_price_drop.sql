-- Phase 0 MLS filters (Dec 16, 2026): price-reduced filter.
-- PostgREST cannot compare two columns (original_list_price > list_price),
-- so expose it as a generated column. Apply BEFORE deploying the Phase 0
-- code; until then the site retries without the filter and shows a notice.
-- Sync upserts list explicit columns only, so the generated column is
-- maintained by Postgres and never written by the sync.
-- Columns the sync already populates in production (added outside the
-- migration history); guards keep this migration runnable anywhere.
alter table public.mls_listings
  add column if not exists lot_width_ft numeric,
  add column if not exists lot_depth_ft numeric,
  add column if not exists living_area_range text,
  add column if not exists covered_spaces numeric,
  add column if not exists original_entry_ts timestamptz,
  add column if not exists basement text;

alter table public.mls_listings
  add column if not exists price_drop boolean
  generated always as (
    original_list_price is not null
    and list_price is not null
    and original_list_price > list_price
  ) stored;

create index if not exists mls_listings_price_drop_idx
  on public.mls_listings (price_drop) where price_drop;

-- Filter support indexes (lot width feet / days on market).
create index if not exists mls_listings_lot_width_ft_idx
  on public.mls_listings (lot_width_ft);
create index if not exists mls_listings_dom_idx
  on public.mls_listings (days_on_market);
