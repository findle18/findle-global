-- PR1 (Dec 19, 2026): builder documents is_public mechanism.
-- NOT APPLIED by PR1 — owner reviews docs/pr1-builder-documents-review.md
-- first, then applies and flips is_public per document.
-- Until then the app-side allowlist (lib/builder-documents.ts, empty)
-- is the is_public=true set, so no builder-document link renders.

create table if not exists public.project_documents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.c21_portal_listings(id) on delete cascade,
  url text not null,
  label text,
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  unique (project_id, url)
);

-- Backfill every existing document_links URL as NOT public.
insert into public.project_documents (project_id, url, is_public)
select p.id, u.url, false
from public.c21_portal_listings p
cross join lateral unnest(coalesce(p.document_links, '{}')) as u(url)
where u.url is not null and btrim(u.url) <> ''
on conflict (project_id, url) do nothing;

alter table public.project_documents enable row level security;

-- Public (anon/authenticated) may read only public documents.
drop policy if exists project_documents_public_read on public.project_documents;
create policy project_documents_public_read
  on public.project_documents for select
  to anon, authenticated
  using (is_public = true);
