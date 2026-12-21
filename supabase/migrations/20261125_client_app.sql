-- Findle Experts — Client app, Phase 1 (2026-11-25, design §4.2).
--
--   client_saved_projects — a signed-in client's saved projects, with
--                           per-project alert toggles (price change, new
--                           release, selling-status change). The live
--                           price/status is NEVER copied here: pages read
--                           it from c21_portal_listings (the one canonical
--                           inventory) and join on listing_id.
--   provider_profiles     — the §4.4 read model for the Providers
--                           directory (business, category, service area,
--                           contact, licence/registration number,
--                           photo/logo, featured flag, status). Item 4
--                           (provider workspace) builds profile
--                           management, enquiries and placements on top
--                           of this table — this migration is read side
--                           only, plus the enquiry intake below.
--   provider_enquiries    — a consented introduction to a provider:
--                           contact details + provider reference only,
--                           never financial details. service_consent is
--                           enforced by a CHECK constraint as well as
--                           RLS; marketing consent is separate and
--                           optional. No scheduled job reads this table.
--
-- Additive only — no existing table, column, or policy is changed.
-- PREVIEW ONLY — production go is Sam's separate call.
-- NEVER any broker commission / co-op wording in this layer.

-- ---------------------------------------------------------------------------
-- client_saved_projects
-- ---------------------------------------------------------------------------
create table if not exists public.client_saved_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  listing_id uuid not null,
  project_slug text,
  project_title text,
  alert_price_change boolean not null default true,
  alert_new_release boolean not null default true,
  alert_status_change boolean not null default true,
  created_at timestamptz not null default now(),
  constraint client_saved_projects_user_listing_unique
    unique (user_id, listing_id)
);

create index if not exists client_saved_projects_user_idx
  on public.client_saved_projects(user_id, created_at desc);
create index if not exists client_saved_projects_listing_idx
  on public.client_saved_projects(listing_id);

-- ---------------------------------------------------------------------------
-- provider_profiles (§4.4 read model)
-- ---------------------------------------------------------------------------
create table if not exists public.provider_profiles (
  id uuid primary key default gen_random_uuid(),
  business_name text not null,
  category text not null
    check (category in ('Mortgage', 'Legal', 'Moving', 'Home services')),
  service_area text,
  contact_name text,
  phone text,
  email text,
  website text,
  licence_number text,
  licence_regulator text,
  photo_url text,
  logo_url text,
  featured boolean not null default false,
  status text not null default 'draft'
    check (status in ('draft', 'published', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists provider_profiles_category_idx
  on public.provider_profiles(category, status);
create index if not exists provider_profiles_status_idx
  on public.provider_profiles(status);

drop trigger if exists provider_profiles_touch on public.provider_profiles;
create trigger provider_profiles_touch before update on public.provider_profiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- provider_enquiries — consented introductions, nothing more.
-- ---------------------------------------------------------------------------
create table if not exists public.provider_enquiries (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles(id) on delete cascade,
  client_user_id uuid not null,
  client_name text not null,
  client_email text not null,
  client_phone text,
  service_consent boolean not null default false,
  marketing_consent boolean not null default false,
  consent_at timestamptz not null default now(),
  consent_version text not null default 'v1',
  status text not null default 'new'
    check (status in ('new', 'contacted', 'closed')),
  created_at timestamptz not null default now(),
  constraint provider_enquiries_service_consent_check
    check (service_consent = true)
);

create index if not exists provider_enquiries_provider_idx
  on public.provider_enquiries(provider_id, created_at desc);
create index if not exists provider_enquiries_client_idx
  on public.provider_enquiries(client_user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Seed: Nidhi Sharma Mortgages — the verified anchor mortgage provider
-- (Findle Finance, verified 2026-11-06 from her Mortgage Alliance card
-- + independent FSRA verification; see lib/finance-provider.ts).
-- Published + featured so the directory is not empty on day one.
-- ---------------------------------------------------------------------------
insert into public.provider_profiles
  (business_name, category, service_area, contact_name, phone, email,
   website, licence_number, licence_regulator, featured, status)
select
  'Nidhi Sharma Mortgages', 'Mortgage', 'Ontario', 'Nidhi Sharma',
  '437-580-0999', 'nisharma@mortgagealliance.com',
  'mortgagealliance.com/NidhiSharma', '10530',
  'Financial Services Regulatory Authority of Ontario (FSRA)',
  true, 'published'
where not exists (
  select 1 from public.provider_profiles
  where business_name = 'Nidhi Sharma Mortgages'
);

-- ---------------------------------------------------------------------------
-- RLS — policies are INLINE expressions over auth.uid() only, never a
-- helper function reading the table being written (Phase 2 lesson:
-- a policy function reading the table under write breaks
-- INSERT ... RETURNING).
--
-- client_saved_projects / provider_enquiries: a client sees ONLY their
-- own rows; anonymous users get nothing (no anon policy exists).
-- provider_profiles: published rows are publicly readable (the
-- directory is public); drafts/suspended rows are readable by nobody
-- except the service role. Writes are service-role/admin only — there
-- is deliberately NO authenticated write policy here.
-- ---------------------------------------------------------------------------
alter table public.client_saved_projects enable row level security;
alter table public.provider_profiles enable row level security;
alter table public.provider_enquiries enable row level security;

drop policy if exists client_saved_projects_own on public.client_saved_projects;
create policy client_saved_projects_own on public.client_saved_projects
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists provider_profiles_published_read on public.provider_profiles;
create policy provider_profiles_published_read on public.provider_profiles
  for select to anon, authenticated
  using (status = 'published');

drop policy if exists provider_enquiries_own on public.provider_enquiries;
create policy provider_enquiries_own on public.provider_enquiries
  for all to authenticated
  using (auth.uid() = client_user_id)
  with check (auth.uid() = client_user_id and service_consent = true);
