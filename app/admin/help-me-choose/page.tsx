'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';

// Admin — Help me choose (2026-11-26).
//
// Inbox of "Ask Sam to confirm" requests (service_requests,
// request_type help_me_choose) + the answer flow + sheet replacement
// records. Every answer records who supplied it, when, and which
// project/unit it applies to (builder_answers). The aggregate view shows
// recurring questions per builder as counts only — no buyer identities,
// contact details, individual budgets, or raw conversations.
// Builder-direct answering is NOT enabled here: no builder accounts
// exist; admin answers first.

interface HmcRequest {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  listing_ids: string[] | null;
  listing_titles: string[] | null;
  message: string | null;
  status: string;
  created_at: string;
  map_context: { comparisonSnapshot?: { summary?: string } } | null;
}

interface BuilderAnswer {
  id: string;
  project_id: string;
  question: string;
  answer: string | null;
  supplied_by: string;
  supplied_by_role: string;
  category: string | null;
  answered_at: string | null;
  created_at: string;
}

interface QuestionCount {
  builder: string;
  category: string;
  question_count: number;
  last_asked_at: string;
}

const CATEGORIES = ['deposit_flexibility', 'parking_costs', 'occupancy_timing', 'pricing', 'assignment', 'other'];

export default function AdminHelpMeChoosePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requests, setRequests] = useState<HmcRequest[]>([]);
  const [answers, setAnswers] = useState<BuilderAnswer[]>([]);
  const [counts, setCounts] = useState<QuestionCount[]>([]);
  const [projectId, setProjectId] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [category, setCategory] = useState('deposit_flexibility');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [sheetProjectId, setSheetProjectId] = useState('');
  const [sheetPath, setSheetPath] = useState('');
  const [sheetName, setSheetName] = useState('');
  const [sheetDate, setSheetDate] = useState('');
  const [replacesId, setReplacesId] = useState('');

  const load = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search)); return; }
    const { data: { user } } = await supabase.auth.getUser();
    if (!isAdmin(user)) { setError('Admin role required.'); setLoading(false); return; }
    const res = await fetch('/api/admin/help-me-choose', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { setError(body?.error || `Could not load Help me choose data (${res.status})`); setLoading(false); return; }
    setRequests(body.requests ?? []);
    setAnswers(body.answers ?? []);
    setCounts(body.questionCounts ?? []);
    setLoading(false);
  }, [router]);

  useEffect(() => { load(); }, [load]);

  async function submitAnswer(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setSavedMsg(null); setSaving(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Sign in again — your session expired.');
      const res = await fetch('/api/admin/help-me-choose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ action: 'answer', projectId, question, answer, category }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `Could not save the answer (${res.status})`);
      setSavedMsg('Answer recorded — who supplied it, when, and which project it applies to are on file.');
      setQuestion(''); setAnswer('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the answer.');
    } finally { setSaving(false); }
  }

  async function submitSheet(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setSavedMsg(null); setSaving(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Sign in again — your session expired.');
      const res = await fetch('/api/admin/help-me-choose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({
          action: 'replace-sheet', projectId: sheetProjectId || null,
          storagePath: sheetPath, fileName: sheetName,
          sheetDate: sheetDate || null, replacesId: replacesId || null,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `Could not record the sheet (${res.status})`);
      setSavedMsg('Replacement sheet recorded — the earlier version is preserved as superseded, never overwritten.');
      setSheetPath(''); setSheetName(''); setSheetDate(''); setReplacesId('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record the sheet.');
    } finally { setSaving(false); }
  }

  const inputCls = 'w-full bg-[#060D36] border border-[#263C6D] rounded-xl px-4 py-3 text-[14px] text-[#FFFFFF] outline-none focus:border-[#42E5F7]';

  if (loading) {
    return <main className="min-h-screen bg-[#060D36] flex items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-2 border-[#42E5F7]/30 border-t-[#42E5F7]" /></main>;
  }

  return (
    <main className="min-h-screen bg-[#060D36]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
        <h1 className="type-h1 text-3xl text-[#FFFFFF] mb-2">Help me choose — admin</h1>
        <p className="type-body text-[14px] text-[#D9D9D9] mb-6">
          Answer open questions and replace outdated sheets. Builder-direct answering is not enabled — admin answers first; no builder accounts exist.
        </p>
        {error && <p className="text-[13px] text-red-500 mb-4">{error}</p>}
        {savedMsg && <p className="text-[13px] text-[#42E5F7] mb-4">{savedMsg}</p>}

        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 mb-6">
          <h2 className="type-h2 text-[20px] text-[#FFFFFF] mb-4">Open requests ({requests.length})</h2>
          {requests.length === 0 ? (
            <p className="type-spec text-[14px] text-[#9A9CA8]">No Help me choose requests yet.</p>
          ) : (
            <ul className="space-y-4">
              {requests.map((r) => (
                <li key={r.id} className="border border-[#263C6D] rounded-2xl p-4">
                  <div className="type-spec text-[14px] font-bold text-[#FFFFFF]">{r.listing_titles?.join(' vs ') || 'Comparison'}</div>
                  <div className="type-spec text-[13px] text-[#D9D9D9] mt-1">Q: {r.message}</div>
                  {r.map_context?.comparisonSnapshot?.summary && (
                    <div className="type-spec text-[13px] text-[#9A9CA8] mt-1">Shown to buyer: {r.map_context.comparisonSnapshot.summary}</div>
                  )}
                  <div className="type-spec text-[12px] text-[#9A9CA8] mt-2">
                    {r.name} · {r.email} · {new Date(r.created_at).toLocaleString('en-CA')} · {r.status}
                  </div>
                  <button
                    type="button"
                    onClick={() => { setProjectId(r.listing_ids?.[0] ?? ''); setQuestion(r.message ?? ''); }}
                    className="mt-2 rounded-full border border-[#263C6D] px-4 py-3 text-[12px] font-bold text-[#FFFFFF] hover:border-[#42E5F7]"
                  >
                    Answer this question ↓
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 mb-6">
          <h2 className="type-h2 text-[20px] text-[#FFFFFF] mb-4">Answer a question</h2>
          <form onSubmit={submitAnswer} className="space-y-3">
            <input type="text" required placeholder="Project id (UUID)" value={projectId} onChange={(e) => setProjectId(e.target.value)} className={inputCls} />
            <input type="text" required placeholder="Question" value={question} onChange={(e) => setQuestion(e.target.value)} className={inputCls} />
            <textarea rows={3} required placeholder="Answer" value={answer} onChange={(e) => setAnswer(e.target.value)} className={`${inputCls} resize-none`} />
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}
            </select>
            <button type="submit" disabled={saving} className="rounded-full bg-[#151C67] px-6 py-3 text-white font-bold text-[14px] disabled:opacity-60">
              {saving ? 'Saving…' : 'Record answer'}
            </button>
          </form>
          {answers.length > 0 && (
            <ul className="mt-5 space-y-2">
              {answers.slice(0, 10).map((a) => (
                <li key={a.id} className="type-spec text-[13px] text-[#D9D9D9] border-t border-[#263C6D] pt-2">
                  <strong className="text-[#FFFFFF]">{a.question}</strong> — {a.answer}
                  <span className="block text-[12px] text-[#9A9CA8]">{a.supplied_by} ({a.supplied_by_role}) · {a.answered_at ? new Date(a.answered_at).toLocaleString('en-CA') : ''} · {a.category}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 mb-6">
          <h2 className="type-h2 text-[20px] text-[#FFFFFF] mb-4">Replace an outdated sheet</h2>
          <p className="type-spec text-[13px] text-[#9A9CA8] mb-3">
            Upload the new sheet first (buyer upload flow or Storage), then record it here. The earlier version is kept as superseded — the source behind an earlier comparison is preserved.
          </p>
          <form onSubmit={submitSheet} className="space-y-3">
            <input type="text" placeholder="Project id (UUID, optional)" value={sheetProjectId} onChange={(e) => setSheetProjectId(e.target.value)} className={inputCls} />
            <input type="text" required placeholder="Storage path (help-me-choose-sheets/…)" value={sheetPath} onChange={(e) => setSheetPath(e.target.value)} className={inputCls} />
            <input type="text" required placeholder="File name" value={sheetName} onChange={(e) => setSheetName(e.target.value)} className={inputCls} />
            <input type="date" value={sheetDate} onChange={(e) => setSheetDate(e.target.value)} className={inputCls} />
            <input type="text" placeholder="Replaces document id (optional)" value={replacesId} onChange={(e) => setReplacesId(e.target.value)} className={inputCls} />
            <button type="submit" disabled={saving} className="rounded-full bg-[#151C67] px-6 py-3 text-white font-bold text-[14px] disabled:opacity-60">
              {saving ? 'Saving…' : 'Record replacement sheet'}
            </button>
          </form>
        </section>

        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6">
          <h2 className="type-h2 text-[20px] text-[#FFFFFF] mb-4">Recurring questions per builder</h2>
          <p className="type-spec text-[13px] text-[#9A9CA8] mb-3">Counts only — no buyer identities, contact details, individual budgets, or raw conversations.</p>
          {counts.length === 0 ? (
            <p className="type-spec text-[14px] text-[#9A9CA8]">No answered questions yet.</p>
          ) : (
            <ul className="space-y-2">
              {counts.map((c, i) => (
                <li key={i} className="type-spec text-[13px] text-[#D9D9D9] flex justify-between gap-2">
                  <span>{c.builder} — {c.category.replace(/_/g, ' ')}</span>
                  <span className="font-bold text-[#FFFFFF]">{c.question_count}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
