-- Mortgage CRM — commission tracker (2026-11-28). ADDITIVE ONLY.
--
-- New table only; no existing table or column is changed and no existing
-- RLS policy is weakened. PREVIEW ONLY — production go is Sam's separate call.
--
-- Table:
--   mortgage_commissions  one row per broker commission on a client
--                         file: lender, mortgage amount, rate, computed
--                         amount, status, funded/paid dates, notes.
--
-- Rules (Sam, Nov 28, 2026):
--   * The rate is ENTERED BY THE BROKER per file. There is NO default
--     rate anywhere — a null rate means the amount is null and the UI
--     shows "Not set", never $0 and never an invented figure.
--   * amount_cents = mortgage_amount_cents * rate_bps / 10000, integer
--     cents, computed in code (lib/mortgage-commission.ts) on every
--     write. The check constraint below keeps the two in step: a null
--     rate always pairs with a null amount and vice versa.
--   * Every unpaid/expected figure is labelled "Estimate only" in the
--     UI. Nothing here is a payment promise.
--   * Commission wording is CRM-INTERNAL ONLY. It never appears on a
--     public page (same rule as the rest of the codebase: the only
--     "commission" mentions outside app/mortgage are code comments
--     stating the never-mention rule).
--
-- Access model: same as mortgage_documents — broker-only. The admin
-- (Sam) sees AGGREGATES only via mortgage_admin_counts() (§3): paid
-- total, expected total, clawback total, row count. No per-client
-- commission data for admin, keeping the counts-only rule.
--
-- No live listing row is ever touched by this migration.

-- ---------------------------------------------------------------------------
-- 1. mortgage_commissions
-- ---------------------------------------------------------------------------
create table if not exists public.mortgage_commissions (
  id uuid primary key default gen_random_uuid(),
  broker_id uuid not null references public.mortgage_brokers (id) on delete cascade,
  client_id uuid not null references public.mortgage_clients (id) on delete cascade,
  lender text not null,
  mortgage_amount_cents integer not null check (mortgage_amount_cents >= 0),
  rate_bps integer check (rate_bps >= 0 and rate_bps <= 10000),
  amount_cents integer check (amount_cents is null or amount_cents >= 0),
  status text not null default 'expected'
    check (status in ('expected', 'paid', 'clawback', 'void')),
  funded_date date,
  paid_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A null rate always pairs with a null amount (amount is computed
  -- from the rate; with no rate there is no amount to show).
  constraint mortgage_commissions_rate_amount_pair
    check ((rate_bps is null) = (amount_cents is null))
);
create index if not exists mortgage_commissions_broker_idx
  on public.mortgage_commissions (broker_id);
create index if not exists mortgage_commissions_client_idx
  on public.mortgage_commissions (client_id, created_at desc);
create index if not exists mortgage_commissions_status_idx
  on public.mortgage_commissions (broker_id, status);

-- ---------------------------------------------------------------------------
-- 2. RLS — broker-only, exactly like mortgage_documents (§6 of the
--    20261127 migration). A broker can SELECT / INSERT / UPDATE /
--    DELETE only rows whose broker_id is their own broker id. Admins
--    have NO direct read; aggregates only via mortgage_admin_counts().
-- ---------------------------------------------------------------------------
alter table public.mortgage_commissions enable row level security;

drop policy if exists broker_all_mortgage_commissions on public.mortgage_commissions;
create policy broker_all_mortgage_commissions on public.mortgage_commissions
  for all to authenticated
  using (broker_id = public.mortgage_broker_id())
  with check (broker_id = public.mortgage_broker_id());

-- ---------------------------------------------------------------------------
-- 3. mortgage_admin_counts() — same function, extended with a
--    `commissions` aggregate object (totals only, no per-client data):
--      { paidTotalCents, expectedTotalCents, clawbackTotalCents, count }
--    The rest of the function is UNCHANGED from the 20261128 fix
--    (service-role guard intact).
-- ---------------------------------------------------------------------------
create or replace function public.mortgage_admin_counts()
returns jsonb
language sql
stable
security definer
as $$
  select case
    when not public.is_admin() and auth.role() <> 'service_role' then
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
      'commissions', jsonb_build_object(
        'paidTotalCents', (select coalesce(sum(amount_cents), 0)
          from public.mortgage_commissions where status = 'paid'),
        'expectedTotalCents', (select coalesce(sum(amount_cents), 0)
          from public.mortgage_commissions where status = 'expected'),
        'clawbackTotalCents', (select coalesce(sum(amount_cents), 0)
          from public.mortgage_commissions where status = 'clawback'),
        'count', (select count(*) from public.mortgage_commissions)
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
