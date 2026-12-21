-- Findle CRM Phase 6 (2026-12-03): Growth and reports. Additive only,
-- preview build; production site untouched. Backup copies first (RLS on,
-- no policies = anon/authenticated denied; service role only).
-- Reuses crm_campaigns / crm_ad_spend (Phase 1), crm_contacts source/
-- campaign, deals, crm_commissions, crm_notifications, crm_tasks,
-- crm_automations. Meta/Google sync stays GATED OFF (Meta automation
-- stopped Sep 22, 2026; no account connected) — spend and lead-source
-- rows enter by owner manual/CSV import only, deduped by import_key.
-- RLS: campaigns/ad_spend tightened from any-member to owner-only
-- (spend is private financial data; agent/broker never see realty spend).

-- Backup before apply ------------------------------------------------------
create table if not exists public.crm_campaigns_backup_20261203_p6 as select * from public.crm_campaigns;
create table if not exists public.crm_ad_spend_backup_20261203_p6 as select * from public.crm_ad_spend;
create table if not exists public.crm_contacts_backup_20261203_p6 as select * from public.crm_contacts;
create table if not exists public.crm_notifications_backup_20261203_p6 as select * from public.crm_notifications;
create table if not exists public.crm_tasks_backup_20261203_p6 as select * from public.crm_tasks;
create table if not exists public.crm_automations_backup_20261203_p6 as select * from public.crm_automations;
do $$ declare t text; begin
  foreach t in array array['crm_campaigns_backup_20261203_p6','crm_ad_spend_backup_20261203_p6',
    'crm_contacts_backup_20261203_p6','crm_notifications_backup_20261203_p6',
    'crm_tasks_backup_20261203_p6','crm_automations_backup_20261203_p6']
  loop execute format('alter table public.%I enable row level security', t); end loop;
end $$;

-- Additive columns ---------------------------------------------------------
-- Denormalized source/campaign on spend so CPL/CPD match contacts by
-- source/campaign/date even for legacy rows; import_key dedupes re-imports.
alter table public.crm_ad_spend add column if not exists source text;
alter table public.crm_ad_spend add column if not exists campaign_name text;
alter table public.crm_ad_spend add column if not exists import_key text;
alter table public.crm_ad_spend add column if not exists external_ref text;
alter table public.crm_ad_spend add column if not exists entry_kind text not null default 'manual';
alter table public.crm_ad_spend add column if not exists entered_by uuid;
alter table public.crm_ad_spend add column if not exists note text;
create unique index if not exists crm_ad_spend_import_key_uidx
  on public.crm_ad_spend(import_key) where import_key is not null;
create index if not exists crm_ad_spend_date_idx
  on public.crm_ad_spend(spend_date desc);

-- Referral source tracking on contacts.
alter table public.crm_contacts add column if not exists referred_by_contact_id uuid
  references public.crm_contacts(id) on delete set null;
alter table public.crm_contacts add column if not exists referral_source text;
create index if not exists crm_contacts_source_campaign_idx
  on public.crm_contacts(source, campaign, created_at desc);

-- Spend/campaigns: owner-only (was any team member) -------------------------
drop policy if exists crm_member_all on public.crm_campaigns;
drop policy if exists crm_campaigns_owner on public.crm_campaigns;
create policy crm_campaigns_owner on public.crm_campaigns
  for all to authenticated
  using (public.crm_role() = 'owner')
  with check (public.crm_role() = 'owner');

drop policy if exists crm_member_all on public.crm_ad_spend;
drop policy if exists crm_ad_spend_owner on public.crm_ad_spend;
create policy crm_ad_spend_owner on public.crm_ad_spend
  for all to authenticated
  using (public.crm_role() = 'owner')
  with check (public.crm_role() = 'owner');
