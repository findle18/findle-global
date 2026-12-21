-- Unified CRM integration (Dec 14, 2026): routing dry-run log +
-- automation drafts. RLS on, no policies: service-role server only.
-- Drafts are disabled by construction; no live send without Sam go.
create table if not exists public.crm_routing_dry_runs(
  id uuid primary key default gen_random_uuid(),
  lead_id uuid, contact_key text, vertical text,
  suggested_member_id uuid, suggested_email text, reason text,
  created_by uuid, created_at timestamptz not null default now());
create table if not exists public.crm_automation_drafts(
  id uuid primary key default gen_random_uuid(),
  name text not null, trigger text not null, channel text not null default 'email',
  template text not null, enabled boolean not null default false check(enabled=false),
  created_by uuid, created_at timestamptz not null default now());
alter table public.crm_routing_dry_runs enable row level security;
alter table public.crm_automation_drafts enable row level security;
create index if not exists crm_routing_dry_runs_created_idx on public.crm_routing_dry_runs(created_at desc);
