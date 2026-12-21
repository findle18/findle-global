-- Help-me-choose sheet conflicts (2026-11-27): store the purchase
-- prices extracted from each uploaded sheet's contents, plus the date
-- found in the sheet text, so two sheets for the same project can be
-- compared side by side. Additive only — no existing column changes.
alter table public.project_documents
  add column if not exists extracted_prices jsonb not null default '[]'::jsonb,
  add column if not exists content_sheet_date date;
