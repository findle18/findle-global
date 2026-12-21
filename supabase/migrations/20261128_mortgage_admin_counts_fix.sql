-- Findle.global — mortgage CRM admin-counts fix (2026-11-28)
--
-- BUG: mortgage_admin_counts() returned {"error": "Admin role required."}
-- for Sam (admin) on every /mortgage load, so the page 500'd.
-- Root cause: the function's guard was `when not public.is_admin()`.
-- is_admin() reads the calling JWT's app_metadata role, and a
-- service-role JWT carries no user app_metadata — so it is false even
-- though the server already verified the caller IS the admin via
-- isFindleAdmin() before calling (lib/mortgage-crm.ts getAdminMortgageCounts
-- runs on the service-role client).
--
-- FIX: the guard also passes for the service role. The server is the
-- only holder of the service key and it gates this call behind
-- isFindleAdmin(), so direct anon/authenticated non-admin calls still
-- get the error. public.is_admin() itself is NOT widened — it is used
-- elsewhere. No other mortgage function uses this pattern
-- (mortgage_admin_counts is the only is_admin() guard in the mortgage
-- code; mortgage_broker_id() is broker-scoped, not admin-guarded).
--
-- Applied via the Supabase Management API database/query endpoint
-- (same path as the 20261127 migration); verify with:
--   select * from mortgage_admin_counts();
-- (run as the service role / via the query endpoint it must return
-- totals, not the error object).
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
