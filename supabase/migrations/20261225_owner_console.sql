-- Owner Console (Dec 25, 2026, Sam approved deploy; sending OFF).
-- Additive only. RLS on, no policies: service-role API routes only,
-- anon/authenticated clients can never read owner emails directly.
create table if not exists public.owner_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  email text not null,
  name text,
  phone text,
  address text not null,
  unit text,
  city text not null,
  postal_code text,
  home_type text not null,
  beds numeric not null,
  baths numeric not null,
  sqft numeric,
  sell_timeline text not null default 'watching',
  seller_intent_score integer not null default 0,
  status text not null default 'active' check (status in ('active','paused','unsubscribed')),
  marketing_consent boolean not null default false,
  marketing_consent_at timestamptz,
  consent_wording text,
  consent_version text,
  consent_source text,
  report_opens integer not null default 0,
  comps_viewed boolean not null default false,
  book_call_tap boolean not null default false,
  valuation_reruns integer not null default 0,
  last_estimate jsonb,
  last_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists owner_reports_email_address_idx
  on public.owner_reports (lower(email), lower(address), lower(city));
create index if not exists owner_reports_status_idx on public.owner_reports (status);
alter table public.owner_reports enable row level security;
