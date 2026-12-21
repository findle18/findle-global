'use client';
// Pipeline (Phase 2): drag-and-drop board + list. Drag writes the Phase 2
// stage to crm_contacts.stage and logs a crm_activities row. leads.stage
// is untouched so the legacy admin CRM keeps its own stage vocabulary.
// Mapping legacy -> Phase 2 lives in lib/crm-phase2.ts (STAGE_MAP).
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { useCrmData, cardCls, headingStyle } from '../useCrmData';
import { MiniPager, PageHeader, Pager, ScorePill, Segmented, StagePill, inputCls as uiInput, pressCls, usePager, STAGE_TOKENS } from '../ui';
import { CRM_STAGES, crmStageOf, isDoNotContact, matchesSearch, type CrmContact, type CrmStage } from '../../../lib/crm-phase2';
import {
  LEAD_FORM_FILTER_OPTIONS, leadFormOf, matchesLeadFormFilter, type LeadFormFilter,
} from '../../../lib/crm-lead-form';

const STAGE_MEANING: Record<string, string> = {
  New: 'Just landed — first touch still owed.', Contacted: 'We have reached out; waiting or talking.',
  Qualified: 'Budget, area and timeline confirmed.', Showing: 'Visits booked or happening.',
  Offer: 'Offer being prepared or presented.', Firm: 'Firm deal — conditions cleared.',
  Closed: 'Done and closed.', Nurture: 'Not ready yet — keep warm, check in.',
  Lost: 'Gone elsewhere or no longer buying.',
};
export default function PipelinePage() {
  const d = useCrmData();
  const [view, setView] = useState<'board' | 'list' | 'stages'>('board');
  const [q, setQ] = useState('');
  const [project, setProject] = useState('');
  const [source, setSource] = useState('');
  const [leadForm, setLeadForm] = useState<LeadFormFilter>('');
  const [owner, setOwner] = useState('');
  const [hotOnly, setHotOnly] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [localStage, setLocalStage] = useState<Record<string, string>>({});

  const stageOf = (c: CrmContact) => crmStageOf(localStage[c.id] ?? c.stage);
  const projectOf = (c: CrmContact) => (c.lead_id ? d.leadLiteById.get(c.lead_id)?.target_property : null) || '';
  const formOf = (c: CrmContact) =>
    leadFormOf(c.source, c.lead_id ? d.leadLiteById.get(c.lead_id) : null);

  const filtered = useMemo(() => d.realContacts.filter((c) => {
    if (isDoNotContact(c)) return false;
    if (!matchesSearch(c, q)) return false;
    if (project && !projectOf(c).toLowerCase().includes(project.toLowerCase())) return false;
    if (source && (c.source || '') !== source) return false;
    if (!matchesLeadFormFilter(leadForm, formOf(c))) return false;
    if (owner && (c.owner_id || 'unassigned') !== owner) return false;
    if (hotOnly && d.scoreOf(c).band !== 'Hot') return false;
    return true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [d.realContacts, d.leadLiteById, q, project, source, leadForm, owner, hotOnly]);

  const sources = useMemo(() => [...new Set(d.realContacts.map((c) => c.source).filter(Boolean))] as string[], [d.realContacts]);

  async function move(contact: CrmContact, to: CrmStage) {
    const from = stageOf(contact);
    if (from === to) return;
    setLocalStage((s) => ({ ...s, [contact.id]: to }));
    const { error } = await supabase.from('crm_contacts').update({ stage: to, updated_at: new Date().toISOString() }).eq('id', contact.id);
    if (!error && contact.lead_id) await supabase.from('leads').update({ stage: to }).eq('id', contact.lead_id); // A3 both tables
    if (error) {
      setLocalStage((s) => ({ ...s, [contact.id]: contact.stage || 'New' }));
      setMsg(`Could not move: ${error.message}`);
      return;
    }
    await supabase.from('crm_activities').insert({
      team_id: contact.team_id, contact_id: contact.id, kind: 'stage_change',
      direction: 'system', body: `Stage ${from} → ${to}`, occurred_at: new Date().toISOString(),
    });
    setMsg(`${contact.name || 'Contact'} moved to ${to}.`);
  }

  const listView = usePager(filtered.length, `${q}|${project}|${source}|${leadForm}|${owner}|${hotOnly}`);
  if (d.loading) return <p className="text-[#5B6B8C]">Loading pipeline…</p>;
  if (d.error) return <p className="text-red-700">{d.error}</p>;

  const inputCls = uiInput + ' max-w-full';

  return (
    <div className="space-y-4">
      <PageHeader label="Pipeline" title="Every lead, one board."
        sub={`${filtered.length} contacts · drag a card or use its stage menu — it saves and logs activity.`}
        action={<Segmented label="Pipeline view" value={view} onChange={setView} options={[
          { value: 'board', label: 'Board' }, { value: 'list', label: 'List' },
          { value: 'stages', label: 'What stages mean' }]} />} />

      <div className="flex flex-wrap gap-2 items-center">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" aria-label="Search pipeline" className={inputCls} />
        <input value={project} onChange={(e) => setProject(e.target.value)} placeholder="Project…" aria-label="Filter by project" className={inputCls} />
        <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Filter by source" className={inputCls}>
          <option value="">All sources</option>
          {sources.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={leadForm} onChange={(e) => setLeadForm(e.target.value as LeadFormFilter)}
          aria-label="Filter by lead form" className={inputCls + ' max-w-full'}>
          {LEAD_FORM_FILTER_OPTIONS.map((o) => (
            <option key={o.value || 'all'} value={o.value}>{o.label}</option>
          ))}
        </select>
        <select value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Filter by owner" className={inputCls}>
          <option value="">All owners</option>
          <option value="unassigned">Unassigned</option>
          {d.members.map((m) => <option key={m.id} value={m.user_id}>{m.email || m.role}</option>)}
        </select>
        <button onClick={() => setHotOnly(!hotOnly)} aria-pressed={hotOnly}
          className={`h-11 rounded-full px-4 text-sm font-semibold ${pressCls} ${hotOnly ? 'bg-[#fff3ec] text-[#c2410c] border border-[#fdd5bd]' : 'bg-white border border-[#e4e7ee] text-[#5e6880]'}`}>● Hot only</button>
      </div>
      {msg && <p className="text-sm text-[#0e7490]" role="status">{msg}</p>}

      {view === 'stages' ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CRM_STAGES.map((st) => (
            <button key={st} onClick={() => setView('board')}
              className={`rounded-[18px] border border-[#e4e7ee] bg-white p-5 text-left shadow-[0_16px_36px_-24px_rgba(11,19,48,0.28)] hover:border-[#34cee8] ${pressCls}`}>
              <StagePill stage={st} />
              <p className="mt-3 text-sm text-[#5e6880]">{STAGE_MEANING[st] || 'Stage in the lead journey.'}</p>
              <p className="mt-2 text-sm font-bold text-[#0b7f9a]">{filtered.filter((c) => stageOf(c) === st).length} leads → view board</p>
            </button>
          ))}
        </div>
      ) : view === 'list' ? (
        <div className={cardCls}>
          <ul className="divide-y divide-[rgba(6,13,54,0.06)]">
            {filtered.slice(listView.from, listView.to).map((c) => {
              const s = d.scoreOf(c);
              return (
                <li key={c.id} className="py-2.5 flex items-center gap-3 text-sm">
                  <ScorePill score={s.score} />
                  <Link href={`/crm/leads/${c.id}`} className="font-semibold text-[#060d36] hover:text-[#0e7490] flex-1 truncate">{c.name || 'Unnamed'}</Link>
                  {formOf(c) && <span className="hidden text-[12px] font-semibold text-[#5e6880] sm:inline">{formOf(c)}</span>}
                  <span className="hidden md:inline-flex"><StagePill stage={stageOf(c)} /></span>
                  <span className="text-[#5B6B8C] hidden sm:block">{projectOf(c) || '—'}</span>
                  <select value={stageOf(c)} aria-label={`Stage for ${c.name || 'contact'}`}
                    onChange={(e) => move(c, e.target.value as CrmStage)}
                    className="h-11 shrink-0 rounded-full border border-[#e4e7ee] px-3 text-[13px] font-semibold bg-white">
                    {CRM_STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                </li>
              );
            })}
          </ul>
          <Pager state={listView} total={filtered.length} />
        </div>
      ) : (
        <>
        <div className="flex flex-wrap items-center gap-2" aria-label="Board summary">
          <span className="inline-flex h-9 items-center gap-2 rounded-full bg-[#0b0f2a] px-3.5 text-[13px] font-bold text-white">{filtered.length} on board</span>
          <button onClick={() => setHotOnly(!hotOnly)} aria-pressed={hotOnly}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold ${pressCls} ${hotOnly ? 'bg-[#ea580c] text-white' : 'bg-[#fff3ec] text-[#c2410c] border border-[#fdd5bd]'}`}>
            ● {filtered.filter((c) => d.scoreOf(c).band === 'Hot').length} hot{hotOnly ? ' — showing' : ' — tap to filter'}
          </button>
          <span className="text-[13px] text-[#5e6880]">Drag a card, tap ‹ ›, or use its stage menu. Hot leads sort first.</span>
        </div>
        <div className="flex snap-x gap-3 overflow-x-auto pb-4 -mx-4 px-4">
          {CRM_STAGES.map((stage) => (
            <PipelineColumn key={stage} stage={stage}
              cards={filtered.filter((c) => stageOf(c) === stage)}
              scoreOf={d.scoreOf} projectOf={projectOf} formOf={formOf} stageOf={stageOf} onMove={move}
              onDropCard={(c) => move(c, stage)}
              dragId={dragId} setDragId={setDragId} dragOver={dragOver} setDragOver={setDragOver}
              total={filtered.length}
              findContact={(id) => d.realContacts.find((x) => x.id === id)} />
          ))}
        </div>
        </>
      )}
    </div>
  );
}

function initials(name: string | null) {
  const parts = (name || '?').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase();
}
function budgetLabel(c: CrmContact) {
  const fmt = (cents: number) => cents >= 100000000 ? `$${(cents / 100000000).toFixed(cents % 100000000 ? 2 : 0)}M` : `$${Math.round(cents / 100000)}K`;
  if (c.budget_min_cents && c.budget_max_cents) return `${fmt(c.budget_min_cents)}–${fmt(c.budget_max_cents)}`;
  if (c.budget_max_cents) return `Up to ${fmt(c.budget_max_cents)}`;
  if (c.budget_min_cents) return `From ${fmt(c.budget_min_cents)}`;
  return null;
}

function PipelineColumn({ stage, cards, scoreOf, projectOf, formOf, stageOf, onMove, onDropCard, dragId, setDragId, dragOver, setDragOver, total, findContact }: {
  stage: CrmStage; cards: CrmContact[];
  scoreOf: (c: CrmContact) => { score: number; band: string };
  projectOf: (c: CrmContact) => string;
  formOf: (c: CrmContact) => string | null;
  stageOf: (c: CrmContact) => CrmStage;
  onMove: (c: CrmContact, to: CrmStage) => void;
  onDropCard: (c: CrmContact) => void;
  dragId: string | null; setDragId: (id: string | null) => void;
  dragOver: string | null; setDragOver: (s: string | null) => void;
  total: number;
  findContact: (id: string) => CrmContact | undefined;
}) {
  const sorted = [...cards].sort((a, b) => scoreOf(b).score - scoreOf(a).score);
  const view = usePager(sorted.length, stage);
  const t = STAGE_TOKENS[stage] || { bg: '#eef2fe', border: '#d9e2fb', dot: '#5b7fe0', text: '#1e3a8a' };
  const hot = cards.filter((c) => scoreOf(c).band === 'Hot').length;
  const idx = CRM_STAGES.indexOf(stage);
  const isOver = dragOver === stage && !!dragId;
  return (
    <section aria-label={`${stage} column, ${cards.length} leads`}
      className={`w-[284px] shrink-0 snap-start rounded-[14px] border bg-white p-3 min-h-[320px] shadow-[0_14px_36px_-26px_rgba(11,19,48,0.5)] transition ${isOver ? 'ring-2 ring-[#34cee8] ring-offset-1' : ''}`}
      style={{ borderColor: isOver ? '#34cee8' : t.border, borderTop: `4px solid ${t.dot}` }}
      onDragOver={(e) => { e.preventDefault(); setDragOver(stage); }}
      onDragLeave={() => setDragOver(null)}
      onDrop={(e) => {
        e.preventDefault();
        const c = findContact(dragId || e.dataTransfer.getData('text/plain'));
        if (c) onDropCard(c);
        setDragId(null); setDragOver(null);
      }}>
      <div className="flex items-start justify-between gap-2 px-0.5">
        <div>
          <h2 className="flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-[0.14em]" style={{ ...headingStyle, color: t.text }}>
            <span className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: t.dot }} />{stage}
          </h2>
          <p className="mt-0.5 text-[12px] font-semibold text-[#5e6880]">{hot ? `${hot} hot` : 'No hot leads'}</p>
        </div>
        <span className="rounded-[10px] px-2.5 py-1 text-[20px] font-extrabold leading-none" style={{ background: t.bg, color: t.text }}>{cards.length}</span>
      </div>
      <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-[#eef1f7]" aria-hidden>
        <div className="h-full rounded-full transition-all" style={{ width: `${total ? Math.max(3, (cards.length / total) * 100) : 0}%`, background: t.dot }} />
      </div>
      <div className="mt-3 space-y-2">
        {sorted.length === 0 && (
          <div className={`rounded-[12px] border border-dashed px-3 py-6 text-center text-[13px] font-semibold ${isOver ? 'border-[#34cee8] text-[#0b7f9a] bg-[#e6f8fc]' : 'border-[#d7dce8] text-[#8a93a8]'}`}>
            {isOver ? 'Release to drop here' : 'Drop leads here'}
          </div>
        )}
        {sorted.slice(view.from, view.to).map((c) => {
          const s = scoreOf(c);
          const isHot = s.band === 'Hot';
          const budget = budgetLabel(c);
          return (
            <article key={c.id} draggable
              onDragStart={(e) => { setDragId(c.id); e.dataTransfer.setData('text/plain', c.id); }}
              onDragEnd={() => { setDragId(null); setDragOver(null); }}
              className={`rounded-[12px] border bg-white p-3 cursor-grab shadow-[0_8px_22px_-18px_rgba(11,19,48,0.55)] transition hover:-translate-y-0.5 hover:border-[#34cee8] hover:shadow-[0_14px_28px_-18px_rgba(11,19,48,0.55)] active:cursor-grabbing ${dragId === c.id ? 'opacity-50 ring-2 ring-[#34cee8]' : ''}`}
              style={{ borderColor: '#e4e7ee', borderLeft: `4px solid ${isHot ? '#ea580c' : t.dot}` }}>
              <div className="flex items-start gap-2.5">
                <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#0b0f2a] text-[12px] font-extrabold text-white">{initials(c.name)}</span>
                <div className="min-w-0 flex-1">
                  <Link href={`/crm/leads/${c.id}`} className="block truncate text-[14px] font-bold leading-5 text-[#060d36] hover:text-[#0e7490]">
                    {c.name || 'Unnamed'}
                  </Link>
                  <p className="truncate text-[12px] font-medium leading-4 text-[#5e6880]">
                    {(c.areas || []).join(', ') || 'Area unknown'}{budget ? ` · ${budget}` : ''}
                  </p>
                </div>
                <ScorePill score={s.score} />
              </div>
              <p className="mt-2 line-clamp-2 text-[12px] leading-4 text-[#5B6B8C]">
                {[c.timeframe, projectOf(c), formOf(c), (c.home_types || []).join(', ')].filter(Boolean).join(' · ') || 'Details pending'}
                {c.stage && crmStageOf(c.stage) !== c.stage ? ` · was ${c.stage}` : ''}
              </p>
              <div className="mt-2.5 flex items-center gap-1.5">
                <button type="button" disabled={idx <= 0} aria-label={`Move ${c.name || 'contact'} back a stage`}
                  onClick={() => onMove(c, CRM_STAGES[idx - 1])}
                  className={`h-11 w-11 shrink-0 rounded-full border border-[#e4e7ee] bg-white text-[18px] font-bold text-[#0b1330] hover:border-[#34cee8] disabled:opacity-30 ${pressCls}`}>‹</button>
                <select value={stageOf(c)} aria-label={`Move ${c.name || 'contact'} to stage`}
                  onChange={(e) => onMove(c, e.target.value as CrmStage)}
                  className="h-11 min-w-0 flex-1 rounded-full border border-[#e4e7ee] bg-[#f7f9fc] px-3 text-[13px] font-bold text-[#0b1330]">
                  {CRM_STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
                </select>
                <button type="button" disabled={idx >= CRM_STAGES.length - 1} aria-label={`Move ${c.name || 'contact'} forward a stage`}
                  onClick={() => onMove(c, CRM_STAGES[idx + 1])}
                  className={`h-11 w-11 shrink-0 rounded-full bg-[#0b0f2a] text-[18px] font-bold text-white hover:bg-[#141a3d] disabled:opacity-30 ${pressCls}`}>›</button>
              </div>
            </article>
          );
        })}
      </div>
      <MiniPager state={view} total={sorted.length} />
    </section>
  );
}
