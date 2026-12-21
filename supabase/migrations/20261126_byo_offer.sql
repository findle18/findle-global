-- "Bring Your Own Builder Offer" — extraction store (2026-11-26).
-- ADDITIVE ONLY. No existing table, column, or policy is changed.
-- The Help-me-choose migration (20261126_help_me_choose.sql) is NOT
-- edited; this file only adds the BYO extraction table.
--
-- byo_offer_pages: one row per page of a buyer-uploaded offer document
-- (project_documents row). Extracted text lives here with a per-page
-- readability status — an unreadable page is stored as unreadable WITH
-- its page number and reason, never silently skipped, and no figure is
-- ever interpolated from a neighbouring page.
--
-- Reads/writes are server-side only (service-role client in the BYO API
-- routes). No anon/authenticated SELECT or INSERT policy exists on this
-- table: a buyer reaches their own pages only through the BYO document
-- route, which requires the unguessable project_documents id. Admins
-- read via the admin JWT policy below. No broker-compensation wording.

create table if not exists public.byo_offer_pages (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.project_documents(id) on delete cascade,
  page_number integer not null check (page_number >= 1),
  status text not null default 'readable'
    check (status in ('readable', 'unreadable')),
  -- Why a page could not be read: no-text-layer | low-resolution |
  -- blurred | cropped | handwritten | ocr-unavailable | could-not-read |
  -- unsupported-type | empty-file | file-too-large |
  -- only-first-N-pages-read. Null when readable.
  unreadable_reason text,
  text_content text not null default '',
  created_at timestamptz not null default now(),
  constraint byo_offer_pages_one_row_per_page unique (document_id, page_number)
);
create index if not exists byo_offer_pages_document_idx
  on public.byo_offer_pages (document_id, page_number);

alter table public.byo_offer_pages enable row level security;

-- Admin reads/writes via the admin JWT policy (same pattern as the
-- Help-me-choose tables). No anon/authenticated SELECT/INSERT policy:
-- buyer access goes through the server-side BYO routes only.
drop policy if exists admin_all_byo_offer_pages on public.byo_offer_pages;
create policy admin_all_byo_offer_pages on public.byo_offer_pages
  for all to authenticated using (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  ) with check (
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );
