// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// /agents/workspace/tasks — the agent's own tasks, optionally tied
// to their leads/deals. All reads/writes run under RLS
// (agent_all_crm_tasks), so an agent sees only their own tenancy.
'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../../lib/supabase';
import { agentAccessToken, loadAgentGate, type AgentGate } from '../gate';
import { torontoToday, type CrmTask } from '../../../../lib/deals';

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';
const btnCls = 'rounded-xl bg-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#060D36]';

export default function AgentTasksPage() {
  const router = useRouter();
  const [gate, setGate] = useState<AgentGate | null>(null);
  const [agentId, setAgentId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<CrmTask[]>([]);
  const [filter, setFilter] = useState<'Open' | 'Overdue' | 'Done' | 'All'>('Open');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [newTitle, setNewTitle] = useState('');
  const [newDue, setNewDue] = useState('');
  const [newPriority, setNewPriority] = useState('Normal');
  const [adding, setAdding] = useState(false);

  const load = useCallback(async (id: string) => {
    const { data } = await supabase
      .from('crm_tasks')
      .select('*')
      .eq('agent_id', id)
      .order('due_date', { ascending: true });
    setTasks((data || []) as CrmTask[]);
  }, []);

  useEffect(() => {
    async function init() {
      const g = await loadAgentGate();
      setGate(g);
      if (g.kind === 'signin') {
        router.push('/agents/login?next=/agents/workspace/tasks');
        return;
      }
      if (g.kind === 'ok') {
        setAgentId(g.profile.id);
        await load(g.profile.id);
      }
    }
    init()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load tasks.'))
      .finally(() => setLoading(false));
  }, [load, router]);

  async function addTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !agentId) return;
    setAdding(true);
    const { error: err } = await supabase.from('crm_tasks').insert({
      title: newTitle.trim(),
      due_date: newDue || null,
      priority: newPriority,
      agent_id: agentId,
    });
    setAdding(false);
    if (err) {
      setError(err.message);
      return;
    }
    setNewTitle('');
    setNewDue('');
    await load(agentId);
  }

  async function toggleDone(t: CrmTask) {
    // CRM item 2: completing a sequence reminder advances the lead to
    // the next step. Route it through the sequences API so the
    // enrolment advances with the task; ordinary tasks update directly.
    if (!t.done && t.followup_enrolment_id) {
      const token = await agentAccessToken();
      if (token) {
        const res = await fetch('/api/agent/sequences', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'complete_task', taskId: t.id }),
        });
        if (!res.ok) {
          const json = (await res.json()) as { error?: string };
          setError(json.error || 'Could not complete the task.');
          return;
        }
        if (agentId) await load(agentId);
        return;
      }
    }
    const { error: err } = await supabase
      .from('crm_tasks')
      .update({ done: !t.done, done_at: !t.done ? new Date().toISOString() : null })
      .eq('id', t.id);
    if (err) setError(err.message);
    else if (agentId) await load(agentId);
  }

  async function deleteTask(t: CrmTask) {
    if (!window.confirm(`Delete task “${t.title}”?`)) return;
    const { error: err } = await supabase.from('crm_tasks').delete().eq('id', t.id);
    if (err) setError(err.message);
    else if (agentId) await load(agentId);
  }

  if (loading || !gate) {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Tasks</h1>
        <p className="mt-2 text-white/70">Loading your tasks…</p>
      </div>
    );
  }
  if (gate.kind !== 'ok') {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Tasks</h1>
        <p className="mt-2 text-white/70">
          {gate.kind === 'pending'
            ? 'Your agent request is pending activation — your tasks will appear here once active.'
            : 'This workspace is for agents on Findle Experts.'}{' '}
          <Link href="/agents/signup" className="text-[#42E5F7] underline">Request an agent profile →</Link>
        </p>
      </div>
    );
  }

  const today = torontoToday();
  const open = tasks.filter((t) => !t.done);
  const overdue = open.filter((t) => t.due_date && t.due_date < today);
  const done = tasks.filter((t) => t.done);
  const visible =
    filter === 'Open' ? open : filter === 'Overdue' ? overdue : filter === 'Done' ? done : tasks;

  return (
    <div className="mt-6">
      <h1 className="text-[26px] font-bold">Tasks</h1>
      <p className="mt-1 text-[14px] text-white/70">
        {open.length} open · {overdue.length} overdue · {done.length} done
      </p>
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}

      <form onSubmit={addTask} className="mt-4 space-y-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
        <div>
          <label className={labelCls} htmlFor="task-title">Task</label>
          <input id="task-title" className={inputCls} value={newTitle} onChange={(e) => setNewTitle(e.target.value)} required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls} htmlFor="task-due">Due date (optional)</label>
            <input id="task-due" type="date" className={inputCls} value={newDue} onChange={(e) => setNewDue(e.target.value)} />
          </div>
          <div>
            <label className={labelCls} htmlFor="task-priority">Priority</label>
            <select id="task-priority" className={inputCls} value={newPriority} onChange={(e) => setNewPriority(e.target.value)}>
              <option>Low</option>
              <option>Normal</option>
              <option>High</option>
            </select>
          </div>
        </div>
        <button type="submit" disabled={adding} className={btnCls}>{adding ? 'Adding…' : 'Add task'}</button>
      </form>

      <div className="mt-4 flex flex-wrap gap-2">
        {(['Open', 'Overdue', 'Done', 'All'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-3 py-1.5 text-[13px] font-semibold ${
              filter === f ? 'bg-[#42E5F7] text-[#060D36]' : 'border border-[#263C6D] text-white/80'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5 text-[15px] text-white/85">
          No tasks in this view.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {visible.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4">
              <button type="button" onClick={() => toggleDone(t)} className="flex items-center gap-3 text-left">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                    t.done ? 'border-[#42E5F7] bg-[#42E5F7] text-[#060D36]' : 'border-[#263C6D]'
                  }`}
                >
                  {t.done ? '✓' : ''}
                </span>
                <span>
                  <span className={`text-[15px] ${t.done ? 'text-white/50 line-through' : ''}`}>{t.title}</span>
                  <span className="block text-[13px] text-white/60">
                    {t.due_date || 'No due date'} · {t.priority}
                    {t.due_date && t.due_date < today && !t.done ? ' · Overdue' : ''}
                  </span>
                </span>
              </button>
              <button type="button" onClick={() => deleteTask(t)} className="shrink-0 text-[13px] text-red-300 underline">
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
