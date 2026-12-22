-- Signup Phase 2 (Dec 22, 2026) — additive only, DO NOT APPLY without
-- backup + Sam go. Preview code fail-softs until applied.
-- Rollback: drop the three new tables + added consent_records columns.

create table if not exists public.project_alert_subscriptions (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  kind text not null check (kind in ('project','weekly_city','hst_reminder','calculator_result','comparison')),
  project_slug text, project_title text, city text,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'active' check (status in ('active','unsubscribed','paused')),
  alert_consent boolean not null default false,
  marketing_consent boolean not null default false,
  consent_at timestamptz, consent_page text, consent_wording text, consent_text_version text,
  last_sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists pas_email_idx on public.project_alert_subscriptions (lower(email), status);
create index if not exists pas_slug_idx on public.project_alert_subscriptions (project_slug) where status = 'active';
alter table public.project_alert_subscriptions enable row level security;
-- No policies: service-role only.

create table if not exists public.project_alert_snapshots (
  slug text primary key, title text, city text,
  price_text text, deposit_text text, status text,
  checked_at timestamptz not null default now()
);
alter table public.project_alert_snapshots enable row level security;

create table if not exists public.account_sources (
  id uuid primary key default gen_random_uuid(),
  email text not null, landing text, referrer text,
  utm_source text, utm_medium text, utm_campaign text, source text,
  created_at timestamptz not null default now()
);
create index if not exists account_sources_created_idx on public.account_sources (created_at desc);
alter table public.account_sources enable row level security;

-- Consent ledger: exact page + wording (2.3). consent_records itself
-- arrives with 20261220_security_phase2_consent.sql; guard for order.
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='consent_records') then
    alter table public.consent_records
      add column if not exists consent_page text,
      add column if not exists consent_wording text;
  end if;
end $$;
