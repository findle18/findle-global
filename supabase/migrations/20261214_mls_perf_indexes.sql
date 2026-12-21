create index if not exists mls_listings_kind_status_mod_idx on mls_listings(listing_kind,status,modification_ts desc);
create index if not exists mls_listings_kind_city_mod_idx on mls_listings(listing_kind,city,modification_ts desc);
create extension if not exists pg_trgm;
create index if not exists mls_listings_address_trgm_idx on mls_listings using gin(address gin_trgm_ops);
create index if not exists mls_listings_city_trgm_idx on mls_listings using gin(city gin_trgm_ops);
