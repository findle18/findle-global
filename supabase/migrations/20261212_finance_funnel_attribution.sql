-- Findle Finance funnel attribution (Dec 12, 2026 preview) — additive only.
-- NOT APPLIED by the preview build: preview shares production Supabase,
-- so this migration runs only with Sam's explicit production go.
--
-- Funnel events themselves already land in public.crm_site_events via
-- /api/crm/site-events (consent-gated client tracker, service-role
-- insert, metadata allowlisted in lib/finance-conversion.ts to
-- source/surface/project_slug/city/realtor/action labels — never
-- financial values or contact details). No new events table is needed.
--
-- This migration only adds coarse attribution columns to intro
-- requests so booked/funded stages can be split by city/realtor the
-- same way views/starts/completes already can. Application code treats
-- these columns as optional and falls back to the core insert when the
-- migration has not run yet.

alter table public.finance_intro_requests
  add column if not exists city text,
  add column if not exists realtor text;

create index if not exists finance_intro_requests_city_idx
  on public.finance_intro_requests (city, created_at desc)
  where city is not null;
create index if not exists finance_intro_requests_realtor_idx
  on public.finance_intro_requests (realtor, created_at desc)
  where realtor is not null;

comment on column public.finance_intro_requests.city is
  'Coarse city attribution label only; never financial data.';
comment on column public.finance_intro_requests.realtor is
  'Coarse realtor attribution handle only; never contact details.';
