-- Phase1 professional CRM: additive, not applied by preview build.
alter table public.leads add column if not exists lost_reason text;
alter table public.leads add column if not exists first_contact_at timestamptz;
alter table public.leads add column if not exists next_action_due_at timestamptz;
create index if not exists leads_next_action_due_idx on public.leads(next_action_due_at);
