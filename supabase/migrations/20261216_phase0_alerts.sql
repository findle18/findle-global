-- Phase 0 (Dec 16, 2026): MLS saved-search alerts sending-ready.
-- Additive only. NOT applied by this build — apply before deploying /
-- before Sam switches ALERTS_SENDING_ENABLED on. Code tolerates the
-- pre-migration schema (frequency also lives in filters jsonb), but
-- daily-digest timing (last_sent_at) and event display payload need it.
--
-- RLS posture unchanged: mls_saved_search_alerts / mls_alert_snapshots /
-- mls_alert_events already have RLS on with NO policies (service-role
-- only). No new tables, no new policies, no VOW/sold data anywhere here.

alter table public.mls_saved_search_alerts
  add column if not exists frequency text not null default 'daily'
    check (frequency in ('instant', 'daily')),
  add column if not exists last_sent_at timestamptz;

-- Backfill frequency from filters jsonb where a signup already chose it.
update public.mls_saved_search_alerts
   set frequency = 'instant'
 where filters->>'frequency' = 'instant'
   and frequency <> 'instant';

-- Snapshots need beds/type so "no longer active" matching fails closed
-- correctly instead of guessing from city/price alone.
alter table public.mls_alert_snapshots
  add column if not exists beds int,
  add column if not exists property_sub_type text;

-- Email-safe display payload for new/price-drop events (address, city,
-- price, brokerage, href). Status/gone events store {} — sold detail
-- is VOW-only and is never written here or emailed.
alter table public.mls_alert_events
  add column if not exists payload jsonb not null default '{}'::jsonb;

create index if not exists mls_alert_events_unsent_idx
  on public.mls_alert_events(alert_id, created_at)
  where sent_at is null;
create index if not exists mls_alerts_active_freq_idx
  on public.mls_saved_search_alerts(status, frequency)
  where status = 'active' and consent;
