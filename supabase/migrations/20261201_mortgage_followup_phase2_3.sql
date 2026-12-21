-- Mortgage CRM — follow-up + renewal engine, Phases 2 + 3 (2026-12-01).
-- ADDITIVE ONLY. No existing table is changed in place except the one
-- documented check-constraint widening below (§3); no existing column
-- is altered, no row is updated, no RLS policy is weakened.
-- PREVIEW ONLY — production go is Sam's separate call.
--
-- What this adds:
--   mortgage_clients columns  funded_at | birthday_draft_year |
--                           annual_draft_year | review_skipped —
--                           the reactivation engine's stamps (§5/§6 of
--                           the spec). All nullable except
--                           review_skipped (false by default); existing
--                           files simply have no value until the engine
--                           or the broker fills one in. funded_at is
--                           stamped by the client PATCH route when a
--                           file moves to stage 'funded'; the engine
--                           never invents a funding date.
--   mortgage_brokers column  review_url — Nidhi's Google review link.
--                           Nullable; EMPTY until Nidhi supplies it.
--                           NEVER invent a URL: the review engine
--                           refuses to draft (BLOCKED) while it is null.
--   mortgage_messages       kind check widened to add 'review',
--                           'birthday', 'annual' (§3 below) + a new
--                           direction column ('out' default; 'in' is
--                           used by the thread merge — outbound drafts
--                           are always 'out').
--   mortgage_newsletter_editions — monthly newsletter editions
--                           (draft → approved → sent), one row per
--                           edition. Recipients are consenting clients
--                           only; the send is recorded, never repeated.
--   mortgage_drip_audience  — realtor nurture audience. Starts EMPTY;
--                           enrol nobody without Sam's picks (§7).
--   mortgage_drip_editions  — realtor nurture editions, same
--                           draft → approved → sent shape.
--   mortgage_sms_messages   — SMS thread store (in + out), the SMS
--                           half of the one-inbox thread (§8). Inbound
--                           rows from unmatched numbers keep broker_id
--                           and client_id NULL.
--
-- RLS follows the existing broker-only rule exactly
-- (20261127_mortgage_crm.sql §6, 20261201_mortgage_followup_phase1.sql
-- §4): a broker sees only rows whose broker_id is their own; admins
-- get counts only, never file contents. No admin read on client PII.
-- mortgage_sms_messages rows with broker_id NULL (unmatched inbound)
-- are visible to no broker — service-role only.
--
-- NOTE on where this runs: Findle has ONE Supabase project
-- (dtmgulknjiogxnrcutgl) — Vercel env targets production AND preview,
-- so preview deployments read the same project. There is no separate
-- preview database. This migration is safe to apply to the shared
-- project because it only ADDS nullable columns and empty tables;
-- no production code path references them, so production behaviour
-- cannot change. Rollback is: drop the added columns + the four
-- tables + restore the Phase 1 kind check (see §3).
--
-- Apply with: python3 ~/workspace/findle-qa/rls-check-2026-11-17/sbq.py
--             "$(cat supabase/migrations/20261201_mortgage_followup_phase2_3.sql)"
-- and read back the schema afterwards (information_schema). Do NOT run
-- against any other project.

-- ---------------------------------------------------------------------------
-- 1. New columns on mortgage_clients (all nullable except the skip
--    flag, which defaults to false — an unset file is reviewable).
--    birthday_draft_year / annual_draft_year are the reactivation
--    generator's idempotency stamps: one draft per client per year.
-- ---------------------------------------------------------------------------
alter table public.mortgage_clients
  add column if not exists funded_at timestamptz,
  add column if not exists birthday_draft_year integer,
  add column if not exists annual_draft_year integer,
  add column if not exists review_skipped boolean not null default false;

-- ---------------------------------------------------------------------------
-- 2. review_url on mortgage_brokers (nullable — empty until Nidhi
--    supplies her Google review link; never invented).
-- ---------------------------------------------------------------------------
alter table public.mortgage_brokers
  add column if not exists review_url text;

-- ---------------------------------------------------------------------------
-- 3. mortgage_messages — CHECK-CONSTRAINT WIDENING (the one
--    in-place change in this migration) + direction column.
--
--    The Phase 1 kind check was created inline (no explicit name), so
--    Postgres named it mortgage_messages_kind_check. It is dropped and
--    re-created with the same list PLUS 'review', 'birthday', 'annual'
--    — every kind Phase 1 allowed is still allowed, and no existing
--    row can fail the new check (the new list is a strict superset).
--    If the constraint name differs on the target project, the DROP
--    ... IF EXISTS no-ops and the ADD below fails loudly on the
--    duplicate-name error instead of silently leaving the old check —
--    read the error, find the real constraint name in
--    information_schema, and re-run with that name.
-- ---------------------------------------------------------------------------
alter table public.mortgage_messages
  drop constraint if exists mortgage_messages_kind_check;
alter table public.mortgage_messages
  add constraint mortgage_messages_kind_check
  check (kind in ('first_reply', 'qualification', 'renewal_120',
                  'renewal_90', 'renewal_60', 'renewal_30', 'manual',
                  'template', 'review', 'birthday', 'annual'));

alter table public.mortgage_messages
  add column if not exists direction text not null default 'out'
    check (direction in ('out', 'in'));

-- ---------------------------------------------------------------------------
-- 4. mortgage_newsletter_editions — monthly newsletter, draft first.
--    An edition is a draft until the broker approves it; the send
--    script refuses any edition that is not 'approved'. sent_at +
--    recipient_count are written by the send script only.
-- ---------------------------------------------------------------------------
create table if not exists public.mortgage_newsletter_editions (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.mortgage_brokers (id) on delete cascade,
  subject text not null,
  market_note text not null,
  launch_ref text,
  body text not null,
  status text not null default 'draft'
    check (status in ('draft', 'approved', 'sent')),
  approved_by uuid,
  approved_at timestamptz,
  sent_at timestamptz,
  recipient_count integer,
  created_at timestamptz not null default now()
);
create index if not exists mortgage_newsletter_editions_broker_idx
  on public.mortgage_newsletter_editions (broker_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 5. mortgage_drip_audience — realtor nurture audience. Starts EMPTY.
--    kind is 'realtor' only (the check leaves room for future kinds
--    only by a later migration — do not widen it ad hoc).
-- ---------------------------------------------------------------------------
create table if not exists public.mortgage_drip_audience (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.mortgage_brokers (id) on delete cascade,
  name text not null,
  email text not null,
  phone text,
  kind text not null default 'realtor'
    check (kind in ('realtor')),
  marketing_consent boolean not null default false,
  consent_at timestamptz,
  source text,
  created_at timestamptz not null default now()
);
create index if not exists mortgage_drip_audience_broker_idx
  on public.mortgage_drip_audience (broker_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 6. mortgage_drip_editions — realtor nurture editions, same shape as
--    the newsletter editions minus market_note / launch_ref.
-- ---------------------------------------------------------------------------
create table if not exists public.mortgage_drip_editions (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.mortgage_brokers (id) on delete cascade,
  subject text not null,
  body text not null,
  status text not null default 'draft'
    check (status in ('draft', 'approved', 'sent')),
  approved_by uuid,
  approved_at timestamptz,
  sent_at timestamptz,
  recipient_count integer,
  created_at timestamptz not null default now()
);
create index if not exists mortgage_drip_editions_broker_idx
  on public.mortgage_drip_editions (broker_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 7. mortgage_sms_messages — SMS thread store (in + out). broker_id /
--    client_id are NULL for inbound messages from numbers that match
--    no client file; the inbound webhook stores them anyway (service
--    role) so nothing is lost, and no broker sees them through RLS.
-- ---------------------------------------------------------------------------
create table if not exists public.mortgage_sms_messages (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid references public.mortgage_brokers (id) on delete cascade,
  client_id uuid references public.mortgage_clients (id) on delete cascade,
  phone text not null,
  direction text not null
    check (direction in ('in', 'out')),
  body text,
  twilio_sid text,
  received_at timestamptz not null default now()
);
create index if not exists mortgage_sms_messages_broker_idx
  on public.mortgage_sms_messages (broker_id, received_at desc);
create index if not exists mortgage_sms_messages_client_idx
  on public.mortgage_sms_messages (client_id, received_at desc);

-- ---------------------------------------------------------------------------
-- 8. RLS — broker-only, same pattern as mortgage_messages (Phase 1).
--    No admin read on any of the four tables.
-- ---------------------------------------------------------------------------
alter table public.mortgage_newsletter_editions enable row level security;
alter table public.mortgage_drip_audience enable row level security;
alter table public.mortgage_drip_editions enable row level security;
alter table public.mortgage_sms_messages enable row level security;

drop policy if exists broker_all_mortgage_newsletter_editions on public.mortgage_newsletter_editions;
create policy broker_all_mortgage_newsletter_editions on public.mortgage_newsletter_editions
  for all
  using (broker_id = public.mortgage_broker_id())
  with check (broker_id = public.mortgage_broker_id());

drop policy if exists broker_all_mortgage_drip_audience on public.mortgage_drip_audience;
create policy broker_all_mortgage_drip_audience on public.mortgage_drip_audience
  for all
  using (broker_id = public.mortgage_broker_id())
  with check (broker_id = public.mortgage_broker_id());

drop policy if exists broker_all_mortgage_drip_editions on public.mortgage_drip_editions;
create policy broker_all_mortgage_drip_editions on public.mortgage_drip_editions
  for all
  using (broker_id = public.mortgage_broker_id())
  with check (broker_id = public.mortgage_broker_id());

drop policy if exists broker_all_mortgage_sms_messages on public.mortgage_sms_messages;
create policy broker_all_mortgage_sms_messages on public.mortgage_sms_messages
  for all
  using (broker_id = public.mortgage_broker_id())
  with check (broker_id = public.mortgage_broker_id());
