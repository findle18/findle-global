-- Findle Experts — Appointments, CRM item 4 (2026-11-26).
--
-- ADDITIVE ONLY: one new table, one new nullable column on
-- public.crm_tasks, no changes to existing columns, no weakening of
-- existing RLS. PREVIEW ONLY — production go is Sam's separate call.
--
-- In-workspace scheduling only. NO external calendar sync in this
-- item (Google Calendar sync is a possible later step, not built here).
--
-- APPOINTMENTS: an agent books time with one of their own leads.
--   * type: call / video / in-person / showing.
--   * status: scheduled / completed / cancelled / no-show.
--   * Overlap is a WARNING, never a hard block — an agent may
--     double-book deliberately. The check lives in lib/appointments.ts
--     and the API returns overlapWarning on create; the row is still
--     created.
--   * A lead's appointments are visible to the agent who owns the lead
--     (leads.agent_id match) and to admin.
--
-- REMINDER TASK: creating an appointment also creates ONE linked
-- public.crm_tasks row (a reminder, due on the appointment's Toronto
-- date, titled e.g. "Call with Priya Sharma") — the same pattern as
-- the follow-up sequences (item 2). One reminder per appointment.
--   * Completing the appointment marks its reminder done.
--   * Cancelling the appointment DELETES its reminder task.
--   * A no-show leaves the reminder open — the agent still has to
--     rebook (the appointment lands in "Needs a new time").
-- The link is crm_tasks.appointment_id (nullable; NULL on every
-- ordinary task and on every sequence reminder task).
--
-- CONSENT: creating an appointment requires the lead to belong to the
-- calling agent (or admin). The ownership check lives server-side in
-- the API routes AND in the RLS policies below. No consent gate is
-- added here: the lead is already in the agent's pipeline.
--
-- No broker-compensation wording in this layer.

-- ---------------------------------------------------------------------------
-- 1. appointments
-- ---------------------------------------------------------------------------
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  agent_profile_id uuid not null references public.agent_profiles(id) on delete cascade,
  scheduled_at timestamptz not null,
  duration_minutes integer not null default 30
    check (duration_minutes >= 15 and duration_minutes <= 240),
  type text not null default 'call'
    check (type in ('call', 'video', 'in-person', 'showing')),
  location_text text,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'completed', 'cancelled', 'no-show')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists appointments_agent_idx
  on public.appointments(agent_profile_id, scheduled_at);
create index if not exists appointments_lead_idx
  on public.appointments(lead_id, scheduled_at);
create index if not exists appointments_agent_status_idx
  on public.appointments(agent_profile_id, status, scheduled_at);

alter table public.appointments enable row level security;

-- Admin: full access.
drop policy if exists admin_all_appointments on public.appointments;
create policy admin_all_appointments on public.appointments
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Agent: SELECT their own appointments AND appointments on leads they
-- own (the two agree in practice — an appointment's agent is the
-- lead's agent — but the lead-ownership leg keeps a reassigned lead's
-- appointments visible to its new owner).
drop policy if exists agent_read_own_appointments on public.appointments;
create policy agent_read_own_appointments on public.appointments
  for select to authenticated
  using (
    agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid())
    or lead_id in (
      select l.id from public.leads l
      where l.agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid())
    )
  );

-- Agent: INSERT only their own appointments, and only for leads they own.
drop policy if exists agent_insert_own_appointments on public.appointments;
create policy agent_insert_own_appointments on public.appointments
  for insert to authenticated
  with check (
    agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid())
    and lead_id in (
      select l.id from public.leads l
      where l.agent_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid())
    )
  );

-- Agent: UPDATE / DELETE only their own appointments.
drop policy if exists agent_update_own_appointments on public.appointments;
create policy agent_update_own_appointments on public.appointments
  for update to authenticated
  using (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()))
  with check (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

drop policy if exists agent_delete_own_appointments on public.appointments;
create policy agent_delete_own_appointments on public.appointments
  for delete to authenticated
  using (agent_profile_id in (select p.id from public.agent_profiles p where p.user_id = auth.uid()));

-- updated_at maintenance (touch_updated_at already exists — item 0).
drop trigger if exists appointments_touch on public.appointments;
create trigger appointments_touch before update on public.appointments
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 2. crm_tasks linkage — which appointment a reminder task belongs to.
--    One new nullable column only. No other change to crm_tasks.
--    ON DELETE CASCADE: deleting an appointment removes its reminder.
-- ---------------------------------------------------------------------------
alter table public.crm_tasks
  add column if not exists appointment_id uuid references public.appointments(id) on delete cascade;

create index if not exists crm_tasks_appointment_idx
  on public.crm_tasks(appointment_id);
