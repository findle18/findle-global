-- Findle.global — QA Stage 3+4 security migration (2026-11-05)
-- P0-1 admin role (app_metadata — enforced in app code, see lib/supabase.ts
--   isAdmin()), P0-2 otp_codes RLS, P0-3 leads RLS, P1-4 geo/saved-places
--   RLS, P1-5 admin write policies, P2-8 duplicate-guard function,
--   P2-9 guest service-request storage.
--
-- NON-DESTRUCTIVE: no rows are deleted or modified. The 4 existing leads
-- keep user_id NULL (they predate ownership tracking) and remain readable
-- only by admins. `leads.user_id` is added so future signed-in leads can
-- be owner-scoped; existing rows are admin-only by design.
-- Applied via the Supabase Management API database/query endpoint; verify
-- with: select tablename, rowsecurity from pg_tables where schemaname='public';
-- and: select tablename, policyname, cmd, roles from pg_policies where schemaname='public';

-- ---------------------------------------------------------------------------
-- Helper: is the calling JWT an admin? Reads app_metadata only.
-- user_metadata is user-editable and must NEVER be used for authorization.
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false)
$$;

grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- P0-2: otp_codes — RLS ON. Anon may INSERT only (send path). NO anon
-- SELECT/DELETE/UPDATE: code hashes are never readable with the anon key.
-- Verification reads/updates go through the service-role client in
-- app/api/otp/*, which bypasses RLS. The OTP send rate-limit count and
-- the stale-code delete in the send route also run on that client.
-- ---------------------------------------------------------------------------
alter table public.otp_codes enable row level security;

drop policy if exists "anon_insert_otp_codes" on public.otp_codes;
create policy "anon_insert_otp_codes"
  on public.otp_codes for insert
  to anon, authenticated
  with check (true);

-- ---------------------------------------------------------------------------
-- P0-3: leads — replace the any-authenticated-user read/update policies.
--   * anon INSERT only (VIP modal, chat with consent, service requests).
--   * authenticated users SELECT/UPDATE ONLY their own rows
--     (user_id = auth.uid()); rows with user_id NULL are admin-only.
--   * admins (app_metadata role) full SELECT/UPDATE.
-- Existing 4 leads have user_id NULL and stay admin-only; they are NOT
-- deleted or modified by this migration.
-- ---------------------------------------------------------------------------
alter table public.leads
  add column if not exists user_id uuid;

create index if not exists leads_user_id_idx on public.leads (user_id);

drop policy if exists "auth_read_leads" on public.leads;
drop policy if exists "auth_update_leads" on public.leads;

-- anon_insert_leads (INSERT, public, with_check true) is kept as-is.

drop policy if exists "own_read_leads" on public.leads;
create policy "own_read_leads"
  on public.leads for select
  to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "own_update_leads" on public.leads;
create policy "own_update_leads"
  on public.leads for update
  to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------------
-- P1-4: findle_geo_cache + findle_saved_places — RLS ON (was OFF).
-- Geo cache: NO app code reads this table publicly (only the admin geo
-- counts endpoint, server-side). Decision: admin-only, no anon access.
-- Saved places: own-rows only; user_id is text, compared to auth.uid().
-- ---------------------------------------------------------------------------
alter table public.findle_geo_cache enable row level security;

drop policy if exists "admin_all_geo_cache" on public.findle_geo_cache;
create policy "admin_all_geo_cache"
  on public.findle_geo_cache for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

alter table public.findle_saved_places enable row level security;

drop policy if exists "own_saved_places" on public.findle_saved_places;
create policy "own_saved_places"
  on public.findle_saved_places for all
  to authenticated
  using (user_id = (auth.uid())::text or public.is_admin())
  with check (user_id = (auth.uid())::text or public.is_admin());

-- ---------------------------------------------------------------------------
-- P1-5: c21_portal_listings — admin write policies so /admin/add-listing
-- inserts/deletes and /api/admin/geo corrections work with the admin
-- user's own JWT when no SUPABASE_SERVICE_ROLE_KEY is configured.
-- Public SELECT stays as-is (public read c21_portal_listings).
-- ---------------------------------------------------------------------------
drop policy if exists "admin_insert_listings" on public.c21_portal_listings;
create policy "admin_insert_listings"
  on public.c21_portal_listings for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "admin_update_listings" on public.c21_portal_listings;
create policy "admin_update_listings"
  on public.c21_portal_listings for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "admin_delete_listings" on public.c21_portal_listings;
create policy "admin_delete_listings"
  on public.c21_portal_listings for delete
  to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- P2-9: service_requests — guest rows must be stored. Add a narrow anon
-- INSERT policy: guests may insert ONLY rows with user_id IS NULL (they
-- cannot claim another user's id, and cannot read anything back).
-- Signed-in inserts still go through own_service_requests
-- (user_id = auth.uid()). Admin reads stay service-role-only via
-- /api/admin/service-requests (no SELECT policy is added for anon/auth).
-- Also add map_context (jsonb) so Explore map context is stored on the
-- row instead of only in the mirrored lead notes.
-- ---------------------------------------------------------------------------
alter table public.service_requests
  add column if not exists map_context jsonb;

drop policy if exists "anon_insert_guest_service_requests" on public.service_requests;
create policy "anon_insert_guest_service_requests"
  on public.service_requests for insert
  to anon
  with check (user_id is null);

-- ---------------------------------------------------------------------------
-- P2-8: duplicate guard — the 24h guard was dead because the anon client
-- has no SELECT policy on service_requests or leads. SECURITY DEFINER
-- function lets the server check both tables without granting SELECT.
-- Called from app/api/service-request via supabase.rpc(); takes only the
-- email + request type, returns a boolean, exposes no rows.
-- ---------------------------------------------------------------------------
create or replace function public.has_recent_service_request(p_email text, p_request_type text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.service_requests
    where email = p_email
      and request_type = p_request_type
      and created_at >= now() - interval '24 hours'
  ) or exists (
    select 1 from public.leads
    where email = p_email
      and source = 'talk_to_sam'
      and buyer_type = p_request_type
      and created_at >= now() - interval '24 hours'
  );
$$;

grant execute on function public.has_recent_service_request(text, text) to anon, authenticated;
