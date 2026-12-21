-- "Help me choose" readability (2026-11-27) — ADDITIVE ONLY.
--
-- Stores the server-side readability assessment on project_documents so
-- the buyer UI, share snapshots and admin can show WHICH pages of a
-- buyer-uploaded sheet could not be read (and need a retake) instead of
-- silently treating every non-empty file as readable. No existing column
-- is changed; no RLS policy is touched. PREVIEW ONLY — production go is
-- Sam's separate call.
--
-- readability: 'readable' | 'unreadable' | 'unchecked' (the check could
-- not run — e.g. extraction failed; never claimed readable on a guess).
-- unreadable_pages: JSON array of {page, reason} for pages that could
-- not be read — the buyer is asked to retake exactly those pages.
alter table public.project_documents
  add column if not exists readability text not null default 'unchecked'
    check (readability in ('readable', 'unreadable', 'unchecked'));
alter table public.project_documents
  add column if not exists unreadable_pages jsonb not null default '[]'::jsonb;
comment on column public.project_documents.readability is
  'Result of the server-side readability check on the uploaded file: readable | unreadable | unchecked (check could not run).';
comment on column public.project_documents.unreadable_pages is
  'JSON array of {page, reason} for pages that could not be read — the buyer is asked to retake exactly those pages.';
