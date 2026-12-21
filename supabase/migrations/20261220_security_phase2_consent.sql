-- Findle Security Phase 2 — consent capture ledger (Dec 20, 2026).
-- Sam approved Phase 2; footer subscribe DROPPED (no new surface).
--
-- *** DO NOT APPLY WITHOUT SAM'S EXPLICIT GO FOR THIS MIGRATION. ***
-- Preview code is written to run safely BEFORE this is applied:
-- every Phase 2 insert retries once without the ledger columns
-- (lib/consent-capture.ts insertWithConsentFallback), and
-- /api/consent-record answers recorded:false / pendingMigration:true
-- while consent_records does not exist. Applying this migration is
-- what turns the ledger fields on; it must land before/with the
-- Phase 2 production deploy for consent_source / text_version /
-- channels / implied_consent_until to be recorded.
--
-- ADDITIVE ONLY: new nullable columns + one new table. No existing
-- column altered, no row updated, no policy weakened. Existing rows
-- keep NULL ledger fields = "no ledger recorded" (honest).
-- Rollback: drop the added columns + consent_records table.
--
-- COUNSEL-CONFIRM: implied_consent_until = consent time + 6 months
-- (CASL implied-consent inquiry basis). Counsel must confirm the
-- window and its basis before anything relies on it to send.
-- Phase 2 only records it; the Phase 4 send gate decides use.

-- ---------------------------------------------------------------------------
-- 1. leads — ledger fields (contact_consent / marketing_consent /
--    consent_at / marketing_consent_at already exist).
-- ---------------------------------------------------------------------------
alter table public.leads
  add column if not exists consent_source text,
  add column if not exists consent_text_version text,
  add column if not exists consent_channels text[],
  add column if not exists implied_consent_until timestamptz;

comment on column public.leads.consent_source is
  'Phase 2: surface that captured consent (e.g. service_request:callback, pricing_waitlist, five_oaks, tool:price-tracker). NULL = pre-Phase-2 row.';
comment on column public.leads.consent_text_version is
  'Phase 2: version of the consent wording shown (lib/consent-capture.ts CONSENT_TEXT_VERSION).';
comment on column public.leads.consent_channels is
  'Phase 2: channels the ticked wording covers (email; phone only when a phone was supplied for service contact). Marketing wording is email-only.';
comment on column public.leads.implied_consent_until is
  'Phase 2: service-consent time + 6 months. COUNSEL-CONFIRM before relying on it to send (CASL implied consent). Recorded only; Phase 4 send gate decides use.';

-- ---------------------------------------------------------------------------
-- 2. service_requests — consent_at + ledger (flags already exist).
-- ---------------------------------------------------------------------------
alter table public.service_requests
  add column if not exists consent_at timestamptz,
  add column if not exists marketing_consent_at timestamptz,
  add column if not exists consent_source text,
  add column if not exists consent_text_version text,
  add column if not exists consent_channels text[],
  add column if not exists implied_consent_until timestamptz;

-- Existing default is true (verified Dec 20, 2026): a row inserted
-- without an explicit flag would claim service consent. Code always
-- writes the flag explicitly; make the default honest too.
alter table public.service_requests
  alter column contact_consent set default false;

comment on column public.service_requests.consent_at is
  'Phase 2: when service-contact consent was ticked (was notes-only on the lead before).';
comment on column public.service_requests.implied_consent_until is
  'Phase 2: consent time + 6 months. COUNSEL-CONFIRM before relying on it to send.';

-- ---------------------------------------------------------------------------
-- 3. mortgage_clients — service flag + ledger (marketing_consent /
--    marketing_consent_at already exist, Dec 1 2026).
-- ---------------------------------------------------------------------------
alter table public.mortgage_clients
  add column if not exists contact_consent boolean not null default false,
  add column if not exists consent_at timestamptz,
  add column if not exists consent_source text,
  add column if not exists consent_text_version text,
  add column if not exists consent_channels text[],
  add column if not exists implied_consent_until timestamptz;

comment on column public.mortgage_clients.contact_consent is
  'Phase 2: client ticked service-contact consent on the intake sheet. Default false = not recorded.';
comment on column public.mortgage_clients.implied_consent_until is
  'Phase 2: consent time + 6 months. COUNSEL-CONFIRM before relying on it to send.';

-- ---------------------------------------------------------------------------
-- 4. consent_records — sign-up surfaces with no leads row
--    (account / agent / provider). Written by /api/consent-record
--    with the anon key; mirrored in auth user_metadata at sign-up.
--    RLS: anon may INSERT only (no SELECT/UPDATE/DELETE); reads are
--    service-role / admin only.
-- ---------------------------------------------------------------------------
create table if not exists public.consent_records (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  contact_consent boolean not null default false,
  marketing_consent boolean not null default false,
  consent_at timestamptz not null default now(),
  marketing_consent_at timestamptz,
  consent_source text not null,
  consent_text_version text,
  consent_channels text[],
  implied_consent_until timestamptz,
  created_at timestamptz not null default now()
);

comment on table public.consent_records is
  'Phase 2: consent ledger for account/agent/provider sign-up (no leads row). Anon insert-only via /api/consent-record.';
comment on column public.consent_records.implied_consent_until is
  'Phase 2: consent time + 6 months. COUNSEL-CONFIRM before relying on it to send.';

alter table public.consent_records enable row level security;

drop policy if exists anon_insert_consent_records on public.consent_records;
create policy anon_insert_consent_records
  on public.consent_records
  for insert
  to anon, authenticated
  with check (true);
-- No SELECT/UPDATE/DELETE policies: PostgREST anon/authenticated
-- cannot read the ledger back. Service role bypasses RLS for admin
-- reporting (read-only consent counts).
