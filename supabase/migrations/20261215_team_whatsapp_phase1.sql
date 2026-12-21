-- Findle Team WhatsApp Inbox — Phase 1: data + roles (Dec 15, 2026)
-- PREVIEW ONLY. Additive. NOT applied to production by this build;
-- Sam reviews, then applies before any live enable (Phase 5).
-- Rollback: drop table public.whatsapp_notes;
--           drop table public.whatsapp_conversations;
--           drop function public.wa_can_access_conversation(uuid);
--
-- One conversation row per WhatsApp contact on the Findle number
-- (+1 437-432-0003). The contact-first intake flow runs INSIDE the
-- assigned conversation (intake_stage below) — one system, not two:
-- intake decides what gets said first, assignment decides who owns
-- the chat and who can see it. Unassigned chats queue for Sam/triage.
--
-- Writes: server-side only (webhook + CRM server, service role).
-- No anon policies. Authenticated reads/notes follow CRM roles via
-- public.crm_role(): owner (Sam) all; broker (Nidhi) finance only;
-- agent own assigned only (unassigned queue visibility is Sam's
-- open decision — default own-only, matching current CRM rule).

create table if not exists public.whatsapp_conversations (
  id uuid primary key default gen_random_uuid(),
  wa_id text not null unique,
  contact_name text,
  lead_id uuid references public.leads (id) on delete set null,
  contact_id uuid,
  assigned_agent_id uuid,
  status text not null default 'unassigned'
    check (status in ('unassigned', 'open', 'closed')),
  vertical text not null default 'realty'
    check (vertical in ('realty', 'finance', 'both')),
  -- Contact-first intake state, merged into the conversation:
  -- greeting -> name/number/consent -> qualify -> info.
  -- refuse/has-agent parks at 'draft_alert' (draft + alert, no info).
  intake_stage text not null default 'greeting'
    check (intake_stage in ('greeting', 'capture', 'consent',
                            'qualify', 'info', 'draft_alert', 'done')),
  consent boolean not null default false,
  opted_out boolean not null default false,
  is_spam boolean not null default false,
  last_inbound_at timestamptz,
  last_outbound_at timestamptz,
  first_response_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists whatsapp_conversations_queue_idx
  on public.whatsapp_conversations (status, last_inbound_at desc);
create index if not exists whatsapp_conversations_agent_idx
  on public.whatsapp_conversations (assigned_agent_id, status);
create index if not exists whatsapp_conversations_lead_idx
  on public.whatsapp_conversations (lead_id);

create table if not exists public.whatsapp_notes (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null
    references public.whatsapp_conversations (id) on delete cascade,
  author_id uuid not null,
  body text not null,
  mentions uuid[] not null default '{}',
  created_at timestamptz not null default now()
);

create index if not exists whatsapp_notes_conversation_idx
  on public.whatsapp_notes (conversation_id, created_at);

-- Role gate, mirroring CRM contact scoping (lib/crm-phase6-engine.ts).
create or replace function public.wa_can_access_conversation(p_conversation uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.whatsapp_conversations c
    where c.id = p_conversation and (
      public.crm_role() = 'owner'
      or (public.crm_role() = 'broker' and c.vertical in ('finance', 'both'))
      or (public.crm_role() = 'agent' and c.vertical <> 'finance'
          and c.assigned_agent_id = auth.uid())
    )
  )
$$;

alter table public.whatsapp_conversations enable row level security;
alter table public.whatsapp_notes enable row level security;

drop policy if exists wa_conversations_access on public.whatsapp_conversations;
create policy wa_conversations_access on public.whatsapp_conversations
  for select to authenticated
  using (public.wa_can_access_conversation(id));

-- Assignment/status changes go through the CRM server (service role)
-- so every change is audited; no direct browser update policy.

drop policy if exists wa_notes_read on public.whatsapp_notes;
create policy wa_notes_read on public.whatsapp_notes
  for select to authenticated
  using (public.wa_can_access_conversation(conversation_id));

drop policy if exists wa_notes_insert on public.whatsapp_notes;
create policy wa_notes_insert on public.whatsapp_notes
  for insert to authenticated
  with check (author_id = auth.uid()
              and public.wa_can_access_conversation(conversation_id));
