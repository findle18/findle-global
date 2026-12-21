// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// /agents/workspace/pipeline — the agent's own leads. Reads run
// under RLS (only this agent's rows ever return); creates go through
// /api/agents/leads, which requires service-contact consent and sets
// agent_id server-side. Stage / next-action edits go through the
// same route; deletes too.
'use client';

import React, { useCallback, useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { agentAccessToken, loadAgentGate, type AgentGate } from '../gate';
import { AGENT_LEAD_STAGES, type AgentLeadRow } from '../../../../lib/agent-side';

const inputCls =
  'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-3 py-2.5 text-[14px] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[11px] uppercase tracking-wide text-[#9A9CA8] mb-1';
const btnCls = 'min-h-[44px] rounded-xl bg-[#42E5F7] px-4 py-2.5 text-[14px] font-bold text-[#060D36] disabled:opacity-60';

// Stage deep-link (Nov 26, 2026, CRM item 3): /agents/workspace/reporting
// links here with ?stage=<stage>. Only stages the pipeline list can
// filter on are applied; anything else is ignored (list shows all).
// useSearchParams must live in its own component inside a <Suspense>
// boundary (Next 16 docs: use-search-params — prerendering).
function StagePreselect({ onStage }: { onStage: (stage: string) => void }) {
  const searchParams = useSearchParams();
  const stage = searchParams.get('stage');
  useEffect(() => {
    if (stage && (AGENT_LEAD_STAGES as readonly string[]).includes(stage)) onStage(stage);
  }, [stage, onStage]);
  return null;
}

export default function AgentPipelinePage() {
  const router = useRouter();
  const [gate, setGate] = useState<AgentGate | null>(null);
  const [leads, setLeads] = useState<AgentLeadRow[]>([]);
  const [stageFilter, setStageFilter] = useState<string>('All');
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState('');

  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newBudget, setNewBudget] = useState('');
  const [newAreas, setNewAreas] = useState('');
  const [serviceConsent, setServiceConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  function showToast(kind: 'ok' | 'err', text: string) {
    setToast({ kind, text });
    window.setTimeout(() => setToast((t) => (t && t.text === text ? null : t)), 6000);
  }

  const load = useCallback(async () => {
    const token = await agentAccessToken();
    if (!token) return;
    const res = await fetch('/api/agents/leads', { headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) {
      const json = (await res.json()) as { leads: AgentLeadRow[] };
      setLeads(json.leads);
    }
  }, []);

  useEffect(() => {
    async function init() {
      const g = await loadAgentGate();
      setGate(g);
      if (g.kind === 'signin') {
        router.push('/agents/login?next=/agents/workspace/pipeline');
        return;
      }
      if (g.kind === 'ok') await load();
    }
    init()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load pipeline.'))
      .finally(() => setLoading(false));
  }, [load, router]);

  async function api(path: string, method: string, payload: Record<string, unknown>) {
    const token = await agentAccessToken();
    if (!token) throw new Error('Not signed in.');
    const res = await fetch(path, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = (await res.json()) as { error?: string; lead?: AgentLeadRow };
    if (!res.ok) throw new Error(json.error || 'Request failed.');
    return json;
  }

  async function addLead(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError('');
    setAdding(true);
    try {
      await api('/api/agents/leads', 'POST', {
        fullName: newName,
        email: newEmail,
        phone: newPhone,
        budget: newBudget,
        areas: newAreas,
        serviceConsent,
        marketingConsent,
      });
      setNewName('');
      setNewEmail('');
      setNewPhone('');
      setNewBudget('');
      setNewAreas('');
      setServiceConsent(false);
      setMarketingConsent(false);
      setShowAdd(false);
      setNotice('Lead added to your pipeline.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the lead.');
    } finally {
      setAdding(false);
    }
  }

  async function setStage(lead: AgentLeadRow, stage: string) {
    setBusy(`stage-${lead.id}`);
    try {
      await api('/api/agents/leads', 'PATCH', { id: lead.id, stage });
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, stage } : l)));
      showToast('ok', `${lead.full_name || lead.email || 'Lead'} moved to ${stage}.`);
      await load();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not update the lead.');
    } finally { setBusy(null); }
  }

  async function setNextAction(lead: AgentLeadRow, nextAction: string, nextActionDue: string) {
    if (!nextAction.trim()) { showToast('err', 'Type the next action first, then tap Save.'); document.getElementById(`na-${lead.id}`)?.focus(); return; }
    if (!nextActionDue) { showToast('err', 'Pick a due date for the next action, then tap Save.'); document.getElementById(`nad-${lead.id}`)?.focus(); return; }
    setBusy(`save-${lead.id}`);
    try {
      await api('/api/agents/leads', 'PATCH', { id: lead.id, nextAction: nextAction.trim(), nextActionDue });
      showToast('ok', `Next action saved for ${lead.full_name || lead.email || 'lead'} — due ${nextActionDue}.`);
      await load();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not update the lead.');
    } finally { setBusy(null); }
  }

  async function enrolLead(lead: AgentLeadRow) {
    setError('');
    setNotice('');
    setBusy(`enrol-${lead.id}`);
    try {
      const json = (await api('/api/agent/sequences', 'POST', { action: 'enrol', leadId: lead.id })) as {
        existing?: boolean;
        sequence_name?: string;
      };
      showToast('ok', json.existing
        ? `${lead.full_name || lead.email || 'This lead'} is already in a follow-up sequence.`
        : `${lead.full_name || lead.email || 'Lead'} enrolled in follow-up${json.sequence_name ? ` (“${json.sequence_name}”)` : ''}. Drafts only — sending stays Off until you approve.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not enrol the lead.';
      showToast('err', msg.includes('consent')
        ? `${lead.full_name || lead.email || 'This lead'} has not given service-contact consent, so follow-up cannot start. Record their consent first (ask them, then re-add/update the lead with consent ticked), or contact them only through a channel they already agreed to.`
        : msg);
    } finally { setBusy(null); }
  }

  async function deleteLead(lead: AgentLeadRow) {
    if (!window.confirm(`Delete ${lead.full_name || lead.email || 'this lead'} from your pipeline? This cannot be undone.`)) { showToast('ok', 'Delete cancelled — lead kept.'); return; }
    setBusy(`delete-${lead.id}`);
    try {
      await api('/api/agents/leads', 'DELETE', { id: lead.id });
      setLeads((prev) => prev.filter((l) => l.id !== lead.id));
      showToast('ok', `${lead.full_name || lead.email || 'Lead'} deleted from your pipeline.`);
      await load();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not delete the lead.');
    } finally { setBusy(null); }
  }

  if (loading || !gate) {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Pipeline</h1>
        <p className="mt-2 text-white/70">Loading your leads…</p>
      </div>
    );
  }
  if (gate.kind !== 'ok') {
    return (
      <div className="mt-6">
        <h1 className="text-[26px] font-bold">Pipeline</h1>
        <p className="mt-2 text-white/70">
          {gate.kind === 'pending'
            ? 'Your agent request is pending activation — your pipeline will appear here once active.'
            : 'This workspace is for agents on Findle Experts.'}{' '}
          <Link href="/agents/signup" className="text-[#42E5F7] underline">Request an agent profile →</Link>
        </p>
      </div>
    );
  }

  const visible = stageFilter === 'All' ? leads : leads.filter((l) => l.stage === stageFilter);
  const counts = new Map<string, number>();
  for (const l of leads) counts.set(l.stage || 'New', (counts.get(l.stage || 'New') || 0) + 1);

  return (
    <div className="mt-6">
      <Suspense>
        <StagePreselect onStage={setStageFilter} />
      </Suspense>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold">Pipeline</h1>
          <p className="mt-1 text-[14px] text-white/70">
            {leads.length} lead{leads.length === 1 ? '' : 's'} in your tenancy — only you see them.
          </p>
        </div>
        <button type="button" onClick={() => setShowAdd((v) => !v)} className={btnCls}>
          {showAdd ? 'Close' : 'Add lead'}
        </button>
      </div>
      {notice ? <p className="mt-4 rounded-lg bg-[#42E5F7]/10 px-4 py-3 text-[14px] text-[#42E5F7]">{notice}</p> : null}
      {error ? <p className="mt-4 rounded-lg bg-red-500/10 px-4 py-3 text-[14px] text-red-300">{error}</p> : null}
      {toast ? (
        <div role="status" aria-live="polite" className={`fixed inset-x-4 bottom-4 z-50 mx-auto max-w-xl rounded-2xl px-5 py-4 text-[15px] font-semibold shadow-2xl ${toast.kind === 'ok' ? 'bg-[#42E5F7] text-[#060D36]' : 'bg-red-500 text-white'}`}>
          {toast.text}
          <button type="button" aria-label="Dismiss" onClick={() => setToast(null)} className="ml-3 min-h-[44px] px-2 font-bold underline">OK</button>
        </div>
      ) : null}

      {showAdd ? (
        <form onSubmit={addLead} className="mt-4 space-y-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
          <div>
            <label className={labelCls} htmlFor="lead-name">Full name</label>
            <input id="lead-name" className={inputCls} value={newName} onChange={(e) => setNewName(e.target.value)} required />
          </div>
          <div>
            <label className={labelCls} htmlFor="lead-email">Email</label>
            <input id="lead-email" type="email" className={inputCls} value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls} htmlFor="lead-phone">Phone (optional)</label>
              <input id="lead-phone" className={inputCls} value={newPhone} onChange={(e) => setNewPhone(e.target.value)} />
            </div>
            <div>
              <label className={labelCls} htmlFor="lead-budget">Budget (optional)</label>
              <input id="lead-budget" className={inputCls} value={newBudget} onChange={(e) => setNewBudget(e.target.value)} placeholder="e.g. up to $800,000" />
            </div>
          </div>
          <div>
            <label className={labelCls} htmlFor="lead-areas">Areas (optional)</label>
            <input id="lead-areas" className={inputCls} value={newAreas} onChange={(e) => setNewAreas(e.target.value)} placeholder="e.g. Brampton, Mississauga" />
          </div>
          <label className="flex items-start gap-2 text-[14px] text-white/85">
            <input type="checkbox" checked={serviceConsent} onChange={(e) => setServiceConsent(e.target.checked)} className="mt-1" />
            <span>
              The buyer consented to be contacted about their enquiry (service-contact consent, required).
            </span>
          </label>
          <label className="flex items-start gap-2 text-[14px] text-white/85">
            <input type="checkbox" checked={marketingConsent} onChange={(e) => setMarketingConsent(e.target.checked)} className="mt-1" />
            <span>The buyer also consented to marketing messages (optional, separate).</span>
          </label>
          <button type="submit" disabled={adding} className={btnCls}>{adding ? 'Adding…' : 'Add lead'}</button>
        </form>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {['All', ...AGENT_LEAD_STAGES].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => { setStageFilter(s); showToast('ok', s === 'All' ? `Showing all ${leads.length} leads.` : `Showing ${counts.get(s) || 0} ${s} lead${(counts.get(s) || 0) === 1 ? '' : 's'}.`); }}
            className={`min-h-[44px] rounded-full px-4 py-2 text-[13px] font-semibold ${
              stageFilter === s ? 'bg-[#42E5F7] text-[#060D36]' : 'border border-[#263C6D] text-white/80'
            }`}
          >
            {s}
            {s !== 'All' && counts.get(s) ? ` (${counts.get(s)})` : ''}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5 text-[15px] text-white/85">
          No leads in this stage yet. Leads from the site form, WhatsApp and manual adds land here —
          yours only.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {visible.map((l) => (
            <li key={l.id} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[16px] font-semibold">{l.full_name || 'Unnamed lead'}</p>
                  <p className="text-[13px] text-white/60">
                    {l.email}
                    {l.phone ? ` · ${l.phone}` : ''}
                    {l.budget ? ` · ${l.budget}` : ''}
                    {l.areas ? ` · ${l.areas}` : ''}
                  </p>
                  <p className="mt-1 text-[13px] text-white/60">
                    Source: {l.source || '—'} · {new Date(l.created_at).toLocaleDateString('en-CA')}
                    {l.next_action ? ` · Next: ${l.next_action}${l.next_action_due ? ` (${l.next_action_due})` : ''}` : ''}
                  </p>
                </div>
                <button type="button" onClick={() => deleteLead(l)} className="min-h-[44px] shrink-0 px-2 text-[13px] font-semibold text-red-300 underline disabled:opacity-60" disabled={busy === `delete-${l.id}`}>
                  Delete
                </button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="text-[13px] text-white/70" htmlFor={`stage-${l.id}`}>Stage</label>
                <select
                  id={`stage-${l.id}`}
                  className="min-h-[44px] rounded-lg border border-[#263C6D] bg-[#060D36] px-2 py-2 text-[13px] disabled:opacity-60" disabled={busy === `stage-${l.id}`}
                  value={l.stage || 'New'}
                  onChange={(e) => setStage(l, e.target.value)}
                >
                  {AGENT_LEAD_STAGES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="Next action"
                  defaultValue={l.next_action || ''}
                  id={`na-${l.id}`}
                  className="min-h-[44px] min-w-40 flex-1 rounded-lg border border-[#263C6D] bg-[#060D36] px-2 py-2 text-[13px]"
                />
                <input
                  type="date"
                  defaultValue={l.next_action_due || ''}
                  id={`nad-${l.id}`}
                  className="min-h-[44px] rounded-lg border border-[#263C6D] bg-[#060D36] px-2 py-2 text-[13px] disabled:opacity-60"
                />
                <button
                  type="button"
                  className="min-h-[44px] rounded-lg border border-[#42E5F7] px-3 py-2 text-[13px] font-semibold text-[#42E5F7] disabled:opacity-60" disabled={busy === `save-${l.id}`}
                  onClick={() => {
                    const actionEl = document.getElementById(`na-${l.id}`) as HTMLInputElement | null;
                    const dueEl = document.getElementById(`nad-${l.id}`) as HTMLInputElement | null;
                    setNextAction(l, actionEl?.value || '', dueEl?.value || '');
                  }}
                >
                  {busy === `save-${l.id}` ? 'Saving…' : 'Save next action'}
                </button>
                <button
                  type="button"
                  className="min-h-[44px] rounded-lg bg-[#42E5F7] px-3 py-2 text-[13px] font-bold text-[#060D36] disabled:opacity-60" disabled={busy === `enrol-${l.id}`}
                  onClick={() => void enrolLead(l)}
                >
                  {busy === `enrol-${l.id}` ? 'Starting…' : 'Start follow-up'}
                </button>
                <Link
                  href={`/agents/workspace/appointments?lead=${l.id}`}
                  className="min-h-[44px] rounded-lg border border-[#42E5F7] px-3 py-2 text-[13px] font-semibold text-[#42E5F7] disabled:opacity-60"
                >
                  Book appointment
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
