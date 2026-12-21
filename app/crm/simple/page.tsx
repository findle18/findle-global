'use client';
// Simple CRM view (Sam Dec 16, 2026: "view is so stupid, doesn't work").
// 4 screens only — Today / Leads / Pipeline / WhatsApp. Same backend/data
// (crm_contacts, crm_tasks, whatsapp_messages via RLS browser client),
// light load: 3 queries instead of the 12-query useCrmData snapshot.
// Big tap targets, max 5 rows + View more, every button works.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { CRM_STAGES, crmStageOf, type CrmStage } from '../../../lib/crm-phase2';

type Contact = {
  id: string; lead_id: string | null; name: string | null;
  emails: string[] | null; phones: string[] | null; stage: string | null;
  score: number | null; source: string | null; areas: string[] | null;
  budget_max_cents: number | null; created_at: string; is_test?: boolean | null;
};
type Task = { id: string; title: string; due_date: string | null; due_at?: string | null; priority: string; done: boolean; contact_id?: string | null };
type Wa = { id: string; direction: string; wa_id: string; contact_name: string | null; body: string | null; created_at: string };

const TABS = ['Today', 'Leads', 'Pipeline', 'WhatsApp'] as const;
type Tab = (typeof TABS)[number];
const NEXT: Partial<Record<CrmStage, CrmStage>> = {
  New: 'Contacted', Contacted: 'Qualified', Qualified: 'Showing',
  Showing: 'Offer', Offer: 'Firm', Firm: 'Closed',
};
// Absolute do-not-contact (Sam) — never in Call now, no Call/WhatsApp buttons.
const DNC_EMAILS = new Set(['sumerarana683@hotmail.ca', 'seema7526@yahoo.com']);
const isDnc = (c: Contact) => (c.emails || []).some((e) => DNC_EMAILS.has(e.trim().toLowerCase()));
// Toronto calendar date (UTC slice breaks "today" every evening EST).
const torontoDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(d);
const phoneOf = (c: Contact) => (c.phones || []).find(Boolean) || '';
const waLink = (p: string) => `https://wa.me/${p.replace(/\D/g, '').replace(/^1?(\d{10})$/, '1$1')}`;
const money = (cents: number | null) => cents ? `$${Math.round(cents / 100).toLocaleString()}` : '';

export default function SimpleCrm() {
  const [tab, setTab] = useState<Tab>('Today');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [wa, setWa] = useState<Wa[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [stage, setStage] = useState<CrmStage>('New');
  const [shown, setShown] = useState(5);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const [c, t, w] = await Promise.all([
      supabase.from('crm_contacts')
        .select('id, lead_id, name, emails, phones, stage, score, source, areas, budget_max_cents, created_at, is_test')
        // 782+ contacts on file — a 400 cap hid half the CRM and broke counts/search.
        .order('created_at', { ascending: false }).limit(2000),
      supabase.from('crm_tasks').select('id, title, due_date, due_at, priority, done, contact_id')
        .eq('done', false).order('due_date', { ascending: true, nullsFirst: false }).limit(1000),
      supabase.from('whatsapp_messages').select('id, direction, wa_id, contact_name, body, created_at')
        .order('created_at', { ascending: false }).limit(100),
    ]);
    if (c.error) setError(c.error.message);
    setContacts(((c.data || []) as Contact[]).filter((x) => !x.is_test));
    setTasks(t.error ? [] : ((t.data || []) as Task[]));
    setWa(w.error ? [] : ((w.data || []) as Wa[]));
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setShown(5); }, [tab, q, stage]);

  const todayStr = torontoDate(new Date());
  const newToday = contacts.filter((c) => c.created_at && torontoDate(new Date(c.created_at)) === todayStr);
  const callNow = useMemo(() => contacts
    .filter((c) => crmStageOf(c.stage) === 'New' && phoneOf(c) && !isDnc(c))
    .sort((a, b) => (b.score || 0) - (a.score || 0)), [contacts]);
  const dueTasks = tasks.filter((t) => !t.due_date || t.due_date <= todayStr);
  const leads = useMemo(() => {
    const s = q.trim().toLowerCase();
    return contacts.filter((c) => !s
      || (c.name || '').toLowerCase().includes(s)
      || phoneOf(c).includes(s)
      || (c.emails || []).join(' ').toLowerCase().includes(s)
      || (c.areas || []).join(' ').toLowerCase().includes(s));
  }, [contacts, q]);
  const inStage = contacts.filter((c) => crmStageOf(c.stage) === stage);
  const chats = useMemo(() => {
    const seen = new Map<string, Wa>();
    for (const m of wa) if (!seen.has(m.wa_id)) seen.set(m.wa_id, m);
    return [...seen.values()];
  }, [wa]);

  async function moveNext(c: Contact) {
    const to = NEXT[crmStageOf(c.stage)];
    if (!to) return;
    const { error: e } = await supabase.from('crm_contacts')
      .update({ stage: to, updated_at: new Date().toISOString() }).eq('id', c.id);
    if (e) { setMsg(`Could not move: ${e.message}`); return; }
    if (c.lead_id) await supabase.from('leads').update({ stage: to }).eq('id', c.lead_id);
    setContacts((prev) => prev.map((x) => x.id === c.id ? { ...x, stage: to } : x));
    setMsg(`${c.name || 'Lead'} moved to ${to}`);
  }
  async function doneTask(t: Task) {
    const { error: e } = await supabase.from('crm_tasks')
      .update({ done: true, done_at: new Date().toISOString() }).eq('id', t.id);
    if (e) { setMsg(`Could not complete: ${e.message}`); return; }
    setTasks((prev) => prev.filter((x) => x.id !== t.id));
    setMsg('Task done');
  }

  const card = 'rounded-2xl bg-white border border-[rgba(6,13,54,0.08)] p-4 shadow-[0_2px_12px_rgba(6,13,54,0.05)]';
  const btn = 'flex-1 rounded-full px-1 py-3 text-center text-[14px] font-bold min-h-[52px] flex items-center justify-center whitespace-nowrap';
  const LeadCard = ({ c, showMove }: { c: Contact; showMove?: boolean }) => (
    <div className={card}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[17px] font-bold text-[#060d36]">{c.name || 'No name'}</p>
          <p className="mt-0.5 text-[13px] text-[#5B6B8C]">
            {[crmStageOf(c.stage), (c.areas || [])[0], money(c.budget_max_cents), c.source].filter(Boolean).join(' · ')}
          </p>
        </div>
        {(c.score || 0) >= 50 && <span className="shrink-0 rounded-full bg-[#FFF1E6] px-2.5 py-1 text-[12px] font-bold text-[#B45309]">Hot {c.score}</span>}
      </div>
      <div className="mt-3 flex gap-2">
        {isDnc(c) ? <span className={`${btn} bg-[#FDECEC] text-[#B42318]`}>Do not contact</span>
        : phoneOf(c) ? <>
          <a href={`tel:${phoneOf(c)}`} className={`${btn} bg-[#060d36] text-white`}>Call</a>
          <a href={waLink(phoneOf(c))} target="_blank" rel="noreferrer" className={`${btn} bg-[#E6FAF7] text-[#067647] border border-[#B9EAD9]`}>WhatsApp</a>
        </> : <span className={`${btn} bg-[#F2F5F9] text-[#5B6B8C]`}>No phone</span>}
        <Link href={`/crm/leads/${c.id}`} className={`${btn} bg-[#EEF6FF] text-[#0e7490] border border-[#CFE8F7]`}>Open</Link>
        {showMove && NEXT[crmStageOf(c.stage)] && (
          <button onClick={() => moveNext(c)} className={`${btn} bg-[#42e5f7] text-[#060d36]`}>Next →</button>
        )}
      </div>
    </div>
  );
  const ViewMore = ({ total }: { total: number }) => total > shown ? (
    <button onClick={() => setShown((s) => s + 5)}
      className="w-full rounded-full bg-white border border-[rgba(6,13,54,0.12)] py-3.5 text-[15px] font-bold text-[#060d36] min-h-[52px]">
      View more ({total - shown} left)
    </button>
  ) : null;
  const Empty = ({ text }: { text: string }) => (
    <div className={`${card} text-center text-[15px] text-[#5B6B8C] py-8`}>{text}</div>
  );

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.02em] text-[#0b1533]">{tab}</h1>
      {msg && <p className="mt-2 rounded-xl bg-[#E6FAF7] px-4 py-3 text-[14px] font-semibold text-[#067647]">{msg}</p>}
      {error && <p className="mt-2 rounded-xl bg-[#FDECEC] px-4 py-3 text-[14px] font-semibold text-[#B42318]">{error}</p>}
      {loading ? <p className="py-16 text-center text-[16px] text-[#5B6B8C]">Loading…</p> : (
        <div className="mt-4 space-y-3">
          {tab === 'Today' && <>
            <div className="grid grid-cols-3 gap-2">
              {[[newToday.length, 'New today'], [dueTasks.length, 'Tasks due'], [callNow.length, 'To call']].map(([n, l]) => (
                <div key={l as string} className={`${card} text-center !p-3`}>
                  <p className="text-[26px] font-semibold text-[#0b1533]">{n}</p>
                  <p className="text-[12px] font-semibold text-[#5B6B8C]">{l}</p>
                </div>
              ))}
            </div>
            <h2 className="pt-2 text-[18px] font-bold text-[#060d36]">Call now</h2>
            {callNow.length === 0 ? <Empty text="No new leads waiting for a call." />
              : callNow.slice(0, shown).map((c) => <LeadCard key={c.id} c={c} showMove />)}
            <ViewMore total={callNow.length} />
            <h2 className="pt-2 text-[18px] font-bold text-[#060d36]">Tasks due</h2>
            {dueTasks.length === 0 ? <Empty text="No tasks due. Clear." />
              : dueTasks.slice(0, 5).map((t) => (
                <div key={t.id} className={`${card} flex items-center gap-3`}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold text-[#060d36]">{t.title}</p>
                    <p className="text-[13px] text-[#5B6B8C]">{t.priority} · {t.due_date || 'no date'}</p>
                  </div>
                  <button onClick={() => doneTask(t)} className="shrink-0 rounded-full bg-[#060d36] px-5 py-3 text-[14px] font-bold text-white min-h-[48px]">Done</button>
                </div>
              ))}
          </>}
          {tab === 'Leads' && <>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone, area…"
              className="w-full rounded-full border border-[rgba(6,13,54,0.12)] bg-white px-5 py-4 text-[16px] text-[#060d36] outline-none focus:border-[#42e5f7]" />
            <p className="text-[13px] font-semibold text-[#5B6B8C]">{leads.length} leads</p>
            {leads.length === 0 ? <Empty text="No leads match." />
              : leads.slice(0, shown).map((c) => <LeadCard key={c.id} c={c} />)}
            <ViewMore total={leads.length} />
          </>}
          {tab === 'Pipeline' && <>
            <div className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4">
              {CRM_STAGES.map((s) => {
                const n = contacts.filter((c) => crmStageOf(c.stage) === s).length;
                return (
                  <button key={s} onClick={() => setStage(s)}
                    className={`shrink-0 rounded-full px-4 py-3 text-[14px] font-bold min-h-[48px] ${stage === s ? 'bg-[#060d36] text-white' : 'bg-white text-[#060d36] border border-[rgba(6,13,54,0.12)]'}`}>
                    {s} · {n}
                  </button>
                );
              })}
            </div>
            {inStage.length === 0 ? <Empty text={`No leads in ${stage}.`} />
              : inStage.slice(0, shown).map((c) => <LeadCard key={c.id} c={c} showMove />)}
            <ViewMore total={inStage.length} />
          </>}
          {tab === 'WhatsApp' && <>
            <Link href="/crm/whatsapp-team" className="block rounded-full bg-[#067647] py-4 text-center text-[16px] font-bold text-white min-h-[56px]">
              Open Team WhatsApp inbox
            </Link>
            <h2 className="pt-2 text-[18px] font-bold text-[#060d36]">Recent chats</h2>
            {chats.length === 0 ? <Empty text="No WhatsApp chats yet." />
              : chats.slice(0, shown).map((m) => (
                <Link key={m.id} href="/crm/whatsapp-team" className={`${card} block`}>
                  <p className="text-[16px] font-bold text-[#060d36]">{m.contact_name || m.wa_id}</p>
                  <p className="mt-0.5 truncate text-[14px] text-[#5B6B8C]">{m.direction === 'inbound' ? '' : 'You: '}{m.body || '(media)'}</p>
                </Link>
              ))}
            <ViewMore total={chats.length} />
          </>}
        </div>
      )}
      {/* 4 big bottom tabs — the whole CRM */}
      <nav className="fixed bottom-0 inset-x-0 z-50 border-t border-[rgba(6,13,54,0.1)] bg-white" aria-label="Simple CRM">
        <div className="mx-auto grid max-w-2xl grid-cols-4">
          {TABS.map((t) => (
            <button key={t} onClick={() => { setTab(t); setMsg(''); }} aria-current={tab === t ? 'page' : undefined}
              className={`py-4 text-[15px] font-bold min-h-[60px] ${tab === t ? 'text-[#060d36] border-t-[3px] border-[#42e5f7] -mt-px' : 'text-[#5B6B8C]'}`}>
              {t}
            </button>
          ))}
        </div>
      </nav>
      <div className="h-20" />
    </div>
  );
}
