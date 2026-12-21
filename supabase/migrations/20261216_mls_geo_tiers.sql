-- Map pins exact (Dec 16, 2026 preview) — NOT applied to production.
-- Apply only on Sam's go-live approval. Additive + reversible.
-- geo_source values: 'address' (exact) | 'postal' (postal centroid) |
-- 'city' (city centroid) | null (ungeocoded, city-area fallback pin).
-- Google-sourced lat/lng may be cached at most 30 days; place_id may be
-- stored indefinitely. geo_expires_at drives the refresh/delete job.
alter table public.mls_listings
  add column if not exists geo_provider text,
  add column if not exists geo_place_id text,
  add column if not exists geo_cached_at timestamptz,
  add column if not exists geo_expires_at timestamptz;

create index if not exists mls_listings_geo_source_idx
  on public.mls_listings (geo_source) where status = 'Active';
create index if not exists mls_listings_geo_expires_idx
  on public.mls_listings (geo_expires_at) where geo_expires_at is not null;

-- Building-level geocode cache (one row per normalized building address,
-- shared by every unit). Existing mls_geo_cache keys on full unit address
-- and caches misses forever; this table keys on the building and expires
-- misses after 30 days (enforced by scripts/mls-geocode.mjs).
create table if not exists public.mls_geo_building_cache (
  building_key text primary key,
  normalized_address text not null,
  latitude double precision,
  longitude double precision,
  provider text,
  place_id text,
  miss_reason text,
  cached_at timestamptz not null default now(),
  expires_at timestamptz
);
alter table public.mls_geo_building_cache enable row level security;
-- No public policies: service-role / sync only. MLS coords are display
-- data on mls_listings; the cache itself is never public.
