-- Findle CRM Phase 4 (Dec 3, 2026): private bucket for video message
-- drafts. Additive only — no existing table/bucket/policy touched.
-- Access is service-role only (team-gated API route mints short-lived
-- signed URLs); no anon/authenticated storage policies are created, so
-- anonymous users cannot read or list objects. Draft-only: nothing is
-- sent to leads in Phase 4.
-- Backup before apply: bucket list + crm_contacts totals recorded in
-- ~/workspace/findle-qa/findle-crm-phase4-2026-12-03/report.md.
-- Rollback: delete from storage.buckets where id = 'crm-video-messages'
-- (after removing its objects).
insert into storage.buckets (id, name, public)
values ('crm-video-messages', 'crm-video-messages', false)
on conflict (id) do nothing;
