-- Findle Experts — Agent lead import + manual add, CRM item 5 (2026-11-26).
--
-- ADDITIVE ONLY: one new table, one new nullable column on
-- public.leads, one SECURITY DEFINER helper function. No changes to
-- existing columns, no weakening of existing RLS. PREVIEW ONLY —
-- production go is Sam's separate call.
--
-- CONSENT (hard rule): an imported or manually added lead is created
-- ONLY with explicit service-contact consent (contact_consent =
-- true, consent_at = the moment the agent confirmed). Marketing
-- consent is a SEPARATE optional choice with its OWN timestamp
-- (leads.marketing_consent_at, new nullable column): set only when
-- marketing consent was given, NULL otherwise — never implied by
-- service consent.
--
-- agent_lead_imports: one row per confirmed import (previews are
-- never logged). The agent reviews their own log; admin sees all.
--
-- existing_lead_contacts: SECURITY DEFINER dedupe lookup. An agent's
-- own JWT cannot read other agents' leads (RLS), so the import route
-- cannot check cross-agent duplicates through a plain SELECT. This
-- function takes the caller's OWN candidate keys and returns ONLY
-- the keys that already exist — the caller learns nothing except
-- whether a contact they already supplied is a duplicate. It never
-- returns another lead's phone, email, or any other field: phone
-- matches return only the phone key, email matches only the email.
-- Phone matching uses the same normalisation as lib/app-shell
-- phoneDigits (strip non-digits; a bare 10-digit North American
-- number gets the +1 country code), so "(905) 555-0142" and
-- "9055550142" match.
--
-- No broker-compensation wording in this layer.

-- ---------------------------------------------------------------------------
-- 1. leads.marketing_consent_at — the marketing choice's own timestamp.
--    NULL = no marketing consent recorded. Service consent keeps its
--    existing column (consent_at).
-- ---------------------------------------------------------------------------
alter table public.leads
  add column if not exists marketing_consent_at timestamptz;

comment on column public.leads.marketing_consent_at is
  'When marketing consent was given (NULL = no marketing consent). Separate from consent_at (service-contact consent). Set by the agent lead-import / manual-add paths, CRM item 5.';

-- ---------------------------------------------------------------------------
-- 2. agent_lead_imports — one row per confirmed import.
-- ---------------------------------------------------------------------------
create table if not exists public.agent_lead_imports (
  id uuid primary key default gen_random_uuid(),
  agent_profile_id uuid not null references public.agent_profiles(id) on delete cascade,
  filename text not null,
  rows_total integer not null default 0,
  rows_valid integer not null default 0,
  rows_imported integer not null default 0,
  rows_skipped integer not null default 0,
  created_at timestamptz not null default now(),
  constraint agent_lead_imports_counts_non_negative check (
    rows_total >= 0 and rows_valid >= 0 and rows_imported >= 0 and rows_skipped >= 0
  ),
  constraint agent_lead_imports_imported_le_valid check (rows_imported <= rows_valid),
  constraint agent_lead_imports_skipped_le_total check (rows_skipped <= rows_total)
);

create index if not exists agent_lead_imports_agent_idx
  on public.agent_lead_imports(agent_profile_id, created_at desc);

alter table public.agent_lead_imports enable row level security;

-- Admin: full access.
drop policy if exists admin_all_agent_lead_imports on public.agent_lead_imports;
create policy admin_all_agent_lead_imports on public.agent_lead_imports
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Agent: SELECT + INSERT only their own log rows. No UPDATE / DELETE
-- — the log is a record; only an admin removes a row, via the admin
-- policy. An agent can never plant a log row in another agent's book.
drop policy if exists agent_read_own_lead_imports on public.agent_lead_imports;
create policy agent_read_own_lead_imports on public.agent_lead_imports
  for select to authenticated
  using (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

drop policy if exists agent_insert_own_lead_imports on public.agent_lead_imports;
create policy agent_insert_own_lead_imports on public.agent_lead_imports
  for insert to authenticated
  with check (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

-- ---------------------------------------------------------------------------
-- 3. existing_lead_contacts — cross-agent dedupe lookup (see header).
--    SECURITY DEFINER so it can see every lead's contact keys; the
--    result reveals only keys the caller already supplied. Executable
--    by authenticated users only (not anon, not public).
-- ---------------------------------------------------------------------------
create or replace function public.existing_lead_contacts(phones text[], emails text[])
returns table (phone_digits text, email text)
language sql
security definer
stable
set search_path = public
as $$
  select distinct
    case
      when length(regexp_replace(l.phone, '\D', '', 'g')) = 10
        then '1' || regexp_replace(l.phone, '\D', '', 'g')
      else regexp_replace(l.phone, '\D', '', 'g')
    end,
    null::text
  from public.leads l
  where l.phone is not null
    and regexp_replace(l.phone, '\D', '', 'g') <> ''
    and (
      case
        when length(regexp_replace(l.phone, '\D', '', 'g')) = 10
          then '1' || regexp_replace(l.phone, '\D', '', 'g')
        else regexp_replace(l.phone, '\D', '', 'g')
      end
    ) = any (coalesce(phones, '{}'))
  union
  select distinct
    null::text,
    lower(btrim(l.email))
  from public.leads l
  where l.email is not null
    and lower(btrim(l.email)) <> ''
    and lower(btrim(l.email)) = any (coalesce(emails, '{}'))
$$;

revoke all on function public.existing_lead_contacts(text[], text[]) from public;
revoke all on function public.existing_lead_contacts(text[], text[]) from anon;
grant execute on function public.existing_lead_contacts(text[], text[]) to authenticated;
