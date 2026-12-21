-- Lead-form filter (Sam, Dec 11 2026 "Deploy both"): additive columns on
-- public.leads so the CRM can show/filter by Meta lead form.
-- lead_form:    e.g. 'Brampton & Caledon Leads' | 'GTA Resale Homes Leads'
-- source_sheet: e.g. 'Brampton & Caledon Regular ad Leads-Meta'
-- Nullable text, no defaults, RLS unchanged (existing leads policies apply
-- to the new columns exactly as to source/notes). No destructive changes.
-- Backfill parses the structured source/notes the Meta sync already writes
-- ("Meta Ads – {label}" / "Meta Organic – {label}" / "Lead form: {label}" /
-- "Source sheet: {name} (...)"). Rows that do not parse stay NULL = Other
-- sources in the CRM filter. Consent columns are never touched.

alter table public.leads add column if not exists lead_form text;
alter table public.leads add column if not exists source_sheet text;

create index if not exists leads_lead_form_idx
  on public.leads (lead_form) where lead_form is not null;

-- Backfill: Brampton & Caledon Leads
update public.leads
set lead_form = 'Brampton & Caledon Leads',
    source_sheet = coalesce(source_sheet, 'Brampton & Caledon Regular ad Leads-Meta')
where lead_form is null
  and (source ilike '%Brampton & Caledon Leads%'
       or notes ilike '%Lead form: Brampton & Caledon Leads%');

-- Backfill: GTA Resale Homes Leads
update public.leads
set lead_form = 'GTA Resale Homes Leads',
    source_sheet = coalesce(source_sheet, 'GTA Resale Homes Lead Form')
where lead_form is null
  and (source ilike '%GTA Resale Homes Leads%'
       or notes ilike '%Lead form: GTA Resale Homes Leads%');
