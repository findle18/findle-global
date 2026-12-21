-- Findle Finance conversion upgrade (Dec 5, 2026) — additive only.
-- Project/source attribution + delivery reliability on intro requests;
-- readiness context on the gated mortgage CRM. No RLS changes: existing
-- finance_intro_requests and mortgage_clients policies continue to apply.
-- Financial inputs remain only on mortgage_clients (broker-gated).

alter table public.finance_intro_requests
  add column if not exists project_slug text,
  add column if not exists project_title text,
  add column if not exists source text,
  add column if not exists delivery_attempts integer not null default 0,
  add column if not exists last_delivery_attempt_at timestamptz,
  add column if not exists provider_alert_claim_at timestamptz,
  add column if not exists buyer_confirmation_status text not null default 'queued',
  add column if not exists buyer_confirmation_claim_at timestamptz,
  add column if not exists buyer_confirmation_at timestamptz,
  add column if not exists buyer_confirmation_error text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'finance_intro_buyer_confirmation_status_check'
  ) then
    alter table public.finance_intro_requests
      add constraint finance_intro_buyer_confirmation_status_check
      check (buyer_confirmation_status in ('queued', 'sent', 'failed'));
  end if;
end $$;

create index if not exists finance_intro_requests_status_created_idx
  on public.finance_intro_requests (status, created_at desc);
create index if not exists finance_intro_requests_project_idx
  on public.finance_intro_requests (project_slug, created_at desc)
  where project_slug is not null;

alter table public.mortgage_clients
  add column if not exists readiness_timeline text,
  add column if not exists credit_range text,
  add column if not exists project_slug text,
  add column if not exists project_title text,
  add column if not exists intro_request_id uuid
    references public.finance_intro_requests (id) on delete set null,
  add column if not exists readiness_submission_id text;

create unique index if not exists mortgage_clients_readiness_submission_uidx
  on public.mortgage_clients (readiness_submission_id)
  where readiness_submission_id is not null;
create index if not exists mortgage_clients_project_idx
  on public.mortgage_clients (project_slug, created_at desc)
  where project_slug is not null;

comment on column public.finance_intro_requests.source is
  'Coarse acquisition source label only; never financial data.';
comment on column public.mortgage_clients.credit_range is
  'Buyer-selected coarse credit range from readiness check; gated mortgage CRM only.';
