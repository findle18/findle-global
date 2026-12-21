-- Phase 0 (2026-11-24): Deal file, deposit schedule, deal documents, CRM tasks.
-- Sam's own CRM replacement for NovaCRM (lapses Dec 1, 2026). Single-tenant:
-- admin-only access via public.is_admin() (role in JWT app_metadata, the same
-- gate the leads / whatsapp_messages tables use). Additive only — no existing
-- table, column, or policy is changed.
--
-- Money is stored in CENTS (bigint) so instalment sums are exact.
-- The CRM tracks contracts; it does not draft them (WebForms / brokerage).

-- ---------------------------------------------------------------------------
-- deals — one row per purchase Sam is running.
-- ---------------------------------------------------------------------------
create table if not exists public.deals (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads(id) on delete set null,
  listing_id uuid references public.c21_portal_listings(id) on delete set null,
  project_title text not null,
  unit text,
  purchase_price_cents bigint,
  price_basis text not null default 'As recorded on the agreement',
  deposit_total_cents bigint,
  status text not null default 'Offer submitted'
    check (status in ('Offer submitted','Conditional','Firm','Closed','Fell through','On hold')),
  offer_date date,
  irrevocable_at timestamptz,
  condition_deadline date,
  firm_date date,
  closing_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists deals_lead_id_idx on public.deals(lead_id);
create index if not exists deals_closing_idx on public.deals(closing_date);

-- ---------------------------------------------------------------------------
-- deal_deposits — the deposit schedule for a deal (due / amount / paid).
-- ---------------------------------------------------------------------------
create table if not exists public.deal_deposits (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  label text not null,
  due_date date not null,
  amount_cents bigint not null check (amount_cents >= 0),
  paid_on date,
  paid_amount_cents bigint,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists deal_deposits_deal_idx on public.deal_deposits(deal_id, due_date);

-- ---------------------------------------------------------------------------
-- deal_documents — metadata for files in the private deal-documents bucket.
-- ---------------------------------------------------------------------------
create table if not exists public.deal_documents (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals(id) on delete cascade,
  name text not null,
  storage_path text not null,
  mime_type text,
  size_bytes bigint,
  uploaded_at timestamptz not null default now()
);

create index if not exists deal_documents_deal_idx on public.deal_documents(deal_id);

-- ---------------------------------------------------------------------------
-- crm_tasks — Sam's task list, optionally tied to a lead and/or a deal.
-- ---------------------------------------------------------------------------
create table if not exists public.crm_tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  lead_id uuid references public.leads(id) on delete set null,
  deal_id uuid references public.deals(id) on delete set null,
  due_date date,
  priority text not null default 'Normal' check (priority in ('Low','Normal','High')),
  done boolean not null default false,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists crm_tasks_due_idx on public.crm_tasks(due_date) where not done;

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists deals_touch on public.deals;
create trigger deals_touch before update on public.deals
  for each row execute function public.touch_updated_at();

drop trigger if exists crm_tasks_touch on public.crm_tasks;
create trigger crm_tasks_touch before update on public.crm_tasks
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- RLS — admin only, same gate as whatsapp_messages.
-- ---------------------------------------------------------------------------
alter table public.deals enable row level security;
alter table public.deal_deposits enable row level security;
alter table public.deal_documents enable row level security;
alter table public.crm_tasks enable row level security;

drop policy if exists admin_all_deals on public.deals;
create policy admin_all_deals on public.deals
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists admin_all_deal_deposits on public.deal_deposits;
create policy admin_all_deal_deposits on public.deal_deposits
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists admin_all_deal_documents on public.deal_documents;
create policy admin_all_deal_documents on public.deal_documents
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists admin_all_crm_tasks on public.crm_tasks;
create policy admin_all_crm_tasks on public.crm_tasks
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- Private storage bucket for deal documents (agreements, deposit receipts).
-- NOT public: files may hold client financial documents.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('deal-documents', 'deal-documents', false)
on conflict (id) do nothing;

drop policy if exists admin_all_deal_documents_storage on storage.objects;
create policy admin_all_deal_documents_storage on storage.objects
  for all to authenticated
  using (bucket_id = 'deal-documents' and public.is_admin())
  with check (bucket_id = 'deal-documents' and public.is_admin());
