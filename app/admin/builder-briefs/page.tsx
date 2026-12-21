'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';

// Admin — "Let builders find me" pilot dashboard (2026-11-27).
//
// Sam-managed Brampton pilot: 5 buyer briefs, 3 builder reps, 1 week.
// Four queues: briefs awaiting review · reps replied · offers needing
// clarification · buyers wanting a showing. Sam can enter a reply on a
// rep's behalf (source identified, received-via recorded), record
// replies received by phone/email, assign briefs to reps, and answer or
// forward buyer questions. Metrics count each brief ONCE.
// Live invitations + public rollout stay DISABLED until Sam approves
// them — creating a rep here makes an invite link but sends nothing.

interface BriefRow {
  id: string;
  access_token: string;
  status: string;
  cities: string[];
  home_types: string[];
  bedrooms: number | null;
  price_ceiling_cents: number | null;
  cash_tranches: { amountCents: number; availableDate: string | null; label: string }[];
  must_haves: { text: string; kind: string }[];
  contact_name: string | null;
  contact_email: string | null;
  is_demo: boolean;
  submitted_at: string | null;
  shared_with_reps_at: string | null;
  created_at: string;
}
interface RepRow {
  id: string;
  display_name: string;
  work_email: string | null;
  status: string;
  invite_token: string;
  builders: { name: string } | null;
}
interface AssignmentRow { id: string; brief_id: string; rep_id: string; status: string; assigned_at: string }
interface ReplyRow {
  id: string; brief_id: string; rep_id: string; project_id: string; unit_id: string | null;
  price_cents: number | null; price_basis: string | null; status: string;
  submitted_by: string; submitted_by_role: string; received_via: string | null;
  price_needs_confirmation: boolean; deposit_needs_confirmation: boolean;
  parking_needs_confirmation: boolean; occupancy_needs_confirmation: boolean;
  passed_by_buyer: boolean; submitted_at: string;
}
interface QuestionRow { id: string; brief_id: string; reply_id: string | null; question_text: string; status: string; answer_text: string | null; created_at: string }
interface ShowingRow { id: string; brief_id: string; reply_id: string; rep_id: string; status: string; preferred_date: string | null; created_at: string }
interface Metrics {
  briefsTotal: number; briefsAwaitingReview: number; briefsShared: number;
  briefsWithUsableOffer: number; usableOfferWithinTwoBusinessDays: number;
  briefsWithShowingRequest: number; offersNeedingClarification: number; followUpReplies: number;
}

const inputCls =
  'w-full min-h-[44px] rounded-xl border border-[#263C6D] bg-[#0E144E] px-3 py-2 text-[14px] text-[#FFFFFF] placeholder:text-[#9A9CA8] focus:border-[#42E5F7] focus:outline-none';
const btnPrimary =
  'inline-flex items-center justify-center rounded-full bg-[#151C67] hover:bg-[#060D36] px-5 py-2.5 min-h-[44px] text-white font-bold text-[13px] transition-colors disabled:opacity-50';

export default function AdminBuilderBriefsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [briefs, setBriefs] = useState<BriefRow[]>([]);
  const [reps, setReps] = useState<RepRow[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [replies, setReplies] = useState<ReplyRow[]>([]);
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [showings, setShowings] = useState<ShowingRow[]>([]);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [builders, setBuilders] = useState<{ id: string; name: string }[]>([]);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Forms
  const [repBuilderId, setRepBuilderId] = useState('');
  const [repName, setRepName] = useState('');
  const [repEmail, setRepEmail] = useState('');
  const [assignBriefId, setAssignBriefId] = useState('');
  const [assignRepId, setAssignRepId] = useState('');
  const [rrBriefId, setRrBriefId] = useState('');
  const [rrRepId, setRrRepId] = useState('');
  const [rrProjectId, setRrProjectId] = useState('');
  const [rrUnitId, setRrUnitId] = useState('');
  const [rrPrice, setRrPrice] = useState('');
  const [rrVia, setRrVia] = useState('phone');
  const [answerText, setAnswerText] = useState('');
  const [lastInvite, setLastInvite] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search)); return; }
    const { data: { user } } = await supabase.auth.getUser();
    if (!isAdmin(user)) { setError('Admin role required.'); setLoading(false); return; }
    const res = await fetch('/api/admin/builder-briefs', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { setError(body?.error || `Could not load pilot data (${res.status})`); setLoading(false); return; }
    setBriefs(body.briefs ?? []);
    setReps(body.reps ?? []);
    setAssignments(body.assignments ?? []);
    setReplies(body.replies ?? []);
    setQuestions(body.questions ?? []);
    setShowings(body.showings ?? []);
    setMetrics(body.metrics ?? null);
    const { data: bl } = await supabase.from('builders').select('id, name').order('name').limit(400);
    setBuilders((bl ?? []) as { id: string; name: string }[]);
    setLoading(false);
  }, [router]);

  useEffect(() => { load(); }, [load]);

  async function postAction(action: string, payload: Record<string, unknown>) {
    setError(null);
    setSavedMsg(null);
    setSaving(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Sign in again — your session expired.');
      const res = await fetch('/api/admin/builder-briefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ action, ...payload }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `Could not complete this action (${res.status})`);
      return body;
    } finally {
      setSaving(false);
    }
  }

  async function createRep(e: React.FormEvent) {
    e.preventDefault();
    try {
      const body = await postAction('create-rep', { builderId: repBuilderId, displayName: repName, workEmail: repEmail || null });
      setLastInvite(`Invite link for ${repName}: ${body.inviteUrl} — send it to the rep yourself. Nothing was sent automatically.`);
      setSavedMsg(`Rep created for ${body.builderName}.`);
      setRepName('');
      setRepEmail('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the rep.');
    }
  }

  async function assign(e: React.FormEvent) {
    e.preventDefault();
    try {
      await postAction('assign', { briefId: assignBriefId, repId: assignRepId });
      setSavedMsg('Brief assigned — the rep can now see its projection.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not assign the brief.');
    }
  }

  async function recordReply(e: React.FormEvent) {
    e.preventDefault();
    try {
      const body = await postAction('record-reply', {
        briefId: rrBriefId,
        repId: rrRepId,
        projectId: rrProjectId,
        unitId: rrUnitId || null,
        receivedVia: rrVia,
        terms: {
          priceCents: rrPrice ? Math.round(Number(rrPrice) * 100) : undefined,
          priceBasis: 'hst_included',
        },
      });
      setSavedMsg(`Reply recorded on behalf of the rep (${body.kind === 'offer' ? 'offer' : 'follow-up — not shown as an offer'}). Source is labelled on the buyer view.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record the reply.');
    }
  }

  async function answerQuestion(qid: string) {
    try {
      await postAction('answer-question', { questionId: qid, answer: answerText });
      setSavedMsg('Answer recorded.');
      setAnswerText('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the answer.');
    }
  }

  const awaitingReview = briefs.filter((b) => ['submitted', 'under_review'].includes(b.status) && !b.is_demo);
  const needsClarification = replies.filter(
    (r) => r.status === 'needs_clarification' || r.price_needs_confirmation || r.deposit_needs_confirmation || r.parking_needs_confirmation || r.occupancy_needs_confirmation,
  );
  const openQuestions = questions.filter((q) => q.status === 'asked' || q.status === 'forwarded_to_rep');
  const fmtMoney = (cents: number | null) =>
    cents === null ? '—' : `$${Math.round(cents / 100).toLocaleString('en-CA')}`;

  if (loading) return <main className="min-h-screen bg-[#060D36] text-white p-8">Loading pilot dashboard…</main>;

  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
        <p className="type-spec text-[12px] font-bold tracking-[0.18em] text-[#42E5F7] uppercase">Pilot dashboard — Sam-managed, Brampton</p>
        <h1 className="text-3xl font-black mt-2">Let builders find me — pilot</h1>
        <p className="text-[14px] text-[#D9D9D9] mt-2">
          5 buyer briefs · 3 builder reps · 1 week. Live invitations and public rollout stay disabled
          until you approve them — invite links are made here but sent by you, never automatically.
        </p>
        {error && <div className="mt-6 rounded-2xl border border-red-400 bg-red-950/40 px-4 py-3 text-[14px] text-red-200">{error}</div>}
        {savedMsg && <div className="mt-6 rounded-2xl border border-emerald-500 bg-emerald-950/40 px-4 py-3 text-[14px] text-emerald-200">{savedMsg}</div>}
        {lastInvite && <div className="mt-4 rounded-2xl border border-[#466BA4] bg-[#0E144E] px-4 py-3 text-[14px] break-all">{lastInvite}</div>}

        {metrics && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-8">
            {[
              ['Briefs (live)', metrics.briefsTotal],
              ['Awaiting review', metrics.briefsAwaitingReview],
              ['Usable offer ≤ 2 business days', `${metrics.usableOfferWithinTwoBusinessDays} of ${metrics.briefsWithUsableOffer} with offers`],
              ['Briefs wanting a showing', metrics.briefsWithShowingRequest],
              ['Offers needing clarification', metrics.offersNeedingClarification],
              ['Follow-up replies (no unit)', metrics.followUpReplies],
            ].map(([label, value]) => (
              <div key={label as string} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4">
                <p className="text-[12px] font-bold text-[#9A9CA8] uppercase tracking-wide">{label}</p>
                <p className="text-2xl font-black mt-1">{value}</p>
              </div>
            ))}
          </div>
        )}

        <section className="mt-10">
          <h2 className="text-xl font-bold mb-4">Briefs awaiting review ({awaitingReview.length})</h2>
          {awaitingReview.length === 0 && <p className="text-[14px] text-[#9A9CA8]">No briefs awaiting review.</p>}
          {awaitingReview.map((b) => (
            <div key={b.id} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4 mb-3 text-[14px]">
              <p className="font-bold">{b.cities.join(', ') || 'Brief'} · {b.bedrooms ?? '?'} bed · {b.home_types.join(', ') || 'any type'} · ceiling {fmtMoney(b.price_ceiling_cents)}</p>
              <p className="text-[#D9D9D9] mt-1">
                {b.contact_name ?? 'Guest'} · {b.contact_email ?? 'no email'} · submitted {b.submitted_at?.slice(0, 10) ?? b.created_at.slice(0, 10)}
              </p>
              <p className="text-[#9A9CA8] mt-1">
                Must-haves: {b.must_haves.map((m) => `${m.text}${m.kind === 'deal_breaker' ? ' (deal-breaker)' : ''}`).join('; ') || 'none'}
              </p>
              <p className="mt-2"><a href={`/briefs/${b.access_token}`} className="underline text-[#42E5F7]" target="_blank" rel="noreferrer">Open buyer view</a></p>
            </div>
          ))}
        </section>

        <section className="mt-10">
          <h2 className="text-xl font-bold mb-4">Reps replied ({replies.length} replies)</h2>
          {replies.length === 0 && <p className="text-[14px] text-[#9A9CA8]">No replies yet.</p>}
          {replies.map((r) => (
            <div key={r.id} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4 mb-3 text-[14px]">
              <p className="font-bold">{r.unit_id ? 'Offer' : 'Follow-up (no unit)'} · {fmtMoney(r.price_cents)}{r.price_basis ? ` (${r.price_basis.replace(/_/g, ' ')})` : ''} · {r.status}</p>
              <p className="text-[#D9D9D9] mt-1">Supplied by {r.submitted_by} ({r.submitted_by_role === 'admin_on_behalf' ? `entered by Sam, received via ${r.received_via ?? 'unknown'}` : 'rep'}) · {r.submitted_at.slice(0, 10)}</p>
              {r.passed_by_buyer && <p className="text-[#9A9CA8]">Buyer passed on this offer.</p>}
            </div>
          ))}
        </section>

        <section className="mt-10">
          <h2 className="text-xl font-bold mb-4">Offers needing clarification ({needsClarification.length})</h2>
          {needsClarification.length === 0 && <p className="text-[14px] text-[#9A9CA8]">Nothing flagged.</p>}
          {needsClarification.map((r) => (
            <div key={r.id} className="rounded-2xl border border-amber-400 bg-amber-950/20 p-4 mb-3 text-[14px]">
              <p className="font-bold">{fmtMoney(r.price_cents)} · {r.status}</p>
              <p className="text-[#D9D9D9] mt-1">
                {[
                  r.price_needs_confirmation ? 'price' : null,
                  r.deposit_needs_confirmation ? 'deposits' : null,
                  r.parking_needs_confirmation ? 'parking' : null,
                  r.occupancy_needs_confirmation ? 'occupancy' : null,
                ].filter(Boolean).join(', ') || 'status needs clarification'}
              </p>
            </div>
          ))}
        </section>

        <section className="mt-10">
          <h2 className="text-xl font-bold mb-4">Buyers wanting a showing ({showings.length})</h2>
          {showings.length === 0 && <p className="text-[14px] text-[#9A9CA8]">No showing requests yet.</p>}
          {showings.map((s) => (
            <div key={s.id} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4 mb-3 text-[14px] flex flex-wrap items-center justify-between gap-3">
              <p>Showing · {s.status}{s.preferred_date ? ` · prefers ${s.preferred_date}` : ''} · {s.created_at.slice(0, 10)}</p>
              {s.status === 'approved' && (
                <button type="button" className={btnPrimary} disabled={saving} onClick={async () => { await postAction('mark-showing', { showingId: s.id, status: 'scheduled' }); setSavedMsg('Showing marked scheduled.'); await load(); }}>
                  Mark scheduled
                </button>
              )}
            </div>
          ))}
        </section>

        <section className="mt-10">
          <h2 className="text-xl font-bold mb-4">Buyer questions to the builders ({openQuestions.length} open)</h2>
          {openQuestions.length === 0 && <p className="text-[14px] text-[#9A9CA8]">No open questions.</p>}
          {openQuestions.map((q) => (
            <div key={q.id} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4 mb-3 text-[14px]">
              <p><strong>Question:</strong> {q.question_text}</p>
              <p className="text-[#9A9CA8] mt-1">Status: {q.status.replace(/_/g, ' ')}</p>
              <div className="flex flex-col sm:flex-row gap-3 mt-3">
                <input className={inputCls} placeholder="Answer to send back to the buyer…" value={answerText} onChange={(e) => setAnswerText(e.target.value)} />
                <button type="button" className={btnPrimary} disabled={saving || !answerText.trim()} onClick={() => answerQuestion(q.id)}>Answer</button>
                <button type="button" className={btnPrimary} disabled={saving} onClick={async () => { await postAction('forward-question', { questionId: q.id }); setSavedMsg('Question forwarded to the rep (text only — no buyer identity).'); await load(); }}>
                  Forward to rep
                </button>
              </div>
            </div>
          ))}
        </section>

        <section className="mt-10 grid md:grid-cols-2 gap-6">
          <form onSubmit={createRep} className="rounded-3xl border border-[#263C6D] bg-[#0E144E] p-5 space-y-4">
            <h3 className="text-lg font-bold">Invite a builder rep</h3>
            <select className={inputCls} value={repBuilderId} onChange={(e) => setRepBuilderId(e.target.value)} required>
              <option value="">Choose a builder…</option>
              {builders.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <input className={inputCls} placeholder="Rep name" value={repName} onChange={(e) => setRepName(e.target.value)} required />
            <input className={inputCls} placeholder="Work email (optional)" value={repEmail} onChange={(e) => setRepEmail(e.target.value)} />
            <button type="submit" className={btnPrimary} disabled={saving || !repBuilderId || !repName.trim()}>Create invite link</button>
            <p className="text-[13px] text-[#9A9CA8]">Reps never self-register. You send the link yourself.</p>
          </form>

          <form onSubmit={assign} className="rounded-3xl border border-[#263C6D] bg-[#0E144E] p-5 space-y-4">
            <h3 className="text-lg font-bold">Assign a brief to a rep</h3>
            <select className={inputCls} value={assignBriefId} onChange={(e) => setAssignBriefId(e.target.value)} required>
              <option value="">Choose a brief…</option>
              {briefs.filter((b) => b.status !== 'withdrawn').map((b) => (
                <option key={b.id} value={b.id}>{b.cities.join(', ')} — {b.bedrooms ?? '?'} bedrooms{b.is_demo ? ' (DEMO)' : ''} — {b.status}</option>
              ))}
            </select>
            <select className={inputCls} value={assignRepId} onChange={(e) => setAssignRepId(e.target.value)} required>
              <option value="">Choose a rep…</option>
              {reps.filter((r) => r.status === 'invited' || r.status === 'active').map((r) => (
                <option key={r.id} value={r.id}>{r.display_name} ({r.builders?.name ?? ''})</option>
              ))}
            </select>
            <button type="submit" className={btnPrimary} disabled={saving || !assignBriefId || !assignRepId}>Assign brief</button>
          </form>
        </section>

        <section className="mt-6">
          <form onSubmit={recordReply} className="rounded-3xl border border-[#263C6D] bg-[#0E144E] p-5 space-y-4">
            <h3 className="text-lg font-bold">Record a reply received by phone or email</h3>
            <p className="text-[13px] text-[#9A9CA8]">For replies that arrived outside the rep form. The buyer sees &quot;entered by Sam on behalf of [rep]&quot; and how it reached you.</p>
            <div className="grid sm:grid-cols-2 gap-4">
              <select className={inputCls} value={rrBriefId} onChange={(e) => setRrBriefId(e.target.value)} required>
                <option value="">Choose a brief…</option>
                {briefs.filter((b) => b.status !== 'withdrawn').map((b) => <option key={b.id} value={b.id}>{b.cities.join(', ')} — {b.bedrooms ?? '?'} bedrooms{b.is_demo ? ' (DEMO)' : ''}</option>)}
              </select>
              <select className={inputCls} value={rrRepId} onChange={(e) => setRrRepId(e.target.value)} required>
                <option value="">On behalf of which rep…</option>
                {reps.map((r) => <option key={r.id} value={r.id}>{r.display_name} ({r.builders?.name ?? ''})</option>)}
              </select>
              <input className={inputCls} placeholder="Project id (UUID)" value={rrProjectId} onChange={(e) => setRrProjectId(e.target.value)} required />
              <input className={inputCls} placeholder="Unit id (UUID — leave blank for a follow-up, not an offer)" value={rrUnitId} onChange={(e) => setRrUnitId(e.target.value)} />
              <input className={inputCls} placeholder="Price ($)" type="number" min={0} value={rrPrice} onChange={(e) => setRrPrice(e.target.value)} />
              <select className={inputCls} value={rrVia} onChange={(e) => setRrVia(e.target.value)}>
                <option value="phone">Received by phone</option>
                <option value="email">Received by email</option>
                <option value="in_person">Received in person</option>
              </select>
            </div>
            <button type="submit" className={btnPrimary} disabled={saving || !rrBriefId || !rrRepId || !rrProjectId}>Record reply</button>
          </form>
        </section>

        <section className="mt-10">
          <h2 className="text-xl font-bold mb-4">Assignments ({assignments.length})</h2>
          {assignments.map((a) => {
            const b = briefs.find((x) => x.id === a.brief_id);
            const r = reps.find((x) => x.id === a.rep_id);
            return (
              <div key={a.id} className="rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4 mb-3 text-[14px] flex flex-wrap items-center justify-between gap-3">
                <p>{b ? `${b.cities.join(', ')} · ${b.bedrooms ?? '?'} bed` : a.brief_id} → {r ? `${r.display_name} (${r.builders?.name ?? ''})` : a.rep_id} · {a.status} · {a.assigned_at.slice(0, 10)}</p>
                {a.status === 'assigned' && (
                  <button type="button" className={btnPrimary} disabled={saving} onClick={async () => { await postAction('withdraw-assignment', { assignmentId: a.id }); setSavedMsg('Assignment withdrawn — the rep can no longer see that brief.'); await load(); }}>
                    Withdraw assignment
                  </button>
                )}
              </div>
            );
          })}
          <h2 className="text-xl font-bold mt-10 mb-4">Reps ({reps.length})</h2>
          {reps.map((r) => (
            <p key={r.id} className="text-[14px] text-[#D9D9D9] mb-2">
              {r.display_name} ({r.builders?.name ?? ''}) · {r.status} · invite: <span className="break-all text-[#42E5F7]">/reps/{r.invite_token}</span>
            </p>
          ))}
        </section>
      </div>
    </main>
  );
}
