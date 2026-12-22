-- SEO round 4 Phase 4: audit trail for admin completeness fact edits.
-- Apply at merge (preview code tolerates its absence and reports
-- auditLogged:false honestly).
create table if not exists public.seo_fact_edits (
  id bigint generated always as identity primary key,
  project_id text not null,
  slug text,
  fact_key text not null,
  value text not null,
  source text not null,
  source_date date not null,
  created_at timestamptz not null default now()
);
alter table public.seo_fact_edits enable row level security;
-- Admin-read only; service role inserts (bypasses RLS).
drop policy if exists seo_fact_edits_admin_read on public.seo_fact_edits;
create policy seo_fact_edits_admin_read on public.seo_fact_edits
  for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
