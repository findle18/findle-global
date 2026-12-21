-- Findle Team WhatsApp Inbox — Phase 4: templates + quick replies (Dec 15, 2026)
-- PREVIEW ONLY. Additive. NOT applied to production by this build.
-- Sam approved all 5 template wordings + 8 quick replies as drafted
-- Dec 15, 2026. Approval is WORDING only: meta_status stays
-- 'not_submitted' until Sam's separate go for Meta submission;
-- live sending is Phase 5, supervised, consented contacts only.
-- No finance template (Nidhi naming decision still Sam's).
-- Reactivation is Findle-only, never Sam's name.
-- Rollback: drop table public.whatsapp_quick_replies;
--           drop table public.whatsapp_templates;

create table if not exists public.whatsapp_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  label text not null,
  category text not null check (category in ('utility', 'marketing')),
  body text not null,
  variables text[] not null default '{}',
  consent_required boolean not null default false,
  wording_status text not null default 'approved'
    check (wording_status in ('draft', 'approved')),
  meta_status text not null default 'not_submitted'
    check (meta_status in ('not_submitted', 'submitted', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.whatsapp_quick_replies (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  label text not null,
  body text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.whatsapp_templates enable row level security;
alter table public.whatsapp_quick_replies enable row level security;

-- Team-only reads (any CRM role); writes go through the CRM server
-- (service role) so wording changes are audited. No anon policies.
drop policy if exists wa_templates_read on public.whatsapp_templates;
create policy wa_templates_read on public.whatsapp_templates
  for select to authenticated
  using (public.crm_role() in ('owner', 'broker', 'agent'));

drop policy if exists wa_quick_replies_read on public.whatsapp_quick_replies;
create policy wa_quick_replies_read on public.whatsapp_quick_replies
  for select to authenticated
  using (public.crm_role() in ('owner', 'broker', 'agent'));

-- Seed: exact wordings Sam approved Dec 15, 2026.
insert into public.whatsapp_templates
  (name, label, category, body, variables, consent_required, meta_status) values
  ('findle_followup_inquiry', 'Follow-up on inquiry', 'utility',
   'Hi {{1}}, thanks for your interest in {{2}} on Findle. Reply here and our team will share the latest prices, deposits and incentives. Prices and incentives are subject to change — confirm with the builder.',
   array['First name', 'Project / city'], false, 'submitted'),
  ('findle_appointment_reminder', 'Appointment reminder', 'utility',
   'Hi {{1}}, a reminder from Findle about your {{2}} on {{3}}. Reply here if you need to reschedule.',
   array['First name', 'Call / showing', 'Date + time'], false, 'submitted'),
  ('findle_next_step_reminder', 'Next-step reminder', 'utility',
   'Hi {{1}}, Findle here — the next step on {{2}} is {{3}}. Reply here when you''re ready and our team will help you finish it.',
   array['First name', 'Project', 'Next step'], false, 'submitted'),
  ('findle_price_update', 'Price update', 'marketing',
   'Hi {{1}}, {{2}} just updated pricing/incentives on Findle. Reply UPDATE and our team will send the current details. Prices and incentives are subject to change — confirm with the builder. Reply STOP to opt out.',
   array['First name', 'Project'], true, 'submitted'),
  ('findle_reactivation', 'Reactivation (Findle only)', 'marketing',
   'Hi {{1}}, this is Findle. You had reached out about {{2}}. Quick update: rates have come down, prices have softened, and a few options that fit your budget just opened up. Want us to send you the top picks? Just tap below.',
   array['First name', 'Project / interest'], true, 'approved')
on conflict (name) do nothing;

insert into public.whatsapp_quick_replies (slug, label, body, sort_order) values
  ('greeting_capture', 'Greeting / capture',
   'Hi, thanks for messaging Findle. May I have your name and the best number to reach you?', 1),
  ('consent', 'Consent',
   'Thanks, {{name}}. Is it okay for the Findle team to message you here about homes matching what you''re looking for?', 2),
  ('qualify', 'Qualify',
   'Which city are you looking in, what''s your budget range, and how many bedrooms?', 3),
  ('info_gate', 'Info gate',
   'Happy to share full details — first your name, best number, and your okay to message you here, then I''ll send everything.', 4),
  ('has_agent', 'Has own agent',
   'No problem at all — thanks for letting us know. Wishing you the best with your search.', 5),
  ('showing_times', 'Showing times',
   'What days and times work best for you? We''ll confirm once it''s booked.', 6),
  ('price_disclaimer', 'Price disclaimer',
   'Prices and incentives are subject to change. Confirm with the builder before buying.', 7),
  ('polite_close', 'Polite close',
   'Thanks for your time. Message us here anytime you''d like updated options.', 8)
on conflict (slug) do nothing;
