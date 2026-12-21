-- My Findle preview tables (2026-11-26). Preview-only scope; no existing
-- table is altered. All tables RLS-enabled. No cron reads any of these
-- tables. Financial values live only in row payloads owned by the account,
-- never in events (events carry coarse metadata only).
create table if not exists public.my_findle_pending_actions (
  token text primary key,
  user_id uuid null,
  action text not null,
  destination text not null,
  payload jsonb not null default '{}'::jsonb,
  expires_at timestamptz not null,
  consumed_at timestamptz null,
  created_at timestamptz not null default now()
);
alter table public.my_findle_pending_actions enable row level security;
drop policy if exists "my_findle_pending_insert" on public.my_findle_pending_actions;
create policy "my_findle_pending_insert" on public.my_findle_pending_actions
  for insert to anon, authenticated with check (true);

-- Consume a pending action exactly once. SECURITY DEFINER so the payload
-- is never directly readable by anon; the caller must know the token.
create or replace function public.my_findle_consume_pending(p_token text, p_user_id uuid)
returns jsonb language plpgsql security definer as $$
declare r record;
begin
  select * into r from public.my_findle_pending_actions where token = p_token;
  if r.token is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if r.consumed_at is not null then return jsonb_build_object('ok', false, 'error', 'already_consumed'); end if;
  if r.expires_at < now() then return jsonb_build_object('ok', false, 'error', 'expired'); end if;
  if r.user_id is not null and r.user_id <> p_user_id then return jsonb_build_object('ok', false, 'error', 'wrong_account'); end if;
  update public.my_findle_pending_actions set consumed_at = now(), user_id = coalesce(r.user_id, p_user_id) where token = p_token;
  return jsonb_build_object('ok', true, 'action', r.action, 'destination', r.destination, 'payload', r.payload);
end $$;

create table if not exists public.my_findle_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  user_id uuid null,
  session_id text not null,
  event text not null,
  surface text null,
  meta jsonb not null default '{}'::jsonb
);
alter table public.my_findle_events enable row level security;
drop policy if exists "my_findle_events_insert" on public.my_findle_events;
create policy "my_findle_events_insert" on public.my_findle_events
  for insert to anon, authenticated with check (true);

-- Aggregate-only counts for the preview metrics panel (no row reads).
create or replace function public.my_findle_event_counts()
returns jsonb language sql security definer as $$
  select coalesce(jsonb_object_agg(event, cnt), '{}'::jsonb)
  from (select event, count(*)::int as cnt from public.my_findle_events group by event) s;
$$;

create table if not exists public.my_findle_viewings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  rental_id text not null,
  rental_title text not null,
  slot_label text not null,
  slot_date text null,
  status text not null default 'awaiting_confirmation',
  lister_token text not null,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz null
);
alter table public.my_findle_viewings enable row level security;
drop policy if exists "my_findle_viewings_own" on public.my_findle_viewings;
create policy "my_findle_viewings_own" on public.my_findle_viewings
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Demo-lister confirm: token-gated, SECURITY DEFINER (the lister is
-- simulated in the preview; the token is issued once at creation).
create or replace function public.my_findle_confirm_viewing(p_id uuid, p_token text)
returns jsonb language plpgsql security definer as $$
declare r record;
begin
  select * into r from public.my_findle_viewings where id = p_id;
  if r.id is null then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if r.lister_token <> p_token then return jsonb_build_object('ok', false, 'error', 'bad_token'); end if;
  if r.status = 'confirmed' then return jsonb_build_object('ok', true, 'already', true, 'status', r.status); end if;
  update public.my_findle_viewings set status = 'confirmed', confirmed_at = now() where id = p_id;
  return jsonb_build_object('ok', true, 'status', 'confirmed');
end $$;

create table if not exists public.my_findle_rental_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  rental_id text not null,
  rental_title text not null,
  status text not null default 'received',
  applicant jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.my_findle_rental_applications enable row level security;
drop policy if exists "my_findle_applications_own" on public.my_findle_rental_applications;
create policy "my_findle_applications_own" on public.my_findle_rental_applications
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.my_findle_leases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  rental_id text not null,
  rental_title text not null,
  viewing_id uuid null,
  monthly_rent_cents int not null,
  status text not null default 'draft',
  tenant_signed boolean not null default false,
  owner_signed boolean not null default false,
  brokerage_signed boolean not null default false,
  conditions_cleared boolean not null default false,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.my_findle_leases enable row level security;
drop policy if exists "my_findle_leases_own" on public.my_findle_leases;
create policy "my_findle_leases_own" on public.my_findle_leases
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create sequence if not exists public.my_findle_invoice_seq;
create table if not exists public.my_findle_rental_invoices (
  id uuid primary key default gen_random_uuid(),
  lease_id uuid not null unique,
  user_id uuid not null,
  invoice_no text not null unique,
  amount_cents int not null default 49900,
  tax_cents int not null default 0,
  total_cents int not null default 49900,
  payer text not null,
  status text not null default 'sample_issued',
  created_at timestamptz not null default now()
);
alter table public.my_findle_rental_invoices enable row level security;
drop policy if exists "my_findle_invoices_own" on public.my_findle_rental_invoices;
create policy "my_findle_invoices_own" on public.my_findle_rental_invoices
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Issue the $499 SAMPLE invoice exactly once per lease. Idempotency is
-- enforced twice: the UNIQUE(lease_id) constraint AND on-conflict
-- do-nothing here. Requires all parties signed + conditions cleared +
-- Findle verified, otherwise returns ok:false with the missing items.
create or replace function public.my_findle_issue_invoice(p_lease_id uuid, p_user_id uuid, p_payer text)
returns jsonb language plpgsql security definer as $$
declare l record; inv record; n text;
begin
  select * into l from public.my_findle_leases where id = p_lease_id;
  if l.id is null then return jsonb_build_object('ok', false, 'error', 'lease_not_found'); end if;
  if l.user_id <> p_user_id then return jsonb_build_object('ok', false, 'error', 'wrong_account'); end if;
  select * into inv from public.my_findle_rental_invoices where lease_id = p_lease_id;
  if inv.id is not null then return jsonb_build_object('ok', true, 'already', true, 'invoice_no', inv.invoice_no, 'total_cents', inv.total_cents); end if;
  if not (l.tenant_signed and l.owner_signed and l.brokerage_signed) then return jsonb_build_object('ok', false, 'error', 'signatures_incomplete'); end if;
  if not l.conditions_cleared then return jsonb_build_object('ok', false, 'error', 'conditions_open'); end if;
  if not l.verified then return jsonb_build_object('ok', false, 'error', 'not_verified'); end if;
  n := 'MF-SAMPLE-' || lpad(nextval('public.my_findle_invoice_seq')::text, 6, '0');
  insert into public.my_findle_rental_invoices (lease_id, user_id, invoice_no, amount_cents, tax_cents, total_cents, payer, status)
    values (p_lease_id, p_user_id, n, 49900, 0, 49900, p_payer, 'sample_issued')
    on conflict (lease_id) do nothing
    returning * into inv;
  if inv.id is null then
    select * into inv from public.my_findle_rental_invoices where lease_id = p_lease_id;
    return jsonb_build_object('ok', true, 'already', true, 'invoice_no', inv.invoice_no, 'total_cents', inv.total_cents);
  end if;
  return jsonb_build_object('ok', true, 'already', false, 'invoice_no', inv.invoice_no, 'total_cents', inv.total_cents);
end $$;

create table if not exists public.my_findle_saved_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  kind text not null,
  ref_id text not null,
  title text null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(user_id, kind, ref_id)
);
alter table public.my_findle_saved_items enable row level security;
drop policy if exists "my_findle_saved_own" on public.my_findle_saved_items;
create policy "my_findle_saved_own" on public.my_findle_saved_items
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
