-- Findle Finance migration 002 — allow guest intro requests.
--
-- finance_intro_requests.owner_id was NOT NULL, which made the table
-- writable only for signed-in users. The general-enquiry form is
-- guest-capable (like /api/service-request), so guest rows need
-- owner_id NULL. RLS still restricts reads to the row owner; guest rows
-- (owner_id NULL) are readable only via the service-role admin route,
-- same pattern as the leads table.
-- Applied: 2026-11-06 (coordinator).

ALTER TABLE public.finance_intro_requests
  ALTER COLUMN owner_id DROP NOT NULL;
