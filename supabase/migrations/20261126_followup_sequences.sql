-- Findle Experts — Follow-up automation (sequences), CRM item 2 (2026-11-26).
--
-- ADDITIVE ONLY: three new tables, two new nullable columns on
-- public.crm_tasks, no changes to existing columns, no weakening of
-- existing RLS. PREVIEW ONLY — production go is Sam's separate call.
--
-- WHAT A SEQUENCE IS: a sequence is a list of suggested touches
-- (call / WhatsApp / text / email) on day offsets from enrolment.
-- A sequence NEVER sends anything. When a step becomes due, the
-- runner creates one public.crm_tasks row (a reminder). The agent
-- writes and sends in their own words. Completing that task advances
-- the enrolment to the next step; after the last step the enrolment
-- is done. No message, email, or WhatsApp send exists on this path.
--
-- CONSENT GATE (hard rule, same as routing item 1): a lead is
-- enrolled automatically ONLY when contact_consent = true. The
-- gate lives in the pure engine (lib/followup-sequences.ts), in the
-- runner's fetch query, and in the enrol API routes. Manual enrol
-- of a consent-false lead is refused with a plain-English error.
--
-- ONE ACTIVE ENROLMENT PER LEAD: a partial unique index enforces
-- it at the database level (status = 'active'). Pausing keeps the
-- row (status 'paused'); a paused enrolment creates no tasks until
-- resumed. Re-enrolling a lead with a done enrolment starts a fresh
-- enrolment row.
--
-- ONE ACTIVE SEQUENCE PER AGENT: a partial unique index enforces it
-- (agent_profile_id NOT NULL, is_active). The HQ default is the one
-- sequence with agent_profile_id NULL; it is the fallback when an
-- agent has no active sequence of their own. Agents read the HQ
-- default but can never edit it (RLS: their rows only).
--
-- crm_tasks gains followup_enrolment_id + followup_step_index so a
-- task knows which enrolment step it is. Advance-on-complete reads
-- those two columns; ordinary tasks have them NULL and behave
-- exactly as before.

-- ---------------------------------------------------------------------------
-- 1. followup_sequences — one row per sequence. agent_profile_id NULL
--    = the HQ default. name is the plain-English title the agent sees.
-- ---------------------------------------------------------------------------
create table if not exists public.followup_sequences (
  id uuid primary key default gen_random_uuid(),
  agent_profile_id uuid references public.agent_profiles(id) on delete cascade,
  name text not null check (char_length(name) >= 1 and char_length(name) <= 100),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- At most one active sequence per agent (the one enrolment picks).
create unique index if not exists followup_sequences_one_active_per_agent_idx
  on public.followup_sequences(agent_profile_id)
  where is_active and agent_profile_id is not null;

create index if not exists followup_sequences_agent_idx
  on public.followup_sequences(agent_profile_id, created_at desc);

alter table public.followup_sequences enable row level security;

-- Admin: full access.
drop policy if exists admin_all_followup_sequences on public.followup_sequences;
create policy admin_all_followup_sequences on public.followup_sequences
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Agent: SELECT their own sequences AND the HQ default (NULL owner).
drop policy if exists agent_read_own_followup_sequences on public.followup_sequences;
create policy agent_read_own_followup_sequences on public.followup_sequences
  for select to authenticated
  using (
    agent_profile_id is null
    or agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid())
  );

-- Agent: INSERT / UPDATE / DELETE only their own sequences (never the
-- HQ default: agent_profile_id must be their own profile, never NULL).
drop policy if exists agent_insert_own_followup_sequences on public.followup_sequences;
create policy agent_insert_own_followup_sequences on public.followup_sequences
  for insert to authenticated
  with check (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

drop policy if exists agent_update_own_followup_sequences on public.followup_sequences;
create policy agent_update_own_followup_sequences on public.followup_sequences
  for update to authenticated
  using (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()))
  with check (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

drop policy if exists agent_delete_own_followup_sequences on public.followup_sequences;
create policy agent_delete_own_followup_sequences on public.followup_sequences
  for delete to authenticated
  using (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

-- ---------------------------------------------------------------------------
-- 2. followup_sequence_steps — the touches in a sequence, in order.
--    day_offset: days after enrolment (0 = same day). channel is a
--    SUGGESTION only; suggested_text is wording the agent may rewrite.
--    Nothing here is ever sent automatically.
-- ---------------------------------------------------------------------------
create table if not exists public.followup_sequence_steps (
  id uuid primary key default gen_random_uuid(),
  sequence_id uuid not null references public.followup_sequences(id) on delete cascade,
  day_offset integer not null check (day_offset >= 0 and day_offset <= 90),
  channel text not null check (channel in ('call', 'whatsapp', 'text', 'email')),
  suggested_text text not null check (char_length(suggested_text) >= 1 and char_length(suggested_text) <= 500),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists followup_sequence_steps_sequence_idx
  on public.followup_sequence_steps(sequence_id, sort_order, day_offset);

alter table public.followup_sequence_steps enable row level security;

-- Admin: full access.
drop policy if exists admin_all_followup_sequence_steps on public.followup_sequence_steps;
create policy admin_all_followup_sequence_steps on public.followup_sequence_steps
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Agent: read steps of sequences they can read (their own + HQ default).
drop policy if exists agent_read_followup_sequence_steps on public.followup_sequence_steps;
create policy agent_read_followup_sequence_steps on public.followup_sequence_steps
  for select to authenticated
  using (exists (
    select 1 from public.followup_sequences s
    where s.id = followup_sequence_steps.sequence_id
      and (s.agent_profile_id is null
        or s.agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()))
  ));

-- Agent: write steps only on their own sequences (never the HQ default).
drop policy if exists agent_write_own_followup_sequence_steps on public.followup_sequence_steps;
create policy agent_write_own_followup_sequence_steps on public.followup_sequence_steps
  for all to authenticated
  using (exists (
    select 1 from public.followup_sequences s
    where s.id = followup_sequence_steps.sequence_id
      and s.agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid())
  ))
  with check (exists (
    select 1 from public.followup_sequences s
    where s.id = followup_sequence_steps.sequence_id
      and s.agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid())
  ));

-- ---------------------------------------------------------------------------
-- 3. lead_sequence_enrolments — one row per lead in a sequence.
--    current_step: index into the sequence's steps (0-based).
--    next_due_at: enrolled_at + current step's day_offset.
--    status: 'active' | 'paused' | 'done'.
-- ---------------------------------------------------------------------------
create table if not exists public.lead_sequence_enrolments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  sequence_id uuid not null references public.followup_sequences(id) on delete cascade,
  agent_profile_id uuid not null references public.agent_profiles(id) on delete cascade,
  current_step integer not null default 0 check (current_step >= 0),
  next_due_at timestamptz,
  status text not null default 'active'
    check (status in ('active', 'paused', 'done')),
  enrolled_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- A lead has at most ONE active enrolment.
create unique index if not exists lead_sequence_enrolments_one_active_per_lead_idx
  on public.lead_sequence_enrolments(lead_id)
  where status = 'active';

create index if not exists lead_sequence_enrolments_agent_idx
  on public.lead_sequence_enrolments(agent_profile_id, status, next_due_at);
create index if not exists lead_sequence_enrolments_due_idx
  on public.lead_sequence_enrolments(next_due_at)
  where status = 'active';

alter table public.lead_sequence_enrolments enable row level security;

-- Admin: full access.
drop policy if exists admin_all_lead_sequence_enrolments on public.lead_sequence_enrolments;
create policy admin_all_lead_sequence_enrolments on public.lead_sequence_enrolments
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Agent: SELECT / INSERT / UPDATE only their own enrolments. No
-- DELETE — only an admin removes an enrolment row, via the admin
-- policy. (A paused enrolment is how an agent stops one.)
drop policy if exists agent_read_own_lead_sequence_enrolments on public.lead_sequence_enrolments;
create policy agent_read_own_lead_sequence_enrolments on public.lead_sequence_enrolments
  for select to authenticated
  using (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

drop policy if exists agent_insert_own_lead_sequence_enrolments on public.lead_sequence_enrolments;
create policy agent_insert_own_lead_sequence_enrolments on public.lead_sequence_enrolments
  for insert to authenticated
  with check (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

drop policy if exists agent_update_own_lead_sequence_enrolments on public.lead_sequence_enrolments;
create policy agent_update_own_lead_sequence_enrolments on public.lead_sequence_enrolments
  for update to authenticated
  using (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()))
  with check (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

-- ---------------------------------------------------------------------------
-- 4. crm_tasks linkage — which enrolment step a reminder task is.
--    NULL on every ordinary task; advance-on-complete reads these two
--    columns only. No other change to crm_tasks.
-- ---------------------------------------------------------------------------
alter table public.crm_tasks
  add column if not exists followup_enrolment_id uuid references public.lead_sequence_enrolments(id) on delete set null,
  add column if not exists followup_step_index integer;

create index if not exists crm_tasks_followup_enrolment_idx
  on public.crm_tasks(followup_enrolment_id, followup_step_index)
  where followup_enrolment_id is not null;

-- updated_at maintenance on the two new tables (reuses the Phase 0
-- touch_updated_at function; no trigger is added to crm_tasks here —
-- its existing trigger already covers it).
drop trigger if exists followup_sequences_touch on public.followup_sequences;
create trigger followup_sequences_touch before update on public.followup_sequences
  for each row execute function public.touch_updated_at();

drop trigger if exists lead_sequence_enrolments_touch on public.lead_sequence_enrolments;
create trigger lead_sequence_enrolments_touch before update on public.lead_sequence_enrolments
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 5. Seed: ONE HQ default sequence ("First-week follow-up"), steps
--    day 1 (call), day 3 (WhatsApp), day 7 (email). Suggested wording
--    only — the agent rewrites it, and nothing is ever sent by the
--    system. Idempotent: does nothing when an active HQ default
--    already exists. No other sequence is seeded; agents create
--    their own.
-- ---------------------------------------------------------------------------
with hq as (
  insert into public.followup_sequences (agent_profile_id, name, is_active)
  select null, 'First-week follow-up', true
  where not exists (
    select 1 from public.followup_sequences
    where agent_profile_id is null and is_active
  )
  returning id
)
insert into public.followup_sequence_steps (sequence_id, day_offset, channel, suggested_text, sort_order)
select hq.id, v.day_offset, v.channel, v.suggested_text, v.sort_order
from hq,
  (values
    (1, 'call', 'Just checking in on the project you asked about — do you have two minutes to talk it through?', 0),
    (3, 'whatsapp', 'Sharing a quick update on the project you asked about — happy to walk through pricing and availability when you are free.', 1),
    (7, 'email', 'Following up on your enquiry — here is a short summary of the project, pricing and next steps. Reply any time and I will pick it up.', 2)
  ) as v(day_offset, channel, suggested_text, sort_order);
