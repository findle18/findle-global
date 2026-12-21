'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';
import { torontoToday, daysUntil, type CrmTask, type Deal } from '../../../lib/deals';

// Phase 0 — Sam's task list. Standalone tasks, optionally tied to a lead
// and/or a deal. Reads/writes public.crm_tasks (admin-only RLS). Due and
// overdue open tasks also surface on Deals HQ and in the 9 AM email.

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';

type LeadLite = { id: string; full_name: string | null; email: string | null };

export default function AdminTasksPage() {
  const router = useRouter();
  const [tasks, setTasks] = useState<CrmTask[]>([]);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [leads, setLeads] = useState<LeadLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'open' | 'overdue' | 'done' | 'all'>('open');

  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState('Normal');
  const [leadId, setLeadId] = useState('');
  const [dealId, setDealId] = useState('');
  const [addMsg, setAddMsg] = useState<string | null>(null);

  useEffect(() => {
    async function guardAndLoad() {
      try {
        setLoading(true);
        const { data: { user } } = await supabase.auth.getUser();
        if (!user || !isAdmin(user)) {
          router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search));
          return;
        }
        await loadAll();
      } catch (err: any) {
        setLoadError(err?.message || 'Could not load tasks.');
      } finally {
        setLoading(false);
      }
    }
    guardAndLoad();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  async function loadAll() {
    const [t, d, l] = await Promise.all([
      supabase.from('crm_tasks').select('*').order('due_date', { ascending: true, nullsFirst: false }),
      supabase.from('deals').select('*').order('created_at', { ascending: false }),
      supabase.from('leads').select('id, full_name, email').order('created_at', { ascending: false }),
    ]);
    if (t.error) throw t.error;
    if (d.error) throw d.error;
    if (l.error) throw l.error;
    setTasks((t.data || []) as CrmTask[]);
    setDeals((d.data || []) as Deal[]);
    setLeads((l.data || []) as LeadLite[]);
  }

  const today = torontoToday();
  const dealTitle = useMemo(() => new Map(deals.map((d) => [d.id, d.project_title])), [deals]);
  const leadName = useMemo(
    () => new Map(leads.map((l) => [l.id, l.full_name || l.email || 'Unnamed lead'])),
    [leads],
  );

  const visible = useMemo(() => {
    return tasks.filter((t) => {
      if (filter === 'open') return !t.done;
      if (filter === 'done') return t.done;
      if (filter === 'overdue') return !t.done && t.due_date && daysUntil(t.due_date, today) < 0;
      return true;
    });
  }, [tasks, filter, today]);

  const counts = useMemo(
    () => ({
      open: tasks.filter((t) => !t.done).length,
      overdue: tasks.filter((t) => !t.done && t.due_date && daysUntil(t.due_date, today) < 0).length,
      done: tasks.filter((t) => t.done).length,
    }),
    [tasks, today],
  );

  async function addTask(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setAddMsg('Give the task a title.');
      return;
    }
    setAddMsg(null);
    const { error } = await supabase.from('crm_tasks').insert({
      title: title.trim(),
      due_date: dueDate || null,
      priority,
      lead_id: leadId || null,
      deal_id: dealId || null,
    });
    if (error) {
      setAddMsg(error.message);
      return;
    }
    setTitle('');
    setDueDate('');
    setPriority('Normal');
    setLeadId('');
    setDealId('');
    await loadAll();
  }

  async function toggleDone(t: CrmTask) {
    // CRM item 2: completing a sequence reminder advances the lead to
    // the next step. Route it through the sequences API (Sam's own
    // agent profile) so the enrolment advances with the task. If the
    // API cannot advance it, fall back to the direct update and say so
    // — the task is never left un-completable. Ordinary tasks update
    // directly, as before.
    if (!t.done && t.followup_enrolment_id) {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.access_token) {
        const res = await fetch('/api/agent/sequences', {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'complete_task', taskId: t.id }),
        });
        if (res.ok) {
          await loadAll();
          return;
        }
        const json = (await res.json()) as { error?: string };
        setLoadError(`Task completed, but the follow-up did not advance: ${json.error || 'sequence API failed.'}`);
      }
    }
    const { error } = await supabase
      .from('crm_tasks')
      .update({ done: !t.done, done_at: !t.done ? new Date().toISOString() : null })
      .eq('id', t.id);
    if (!error) await loadAll();
  }

  async function deleteTask(t: CrmTask) {
    if (!window.confirm(`Delete task "${t.title}"?`)) return;
    const { error } = await supabase.from('crm_tasks').delete().eq('id', t.id);
    if (!error) await loadAll();
  }

  return (
    <div className="min-h-screen bg-[#060D36] text-[#FFFFFF]">
      <header className="bg-[#151C67] text-white px-4 py-5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] tracking-widest uppercase text-[#42E5F7] font-semibold">Findle · Admin</p>
            <h1 className="text-2xl font-bold">Tasks</h1>
            <p className="text-[13px] text-white/70 mt-0.5">Phase 0 · {counts.open} open · {counts.overdue} overdue · {counts.done} done</p>
          </div>
          <div className="flex gap-2">
            <a href="/crm" className="px-3 py-2 rounded-full bg-[#0E144E]/10 hover:bg-[#0E144E]/20 text-[13px] font-semibold">CRM — Leads</a>
            <a href="/admin/deals" className="px-3 py-2 rounded-full bg-[#0E144E]/10 hover:bg-[#0E144E]/20 text-[13px] font-semibold">Deals HQ</a>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-5">
        {loadError && <p className="text-[13px] text-red-400">{loadError}</p>}

        <form onSubmit={addTask} className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-4">
          <h2 className="text-[15px] font-bold mb-3">Add a task</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="lg:col-span-2">
              <label className={labelCls}>Task</label>
              <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Send deposit receipt to the lawyer" />
            </div>
            <div>
              <label className={labelCls}>Due date</label>
              <input type="date" className={inputCls} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>Priority</label>
              <select className={inputCls} value={priority} onChange={(e) => setPriority(e.target.value)}>
                <option>Low</option>
                <option>Normal</option>
                <option>High</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Deal (optional)</label>
              <select className={inputCls} value={dealId} onChange={(e) => setDealId(e.target.value)}>
                <option value="">—</option>
                {deals.map((d) => <option key={d.id} value={d.id}>{d.project_title}{d.unit ? ` · ${d.unit}` : ''}</option>)}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label className={labelCls}>Client / lead (optional)</label>
              <select className={inputCls} value={leadId} onChange={(e) => setLeadId(e.target.value)}>
                <option value="">—</option>
                {leads.slice(0, 200).map((l) => (
                  <option key={l.id} value={l.id}>{l.full_name || l.email || 'Unnamed lead'}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex items-center gap-3 mt-3">
            <button type="submit" className="px-4 py-2 rounded-full bg-[#42E5F7] text-[#060D36] text-[13px] font-bold cursor-pointer">Add task</button>
            {addMsg && <span className="text-[12px] text-red-400">{addMsg}</span>}
          </div>
        </form>

        <section className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-4">
          <div className="flex gap-2 flex-wrap mb-3">
            {(['open', 'overdue', 'done', 'all'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-full text-[13px] font-semibold border cursor-pointer capitalize ${filter === f ? 'bg-[#151C67] text-white border-[#466BA4]' : 'border-[#263C6D] text-[#D9D9D9] hover:border-[#42E5F7]'}`}
              >
                {f}
              </button>
            ))}
          </div>
          {loading ? (
            <p className="text-[13px] text-[#9A9CA8]">Loading tasks…</p>
          ) : visible.length === 0 ? (
            <p className="text-[13px] text-[#D9D9D9]">No tasks in this view.</p>
          ) : (
            <ul className="divide-y divide-[#263C6D]">
              {visible.map((t) => {
                const overdue = !t.done && t.due_date && daysUntil(t.due_date, today) < 0;
                return (
                  <li key={t.id} className="py-2.5 flex flex-wrap items-center gap-3 text-[13px]">
                    <button
                      onClick={() => toggleDone(t)}
                      className={`w-5 h-5 rounded-md border cursor-pointer flex-none ${t.done ? 'bg-[#42E5F7] border-[#42E5F7]' : 'border-[#466BA4]'}`}
                      aria-label={t.done ? 'Reopen task' : 'Complete task'}
                    />
                    <span className={`font-semibold ${t.done ? 'line-through text-[#9A9CA8]' : ''}`}>{t.title}</span>
                    {t.priority === 'High' && <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-500/20 text-red-300 border border-red-400">High</span>}
                    {t.due_date && (
                      <span className={overdue ? 'text-red-300 font-semibold' : 'text-[#9A9CA8]'}>
                        {overdue ? 'Overdue · ' : 'Due '}{t.due_date}
                      </span>
                    )}
                    {t.deal_id && (
                      <a href={`/admin/deals/${t.deal_id}`} className="underline text-[#42E5F7]">{dealTitle.get(t.deal_id) || 'Deal'}</a>
                    )}
                    {t.lead_id && <span className="text-[#9A9CA8]">{leadName.get(t.lead_id) || ''}</span>}
                    <span className="flex-1" />
                    <button onClick={() => deleteTask(t)} className="text-red-300 text-[12px] cursor-pointer">Delete</button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
