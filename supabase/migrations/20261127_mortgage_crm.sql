-- Mortgage CRM — Phase 1 (2026-11-27). ADDITIVE ONLY.
--
-- New tables only; no existing table or column is changed and no existing
-- RLS policy is weakened. PREVIEW ONLY — production go is Sam's separate call.
--
-- Tables:
--   mortgage_brokers   one row per broker (Nidhi Sharma; she has NO Findle
--                        account yet — her broker row is created by the
--                        service role when Sam creates her account, never
--                        by self-registration: there is NO authenticated
--                        INSERT policy on this table, so nobody can
--                        self-promote to broker).
--   mortgage_clients   one file per borrower, owned by one broker.
--                        Stages: lead -> application -> submitted ->
--                        conditions -> approval -> funded.
--   mortgage_documents document vault rows per client: category
--                        (employment | financial | property), checklist
--                        key, storage path, extracted text, status
--                        (missing | uploaded | verified). Files live in
--                        the private `mortgage-documents` storage bucket
--                        (see §7) — this table holds metadata only.
--   mortgage_tasks     conditions / rate holds / closings / follow-ups /
--                        appointments per client.
--   mortgage_notes     broker notes per client.
--
-- Access model (Sam, Nov 27, 2026): client files are BROKER-ONLY. The
-- admin (Sam, connect@findle.global) sees pipeline COUNTS, never file
-- contents — there is NO policy granting anyone SELECT on client PII
-- except the owning broker, and the admin counts function below returns
-- totals only (no names, no PII). No broker-compensation wording
-- anywhere in this layer.
--
-- Document checklist keys (Nidhi's list, Nov 27, 2026 — the last 2 tax
-- years are DYNAMIC, never literal years):
--   employment: pay_stubs | t1_tax_forms | id | t4_noa |
--               employment_letter | personal_tax_returns (self-employed) |
--               articles_of_incorporation (self-employed)
--   financial:  bank_statements | preapproval_letter | credit_report |
--               additional_income
--   property:   owned_property_docs | property_taxes | mortgage_statement |
--               mls | purchase_agreement | deposit_receipt | hst_number |
--               lawyer_details | void_cheque
--
-- No live listing row is ever touched by this migration.

-- NOTE: the public.mortgage_broker_id() helper (used by the RLS
-- policies in §6) is defined AFTER the mortgage_brokers table in §1
-- below — Postgres validates a SQL-language function body at creation
-- time, so the helper cannot be created before its table exists.

-- ---------------------------------------------------------------------------
-- 1. mortgage_brokers
-- ---------------------------------------------------------------------------
create table if not exists public.mortgage_brokers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique,
  display_name text not null,
  brokerage text,
  licence_no text,
  phone text,
  email text,
  status text not null default 'active'
    check (status in ('active', 'suspended')),
  created_at timestamptz not null default now()
);
create index if not exists mortgage_brokers_user_idx
  on public.mortgage_brokers (user_id);

-- Helper: the calling user's broker id (or NULL when they are not a
-- broker). SECURITY DEFINER so it can read mortgage_brokers past that
-- table's own RLS; STABLE so the planner can use it in policies.
-- Defined here, after the table it reads (see the note above §1).
create or replace function public.mortgage_broker_id()
returns uuid
language sql
stable
security definer
as $$
  select id from public.mortgage_brokers where user_id = auth.uid() limit 1
$$;

-- ---------------------------------------------------------------------------
-- 2. mortgage_clients
-- ---------------------------------------------------------------------------
create table if not exists public.mortgage_clients (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.mortgage_brokers (id) on delete cascade,
  first_name text not null,
  last_name text not null,
  email text,
  phone text,
  stage text not null default 'lead'
    check (stage in ('lead', 'application', 'submitted', 'conditions', 'approval', 'funded')),
  source text,
  tags text[] not null default '{}',
  property_price_cents integer,
  down_payment_cents integer,
  contract_rate_bps integer,
  amortization_years integer,
  annual_income_cents integer,
  monthly_debts_cents integer,
  is_first_time_buyer boolean not null default false,
  is_self_employed boolean not null default false,
  score_json jsonb not null default '{}'::jsonb,
  closing_date date,
  rate_hold_expiry date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mortgage_clients_broker_idx
  on public.mortgage_clients (broker_id);
create index if not exists mortgage_clients_stage_idx
  on public.mortgage_clients (broker_id, stage);
create index if not exists mortgage_clients_created_idx
  on public.mortgage_clients (broker_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 3. mortgage_documents
-- ---------------------------------------------------------------------------
create table if not exists public.mortgage_documents (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.mortgage_clients (id) on delete cascade,
  broker_id uuid not null references public.mortgage_brokers (id) on delete cascade,
  category text not null check (category in ('employment', 'financial', 'property')),
  checklist_key text not null,
  file_name text,
  storage_path text,
  extracted_text text,
  status text not null default 'missing'
    check (status in ('missing', 'uploaded', 'verified')),
  created_at timestamptz not null default now()
);
create index if not exists mortgage_documents_broker_idx
  on public.mortgage_documents (broker_id);
create index if not exists mortgage_documents_client_idx
  on public.mortgage_documents (client_id, category);

-- ---------------------------------------------------------------------------
-- 4. mortgage_tasks
-- ---------------------------------------------------------------------------
create table if not exists public.mortgage_tasks (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.mortgage_clients (id) on delete cascade,
  broker_id uuid not null references public.mortgage_brokers (id) on delete cascade,
  title text not null,
  kind text not null default 'follow_up'
    check (kind in ('condition', 'rate_hold', 'closing', 'follow_up', 'appointment')),
  due_date timestamptz,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists mortgage_tasks_broker_idx
  on public.mortgage_tasks (broker_id);
create index if not exists mortgage_tasks_client_idx
  on public.mortgage_tasks (client_id, done);
create index if not exists mortgage_tasks_due_idx
  on public.mortgage_tasks (broker_id, due_date) where done = false;

-- ---------------------------------------------------------------------------
-- 5. mortgage_notes
-- ---------------------------------------------------------------------------
create table if not exists public.mortgage_notes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.mortgage_clients (id) on delete cascade,
  broker_id uuid not null references public.mortgage_brokers (id) on delete cascade,
  author_id uuid,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists mortgage_notes_broker_idx
  on public.mortgage_notes (broker_id);
create index if not exists mortgage_notes_client_idx
  on public.mortgage_notes (client_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 6. RLS — broker-only on every mortgage table. A broker (an
--    authenticated user whose user_id matches a mortgage_brokers row)
--    can SELECT / INSERT / UPDATE / DELETE only rows whose broker_id is
--    their own broker id. No policy grants anyone SELECT on client PII
--    except the owning broker — in particular, admins have NO direct
--    read on mortgage_clients / mortgage_documents / mortgage_tasks /
--    mortgage_notes; admin visibility is counts-only via
--    mortgage_admin_counts() (§8).
--
--    mortgage_brokers itself: a broker may SELECT / UPDATE / DELETE
--    only their OWN row (user_id = auth.uid()). There is deliberately
--    NO authenticated INSERT policy — broker rows are created by the
--    service role when Sam approves a broker; self-registration as a
--    broker would be a privilege escalation (same rule as agents:
--    nobody self-promotes).
-- ---------------------------------------------------------------------------
alter table public.mortgage_brokers enable row level security;
alter table public.mortgage_clients enable row level security;
alter table public.mortgage_documents enable row level security;
alter table public.mortgage_tasks enable row level security;
alter table public.mortgage_notes enable row level security;

-- mortgage_brokers: own row only (user_id = auth.uid()).
drop policy if exists broker_own_row_mortgage_brokers on public.mortgage_brokers;
create policy broker_own_row_mortgage_brokers on public.mortgage_brokers
  for select to authenticated using (user_id = auth.uid());
drop policy if exists broker_update_own_row_mortgage_brokers on public.mortgage_brokers;
create policy broker_update_own_row_mortgage_brokers on public.mortgage_brokers
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
drop policy if exists broker_delete_own_row_mortgage_brokers on public.mortgage_brokers;
create policy broker_delete_own_row_mortgage_brokers on public.mortgage_brokers
  for delete to authenticated using (user_id = auth.uid());

-- mortgage_clients: broker_id = own broker id, all commands.
drop policy if exists broker_all_mortgage_clients on public.mortgage_clients;
create policy broker_all_mortgage_clients on public.mortgage_clients
  for all to authenticated
  using (broker_id = public.mortgage_broker_id())
  with check (broker_id = public.mortgage_broker_id());

-- mortgage_documents: broker_id = own broker id, all commands.
drop policy if exists broker_all_mortgage_documents on public.mortgage_documents;
create policy broker_all_mortgage_documents on public.mortgage_documents
  for all to authenticated
  using (broker_id = public.mortgage_broker_id())
  with check (broker_id = public.mortgage_broker_id());

-- mortgage_tasks: broker_id = own broker id, all commands.
drop policy if exists broker_all_mortgage_tasks on public.mortgage_tasks;
create policy broker_all_mortgage_tasks on public.mortgage_tasks
  for all to authenticated
  using (broker_id = public.mortgage_broker_id())
  with check (broker_id = public.mortgage_broker_id());

-- mortgage_notes: broker_id = own broker id, all commands.
drop policy if exists broker_all_mortgage_notes on public.mortgage_notes;
create policy broker_all_mortgage_notes on public.mortgage_notes
  for all to authenticated
  using (broker_id = public.mortgage_broker_id())
  with check (broker_id = public.mortgage_broker_id());

-- ---------------------------------------------------------------------------
-- 7. Private storage bucket for mortgage documents. NOT public: files
--    may hold client financial documents. Path convention enforced by
--    the storage policy: <broker_id>/<client_id>/<file> — a broker can
--    only touch objects under their own broker-id folder. (Precedent:
--    deal-documents bucket, migration 20261124_phase0_deals_tasks.sql.)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('mortgage-documents', 'mortgage-documents', false)
on conflict (id) do nothing;

drop policy if exists broker_all_mortgage_documents_storage on storage.objects;
create policy broker_all_mortgage_documents_storage on storage.objects
  for all to authenticated
  using (
    bucket_id = 'mortgage-documents'
    and (storage.foldername(name))[1] = public.mortgage_broker_id()::text
  )
  with check (
    bucket_id = 'mortgage-documents'
    and (storage.foldername(name))[1] = public.mortgage_broker_id()::text
  );

-- ---------------------------------------------------------------------------
-- 8. mortgage_pipeline_counts view — per-broker, per-stage counts.
--    security_invoker so the querying broker's RLS on mortgage_clients
--    applies: a broker sees only their own rows. No PII in the view
--    (broker_id + stage + count only).
-- ---------------------------------------------------------------------------
create or replace view public.mortgage_pipeline_counts
with (security_invoker = true) as
select broker_id, stage, count(*)::bigint as count
from public.mortgage_clients
group by broker_id, stage;

grant select on public.mortgage_pipeline_counts to authenticated;

-- ---------------------------------------------------------------------------
-- 9. mortgage_admin_counts() — SECURITY DEFINER, owned by postgres.
--    Admin-only (public.is_admin(), app_metadata role = 'admin'):
--    totals + by-stage counts + last-30-days counts, with NO client
--    names or PII of any kind. This is the ONLY admin visibility into
--    the mortgage CRM — admins have no SELECT policy on the client
--    tables (§6). Dates are America/Toronto calendar dates, matching
--    lib/crm-dashboard.ts. Returns one JSON object:
--      { totals: { totalClients, activeFiles, conditionsDue,
--                  fundedVolumeCents },
--        byStage: [{ stage, count }],
--        last30Days: [{ date, count }] }
--    activeFiles = clients in application / submitted / conditions /
--    approval (in flight — not lead, not funded). conditionsDue =
--    undone condition tasks due now or overdue. fundedVolumeCents =
--    sum of property prices on funded files (0 when none).
-- ---------------------------------------------------------------------------
create or replace function public.mortgage_admin_counts()
returns jsonb
language sql
stable
security definer
as $$
  select case
    when not public.is_admin() then
      jsonb_build_object('error', 'Admin role required.')
    else jsonb_build_object(
      'totals', jsonb_build_object(
        'totalClients', (select count(*) from public.mortgage_clients),
        'activeFiles', (select count(*) from public.mortgage_clients
          where stage in ('application', 'submitted', 'conditions', 'approval')),
        'conditionsDue', (select count(*) from public.mortgage_tasks
          where kind = 'condition' and done = false
            and due_date is not null and due_date <= now()),
        'fundedVolumeCents', (select coalesce(sum(property_price_cents), 0)
          from public.mortgage_clients where stage = 'funded')
      ),
      'byStage', coalesce((
        select jsonb_agg(jsonb_build_object('stage', stage, 'count', count))
        from (
          select stage, count(*)::bigint as count
          from public.mortgage_clients group by stage order by stage
        ) s
      ), '[]'::jsonb),
      'last30Days', (
        select jsonb_agg(jsonb_build_object('date', d, 'count', c) order by d)
        from (
          select days.d as d,
            count(cl.id)::bigint as c
          from (
            select ((now() at time zone 'America/Toronto')::date - gs.i)::text as d
            from generate_series(0, 29) gs(i)
          ) days
          left join public.mortgage_clients cl
            on (cl.created_at at time zone 'America/Toronto')::date::text = days.d
          group by days.d
        ) t
      )
    )
  end
$$;

alter function public.mortgage_admin_counts() owner to postgres;
grant execute on function public.mortgage_admin_counts() to authenticated;
revoke execute on function public.mortgage_broker_id() from public;
grant execute on function public.mortgage_broker_id() to authenticated;
