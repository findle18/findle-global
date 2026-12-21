-- Dec 17, 2026 (RECO sweep gap 4): /my-listings showed 0 brokerage
-- homes for sale while the homepage carousel showed Century 21
-- Property Zone sale listings and the DB held 49 active. Root cause:
-- the office/agent ilike '%...%' filters had no index, so the sale
-- query seq-scanned mls_listings (media included) and timed out for
-- the anon role; the error was rendered as a 0 count. Trigram indexes
-- make the existing ilike filters index-backed. Additive only.
create extension if not exists pg_trgm;
create index if not exists mls_listings_office_trgm_idx
  on public.mls_listings using gin (list_office_name gin_trgm_ops);
create index if not exists mls_listings_agent_trgm_idx
  on public.mls_listings using gin (list_agent_name gin_trgm_ops);
