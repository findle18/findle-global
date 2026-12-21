-- Findle CRM marketing AUTOMATION (2026-12-11, Sam: "Make marketing fully
-- automated"). Additive only. Live sending stays behind env gates that
-- default OFF (MKT_AUTOMATION_ENABLED / MKT_EMAIL_ENABLED /
-- MKT_WHATSAPP_ENABLED / MKT_SMS_ENABLED) + DB kill switch + per-campaign
-- / per-journey approval-once. No existing cron reads these tables; the
-- automation tick is invoked only by its own gated endpoint/cron.
-- RLS: same crm_mkt_can_access() as the suite (owner all, agent own
-- realty, broker finance only, anon no policy = zero access).

do $$
declare t text;
begin
  foreach t in array array[
    'crm_mkt_settings','crm_mkt_delivery_events',
    'crm_mkt_journey_enrolments','crm_mkt_trigger_log']
  loop
    execute format($f$
      create table if not exists public.%I (
        id uuid primary key default gen_random_uuid(),
        owner_id uuid,
        vertical text not null default 'realty',
        status text not null default 'draft',
        name text,
        payload jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )$f$, t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_access', t);
    execute format($f$create policy %I on public.%I for all to authenticated
      using (public.crm_mkt_can_access(owner_id, vertical))
      with check (public.crm_mkt_can_access(owner_id, vertical))$f$, t || '_access', t);
    execute format('create index if not exists %I on public.%I (owner_id, status, created_at desc)', t || '_idx', t);
  end loop;
end $$;

-- Queue idempotency: one row per idempotency key, ever. Partial index so
-- legacy dry-run rows without a key are unaffected.
create unique index if not exists crm_mkt_queue_idempotency_idx
  on public.crm_mkt_queue ((payload->>'idempotencyKey'))
  where payload->>'idempotencyKey' is not null;

-- Due-work lookups for the worker tick.
create index if not exists crm_mkt_queue_due_idx
  on public.crm_mkt_queue (status, (payload->>'nextAttemptAt'));
create index if not exists crm_mkt_enrolments_due_idx
  on public.crm_mkt_journey_enrolments (status, (payload->>'nextRunAt'));
create index if not exists crm_mkt_delivery_kind_idx
  on public.crm_mkt_delivery_events (status, created_at desc);

-- Default settings row: kill switch off, double opt-in on, CASL address
-- EMPTY until Sam confirms the legal mailing address (blocks live email
-- by design). Env gates still default off regardless of this row.
insert into public.crm_mkt_settings (status, name, vertical, payload)
select 'active', 'automation', 'realty',
  '{"killSwitch":false,"senderName":"Findle","senderEmail":"connect@findle.global","replyTo":"connect@findle.global","caslMailingAddress":"","siteUrl":"https://www.findle.global","ratePerMinute":30,"dailyCap":500,"doubleOptIn":true}'::jsonb
where not exists (select 1 from public.crm_mkt_settings where name = 'automation');
