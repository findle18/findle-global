-- Findle Finance migration 005 — delivery tracking on intro requests.
--
-- The automated delivery job (finance-intro-delivery.py, VM cron every
-- 15 min) emails received mortgage-introduction requests to the licensed
-- provider (Nidhi Sharma, Mortgage Alliance) and must record WHEN a
-- request was delivered and WHY a delivery failed — never silently.
-- The API PATCH route only flips `status`; it has no timestamp or error
-- column, so this migration adds both.
--
-- Additive only; existing rows keep NULL (never delivered by the job).
-- Applied: 2026-11-06 (go-live round — automated email delivery).

ALTER TABLE public.finance_intro_requests
  ADD COLUMN IF NOT EXISTS delivered_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivery_error text;
