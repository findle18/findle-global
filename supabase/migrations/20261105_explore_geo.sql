-- Findle Explore — GEO migration (2026-11-05)
-- Adds geocoding columns to c21_portal_listings plus two supporting tables.
-- READ-ONLY with respect to listing content: no rows are deleted or merged here.
-- geo_status values: 'verified' (street address geocoded and checked),
--   'unverified' (default; not yet processed), 'missing' (no street address
--   on file — never fall back to a city centre pin), 'failed' (geocode
--   attempted but no trustworthy match).
-- NOTE: c21_portal_listings has NO dedicated address column. Street
-- addresses live only embedded in `title` (e.g. "4800 Yonge Street
-- Condos"), `neighborhood` (e.g. "212 Dundas St E") or `highlights`
-- text (e.g. "under construction at 14 Thomas Wakeling Way").
-- `address_text` below is the verified street address once extracted.

alter table public.c21_portal_listings
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists geocode_source text,
  add column if not exists geocode_verified_at timestamptz,
  add column if not exists address_text text,
  add column if not exists geo_status text not null default 'unverified';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'c21_portal_listings_geo_status_check'
  ) then
    alter table public.c21_portal_listings
      add constraint c21_portal_listings_geo_status_check
      check (geo_status in ('verified', 'unverified', 'missing', 'failed'));
  end if;
end $$;

create index if not exists c21_portal_listings_geo_status_idx
  on public.c21_portal_listings (geo_status);

create index if not exists c21_portal_listings_geo_coords_idx
  on public.c21_portal_listings (latitude, longitude)
  where latitude is not null and longitude is not null;

-- Cache for nearby-place lookups (Overpass / Nominatim results).
-- place_id is the upstream id, e.g. "osm:node:123456" or "nominatim:<osm_id>".
create table if not exists public.findle_geo_cache (
  id uuid primary key default gen_random_uuid(),
  place_id text not null unique,
  name text not null,
  category text,
  lat double precision not null,
  lng double precision not null,
  address text,
  rating double precision,
  source text not null default 'OpenStreetMap',
  fetched_at timestamptz not null default now()
);

create index if not exists findle_geo_cache_lat_lng_idx
  on public.findle_geo_cache (lat, lng);

-- User-saved places (map pins the user keeps). user_id is the app's
-- user identifier as text; no FK so anonymous/local ids also work.
create table if not exists public.findle_saved_places (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  label text not null,
  lat double precision not null,
  lng double precision not null,
  place_id text,
  created_at timestamptz not null default now()
);

create index if not exists findle_saved_places_user_idx
  on public.findle_saved_places (user_id, created_at desc);
