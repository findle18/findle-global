-- Rentals: IDX lease listings in mls_listings, flagged listing_kind='rental'
-- (TransactionType 'For Lease', residential, monthly ListPrice). Same IDX
-- terms: display-permitted only, refresh <=24h, stale hidden, no AI use.
alter table mls_listings add column if not exists listing_kind text not null default 'sale';
alter table mls_listings add column if not exists transaction_type text;
create index if not exists mls_listings_kind_city_idx on mls_listings(listing_kind, city);
