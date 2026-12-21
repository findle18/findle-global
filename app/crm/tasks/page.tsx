'use client';
// Tasks (CRM v2 rule 9, Dec 17 2026): server pagination via
// /api/crm/tasks — one 20-row DB page + exact counts. Create +
// complete still write crm_tasks directly (RLS), then reload page.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { cardCls } from '../useCrmData';
import { Chip, PageHeader, Pager, Segmented, btnNavy, inputCls as uiInput, pressCls, usePager } from '../ui';
import { crmApi } from '../crmApi';

type Task = {
  id: string; title: string; lead_id: string | null; contact_id: string | null;
  assignee_id: string | null; due_date: string | null; priority: string; done: boolean;
  contactName: string | null; linkedContactId: string | null;
  contact?: { lead_id?: string | null; team_id?: string | null } | null;
};
type Member = { id: string; user_id: string; email: string | null; role: string };

export default function TasksPage() {
  const [filter, setFilter] = useState<'open' | 'overdue' | 'done' | 'all'>('open');
  const [section, setSection] = useState<'todo' | 'calendar' | 'plans'>('todo');
  const [rows, setRows] = useState<Task[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({ open: 0, overdue: 0, done: 0, all: 0 });
  const [priorityCounts, setPriorityCounts] = useState<Record<string, number>>({});
  const [members, setMembers] = useState<Member[]>([]);
  const [today, setToday] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [priority, setPriority] = useState('Normal');
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [contactId, setContactId] = useState('');
  const [contactLeadId, setContactLeadId] = useState<string | null>(null);
  const [assignee, setAssignee] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [contactQuery, setContactQuery] = useState('');
  const [contactOptions, setContactOptions] = useState<Array<{ id: string; name: string | null; lead_id: string | null }>>([]);
  const view = usePager(total, `${filter}|${section}`);
  const seq = useRef(0);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    try {
      const j = await crmApi(`/api/crm/tasks?filter=${filter}&page=${view.page}`);
      if (seq.current !== mine) return;
      setRows(j.rows || []); setTotal(j.total ?? 0);
      setCounts(j.counts); setPriorityCounts(j.priorityCounts || {});
      setMembers(j.members || []); setToday(j.today || ''); setError(null);
    } catch (e: any) {
      if (seq.current === mine) setError(e.message || 'Could not load tasks.');
    } finally {
      if (seq.current === mine) setLoading(false);
    }
  }, [filter, view.page]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const cid = new URLSearchParams(window.location.search).get('contact');
    if (cid) { setContactId(cid); setMsg('Linked lead prefilled from the lead profile — add a title and due date.'); }
  }, []);

  // Linked-lead picker: DB search, one 20-row page — never all contacts.
  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const j = await crmApi(`/api/crm/leads?page=1${contactQuery.trim() ? `&q=${encodeURIComponent(contactQuery.trim())}` : ''}`);
        setContactOptions((j.rows || []).map((r: any) => ({ id: r.id, name: r.name, lead_id: r.lead_id })));
      } catch { setContactOptions([]); }
    }, contactQuery ? 300 : 0);
    return () => clearTimeout(t);
  }, [contactQuery]);

  async function addTask(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) { setMsg('Give the task a title.'); return; }
    const { error: err } = await supabase.from('crm_tasks').insert({
      title: title.trim(),
      due_date: due || null,
      due_at: due ? new Date(`${due}T09:00:00`).toISOString() : null,
      priority,
      contact_id: contactId || null,
      lead_id: contactLeadId,
      assignee_id: assignee || null,
      auto_created: false,
    });
    if (err) { setMsg(err.message); return; }
    setTitle(''); setDue(''); setContactId(''); setContactLeadId(null); setAssignee('');
    setMsg('Task added.');
    load();
  }

  async function toggle(id: string, done: boolean) {
    const { error: err } = await supabase.from('crm_tasks')
      .update({ done: !done, done_at: !done ? new Date().toISOString() : null }).eq('id', id);
    if (err) { setMsg(err.message); return; }
    load();
  }

  const inputCls = uiInput + ' max-w-full';
  return (
    <div className="space-y-4">
      <PageHeader label="Tasks" title="Nothing slips."
        sub={`${counts.open} open · ${counts.overdue} overdue · tap the circle to complete.`}
        action={<Segmented label="Task sections" value={section} onChange={setSection} options={[
          { value: 'todo', label: 'To-do list' }, { value: 'calendar', label: 'Calendar' },
          { value: 'plans', label: 'Follow-up plans' }]} />} />

      <form onSubmit={addTask} className={cardCls + ' flex flex-wrap gap-2 items-center'}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="New task…"
          aria-label="Task title" className={inputCls + ' flex-1 min-w-[200px]'} />
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Due date" className={inputCls} />
        <input value={contactQuery} onChange={(e) => setContactQuery(e.target.value)} placeholder="Find lead…"
          aria-label="Find linked lead" className={inputCls} />
        <select value={contactId} aria-label="Linked lead" className={inputCls}
          onChange={(e) => {
            setContactId(e.target.value);
            setContactLeadId(contactOptions.find((c) => c.id === e.target.value)?.lead_id || null);
          }}>
          <option value="">No linked lead</option>
          {contactId && !contactOptions.some((c) => c.id === contactId) &&
            <option value={contactId}>Linked lead (prefilled)</option>}
          {contactOptions.map((c) => <option key={c.id} value={c.id}>{c.name || 'Unnamed'}</option>)}
        </select>
        <select value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Assignee" className={inputCls}>
          <option value="">Unassigned</option>
          {members.map((m) => <option key={m.id} value={m.user_id}>{m.email || m.role}</option>)}
        </select>
        <select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Priority" className={inputCls}>
          {['High', 'Normal', 'Low'].map((pr) => <option key={pr} value={pr}>{pr} priority</option>)}
        </select>
        <button type="submit" className={btnNavy}>+ Add task</button>
      </form>
      {msg && <p className="text-sm text-[#0e7490]" role="status">{msg}</p>}
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}

      <div className="flex flex-wrap gap-1.5">
        {(['open', 'overdue', 'done', 'all'] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)}
            aria-pressed={filter === f}
            className={`h-11 rounded-full px-4 text-sm font-semibold capitalize ${pressCls} ${filter === f ? 'bg-[#0b0f2a] text-white shadow' : 'bg-white border border-[#e4e7ee] text-[#5e6880] hover:text-[#0b7f9a]'}`}>
            {f} · {counts[f]}
          </button>
        ))}
      </div>

      {section === 'plans' && (
        <div className="grid gap-3 sm:grid-cols-3">
          {(['High', 'Normal', 'Low'] as const).map((pr) => (
            <button key={pr} onClick={() => { setFilter('open'); setSection('todo'); }}
              className={`rounded-[18px] border border-[#e4e7ee] bg-white p-5 text-left shadow-[0_16px_36px_-24px_rgba(11,19,48,0.28)] hover:border-[#34cee8] ${pressCls}`}>
              <Chip label={`${pr} priority`} index={pr === 'High' ? 3 : pr === 'Low' ? 6 : 4} />
              <p className="mt-3 text-3xl font-light text-[#0b1330]">{priorityCounts[pr] ?? 0}</p>
              <p className="text-sm text-[#5e6880]">open follow-ups → work the list</p>
            </button>
          ))}
        </div>
      )}
      {section === 'calendar' && (
        <p className="text-sm text-[#5e6880]">By due date, soonest first — overdue in red. Tap a lead name to open them.</p>
      )}
      <div className={cardCls}>
        {loading && rows.length === 0
          ? <p className="text-sm text-[#5B6B8C]">Loading tasks…</p>
          : rows.length === 0
          ? <p className="text-sm text-[#5B6B8C]">No {filter} tasks.</p>
          : <ul className="divide-y divide-[rgba(6,13,54,0.06)]">
              {rows.map((t) => {
                const overdue = !t.done && t.due_date && today && t.due_date < today;
                return (
                  <li key={t.id} className="py-3 flex items-center gap-3 text-sm">
                    <label className={`flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full hover:bg-[#e4f8fb] ${pressCls}`}>
                      <input type="checkbox" checked={t.done} onChange={() => toggle(t.id, t.done)}
                        aria-label={`Complete ${t.title}`} className="h-5 w-5 accent-[#12a9c8]" />
                    </label>
                    <div className="flex-1 min-w-0">
                      <div className={`font-medium truncate ${t.done ? 'line-through text-[#5B6B8C]' : ''}`}>{t.title}</div>
                      <div className="text-[12px] text-[#5B6B8C]">
                        {t.due_date ? <span className={overdue ? 'font-bold text-rose-700' : ''}>Due {t.due_date}{overdue ? ' · overdue' : ''}</span> : 'No due date'}
                        {t.assignee_id ? ` · ${members.find((m) => m.user_id === t.assignee_id)?.email || 'Assigned'}` : ''}
                        {t.linkedContactId && t.contactName ? <> · <Link href={`/crm/leads/${t.linkedContactId}`} className="text-[#0e7490] font-semibold">{t.contactName}</Link></> : ''}
                      </div>
                    </div>
                    <Chip label={t.priority} index={t.priority === 'High' ? 3 : t.priority === 'Low' ? 6 : 4} />
                  </li>
                );
              })}
            </ul>}
        <Pager state={view} total={total} />
      </div>
    </div>
  );
}
