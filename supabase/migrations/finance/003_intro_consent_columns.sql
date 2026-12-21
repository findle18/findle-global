-- Findle Finance migration 003 — server-enforced consent on intro requests.
--
-- finance_intro_requests records consent VERSIONS but never stored the
-- consent CHOICES or WHEN they were given. The release checks require
-- service contact consent enforced server-side, with both choices stored
-- with a timestamp. This migration adds those columns (additive only;
-- existing rows keep their recorded versions and default to
-- contact_consent=false, which is the safe default — no row is ever
-- treated as consented unless the API recorded it).
--
-- Applied: 2026-11-06 (provider configuration round).

ALTER TABLE public.finance_intro_requests
  ADD COLUMN IF NOT EXISTS contact_consent boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS marketing_consent boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS consent_at timestamptz;
