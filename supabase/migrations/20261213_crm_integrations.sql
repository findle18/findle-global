-- Findle CRM Google (Gmail+Calendar) + Zoom integrations (2026-12-13).
-- Additive only. OAuth tokens stored AES-256-GCM encrypted server-side;
-- plaintext never reaches the client. RLS: owner-only (the team member who
-- connected), anon has no policy = zero access. Providers stay gated
-- until GOOGLE_CLIENT_ID/SECRET / ZOOM_CLIENT_ID/SECRET env are set.

create table if not exists public.crm_integration_tokens (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  provider text not null check (provider in ('google','zoom')),
  status text not null default 'connected',
  account_email text,
  payload jsonb not null default '{}'::jsonb, -- {access, refresh, expiresAt} encrypted strings
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, provider)
);
alter table public.crm_integration_tokens enable row level security;
drop policy if exists crm_integration_tokens_owner on public.crm_integration_tokens;
create policy crm_integration_tokens_owner on public.crm_integration_tokens
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Synced Gmail threads / calendar events / Zoom meetings, deduped by
-- external id, linked to a CRM contact when matched.
create table if not exists public.crm_integration_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  provider text not null check (provider in ('google','zoom')),
  kind text not null, -- gmail_thread | calendar_event | zoom_meeting
  external_id text not null,
  contact_id uuid,
  status text not null default 'synced',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, provider, external_id)
);
alter table public.crm_integration_events enable row level security;
drop policy if exists crm_integration_events_owner on public.crm_integration_events;
create policy crm_integration_events_owner on public.crm_integration_events
  for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());
create index if not exists crm_integration_events_contact_idx
  on public.crm_integration_events (contact_id, created_at desc);
