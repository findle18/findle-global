-- Findle CRM Marketing Suite (2026-12-11, Sam approved "Build full
-- marketing suite"). Additive only. PREVIEW feature: every send path is
-- dry-run/approval-gated in code; no table here is read by any cron.
-- RLS: owner all; agent own rows (realty); broker finance-vertical only
-- (Nidhi); anon: no policy = zero access. Commission/co-op never stored
-- in marketing payloads (enforced in app + pre-send checklist).

create or replace function public.crm_mkt_can_access(p_owner uuid, p_vertical text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select public.crm_role() = 'owner'
      or (public.crm_role() = 'agent' and p_owner = auth.uid() and coalesce(p_vertical,'realty') <> 'finance')
      or (public.crm_role() = 'broker' and coalesce(p_vertical,'realty') = 'finance')
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'crm_mkt_campaigns','crm_mkt_templates','crm_mkt_segments','crm_mkt_journeys',
    'crm_mkt_journey_runs','crm_mkt_landing_pages','crm_mkt_form_submissions',
    'crm_mkt_events','crm_mkt_rsvps','crm_mkt_surveys','crm_mkt_survey_responses',
    'crm_mkt_suppressions','crm_mkt_consent_ledger','crm_mkt_approvals',
    'crm_mkt_queue','crm_mkt_audit_log']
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

-- Form submissions / RSVPs / survey responses arrive via the server route
-- (service role) only; the authenticated policy above governs CRM reads.
-- No anon insert policy: public forms never write directly.

-- Absolute do-not-contact seed (Sam's standing rule).
insert into public.crm_mkt_suppressions (status, name, vertical, payload)
select 'active', 'Sumera Rana', 'realty',
  '{"email":"sumerarana683@hotmail.ca","reason":"Do not contact — standing rule","source":"seed-2026-12-11"}'::jsonb
where not exists (select 1 from public.crm_mkt_suppressions where payload->>'email' = 'sumerarana683@hotmail.ca');
insert into public.crm_mkt_suppressions (status, name, vertical, payload)
select 'active', 'Seema Singh', 'realty',
  '{"email":"seema7526@yahoo.com","reason":"Do not contact — standing rule","source":"seed-2026-12-11"}'::jsonb
where not exists (select 1 from public.crm_mkt_suppressions where payload->>'email' = 'seema7526@yahoo.com');
