-- Dec 16, 2026: wider inventory (19.5k sale / 12.5k rental) made pins/list
-- queries time out under sync+geocode load. Applied live Dec 16, 2026.
create index if not exists mls_listings_postal_idx
  on public.mls_listings (postal_code) where postal_code is not null;
create index if not exists mls_listings_kind_status_synced_idx
  on public.mls_listings (listing_kind, status, synced_at desc);
