-- QA Stage 4 follow-up: VIP modal consent gap (P1, found in QA Stage 3).
--
-- The `leads` table had NO consent columns. The VIP modal wrote leads with
-- no consent step at all, and Talk to Sam only recorded consent as a
-- free-text line inside `notes`. These structured columns let every lead
-- entry point record service-contact permission (required) and marketing
-- permission (optional, unchecked by default) with a timestamp.
--
-- NON-DESTRUCTIVE: only adds columns with safe defaults. Existing rows
-- (created before consent capture) keep contact_consent=false /
-- marketing_consent=false, which honestly records "no consent recorded"
-- rather than implying permission that was never given. No rows are
-- modified or deleted.
alter table public.leads
  add column if not exists contact_consent boolean not null default false,
  add column if not exists marketing_consent boolean not null default false,
  add column if not exists consent_at timestamptz;

comment on column public.leads.contact_consent is
  'Service-contact permission (required) captured at lead creation, e.g. VIP modal / talk_to_sam.';
comment on column public.leads.marketing_consent is
  'Optional marketing permission (unchecked by default). Unsubscribe any time.';
comment on column public.leads.consent_at is
  'ISO timestamp when the consent checkboxes were submitted.';
