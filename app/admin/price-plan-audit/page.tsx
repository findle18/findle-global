'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';

// Admin — Price & Floor Plan Audit (2026-11-27).
//
// Answers, each morning: which live listings could mislead a buyer
// today, what does the builder's source actually say, and who needs
// to fix or confirm it. Same checks reusable across the full site.
//
// Top: three counts SEPARATELY for prices and plans — total published,
// successfully checked on the live site, verified against current
// builder evidence. ALL counts clickable (each filters the queue).
// Below: the issue queue — Mismatch / Broken / Needs builder
// confirmation / Verified — prioritised wrong plans, conflicting live
// prices, unsupported starting prices. Opening an issue shows the live
// value and the builder evidence SIDE BY SIDE with links to both.
// Availability unknown is SAID SO, never inferred; no replacement
// price is ever inferred. Builder messages stay DRAFTS; live listing
// changes stay subject to admin approval (approving a correction here
// records the proposal only — it never edits a listing row).

interface AuditIssue {
  id: string;
  dedupe_key: string;
  project_id: string;
  placement: string | null;
  check_type: string;
  kind: 'price' | 'plan';
  status: 'mismatch' | 'broken' | 'needs_builder_confirmation' | 'verified';
  priority: string;
  title: string;
  explanation: string;
  live_value: string | null;
  live_url: string | null;
  evidence_value: string | null;
  evidence_source: string | null;
  evidence_page: string | null;
  evidence_date: string | null;
  evidence_url: string | null;
  affected_placements: string[];
  owner: string | null;
  correction_proposed: { field: string; value: string; note?: string | null } | null;
  correction_approved_at: string | null;
  correction_approved_by: string | null;
  is_fixture: boolean;
  last_rechecked_at: string | null;
  created_at: string;
  updated_at: string;
}

interface PilotProject {
  id: string;
  slug: string;
  title: string;
  city: string;
  developer: string;
}

interface ProjectRow {
  id: string;
  slug: string;
  title: string;
  city: string;
  developer: string;
  price_text: string | null;
  price_basis: string | null;
  selling_status: string;
  is_featured: boolean | null;
}

interface AuditRun {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: string;
  counts: unknown;
  uninspectable: { projectId: string; placement: string; url: string; reason: string }[];
  error: string | null;
}

interface Counts {
  prices: { total: number; checked: number; verified: number };
  plans: { total: number; checked: number; verified: number };
}

const STATUS_LABELS: Record<string, string> = {
  mismatch: 'Mismatch',
  broken: 'Broken',
  needs_builder_confirmation: 'Needs builder confirmation',
  verified: 'Verified',
};

const STATUS_STYLES: Record<string, string> = {
  mismatch: 'bg-red-500/15 text-red-400 border-red-500/40',
  broken: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  needs_builder_confirmation: 'bg-yellow-500/15 text-yellow-300 border-yellow-500/40',
  verified: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
};

const PRIORITY_ORDER = ['wrong-plan', 'conflicting-price', 'unsupported-starting-price', 'broken-link', 'unverified-source'];

export default function AdminPricePlanAuditPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [issues, setIssues] = useState<AuditIssue[]>([]);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [pilotProjects, setPilotProjects] = useState<PilotProject[]>([]);
  const [scopeNote, setScopeNote] = useState('');
  const [windowDays, setWindowDays] = useState(180);
  const [latestRun, setLatestRun] = useState<AuditRun | null>(null);
  const [lastSuccess, setLastSuccess] = useState<AuditRun | null>(null);
  const [openIssueId, setOpenIssueId] = useState<string | null>(null);
  const [history, setHistory] = useState<{ actor: string; action: string; old_value: string | null; new_value: string | null; source: string | null; note: string | null; created_at: string }[]>([]);
  const [running, setRunning] = useState(false);
  const [saving, setSaving] = useState(false);

  // Filters — builder, project, issue type, owner, status, priority, kind.
  const [fStatus, setFStatus] = useState('');
  const [fProject, setFProject] = useState('');
  const [fType, setFType] = useState('');
  const [fOwner, setFOwner] = useState('');
  const [fPriority, setFPriority] = useState('');
  const [fKind, setFKind] = useState('');
  const [fFixtures, setFFixtures] = useState<'real' | 'fixture'>('real');

  // Action forms (per open issue).
  const [ownerInput, setOwnerInput] = useState('');
  const [draftInput, setDraftInput] = useState('');
  const [corrField, setCorrField] = useState('price_text');
  const [corrValue, setCorrValue] = useState('');
  const [corrNote, setCorrNote] = useState('');

  const load = useCallback(async (overrides?: { fixtures?: 'real' | 'fixture' }) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search)); return; }
    const { data: { user } } = await supabase.auth.getUser();
    if (!isAdmin(user)) { setError('Admin role required.'); setLoading(false); return; }
    const fx = overrides?.fixtures ?? 'real';
    const res = await fetch(`/api/admin/price-plan-audit?fixtures=${fx}`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { setError(body?.error || `Could not load the audit dashboard (${res.status})`); setLoading(false); return; }
    setCounts(body.counts ?? null);
    setIssues(body.issues ?? []);
    setProjects(body.projects ?? []);
    setPilotProjects(body.settings?.pilotProjects ?? []);
    setScopeNote(body.settings?.pilotScopeNote ?? '');
    setWindowDays(body.settings?.reconfirmationWindowDays ?? 180);
    setLatestRun(body.latestRun ?? null);
    setLastSuccess(body.lastSuccess ?? null);
    setLoading(false);
  }, [router]);

  useEffect(() => { load(); }, [load]);

  async function postAction(payload: Record<string, unknown>) {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('Sign in again — your session expired.');
    const res = await fetch('/api/admin/price-plan-audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error || `Action failed (${res.status})${body?.unrechecked ? `: unrechecked — ${body.unrechecked.join(', ')}` : ''}`);
    return body;
  }

  async function runAuditNow() {
    setError(null); setSavedMsg(null); setRunning(true);
    try {
      const body = await postAction({ action: 'run' });
      setSavedMsg(`Audit run finished (${body?.uninspectable?.length ? 'partial — some pages could not be inspected' : 'success'}). Counts updated below.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The audit run failed — the last successful result is kept.');
    } finally { setRunning(false); }
  }

  async function openIssue(issue: AuditIssue) {
    if (openIssueId === issue.id) { setOpenIssueId(null); return; }
    setOpenIssueId(issue.id);
    setOwnerInput(issue.owner ?? '');
    setDraftInput('');
    setCorrValue('');
    setCorrNote('');
    setHistory([]);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const res = await fetch(`/api/admin/price-plan-audit?issueId=${issue.id}&fixtures=${fFixtures}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) setHistory(body.history ?? []);
    } catch { /* history is best-effort on open */ }
  }

  async function doAssign(issue: AuditIssue) {
    setError(null); setSaving(true);
    try {
      await postAction({ action: 'assign', issueId: issue.id, owner: ownerInput });
      setSavedMsg(`Issue assigned to ${ownerInput}.`);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not assign the issue.'); }
    finally { setSaving(false); }
  }

  async function doDraft(issue: AuditIssue) {
    setError(null); setSaving(true);
    try {
      await postAction({ action: 'draft', issueId: issue.id, draft: draftInput });
      setSavedMsg('Builder question saved as a DRAFT — it has not been sent. Sending stays Sam-approved.');
      setDraftInput('');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save the draft.'); }
    finally { setSaving(false); }
  }

  async function doApproveCorrection(issue: AuditIssue) {
    setError(null); setSaving(true);
    try {
      await postAction({ action: 'approve-correction', issueId: issue.id, proposedField: corrField, proposedValue: corrValue, note: corrNote || null });
      setSavedMsg('Correction proposal recorded. The listing row itself is NOT edited — the edit is a separate Sam-approved step, and the issue resolves only after every affected placement is rechecked.');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not record the correction.'); }
    finally { setSaving(false); }
  }

  async function doRecheck(issue: AuditIssue) {
    setError(null); setSaving(true);
    try {
      await postAction({ action: 'recheck', issueId: issue.id });
      setSavedMsg('Targeted recheck done — placements re-checked on the live site.');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Recheck failed.'); }
    finally { setSaving(false); }
  }

  async function doResolve(issue: AuditIssue) {
    setError(null); setSaving(true);
    try {
      await postAction({ action: 'resolve', issueId: issue.id });
      setSavedMsg('Issue resolved — every affected placement was rechecked after the correction.');
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not resolve — recheck every affected placement first.'); }
    finally { setSaving(false); }
  }

  async function saveWindow() {
    setError(null); setSaving(true);
    try {
      await postAction({ action: 'settings', windowDays });
      setSavedMsg(`Reconfirmation window saved: ${windowDays} days.`);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save the setting.'); }
    finally { setSaving(false); }
  }

  function projectTitle(id: string) {
    return projects.find((p) => p.id === id)?.title ?? pilotProjects.find((p) => p.id === id)?.title ?? id.slice(0, 8);
  }
  function projectDeveloper(id: string) {
    return projects.find((p) => p.id === id)?.developer ?? pilotProjects.find((p) => p.id === id)?.developer ?? '—';
  }

  const builders = Array.from(new Set(issues.map((i) => projectDeveloper(i.project_id)))).sort();
  const owners = Array.from(new Set(issues.map((i) => i.owner).filter(Boolean) as string[])).sort();
  const types = Array.from(new Set(issues.map((i) => i.check_type))).sort();

  const filtered = issues
    .filter((i) => !fStatus || i.status === fStatus)
    .filter((i) => !fProject || i.project_id === fProject)
    .filter((i) => !fType || i.check_type === fType)
    .filter((i) => !fOwner || i.owner === fOwner)
    .filter((i) => !fPriority || i.priority === fPriority)
    .filter((i) => !fKind || i.kind === fKind)
    .sort((a, b) => PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority) || new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());

  const inputCls = 'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-4 py-3 text-[14px] text-[#FFFFFF] outline-none focus:border-[#42E5F7]';
  const selectCls = 'bg-[#060D36] border border-[#263C6D] rounded-full px-3 py-3 text-[13px] text-[#FFFFFF] outline-none focus:border-[#42E5F7]';

  function countCard(label: string, value: number, onClick: () => void, sub: string) {
    return (
      <button type="button" onClick={onClick} className="text-left bg-[#0E144E] border border-[#263C6D] rounded-3xl p-5 hover:border-[#42E5F7] transition-colors">
        <div className="type-price text-[32px] text-[#FFFFFF]">{value}</div>
        <div className="type-spec text-[13px] font-bold text-[#FFFFFF] mt-1">{label}</div>
        <div className="type-spec text-[12px] text-[#9A9CA8] mt-1">{sub}</div>
      </button>
    );
  }

  if (loading) {
    return <main className="min-h-screen bg-[#060D36] flex items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-2 border-[#42E5F7]/30 border-t-[#42E5F7]" /></main>;
  }

  return (
    <main className="min-h-screen bg-[#060D36]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <a href="/crm" className="px-3 py-2 rounded-full bg-[#0E144E]/10 border border-[#263C6D] text-[13px] font-semibold text-[#D9D9D9] hover:border-[#42E5F7]">← Back to CRM</a>
          <a href="/admin/help-me-choose" className="px-3 py-2 rounded-full bg-[#0E144E]/10 border border-[#263C6D] text-[13px] font-semibold text-[#D9D9D9] hover:border-[#42E5F7]">Help me choose</a>
          <a href="/admin/add-listing" className="px-3 py-2 rounded-full bg-[#0E144E]/10 border border-[#263C6D] text-[13px] font-semibold text-[#D9D9D9] hover:border-[#42E5F7]">Add listing</a>
        </div>

        <h1 className="type-h1 text-3xl text-[#FFFFFF] mb-2">Price &amp; floor plan audit</h1>
        <p className="type-body text-[14px] text-[#D9D9D9] mb-4">
          Which live listings could mislead a buyer today, what the builder&apos;s source actually says, and who needs to fix or confirm it.
        </p>
        <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-4 mb-6">
          <p className="type-spec text-[13px] text-[#D9D9D9]"><strong className="text-[#FFFFFF]">Pilot scope: </strong>{scopeNote}</p>
          <p className="type-spec text-[13px] text-[#9A9CA8] mt-2">
            Pilot projects ({pilotProjects.length}): {pilotProjects.map((p) => `${p.title} (${p.developer})`).join(' · ') || '—'}
          </p>
        </div>

        {error && <p className="text-[13px] text-red-500 mb-4">{error}</p>}
        {savedMsg && <p className="text-[13px] text-[#42E5F7] mb-4">{savedMsg}</p>}

        <div className="flex flex-wrap gap-3 mb-6">
          <button type="button" onClick={runAuditNow} disabled={running} className="rounded-full bg-[#151C67] hover:bg-[#060D36] px-6 py-3 text-white font-bold text-[14px] disabled:opacity-60">
            {running ? 'Running audit…' : 'Run audit now'}
          </button>
          <div className="flex items-center gap-2">
            <label htmlFor="windowDays" className="type-spec text-[13px] text-[#D9D9D9]">Reconfirmation window (days)</label>
            <input id="windowDays" type="number" min={1} value={windowDays} onChange={(e) => setWindowDays(Number(e.target.value) || 180)} className="w-24 bg-[#0E144E] border border-[#263C6D] rounded-xl px-3 py-3 text-[14px] text-[#FFFFFF] outline-none focus:border-[#42E5F7]" />
            <button type="button" onClick={saveWindow} disabled={saving} className="rounded-full border border-[#263C6D] bg-[#0E144E] px-4 py-3 text-[13px] font-bold text-[#FFFFFF] hover:border-[#42E5F7] disabled:opacity-60">Save</button>
          </div>
        </div>

        {/* Counts — prices and plans separately, all clickable */}
        <h2 className="type-h2 text-[20px] text-[#FFFFFF] mb-3">Prices</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          {counts && countCard('Total published', counts.prices.total, () => { setFKind('price'); setFStatus(''); }, 'Click to show all price issues')}
          {counts && countCard('Checked on the live site', counts.prices.checked, () => { setFKind('price'); setFStatus(''); }, 'Click to show all price issues')}
          {counts && countCard('Verified vs builder evidence', counts.prices.verified, () => { setFKind('price'); setFStatus('verified'); }, 'Click to show verified prices only')}
        </div>
        <h2 className="type-h2 text-[20px] text-[#FFFFFF] mb-3">Floor plans</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          {counts && countCard('Total published', counts.plans.total, () => { setFKind('plan'); setFStatus(''); }, 'Click to show all plan issues')}
          {counts && countCard('Checked on the live site', counts.plans.checked, () => { setFKind('plan'); setFStatus(''); }, 'Click to show all plan issues')}
          {counts && countCard('Verified vs builder evidence', counts.plans.verified, () => { setFKind('plan'); setFStatus('verified'); }, 'Click to show verified plans only')}
        </div>

        {/* Last run + uninspectable */}
        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 mb-6">
          <h2 className="type-h2 text-[20px] text-[#FFFFFF] mb-3">Last run</h2>
          {latestRun ? (
            <div className="type-spec text-[13px] text-[#D9D9D9] space-y-1">
              <p>Last completed run: <strong className="text-[#FFFFFF]">{latestRun.finished_at ? new Date(latestRun.finished_at).toLocaleString('en-CA') : 'still running'}</strong> — {latestRun.status}</p>
              {latestRun.status === 'failed' && <p className="text-red-400">This run failed{latestRun.error ? `: ${latestRun.error}` : ''}. The last successful result is kept below.</p>}
              {lastSuccess && <p>Last successful run: <strong className="text-[#FFFFFF]">{lastSuccess.finished_at ? new Date(lastSuccess.finished_at).toLocaleString('en-CA') : ''}</strong></p>}
              {latestRun.uninspectable?.length > 0 && (
                <div className="mt-3">
                  <p className="font-bold text-[#FFFFFF]">Pages the audit could not inspect ({latestRun.uninspectable.length}):</p>
                  <ul className="mt-2 space-y-2">
                    {latestRun.uninspectable.map((u, i) => (
                      <li key={i} className="border-t border-[#263C6D] pt-2">
                        <a href={u.url} target="_blank" rel="noopener noreferrer" className="text-[#42E5F7] underline break-all">{u.url}</a>
                        <span className="block text-[#9A9CA8]">{u.reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {(!latestRun.uninspectable || latestRun.uninspectable.length === 0) && <p className="text-[#9A9CA8]">Every page in scope was inspectable on this run.</p>}
            </div>
          ) : (
            <p className="type-spec text-[14px] text-[#9A9CA8]">No audit run yet — press “Run audit now”.</p>
          )}
        </section>

        {/* Filters */}
        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 mb-6">
          <div className="flex flex-wrap items-center gap-2">
            <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} className={selectCls} aria-label="Filter by status">
              <option value="">All statuses</option>
              {Object.entries(STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <select value={fProject} onChange={(e) => setFProject(e.target.value)} className={selectCls} aria-label="Filter by project">
              <option value="">All projects</option>
              {pilotProjects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
            <select value={fType} onChange={(e) => setFType(e.target.value)} className={selectCls} aria-label="Filter by issue type">
              <option value="">All issue types</option>
              {types.map((t) => <option key={t} value={t}>{t.replace(/-/g, ' ')}</option>)}
            </select>
            <select value={fOwner} onChange={(e) => setFOwner(e.target.value)} className={selectCls} aria-label="Filter by owner">
              <option value="">All owners</option>
              {owners.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
            <select value={fPriority} onChange={(e) => setFPriority(e.target.value)} className={selectCls} aria-label="Filter by priority">
              <option value="">All priorities</option>
              {PRIORITY_ORDER.map((p) => <option key={p} value={p}>{p.replace(/-/g, ' ')}</option>)}
            </select>
            <select value={fKind} onChange={(e) => setFKind(e.target.value)} className={selectCls} aria-label="Filter by kind">
              <option value="">Prices + plans</option>
              <option value="price">Prices only</option>
              <option value="plan">Plans only</option>
            </select>
            <button type="button" onClick={() => { setFFixtures('real'); load({ fixtures: 'real' }); }} className={`rounded-full px-4 py-3 text-[13px] font-bold ${fFixtures === 'real' ? 'bg-[#42E5F7] text-[#060D36]' : 'border border-[#263C6D] text-[#FFFFFF]'}`}>Real findings</button>
            <button type="button" onClick={() => { setFFixtures('fixture'); load({ fixtures: 'fixture' }); }} className={`rounded-full px-4 py-3 text-[13px] font-bold ${fFixtures === 'fixture' ? 'bg-[#42E5F7] text-[#060D36]' : 'border border-[#263C6D] text-[#FFFFFF]'}`}>Preview fixtures</button>
            {(fStatus || fProject || fType || fOwner || fPriority || fKind) && (
              <button type="button" onClick={() => { setFStatus(''); setFProject(''); setFType(''); setFOwner(''); setFPriority(''); setFKind(''); }} className="rounded-full border border-[#263C6D] px-4 py-3 text-[13px] font-bold text-[#FFFFFF]">Clear filters</button>
            )}
          </div>
          {builders.length > 0 && (
            <p className="type-spec text-[12px] text-[#9A9CA8] mt-3">Builders in this queue: {builders.join(' · ')}</p>
          )}
        </section>

        {/* Issue queue */}
        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6">
          <h2 className="type-h2 text-[20px] text-[#FFFFFF] mb-4">
            Issue queue ({filtered.length}){fFixtures === 'fixture' ? ' — PREVIEW FIXTURES, not real findings' : ''}
          </h2>
          {filtered.length === 0 ? (
            <p className="type-spec text-[14px] text-[#9A9CA8]">No issues match these filters.</p>
          ) : (
            <ul className="space-y-4">
              {filtered.map((issue) => (
                <li key={issue.id} className="border border-[#263C6D] rounded-2xl p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-[12px] font-bold border rounded-full px-3 py-1 ${STATUS_STYLES[issue.status]}`}>{STATUS_LABELS[issue.status]}</span>
                    <span className="text-[12px] font-bold border border-[#263C6D] rounded-full px-3 py-1 text-[#D9D9D9]">{issue.priority.replace(/-/g, ' ')}</span>
                    <span className="text-[12px] border border-[#263C6D] rounded-full px-3 py-1 text-[#9A9CA8]">{issue.kind === 'price' ? 'Price' : 'Floor plan'} · {issue.check_type.replace(/-/g, ' ')}</span>
                    {issue.is_fixture && <span className="text-[12px] font-bold border border-yellow-500/50 rounded-full px-3 py-1 text-yellow-300">PREVIEW FIXTURE</span>}
                  </div>
                  <div className="type-spec text-[15px] font-bold text-[#FFFFFF] mt-3">{issue.title}</div>
                  <div className="type-spec text-[13px] text-[#D9D9D9] mt-1">{issue.explanation}</div>
                  <div className="type-spec text-[12px] text-[#9A9CA8] mt-2">
                    {projectTitle(issue.project_id)} · {projectDeveloper(issue.project_id)} · Owner: {issue.owner ?? 'unassigned'} · Affected: {issue.affected_placements.join(', ') || '—'}
                    {issue.last_rechecked_at ? ` · Last rechecked ${new Date(issue.last_rechecked_at).toLocaleString('en-CA')}` : ''}
                  </div>
                  <button type="button" onClick={() => openIssue(issue)} className="mt-3 rounded-full border border-[#263C6D] px-4 py-3 text-[12px] font-bold text-[#FFFFFF] hover:border-[#42E5F7]">
                    {openIssueId === issue.id ? 'Close detail ↑' : 'Open detail — live vs builder evidence ↓'}
                  </button>

                  {openIssueId === issue.id && (
                    <div className="mt-4 space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="border border-[#263C6D] rounded-2xl p-4">
                          <h3 className="type-spec text-[13px] font-bold text-[#FFFFFF] mb-2">Live — what buyers see</h3>
                          <p className="type-spec text-[14px] text-[#D9D9D9]">{issue.live_value ?? '—'}</p>
                          {issue.live_url && <a href={issue.live_url} target="_blank" rel="noopener noreferrer" className="type-spec text-[13px] text-[#42E5F7] underline break-all">{issue.live_url}</a>}
                        </div>
                        <div className="border border-[#263C6D] rounded-2xl p-4">
                          <h3 className="type-spec text-[13px] font-bold text-[#FFFFFF] mb-2">Builder evidence</h3>
                          <p className="type-spec text-[14px] text-[#D9D9D9]">{issue.evidence_value ?? 'No builder evidence on file.'}</p>
                          {issue.evidence_source && <p className="type-spec text-[13px] text-[#9A9CA8] mt-1">Source: {issue.evidence_source}</p>}
                          {issue.evidence_date && <p className="type-spec text-[13px] text-[#9A9CA8]">Sheet date: {issue.evidence_date}</p>}
                          {issue.evidence_page && <p className="type-spec text-[13px] text-[#9A9CA8]">Page / record: {issue.evidence_page}</p>}
                          {issue.evidence_url && <a href={issue.evidence_url} target="_blank" rel="noopener noreferrer" className="type-spec text-[13px] text-[#42E5F7] underline break-all">{issue.evidence_url}</a>}
                        </div>
                      </div>

                      {issue.correction_proposed && (
                        <p className="type-spec text-[13px] text-[#D9D9D9] border border-[#263C6D] rounded-2xl p-3">
                          Correction approved by {issue.correction_approved_by ?? 'admin'} ({issue.correction_approved_at ? new Date(issue.correction_approved_at).toLocaleString('en-CA') : ''}): {issue.correction_proposed.field} → {issue.correction_proposed.value}.
                          The listing row itself is NOT edited by this approval.
                        </p>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor={`owner-${issue.id}`} className="type-spec text-[13px] text-[#D9D9D9]">Assign owner</label>
                          <div className="flex gap-2 mt-1">
                            <input id={`owner-${issue.id}`} type="text" placeholder="Owner name" value={ownerInput} onChange={(e) => setOwnerInput(e.target.value)} className={inputCls} />
                            <button type="button" onClick={() => doAssign(issue)} disabled={saving} className="rounded-full bg-[#151C67] px-5 py-3 text-white font-bold text-[13px] disabled:opacity-60">Assign</button>
                          </div>
                        </div>
                        <div>
                          <label htmlFor={`recheck-${issue.id}`} className="type-spec text-[13px] text-[#D9D9D9]">Targeted recheck</label>
                          <div className="mt-1">
                            <button id={`recheck-${issue.id}`} type="button" onClick={() => doRecheck(issue)} disabled={saving} className="rounded-full border border-[#263C6D] bg-[#0E144E] px-5 py-3 text-[13px] font-bold text-[#FFFFFF] hover:border-[#42E5F7] disabled:opacity-60">Recheck this project now</button>
                          </div>
                        </div>
                      </div>

                      <div>
                        <label htmlFor={`draft-${issue.id}`} className="type-spec text-[13px] text-[#D9D9D9]">Draft a builder question (stays a DRAFT — never sent from here)</label>
                        <textarea id={`draft-${issue.id}`} rows={2} placeholder="e.g. Please confirm the current starting price for … and which model it refers to." value={draftInput} onChange={(e) => setDraftInput(e.target.value)} className={`${inputCls} resize-none mt-1`} />
                        <button type="button" onClick={() => doDraft(issue)} disabled={saving || !draftInput.trim()} className="mt-2 rounded-full border border-[#263C6D] bg-[#0E144E] px-5 py-3 text-[13px] font-bold text-[#FFFFFF] hover:border-[#42E5F7] disabled:opacity-60">Save draft</button>
                      </div>

                      <div>
                        <h3 className="type-spec text-[13px] font-bold text-[#FFFFFF] mb-2">Approve a correction (proposal only — the listing is not edited here)</h3>
                        <div className="flex flex-wrap gap-2">
                          <select value={corrField} onChange={(e) => setCorrField(e.target.value)} className={selectCls}>
                            <option value="price_text">price_text</option>
                            <option value="price_basis">price_basis</option>
                            <option value="selling_status">selling_status</option>
                            <option value="document_links">document_links</option>
                            <option value="deposit_list">deposit_list</option>
                          </select>
                          <input type="text" placeholder="Proposed new value" value={corrValue} onChange={(e) => setCorrValue(e.target.value)} className="flex-1 min-w-[200px] bg-[#060D36] border border-[#263C6D] rounded-xl px-4 py-3 text-[14px] text-[#FFFFFF] outline-none focus:border-[#42E5F7]" />
                          <input type="text" placeholder="Note (optional)" value={corrNote} onChange={(e) => setCorrNote(e.target.value)} className="flex-1 min-w-[200px] bg-[#060D36] border border-[#263C6D] rounded-xl px-4 py-3 text-[14px] text-[#FFFFFF] outline-none focus:border-[#42E5F7]" />
                          <button type="button" onClick={() => doApproveCorrection(issue)} disabled={saving || !corrValue.trim()} className="rounded-full bg-[#151C67] px-5 py-3 text-white font-bold text-[13px] disabled:opacity-60">Approve correction</button>
                          <button type="button" onClick={() => doResolve(issue)} disabled={saving} className="rounded-full border border-emerald-500/50 bg-[#0E144E] px-5 py-3 text-[13px] font-bold text-emerald-300 hover:border-emerald-400 disabled:opacity-60">Mark resolved (after recheck)</button>
                        </div>
                        <p className="type-spec text-[12px] text-[#9A9CA8] mt-2">Resolve is blocked until every affected placement ({issue.affected_placements.join(', ') || '—'}) has been rechecked after the correction was approved.</p>
                      </div>

                      {history.length > 0 && (
                        <div>
                          <h3 className="type-spec text-[13px] font-bold text-[#FFFFFF] mb-2">Audit history</h3>
                          <ul className="space-y-2">
                            {history.map((h, i) => (
                              <li key={i} className="type-spec text-[13px] text-[#D9D9D9] border-t border-[#263C6D] pt-2">
                                <strong className="text-[#FFFFFF]">{h.action}</strong> — {h.actor} · {new Date(h.created_at).toLocaleString('en-CA')}
                                {h.old_value && <span className="block text-[#9A9CA8]">Was: {h.old_value}</span>}
                                {h.new_value && <span className="block text-[#9A9CA8]">Now: {h.new_value}</span>}
                                {h.source && <span className="block text-[#9A9CA8]">Source: {h.source}</span>}
                                {h.note && <span className="block text-[#9A9CA8]">{h.note}</span>}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="type-spec text-[12px] text-[#9A9CA8] mt-6">
          Nightly live-site check: no in-repo scheduler exists (no vercel.json / Vercel Cron) — scheduling is via the external agent-cron system.
          The run endpoint is POST /api/admin/price-plan-audit {'{action: "run"}'} (admin JWT); see scripts/price-plan-audit-nightly.py for the cron shape.
          A failed run keeps the last successful result and shows when the failed attempt occurred.
        </p>
      </div>
    </main>
  );
}
