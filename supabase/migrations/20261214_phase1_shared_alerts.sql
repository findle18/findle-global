-- Phase 1 (Dec 14, 2026): shared lists + co-buyer votes + MLS saved-search
-- alerts. RLS on, NO policies on every table: anon/authenticated denied;
-- server service-role only (same pattern as mls_sold_listings/VOW log).
-- Shared items store IDX/pre-con display snapshots only — never sold/VOW data.
create table if not exists shared_lists(
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  title text not null default 'Our shortlist',
  owner_name text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '180 days')
);
create table if not exists shared_list_items(
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references shared_lists(id) on delete cascade,
  kind text not null check (kind in ('mls_sale','mls_rental','precon')),
  ref_key text not null,
  title text not null,
  subtitle text,
  href text not null,
  price_text text,
  brokerage text,
  created_at timestamptz not null default now(),
  unique(list_id, kind, ref_key)
);
create table if not exists shared_list_votes(
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references shared_lists(id) on delete cascade,
  item_id uuid not null references shared_list_items(id) on delete cascade,
  voter_key text not null,
  voter_name text not null default 'Co-buyer',
  vote text not null check (vote in ('love','veto')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(item_id, voter_key)
);
create table if not exists mls_saved_search_alerts(
  id uuid primary key default gen_random_uuid(),
  email text not null,
  filters jsonb not null,
  filters_hash text not null,
  consent boolean not null check (consent = true),
  consent_at timestamptz not null default now(),
  consent_version text not null,
  consent_text text not null,
  status text not null default 'active' check (status in ('active','unsubscribed')),
  unsubscribe_token_hash text,
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(email, filters_hash)
);
create table if not exists mls_alert_snapshots(
  listing_key text primary key,
  listing_kind text not null,
  list_price numeric,
  status text,
  city text,
  updated_at timestamptz not null default now()
);
create table if not exists mls_alert_events(
  id uuid primary key default gen_random_uuid(),
  alert_id uuid not null references mls_saved_search_alerts(id) on delete cascade,
  listing_key text not null,
  event_type text not null check (event_type in ('new','price','status')),
  old_price numeric, new_price numeric,
  old_status text, new_status text,
  dedupe_key text not null unique,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists shared_list_items_list_idx on shared_list_items(list_id);
create index if not exists shared_list_votes_list_idx on shared_list_votes(list_id);
create index if not exists mls_alerts_status_idx on mls_saved_search_alerts(status);
alter table shared_lists enable row level security;
alter table shared_list_items enable row level security;
alter table shared_list_votes enable row level security;
alter table mls_saved_search_alerts enable row level security;
alter table mls_alert_snapshots enable row level security;
alter table mls_alert_events enable row level security;
-- intentionally no policies: service-role only, no anon access
