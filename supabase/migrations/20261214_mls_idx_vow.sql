-- MLS IDX/VOW synced listings (PropTx agreements ACTIVE Dec 14, 2026).
-- IDX: public read (display-permitted active listings only, enforced at sync).
-- VOW sold: RLS on, NO policies -> anon/authenticated denied; server service-role only.
create table if not exists mls_listings(
  listing_key text primary key, listing_id text,
  list_price numeric, original_list_price numeric,
  city text, city_raw text, address text, postal_code text, province text,
  beds int, baths int, property_type text, property_sub_type text,
  status text, mls_status text,
  list_office_name text, list_agent_name text,
  public_remarks text, year_built int, parking_total numeric,
  building_area_total numeric, lot_size_dimensions text, days_on_market int,
  latitude double precision, longitude double precision,
  media jsonb default '[]'::jsonb, photo_url text,
  modification_ts timestamptz, synced_at timestamptz default now(), sync_run text
);
create index if not exists mls_listings_city_idx on mls_listings(city);
create index if not exists mls_listings_price_idx on mls_listings(list_price);
create index if not exists mls_listings_mod_idx on mls_listings(modification_ts desc);
alter table mls_listings enable row level security;
drop policy if exists mls_listings_public_read on mls_listings;
create policy mls_listings_public_read on mls_listings for select to anon, authenticated using (true);

create table if not exists mls_sold_listings(
  listing_key text primary key, listing_id text,
  list_price numeric, close_price numeric, close_date date,
  city text, city_raw text, address text, postal_code text, province text,
  beds int, baths int, property_type text, property_sub_type text,
  status text, mls_status text,
  list_office_name text, list_agent_name text,
  public_remarks text, year_built int, parking_total numeric,
  building_area_total numeric, lot_size_dimensions text, days_on_market int,
  latitude double precision, longitude double precision,
  media jsonb default '[]'::jsonb, photo_url text,
  modification_ts timestamptz, synced_at timestamptz default now(), sync_run text
);
create index if not exists mls_sold_city_idx on mls_sold_listings(city);
create index if not exists mls_sold_close_idx on mls_sold_listings(close_date desc);
alter table mls_sold_listings enable row level security;
-- intentionally no policies: VOW data is server-gated only

-- VOW access audit (who accepted terms / viewed sold data). Service-role only.
create table if not exists vow_access_log(
  id bigint generated always as identity primary key,
  user_id uuid, email text, action text, terms_version text,
  created_at timestamptz default now()
);
alter table vow_access_log enable row level security;
-- no policies: server only
