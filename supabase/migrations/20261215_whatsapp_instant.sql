-- Instant WhatsApp auto-reply audit (Dec 15, 2026). Additive only.
-- NOT applied by this build: Sam reviews, then apply before live enable.
-- wa_message_id unique = webhook idempotency claim.
create table if not exists public.whatsapp_instant_audit (
  id uuid primary key default gen_random_uuid(),
  wa_message_id text not null unique,
  wa_id text not null,
  lead_id uuid,
  action text not null default 'pending',
  template text,
  reason text,
  dry_run boolean not null default true,
  outbound_wa_message_id text,
  stage text,
  captured jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists whatsapp_instant_audit_wa_id_idx
  on public.whatsapp_instant_audit (wa_id, created_at desc);
alter table public.whatsapp_instant_audit enable row level security;
-- No anon/authenticated policies: service-role only (webhook + CRM server).
