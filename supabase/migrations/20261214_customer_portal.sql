-- Customer portal (Dec 14, 2026): saved MLS listings + consent-based
-- agent visibility. IDX listings only — never VOW/sold, never AI.
create table if not exists public.customer_saved_listings(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  listing_key text not null,
  listing_kind text not null default 'sale' check(listing_kind in ('sale','rental')),
  created_at timestamptz not null default now(),
  unique(user_id,listing_key));
create table if not exists public.customer_portal_preferences(
  user_id uuid primary key,
  share_with_agent boolean not null default false,
  assigned_agent_id uuid references public.agent_profiles(id) on delete set null,
  consent_at timestamptz,
  updated_at timestamptz not null default now());
alter table public.customer_saved_listings enable row level security;
alter table public.customer_portal_preferences enable row level security;
drop policy if exists customer_saved_own on public.customer_saved_listings;
create policy customer_saved_own on public.customer_saved_listings for all to authenticated
  using(user_id=auth.uid() or public.is_admin())
  with check(user_id=auth.uid() or public.is_admin());
drop policy if exists customer_saved_agent_read on public.customer_saved_listings;
create policy customer_saved_agent_read on public.customer_saved_listings for select to authenticated
  using(exists(select 1 from public.customer_portal_preferences p
    join public.agent_profiles a on a.id=p.assigned_agent_id
    where p.user_id=customer_saved_listings.user_id and p.share_with_agent=true and a.user_id=auth.uid()));
drop policy if exists customer_prefs_own on public.customer_portal_preferences;
create policy customer_prefs_own on public.customer_portal_preferences for all to authenticated
  using(user_id=auth.uid() or public.is_admin())
  with check(user_id=auth.uid() or public.is_admin());
create index if not exists customer_saved_user_idx on public.customer_saved_listings(user_id,created_at desc);
alter table public.mls_listings add column if not exists basement text, add column if not exists lot_width numeric;
alter table public.mls_sold_listings add column if not exists basement text, add column if not exists lot_width numeric;
