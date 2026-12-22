-- SEO round 4 Phase 2: IndexNow submission log, admin-read only.
create table if not exists public.seo_indexnow_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  url_count int not null, http_status int, dry_run boolean not null default true,
  sent boolean not null default false, note text
);
alter table public.seo_indexnow_log enable row level security;
drop policy if exists seo_indexnow_log_admin_read on public.seo_indexnow_log;
create policy seo_indexnow_log_admin_read on public.seo_indexnow_log
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
-- inserts via service role only (bypasses RLS); no anon/authenticated write policy.
