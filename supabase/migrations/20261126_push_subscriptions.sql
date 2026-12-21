-- Findle Experts — push_subscriptions, Capacitor milestone 4 (2026-11-26).
--
-- MIGRATION FILE ONLY. DO NOT APPLY without Sam's go, and never apply
-- it as part of a preview deploy. It creates the device-token store
-- for routed-lead push notifications. No rows are inserted by this
-- migration; tokens arrive only from agents' own devices via
-- POST /api/agent/push-subscriptions (server-resolved agent id).
--
-- CREDENTIAL GAP (stated in the migration so it cannot be missed):
--   This table stores device TOKENS only. It does NOT create push
--   infrastructure. There is still no FCM project, no
--   google-services.json, no APNs key, and no service-account JSON.
--   Until those exist (Sam's steps, with the store accounts), the
--   send path in lib/push-send.ts fails loudly with 'not-configured'
--   and no notification is ever sent.
--
-- ADDITIVE ONLY: one new table, no changes to any existing table,
-- no weakening of existing RLS. PREVIEW ONLY — production go is
-- Sam's separate call.
--
-- No broker-compensation wording in this layer.

-- ---------------------------------------------------------------------------
-- 1. push_subscriptions — one row per registered device.
--    agent_profile_id: the agent the device belongs to (FK, cascade).
--    token: the FCM/APNs device token issued by the native plugin.
--      UNIQUE across the table: one device belongs to one agent; a
--      re-registration upserts the same row instead of duplicating it.
--    platform: 'android' | 'ios' — which push service the token is for.
-- ---------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  agent_profile_id uuid not null references public.agent_profiles(id) on delete cascade,
  token text not null unique,
  platform text not null check (platform in ('android', 'ios')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_agent_id_idx
  on public.push_subscriptions(agent_profile_id);

-- ---------------------------------------------------------------------------
-- 2. RLS — enabled, deny by default. An agent manages ONLY their own
--    rows (resolved via agent_profiles.user_id = auth.uid()); admins
--    manage all rows. The service-role client used by the API route
--    bypasses RLS by design; the route itself resolves the agent from
--    the caller's JWT, so RLS is the second enforcement, not the only one.
-- ---------------------------------------------------------------------------
alter table public.push_subscriptions enable row level security;

create policy admin_all_push_subscriptions on public.push_subscriptions
  for all
  using (public.is_admin())
  with check (public.is_admin());

create policy agent_read_own_push_subscriptions on public.push_subscriptions
  for select
  using (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

create policy agent_insert_own_push_subscriptions on public.push_subscriptions
  for insert
  with check (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

create policy agent_update_own_push_subscriptions on public.push_subscriptions
  for update
  using (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()))
  with check (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

create policy agent_delete_own_push_subscriptions on public.push_subscriptions
  for delete
  using (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));
