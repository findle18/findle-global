-- MLS inventory + 15-min delta refresh (preview Dec 16, 2026).
-- NOT applied by the preview: apply on Sam's go-live, before turning on the
-- delta cron. Until then the site falls back to row synced_at for the
-- coverage counter and the sync script runs delta off --since-minutes.
--
-- One row per feed kind ('sale' | 'rental' | 'vow'). last_checked_at is the
-- honest "checked X ago" badge source: delta runs only touch changed rows,
-- so max(mls_listings.synced_at) understates feed freshness. watermark_ts
-- is the ModificationTimestamp high-water mark the next delta resumes from
-- (with a 5-minute overlap; upserts are idempotent).
create table if not exists public.mls_sync_state (
  kind text primary key,
  last_checked_at timestamptz,
  last_full_at timestamptz,
  last_delta_at timestamptz,
  watermark_ts timestamptz,
  last_counts jsonb,
  updated_at timestamptz not null default now()
);

alter table public.mls_sync_state enable row level security;

-- Public read only (badge data: timestamps + counts, no listing content).
-- Writes happen via the sync's Management API SQL, which bypasses RLS.
drop policy if exists mls_sync_state_public_read on public.mls_sync_state;
create policy mls_sync_state_public_read
  on public.mls_sync_state for select
  to anon, authenticated
  using (true);
