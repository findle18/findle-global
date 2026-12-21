// Findle Experts — Agent side, Phase 2 (2026-11-25, design §6).
// /agents/workspace — Today: what needs this agent's attention
// today. Follow-ups due/overdue (their leads only), open tasks due,
// deals closing soon. Every query runs under RLS, so an agent sees
// only their own tenancy — never Sam's HQ rows or another agent's.
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { loadAgentGate, type AgentGate } from './gate';
import { torontoToday, daysUntil, type Deal, type CrmTask } from '../../../lib/deals';
import type { AgentLeadRow } from '../../../lib/agent-side';

const inputNote = 'text-[14px] text-white/70';

export default function AgentTodayPage() {
  const router = useRouter();
  const [gate, setGate] = useState<AgentGate | null>(null);
  const [leads, setLeads] = useState<AgentLeadRow[]>([]);
  const [tasks, setTasks] = useState<CrmTask[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function load() {
      const g = await loadAgentGate();
      setGate(g);
      if (g.kind === 'signin') {
        router.push('/agents/login?next=/agents/workspace');
        return;
      }
      if (g.kind !== 'ok') return;
      const today = torontoToday();
      const { data: leadRows } = await supabase
        .from('leads')
        .select(
          'id, full_name, email, phone, target_property, buyer_type, status, source, stage, budget, areas, next_action, next_action_due, agent_id, created_at',
        )
        .eq('agent_id', g.profile.id)
        .not('next_action_due', 'is', null)
        .order('next_action_due', { ascending: true })
        .limit(20);
      setLeads((leadRows || []) as AgentLeadRow[]);
      const { data: taskRows } = await supabase
        .from('crm_tasks')
        .select('*')
        .eq('agent_id', g.profile.id)
        .eq('done', false)
        .order('due_date', { ascending: true })
        .limit(20);
      setTasks((taskRows || []) as CrmTask[]);
      const { data: dealRows } = await supabase
        .from('deals')
        .select('*')
        .eq('agent_id', g.profile.id)
        .in('status', ['Offer submitted', 'Conditional', 'Firm', 'On hold'])
        .not('closing_date', 'is', null)
        .order('closing_date', { ascending: true })
        .limit(20);
      setDeals((dealRows || []) as Deal[]);
    }
    load()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load Today.'))
      .finally(() => setLoading(false));
  }, [router]);

  if (loading || !gate) {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Today</h1>
        <p className="mt-2 text-white/70">Loading your workspace…</p>
      </div>
    );
  }
  if (gate.kind === 'signin') {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Today</h1>
        <p className="mt-2 text-white/70">Signing you in…</p>
      </div>
    );
  }
  if (gate.kind === 'pending') {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Today</h1>
        <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold">Your agent request is pending</h2>
          <p className="mt-2 text-[15px] text-white/85">
            Your profile (@{gate.profile.handle}) is waiting for admin activation. Once it is active,
            your CRM, deals and tasks will appear here.
          </p>
        </section>
      </div>
    );
  }
  if (gate.kind === 'none') {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Today</h1>
        <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <h2 className="text-[18px] font-bold">No agent profile yet</h2>
          <p className="mt-2 text-[15px] text-white/85">
            This workspace is for agents on Findle Experts.
          </p>
          <Link href="/agents/signup" className="mt-3 inline-block text-[14px] font-semibold text-[#42E5F7] underline">
            Request an agent profile →
          </Link>
        </section>
      </div>
    );
  }

  const today = torontoToday();
  const dueLeads = leads.filter((l) => l.next_action_due && l.next_action_due <= today);
  const upcomingLeads = leads.filter((l) => l.next_action_due && l.next_action_due > today);
  const overdueTasks = tasks.filter((t) => t.due_date && t.due_date < today);
  const dueTasks = tasks.filter((t) => !t.due_date || t.due_date >= today);

  return (
    <div className="mt-6">
      <h1 className="text-[26px] font-bold">Today</h1>
      <p className={inputNote}>
        {gate.profile.display_name} · {today} · {dueLeads.length} follow-up{pluralS(dueLeads.length)} due ·{' '}
        {overdueTasks.length} overdue task{pluralS(overdueTasks.length)} · {deals.length} deal
        {pluralS(deals.length)} closing soon
      </p>
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}

      <section className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Follow-ups due</h2>
        {dueLeads.length === 0 && upcomingLeads.length === 0 ? (
          <p className="mt-2 text-[15px] text-white/85">
            No follow-ups scheduled. Add a next action on a lead in{' '}
            <Link href="/agents/workspace/pipeline" className="text-[#42E5F7] underline">Pipeline</Link>.
          </p>
        ) : (
          <ul className="mt-3 space-y-2 text-[15px]">
            {[...dueLeads, ...upcomingLeads].slice(0, 10).map((l) => (
              <li key={l.id} className="flex justify-between gap-3">
                <span>
                  <span className={l.next_action_due && l.next_action_due < today ? 'font-semibold text-red-300' : ''}>
                    {l.full_name || l.email || 'Lead'}
                  </span>
                  <span className="block text-[13px] text-white/60">
                    {l.next_action || 'Follow up'}{l.stage ? ` · ${l.stage}` : ''}
                  </span>
                </span>
                <span className="shrink-0 text-[13px] text-[#42E5F7]">
                  {l.next_action_due
                    ? daysUntil(l.next_action_due, today) < 0
                      ? `${-daysUntil(l.next_action_due, today)}d overdue`
                      : daysUntil(l.next_action_due, today) === 0
                        ? 'due today'
                        : `in ${daysUntil(l.next_action_due, today)}d`
                    : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
        <Link href="/agents/workspace/pipeline" className="mt-3 inline-block text-[14px] font-semibold text-[#42E5F7] underline">
          Open pipeline →
        </Link>
      </section>

      <section className="mt-4 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Tasks</h2>
        {tasks.length === 0 ? (
          <p className="mt-2 text-[15px] text-white/85">No open tasks.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-[15px]">
            {[...overdueTasks, ...dueTasks].slice(0, 10).map((t) => (
              <li key={t.id} className="flex justify-between gap-3">
                <span className={t.due_date && t.due_date < today ? 'font-semibold text-red-300' : ''}>{t.title}</span>
                <span className="shrink-0 text-[13px] text-white/60">{t.due_date || 'No due date'}</span>
              </li>
            ))}
          </ul>
        )}
        <Link href="/agents/workspace/tasks" className="mt-3 inline-block text-[14px] font-semibold text-[#42E5F7] underline">
          Open tasks →
        </Link>
      </section>

      <section className="mt-4 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <h2 className="text-[18px] font-bold">Deals closing soon</h2>
        {deals.length === 0 ? (
          <p className="mt-2 text-[15px] text-white/85">No deals with a closing date on file.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-[15px]">
            {deals.slice(0, 10).map((d) => (
              <li key={d.id} className="flex justify-between gap-3">
                <Link href={`/agents/workspace/deals/${d.id}`} className="text-[#42E5F7] underline">
                  {d.project_title}
                  {d.unit ? ` · ${d.unit}` : ''}
                </Link>
                <span className="shrink-0 text-[13px] text-white/60">
                  {d.closing_date} · {d.status}
                </span>
              </li>
            ))}
          </ul>
        )}
        <Link href="/agents/workspace/deals" className="mt-3 inline-block text-[14px] font-semibold text-[#42E5F7] underline">
          Open deals →
        </Link>
      </section>
    </div>
  );
}

function pluralS(n: number): string {
  return n === 1 ? '' : 's';
}
