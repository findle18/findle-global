-- Findle Experts — Weekly digest send (2026-11-25).
-- One email per follower per agent per week, covering that agent's posts
-- from the past 7 days. Sam authorized the build Nov 25, 2026 ("Yes").
-- PREVIEW ONLY — the schedule (day/time) and any live send are Sam's
-- separate call; the generator defaults to dry-run and sends nothing.
--
-- Additive only — no existing table, column, or policy is changed.
-- agent_digest_unsubscribes: one row per (follower, agent) opt-out.
--   The unsubscribe link carries a signed token (HMAC over
--   follower_user_id + agent_id, see lib/digest.ts); the route inserts
--   here via the service-role client. No public read or write.
-- agent_digest_sends: one row per digest actually sent — the
--   idempotency guard. Unique (agent_id, follower_user_id, week_start)
--   means a re-run can never double-send the same week's digest.
--   status 'send_unknown' marks a send whose outcome Gmail never
--   confirmed (CLI timeout after accept): the next run skips it and a
--   human checks Sent before any resend — never silently re-sent.
-- NEVER any broker commission / co-op wording in this layer.
-- (Digest email content is built only from real agent_posts rows —
-- nothing is ever invented.)

-- ---------------------------------------------------------------------------
-- agent_digest_unsubscribes
-- ---------------------------------------------------------------------------
create table if not exists public.agent_digest_unsubscribes (
  id uuid primary key default gen_random_uuid(),
  follower_user_id uuid not null,
  agent_id uuid not null references public.agent_profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint agent_digest_unsubscribes_unique unique (follower_user_id, agent_id)
);

create index if not exists agent_digest_unsubscribes_agent_idx
  on public.agent_digest_unsubscribes(agent_id, created_at desc);
create index if not exists agent_digest_unsubscribes_user_idx
  on public.agent_digest_unsubscribes(follower_user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- agent_digest_sends
-- ---------------------------------------------------------------------------
create table if not exists public.agent_digest_sends (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references public.agent_profiles(id) on delete cascade,
  follower_user_id uuid not null,
  week_start date not null,
  sent_at timestamptz not null default now(),
  status text not null default 'sent'
    check (status in ('sent', 'send_unknown')),
  subject text,
  constraint agent_digest_sends_unique unique (agent_id, follower_user_id, week_start)
);

create index if not exists agent_digest_sends_agent_idx
  on public.agent_digest_sends(agent_id, week_start desc);
create index if not exists agent_digest_sends_user_idx
  on public.agent_digest_sends(follower_user_id, week_start desc);

-- ---------------------------------------------------------------------------
-- RLS — service role only. No policies: anon/authenticated get nothing
-- through PostgREST; the service-role client bypasses RLS. The
-- unsubscribe route and the weekly_digest.py sender both use it.
-- ---------------------------------------------------------------------------
alter table public.agent_digest_unsubscribes enable row level security;
alter table public.agent_digest_sends enable row level security;
