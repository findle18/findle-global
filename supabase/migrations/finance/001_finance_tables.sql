-- 001_finance_tables.sql — Findle Finance data layer (2026-11-06).
--
-- ADDITIVE ONLY: creates two new tables. Never alters or drops existing
-- tables or columns. Safe to re-run (IF NOT EXISTS / IF EXISTS guards).
--
-- Tables:
--   finance_plans          — a signed-in user's saved finance plans.
--                            inputs is buyer-entered assumptions; snapshot is
--                            an OPAQUE calculation snapshot (engine version,
--                            rules version, calculatedAt, hash) stored as-is.
--                            No financial values are ever logged.
--   finance_intro_requests — general-enquiry requests only. Professional
--                            introductions are DISABLED at launch: there is no
--                            verified licensed provider on file, so there are
--                            NO provider / licence columns and no providers
--                            table. recipient defaults to 'general-enquiry'.
--
-- Access: RLS own-rows only (owner_id = auth.uid()). anon gets NOTHING.
-- Service role bypasses RLS as usual and is used server-side only.
--
-- NOTE: no updated_at trigger — the server store layer sets updated_at
-- explicitly on every update. This keeps the migration to plain DDL so it
-- can be applied statement-by-statement through the Management API.
--
-- NOTE: idempotency_key on finance_plans is an addition to the original
-- spec, required by the API's POST idempotency rule (a repeat POST with
-- the same client-generated key returns the existing plan). Nullable;
-- unique per owner (NULLs are distinct in Postgres, so keyless plans
-- are unaffected).

CREATE TABLE IF NOT EXISTS public.finance_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  name text NOT NULL,
  project_id text,
  inputs jsonb NOT NULL,
  snapshot jsonb,
  checklist jsonb NOT NULL DEFAULT '[]'::jsonb,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.finance_intro_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL,
  plan_id uuid REFERENCES public.finance_plans(id) ON DELETE SET NULL,
  contact_name text,
  contact_email text,
  contact_phone text,
  recipient text NOT NULL DEFAULT 'general-enquiry',
  consent_version text,
  disclosure_version text,
  status text NOT NULL DEFAULT 'received',
  submission_id text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.finance_plans ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.finance_intro_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS finance_plans_own_rows ON public.finance_plans;

CREATE POLICY finance_plans_own_rows ON public.finance_plans
  FOR ALL
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS finance_intro_requests_own_rows ON public.finance_intro_requests;

CREATE POLICY finance_intro_requests_own_rows ON public.finance_intro_requests
  FOR ALL
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

CREATE INDEX IF NOT EXISTS finance_plans_owner_id_idx
  ON public.finance_plans (owner_id);

CREATE INDEX IF NOT EXISTS finance_intro_requests_owner_id_idx
  ON public.finance_intro_requests (owner_id);

CREATE UNIQUE INDEX IF NOT EXISTS finance_plans_owner_idempotency_idx
  ON public.finance_plans (owner_id, idempotency_key);

CREATE INDEX IF NOT EXISTS finance_plans_updated_at_idx
  ON public.finance_plans (updated_at DESC);
