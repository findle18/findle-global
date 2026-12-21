-- Findle Security Phase 3 — unified unsubscribe (Dec 20, 2026).
-- Sam approved Phase 3 start Dec 20, 2026 (preview first).
--
-- *** DO NOT APPLY WITHOUT SAM'S EXPLICIT GO FOR THIS MIGRATION. ***
-- Preview code (lib/unsubscribe.ts recordOptOut) runs safely BEFORE
-- this is applied: email_suppressions / unsubscribe_log writes are
-- skipped when the tables are absent (pendingMigration), while the
-- crm_mkt_suppressions mirror + marketing_consent=false + existing
-- audit log still record every opt-out. Applying this migration is
-- what turns the unified tables on; it should land before/with the
-- Phase 3 production deploy.
--
-- ADDITIVE ONLY: two new tables + backfill inserts into them. No
-- existing column altered, no existing row updated or deleted, no
-- policy weakened. RLS on, no policies = service-role only (the
-- /unsubscribe route uses the service role; anon can neither read
-- nor write suppressions).
-- Rollback: drop public.unsubscribe_log, public.email_suppressions.

-- ---------------------------------------------------------------------------
-- 1. email_suppressions — one row per opt-out identity + channel + scope.
--    scope 'global' blocks marketing on that channel everywhere;
--    'agent:<uuid>' / 'alert:<uuid>' are scoped opt-outs that must
--    NOT block other mail (agent digest / saved-search alert).
-- ---------------------------------------------------------------------------
create table if not exists public.email_suppressions (
  id uuid primary key default gen_random_uuid(),
  email text,
  phone text,
  channel text not null
    check (channel in ('email', 'sms', 'whatsapp', 'agent_digest', 'mls_alerts', 'finance')),
  scope text not null default 'global',
  reason text,
  source text,
  follower_user_id uuid,
  agent_id uuid,
  created_at timestamptz not null default now(),
  check (email is not null or phone is not null or follower_user_id is not null)
);

comment on table public.email_suppressions is
  'Phase 3: unified opt-out suppressions. scope=global blocks marketing; agent:/alert: scopes are per-agent/per-alert only. Service-role only.';
comment on column public.email_suppressions.email is
  'Lowercased email identity (null for phone-only / follower-only opt-outs).';
comment on column public.email_suppressions.phone is
  'Phone as received from the channel (SMS/WhatsApp STOP). Match on last 10 digits.';

-- Idempotency: recordOptOut upserts on this exact column set.
-- NULLS NOT DISTINCT (Postgres 15+) so the PostgREST upsert in
-- recordOptOut (onConflict channel,scope,email,phone,follower_user_id,
-- agent_id) dedupes even when email/phone/follower are null.
create unique index if not exists email_suppressions_identity_idx
  on public.email_suppressions
  (channel, scope, email, phone, follower_user_id, agent_id)
  nulls not distinct;
create index if not exists email_suppressions_email_idx
  on public.email_suppressions (lower(email)) where email is not null;
create index if not exists email_suppressions_phone_idx
  on public.email_suppressions (phone) where phone is not null;

alter table public.email_suppressions enable row level security;
-- No policies: PostgREST anon/authenticated cannot read or write.
-- Service role bypasses RLS for the unsubscribe routes / send gates.

-- ---------------------------------------------------------------------------
-- 2. unsubscribe_log — append-only event log (every opt-out action,
--    including repeats; email_suppressions holds current state).
-- ---------------------------------------------------------------------------
create table if not exists public.unsubscribe_log (
  id uuid primary key default gen_random_uuid(),
  email text,
  phone text,
  channel text not null,
  scope text not null default 'global',
  reason text,
  source text,
  follower_user_id uuid,
  agent_id uuid,
  created_at timestamptz not null default now()
);

comment on table public.unsubscribe_log is
  'Phase 3: append-only unsubscribe/STOP event log. Service-role only.';

create index if not exists unsubscribe_log_email_idx
  on public.unsubscribe_log (lower(email), created_at desc) where email is not null;
create index if not exists unsubscribe_log_created_idx
  on public.unsubscribe_log (created_at desc);

alter table public.unsubscribe_log enable row level security;
-- No policies: service-role only, same as email_suppressions.

-- ---------------------------------------------------------------------------
-- 3. Backfill — unify what already exists (idempotent, insert-only).
--    a) agent_digest_unsubscribes -> scoped agent_digest rows.
--    b) crm_mkt_suppressions (active) -> global rows. Channel from
--       payload when present; phone-only rows from WhatsApp/SMS
--       sources keep that channel, other phone rows default sms,
--       email rows default email.
-- ---------------------------------------------------------------------------
insert into public.email_suppressions
  (channel, scope, reason, source, follower_user_id, agent_id, created_at)
select 'agent_digest', 'agent:' || agent_id::text,
       'Agent digest unsubscribe', 'backfill:agent_digest_unsubscribes',
       follower_user_id, agent_id, created_at
from public.agent_digest_unsubscribes
on conflict do nothing;

insert into public.email_suppressions
  (email, phone, channel, scope, reason, source, created_at)
select
  nullif(lower(payload->>'email'), ''),
  nullif(payload->>'phone', ''),
  case
    when payload->>'channel' in ('email', 'sms', 'whatsapp', 'finance')
      then payload->>'channel'
    when payload->>'source' ilike '%whatsapp%' then 'whatsapp'
    when payload->>'source' ilike '%sms%' then 'sms'
    when nullif(payload->>'email', '') is not null then 'email'
    else 'sms'
  end,
  'global',
  payload->>'reason',
  'backfill:crm_mkt_suppressions',
  created_at
from public.crm_mkt_suppressions
where status = 'active'
  and (nullif(payload->>'email', '') is not null
       or nullif(payload->>'phone', '') is not null)
on conflict do nothing;
