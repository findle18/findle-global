-- Findle.global — WhatsApp inbox (2026-11-23)
-- Stores WhatsApp Cloud API messages for the Findle business number
-- (+1 437-432-0003, phone_number_id 1466117356584488) so conversations
-- are visible in the admin CRM (/admin/whatsapp).
--
-- Writes happen ONLY from the /api/whatsapp/webhook route handler using
-- the service-role key (Meta webhook events) and from server-side send
-- logging. There is deliberately NO anon or authenticated INSERT/UPDATE
-- policy: the table is not writable from the browser.
--
-- Reads: admin only, via public.is_admin() (same pattern as
-- lead_activity in 006_crm_release_2.sql).
--
-- NON-DESTRUCTIVE: creates one new table; nothing existing is touched.
-- Rollback: drop table public.whatsapp_messages;

create table if not exists public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  wa_message_id text unique,
  direction text not null check (direction in ('in', 'out')),
  wa_id text not null,
  contact_name text,
  lead_id uuid references public.leads (id) on delete set null,
  body text,
  message_type text,
  status text,
  wa_timestamp timestamptz,
  raw jsonb,
  created_at timestamptz not null default now()
);

create index if not exists whatsapp_messages_thread_idx
  on public.whatsapp_messages (wa_id, wa_timestamp desc);

create index if not exists whatsapp_messages_recent_idx
  on public.whatsapp_messages (created_at desc);

alter table public.whatsapp_messages enable row level security;

drop policy if exists "admin_read_whatsapp_messages" on public.whatsapp_messages;
create policy "admin_read_whatsapp_messages"
  on public.whatsapp_messages for select
  to authenticated
  using (public.is_admin());
