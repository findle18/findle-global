-- Mortgage CRM — follow-up + renewal engine, Phase 1 (2026-12-01).
-- ADDITIVE ONLY. No existing table is changed in place, no existing
-- column is altered, no row is updated, no RLS policy is weakened.
-- PREVIEW ONLY — production go is Sam's separate call.
--
-- What this adds:
--   mortgage_clients columns  renewal_date | mortgage_term_years |
--                           lender_name | marketing_consent (+ _at) |
--                           review_asked_at — the renewal engine's
--                           input (§4 of the spec) and the per-file
--                           marketing-consent flag (§2). All nullable
--                           except marketing_consent (false by default);
--                           existing files simply have no value until
--                           the broker fills one in. Renewal dates are
--                           NEVER invented — the engine only works on
--                           dates Nidhi enters or the client supplies.
--   mortgage_brokers column  booking_url — the broker's self-booking
--                           link (Calendly free tier). Nullable;
--                           empty until Nidhi supplies her link. No
--                           Calendly account is created by this change.
--   mortgage_messages       the Outbox + send log: one row per draft,
--                           approval, send or failure. NOTHING sends
--                           itself — the delivery script only ever acts
--                           on rows whose status is 'approved', and the
--                           web app contains no send code path at all.
--
-- RLS follows the existing broker-only rule exactly
-- (20261127_mortgage_crm.sql §6): a broker sees only rows whose
-- broker_id is their own; admins get counts only, never file contents.
-- No admin read on mortgage_messages.
--
-- NOTE on where this runs: Findle has ONE Supabase project
-- (dtmgulknjiogxnrcutgl) — Vercel env targets production AND preview,
-- so preview deployments read the same project. There is no separate
-- preview database. This migration is safe to apply to the shared
-- project because it only ADDS nullable columns and one empty table;
-- no production code path references them, so production behaviour
-- cannot change. Rollback is: drop the added columns + the table.
--
-- Apply with: python3 ~/workspace/findle-qa/rls-check-2026-11-17/sbq.py
--             "$(cat supabase/migrations/20261201_mortgage_followup_phase1.sql)"
-- and read back the schema afterwards (information_schema). Do NOT run
-- against any other project.

-- ---------------------------------------------------------------------------
-- 1. New columns on mortgage_clients (all nullable except the consent
--    flag, which defaults to false — an unset file is not marketable).
-- ---------------------------------------------------------------------------
alter table public.mortgage_clients
  add column if not exists renewal_date date,
  add column if not exists mortgage_term_years integer,
  add column if not exists lender_name text,
  add column if not exists marketing_consent boolean not null default false,
  add column if not exists marketing_consent_at timestamptz,
  add column if not exists review_asked_at timestamptz;

-- ---------------------------------------------------------------------------
-- 2. booking_url on mortgage_brokers (nullable — empty until Nidhi
--    supplies her Calendly link).
-- ---------------------------------------------------------------------------
alter table public.mortgage_brokers
  add column if not exists booking_url text;

-- ---------------------------------------------------------------------------
-- 3. mortgage_messages — Outbox drafts + send log.
-- ---------------------------------------------------------------------------
create table if not exists public.mortgage_messages (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.mortgage_clients (id) on delete cascade,
  broker_id uuid not null references public.mortgage_brokers (id) on delete cascade,
  channel text not null default 'whatsapp'
    check (channel in ('whatsapp', 'sms')),
  -- kind drives the renewal generator's idempotency (one draft per
  -- client per renewal bucket) and the Outbox grouping. 'template'
  -- means the row is sent as the approved Findle reactivation
  -- template, never as free-form text.
  kind text not null default 'manual'
    check (kind in ('first_reply', 'qualification', 'renewal_120',
                    'renewal_90', 'renewal_60', 'renewal_30', 'manual',
                    'template')),
  body text not null,
  status text not null default 'draft'
    check (status in ('draft', 'approved', 'sent', 'failed', 'superseded')),
  -- Template sends only: the approved template name + the hook text
  -- used for its {{2}} parameter. Free-form rows leave both null.
  template_name text,
  template_hook text,
  approved_by uuid,
  approved_at timestamptz,
  sent_at timestamptz,
  -- wa_message_id from the Meta Graph response (wamid_...), for the
  -- webhook status updates to attach to. Null until sent.
  wa_message_id text,
  delivery_error text,
  created_at timestamptz not null default now()
);
create index if not exists mortgage_messages_broker_idx
  on public.mortgage_messages (broker_id);
create index if not exists mortgage_messages_client_idx
  on public.mortgage_messages (client_id, created_at desc);
create index if not exists mortgage_messages_outbox_idx
  on public.mortgage_messages (broker_id, status) where status in ('draft', 'approved');

-- ---------------------------------------------------------------------------
-- 4. RLS — broker-only, same pattern as the other mortgage tables.
-- ---------------------------------------------------------------------------
alter table public.mortgage_messages enable row level security;

drop policy if exists broker_all_mortgage_messages on public.mortgage_messages;
create policy broker_all_mortgage_messages on public.mortgage_messages
  for all
  using (broker_id = public.mortgage_broker_id())
  with check (broker_id = public.mortgage_broker_id());
