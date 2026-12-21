-- Open houses (Dec 16 2026 preview — NOT APPLIED; Sam go-live decision).
-- Source: PropTx AMPRE RESO OpenHouse resource on the IDX agreement
-- (verified Dec 16 2026: 1,233 records, 937 dated Sat Dec 19-Sun Dec 20).
-- Public read like mls_listings: IDX display-permitted data only, joined
-- to active listings at read time; rows for listings outside the synced
-- set are simply never displayed. No sold/VOW data involved.
create table if not exists mls_open_houses(
  open_house_key text primary key,
  listing_key text not null,
  open_house_date date not null,
  open_house_start_time time,
  open_house_end_time time,
  open_house_status text,
  open_house_type text,
  open_house_format text,
  open_house_url text,
  modification_ts timestamptz,
  synced_at timestamptz default now(),
  sync_run text
);
create index if not exists mls_open_houses_date_idx on mls_open_houses(open_house_date);
create index if not exists mls_open_houses_listing_idx on mls_open_houses(listing_key);
alter table mls_open_houses enable row level security;
drop policy if exists mls_open_houses_public_read on mls_open_houses;
create policy mls_open_houses_public_read on mls_open_houses for select to anon, authenticated using (true);
