-- Mortgage CRM — shareable client intake sheet (2026-11-28). ADDITIVE ONLY.
--
-- New table + new nullable columns only; no existing table or column is
-- changed and no existing RLS policy is weakened. PREVIEW ONLY —
-- production go is Sam's separate call.
--
-- What this adds:
--   mortgage_intake_tokens  one bearer-token row per shared intake link:
--                           the broker (Nidhi) creates a link for a
--                           client file; the client opens it on their
--                           phone, fills in their details, sends it back.
--                           The token is the ONLY credential — 43 random
--                           characters, single use, 30-day expiry.
--   mortgage_clients columns  address_text | city | date_of_birth |
--                           employment_type | employer | job_title |
--                           property_type — the fields the intake form
--                           collects that the file did not hold yet.
--
-- Rules (Sam, Nov 28, 2026):
--   * Details ONLY — there is NO acknowledgment/consent step anywhere
--     on the intake page. Do not add one.
--   * Nothing here is prefilled with invented data: the form prefills
--     from the file's stored values only, and the client edits them.
--   * employment_type 'self-employed' keeps is_self_employed in step
--     (the document checklist keys off it); the submit code sets both.
--   * Commission wording is CRM-INTERNAL ONLY. It never appears on a
--     public page (same rule as the rest of the codebase).
--   * The public intake page uses the service role server-side AFTER
--     validating the token — the token row is the authorization, and a
--     token opens exactly ONE client file. Tokens are never listed to
--     anyone except the owning broker.
--
-- No live listing row is ever touched by this migration.

-- ---------------------------------------------------------------------------
-- 1. New columns on mortgage_clients (all nullable — existing files
--    simply have no value until the broker or the client fills one in).
-- ---------------------------------------------------------------------------
alter table public.mortgage_clients
  add column if not exists address_text text,
  add column if not exists city text,
  add column if not exists date_of_birth date,
  add column if not exists employment_type text
    check (employment_type is null or employment_type in ('employed', 'self-employed', 'retired', 'other')),
  add column if not exists employer text,
  add column if not exists job_title text,
  add column if not exists property_type text
    check (property_type is null or property_type in ('detached', 'semi-detached', 'townhouse', 'condo_apartment', 'condo_townhouse'));

-- ---------------------------------------------------------------------------
-- 2. mortgage_intake_tokens
-- ---------------------------------------------------------------------------
create table if not exists public.mortgage_intake_tokens (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.mortgage_brokers (id) on delete cascade,
  client_id uuid not null references public.mortgage_clients (id) on delete cascade,
  -- Bearer secret: 43 URL-safe characters from crypto.randomBytes(32).
  -- Uniqueness is enforced; a collision (astronomically unlikely) fails
  -- the insert and the caller retries with a fresh token.
  token text not null unique,
  expires_at timestamptz not null,
  submitted_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists mortgage_intake_tokens_broker_idx
  on public.mortgage_intake_tokens (broker_id);
create index if not exists mortgage_intake_tokens_client_idx
  on public.mortgage_intake_tokens (client_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 3. RLS — broker-only, exactly like mortgage_documents (§6 of the
--    20261127 migration). A broker can SELECT / INSERT / UPDATE /
--    DELETE only rows whose broker_id is their own broker id. The public
--    intake page does NOT use these policies: it runs on the service
--    role, which bypasses RLS, after validating the token itself.
-- ---------------------------------------------------------------------------
alter table public.mortgage_intake_tokens enable row level security;

drop policy if exists broker_all_mortgage_intake_tokens on public.mortgage_intake_tokens;
create policy broker_all_mortgage_intake_tokens on public.mortgage_intake_tokens
  for all to authenticated
  using (broker_id = public.mortgage_broker_id())
  with check (broker_id = public.mortgage_broker_id());
