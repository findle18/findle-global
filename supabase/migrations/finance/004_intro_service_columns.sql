-- Findle Finance migration 004 — mortgage service + property type on intro requests.
--
-- Findle Finance is also a mortgage lead-generation tool covering ALL of
-- Nidhi Sharma's services (Sam, Nov 6): Purchase, Renewal, Refinance,
-- Debt Consolidation, Self-Employed, New to Canada, Home Renovation,
-- Investment, and Commercial — residential and commercial. The selected
-- service and property type travel with the request as plain labels
-- (permitted fields, nothing more). No commercial rates, products or
-- estimates exist anywhere — commercial is intent + contact only.
--
-- Additive only; existing rows keep NULL (no service recorded).
-- Applied: 2026-11-06 (provider configuration round).

ALTER TABLE public.finance_intro_requests
  ADD COLUMN IF NOT EXISTS service text,
  ADD COLUMN IF NOT EXISTS property_type text;
