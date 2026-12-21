'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  evaluateOffer,
  fmtCents,
  type BriefCriteria,
  type ReplyTerms,
} from '../../../lib/let-builders-find-me';

// Buyer decision view (2026-11-27).
//
// Each offer vs the brief: Meets / Falls short / Needs confirmation per
// requirement, deal-breakers FIRST. Cumulative deposits vs cash at every
// deadline, computed in code — a gap shows the amount AND the due date.
// Three actions per offer: Ask a question (anonymous through Sam),
// Request a showing (recipient named, buyer approves the introduction
// first; double-tap creates ONE request via a stable idempotency key),
// Pass. Expired offers are marked, with a way to request updated terms.

interface BriefView {
  brief: {
    id: string;
    status: string;
    cities: string[];
    nearbyPlace: string | null;
    travelMode: string | null;
    homeTypes: string[];
    bedrooms: number | null;
    priceCeilingCents: number | null;
    cashTranches: { amountCents: number; availableDate: string | null; label: string }[];
    moveInWindow: string | null;
    mustHaves: { text: string; kind: 'preference' | 'deal_breaker' }[];
    preferredProjectIds: string[];
    contactName: string | null;
    isDemo: boolean;
  };
  replies: ReplyTerms[];
  questions: { id: string; replyId: string | null; questionText: string; status: string; answerText: string | null; answeredBy: string | null }[];
  showings: { id: string; replyId: string; status: string; preferredDate: string | null }[];
}

const btnPrimary =
  'inline-flex items-center justify-center rounded-full bg-[#151C67] hover:bg-[#060D36] px-5 py-2.5 min-h-[44px] text-white font-bold text-[13px] transition-colors disabled:opacity-50';
const btnSecondary =
  'inline-flex items-center justify-center rounded-full border border-[#263C6D] bg-[#0E144E] px-5 py-2.5 min-h-[44px] text-[#FFFFFF] font-bold text-[13px] hover:border-[#42E5F7] transition-colors disabled:opacity-50';

function verdictBadge(v: 'meets' | 'falls_short' | 'needs_confirmation') {
  if (v === 'meets') return <span className="rounded-full bg-emerald-900/60 border border-emerald-500 px-2.5 py-1 text-[12px] font-bold text-emerald-200">Meets</span>;
  if (v === 'falls_short') return <span className="rounded-full bg-red-900/60 border border-red-500 px-2.5 py-1 text-[12px] font-bold text-red-200">Falls short</span>;
  return <span className="rounded-full bg-amber-900/60 border border-amber-400 px-2.5 py-1 text-[12px] font-bold text-amber-200">Needs confirmation</span>;
}

export default function BriefViewPage({ token }: { token: string }) {
  const [view, setView] = useState<BriefView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [questionFor, setQuestionFor] = useState<string | null>(null);
  const [questionText, setQuestionText] = useState('');
  const [showingFor, setShowingFor] = useState<string | null>(null);
  const [showingDate, setShowingDate] = useState('');
  const keysRef = useRef<Record<string, string>>({});

  const load = useCallback(async () => {
    const res = await fetch(`/api/buyer-briefs?token=${encodeURIComponent(token)}`);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(body?.error || `Could not open this brief (${res.status})`);
      setLoading(false);
      return;
    }
    setView(body.brief as BriefView);
    setLoading(false);
  }, [token]);

  useEffect(() => { load(); }, [load]);

  async function act(action: string, replyId: string, extra: Record<string, unknown> = {}) {
    setBusy(`${action}:${replyId}`);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch('/api/brief-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, action, replyId, ...extra }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `Could not complete this action (${res.status})`);
      if (action === 'question') setNotice('Question sent — Sam forwards it to the builder without your name.');
      if (action === 'showing') setNotice('Showing requested — Sales will confirm the time with the builder rep.');
      if (action === 'pass') setNotice('Passed on this offer. The builder is not told why unless you wrote a reason.');
      if (action === 'updated-terms') setNotice('Updated terms requested — Sales will ask the builder for fresh terms.');
      setQuestionFor(null);
      setQuestionText('');
      setShowingFor(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete this action.');
    } finally {
      setBusy(null);
    }
  }

  async function withdraw() {
    if (!window.confirm('Withdraw this brief? Builders will no longer be able to reply.')) return;
    setBusy('withdraw');
    try {
      const res = await fetch('/api/brief-actions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, action: 'withdraw' }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || 'Could not withdraw this brief.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not withdraw this brief.');
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return <main className="min-h-screen bg-[#060D36] text-white p-8">Loading your brief…</main>;
  }
  if (error && !view) {
    return (
      <main className="min-h-screen bg-[#060D36] text-white p-8">
        <div className="max-w-2xl mx-auto">
          <h1 className="text-2xl font-bold">This brief link doesn&apos;t open</h1>
          <p className="text-[#D9D9D9] mt-2">{error}</p>
        </div>
      </main>
    );
  }
  if (!view) return null;

  const { brief, replies, questions, showings } = view;
  const criteria: BriefCriteria = {
    cities: brief.cities,
    nearbyPlace: brief.nearbyPlace,
    travelMode: (brief.travelMode as BriefCriteria['travelMode']) ?? null,
    homeTypes: brief.homeTypes,
    bedrooms: brief.bedrooms,
    priceCeilingCents: brief.priceCeilingCents,
    cashTranches: brief.cashTranches,
    moveInWindow: brief.moveInWindow,
    mustHaves: brief.mustHaves,
    preferredProjectIds: brief.preferredProjectIds,
  };
  const offers = replies.filter((r) => r.kind === 'offer' && !r.passedByBuyer);
  const followUps = replies.filter((r) => r.kind === 'follow_up');
  const passed = replies.filter((r) => r.passedByBuyer);

  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF]">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
        <p className="type-spec text-[12px] font-bold tracking-[0.18em] text-[#42E5F7] uppercase">
          Let builders find me — your brief
        </p>
        <h1 className="text-3xl font-black mt-2">
          {brief.cities.join(', ') || 'Your brief'}
          {brief.bedrooms ? ` · ${brief.bedrooms}-bed` : ''}
          {brief.homeTypes.length ? ` · ${brief.homeTypes.join(', ')}` : ''}
        </h1>
        {brief.isDemo && (
          <p data-testid="lbfm-demo-badge" className="mt-3 inline-block rounded-full border border-amber-400 bg-amber-900/40 px-3 py-1 text-[12px] font-bold text-amber-200">
            Demo brief — for Sam&apos;s builder meetings, not a live buyer
          </p>
        )}
        <p className="text-[14px] text-[#D9D9D9] mt-3">
          Status: <strong>{brief.status.replace(/_/g, ' ')}</strong>
          {brief.cashTranches.length > 0 && (
            <> · Cash: {brief.cashTranches.map((t) => `$${Math.round(t.amountCents / 100).toLocaleString('en-CA')} ${t.availableDate ? `from ${t.availableDate}` : `(${t.label})`}`).join(' + ')}</>
          )}
          {brief.mustHaves.length > 0 && (
            <> · Must-haves: {brief.mustHaves.map((m) => `${m.text}${m.kind === 'deal_breaker' ? ' (deal-breaker)' : ''}`).join('; ')}</>
          )}
        </p>

        {error && (
          <div className="mt-6 rounded-2xl border border-red-400 bg-red-950/40 px-4 py-3 text-[14px] text-red-200">{error}</div>
        )}
        {notice && (
          <div data-testid="lbfm-notice" className="mt-6 rounded-2xl border border-emerald-500 bg-emerald-950/40 px-4 py-3 text-[14px] text-emerald-200">{notice}</div>
        )}

        {brief.status !== 'withdrawn' && (
          <div className="mt-6">
            <button type="button" className={btnSecondary} disabled={busy === 'withdraw'} onClick={withdraw}>
              Withdraw this brief
            </button>
          </div>
        )}

        <h2 className="text-xl font-bold mt-10 mb-4">Offers for your brief ({offers.length})</h2>
        {offers.length === 0 && (
          <div className="rounded-3xl border border-dashed border-[#263C6D] bg-[#0E144E] p-6 text-[15px] text-[#D9D9D9]">
            No unit-specific offers yet. Sam reviews your brief first, then shares it with builders
            who fit. Replies without a specific unit never appear here — Sam follows those up himself.
          </div>
        )}

        {offers.map((reply) => {
          const ev = evaluateOffer(criteria, reply);
          const showing = showings.find((s) => s.replyId === reply.id);
          const replyQuestions = questions.filter((q) => q.replyId === reply.id);
          const mapsUrl = brief.nearbyPlace
            ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${reply.projectTitle} ${brief.cities[0] ?? ''}`.trim())}&origin=${encodeURIComponent(brief.nearbyPlace)}`
            : null;
          return (
            <article key={reply.id} data-testid={`lbfm-offer-${reply.id}`} className="rounded-3xl border border-[#263C6D] bg-[#0E144E] p-5 sm:p-6 mb-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold">{reply.projectTitle}</h3>
                  <p className="text-[14px] text-[#D9D9D9] mt-1">
                    {reply.unitLabel ?? 'Unit not named'} · {reply.repDisplayName} ({reply.builderName})
                  </p>
                </div>
                {ev.expired && (
                  <span data-testid="lbfm-expired" className="rounded-full bg-red-900/60 border border-red-500 px-2.5 py-1 text-[12px] font-bold text-red-200">
                    Expired {reply.offerExpiresAt ? `(${reply.offerExpiresAt.slice(0, 10)})` : ''}
                  </span>
                )}
              </div>

              <p className="text-[15px] mt-3">
                <strong>{reply.priceCents !== null ? fmtCents(reply.priceCents) : 'Price not stated'}</strong>
                {reply.priceBasis ? ` (${reply.priceBasis.replace(/_/g, ' ')})` : ''}
                {' · '}
                {reply.verification === 'sheet_supported'
                  ? `Supported by the builder sheet${reply.sheetDate ? ` dated ${reply.sheetDate}` : ''}`
                  : 'Rep-stated — not yet backed by a builder sheet'}
                {reply.priceNeedsConfirmation && ' · price needs confirmation'}
              </p>
              {reply.occupancyText && (
                <p className="text-[14px] text-[#D9D9D9] mt-1">
                  Occupancy: {reply.occupancyText}{reply.occupancyNeedsConfirmation ? ' (needs confirmation)' : ''}
                </p>
              )}
              <p className="text-[13px] text-[#9A9CA8] mt-1">
                Supplied by {reply.suppliedBy} ({reply.suppliedByRole === 'admin_on_behalf' ? 'entered by Sam on their behalf' : 'builder rep'}) · {reply.submittedAt.slice(0, 10)}
              </p>

              <div className="mt-4 space-y-2" data-testid="lbfm-verdicts">
                {ev.verdicts.map((v) => (
                  <div key={v.label} className="flex items-start justify-between gap-3 rounded-2xl border border-[#263C6D] bg-[#060D36]/50 px-4 py-3">
                    <div>
                      <p className="text-[14px] font-bold">
                        {v.label}
                        {v.kind === 'deal_breaker' && <span className="ml-2 text-[11px] uppercase tracking-wide text-[#42E5F7]">Deal-breaker</span>}
                      </p>
                      <p className="text-[13px] text-[#D9D9D9] mt-0.5">{v.detail}</p>
                    </div>
                    {verdictBadge(v.verdict)}
                  </div>
                ))}
              </div>

              {ev.gaps.length > 0 && (
                <div data-testid="lbfm-deposit-gap" className="mt-4 rounded-2xl border border-amber-400 bg-amber-950/30 px-4 py-3 text-[14px] text-amber-100">
                  <strong>Deposit gap:</strong>{' '}
                  {ev.gaps.map((g) => (
                    <span key={g.dueDate}>
                      {fmtCents(g.cumulativeDueCents)} is due by {g.dueDate} but only {fmtCents(g.cashAvailableCents)} of your cash is available then — a {fmtCents(g.gapCents)} gap.
                    </span>
                  ))}
                </div>
              )}

              {reply.deposits.length > 0 && (
                <div className="mt-4">
                  <p className="text-[13px] font-bold text-[#FFFFFF] mb-2">Deposit schedule</p>
                  <ul className="space-y-1 text-[14px] text-[#D9D9D9]">
                    {reply.deposits.map((d, i) => (
                      <li key={i}>
                        {d.label}: <strong className="text-white">{fmtCents(d.amountCents)}</strong>
                        {d.dueDate ? ` — due ${d.dueDate}` : ' — due date not stated'}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {mapsUrl && (
                <p className="text-[13px] text-[#9A9CA8] mt-4">
                  Travel time is not verified by Findle.{' '}
                  <a href={mapsUrl} target="_blank" rel="noreferrer" className="underline text-[#42E5F7]">
                    Check the drive from {brief.nearbyPlace} on Google Maps
                  </a>
                  {' '}before you decide.
                </p>
              )}

              {replyQuestions.length > 0 && (
                <div className="mt-4 space-y-2">
                  {replyQuestions.map((q) => (
                    <div key={q.id} className="rounded-2xl border border-[#263C6D] bg-[#060D36]/50 px-4 py-3 text-[14px]">
                      <p><strong>Your question:</strong> {q.questionText}</p>
                      <p className="text-[#D9D9D9] mt-1">
                        {q.status === 'answered' && q.answerText ? `Answer (${q.answeredBy ?? 'Sam'}): ${q.answerText}` : 'Waiting for an answer — Sam forwards it to the builder without your name.'}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-3 mt-5">
                <button
                  type="button"
                  className={btnSecondary}
                  data-testid={`lbfm-ask-${reply.id}`}
                  onClick={() => { setQuestionFor(reply.id); setShowingFor(null); }}
                >
                  Ask a question
                </button>
                {showing ? (
                  <span data-testid={`lbfm-showing-done-${reply.id}`} className="inline-flex items-center rounded-full border border-emerald-500 bg-emerald-950/40 px-5 py-2.5 min-h-[44px] text-[13px] font-bold text-emerald-200">
                    Showing requested ({showing.status})
                  </span>
                ) : ev.expired ? (
                  <button
                    type="button"
                    className={btnPrimary}
                    data-testid={`lbfm-updated-${reply.id}`}
                    disabled={busy === `updated-terms:${reply.id}`}
                    onClick={() => act('updated-terms', reply.id)}
                  >
                    Request updated terms
                  </button>
                ) : (
                  <button
                    type="button"
                    className={btnPrimary}
                    data-testid={`lbfm-showing-${reply.id}`}
                    onClick={() => { setShowingFor(reply.id); setQuestionFor(null); }}
                  >
                    Request a showing
                  </button>
                )}
                <button
                  type="button"
                  className={btnSecondary}
                  data-testid={`lbfm-pass-${reply.id}`}
                  disabled={busy === `pass:${reply.id}`}
                  onClick={() => act('pass', reply.id)}
                >
                  Pass
                </button>
              </div>

              {questionFor === reply.id && (
                <div className="mt-4 space-y-3">
                  <label htmlFor={`q-${reply.id}`} className="block text-[13px] font-bold">Your question — sent to Sam, who forwards it without your name</label>
                  <textarea
                    id={`q-${reply.id}`}
                    data-testid={`lbfm-question-input-${reply.id}`}
                    className="w-full min-h-[48px] rounded-xl border border-[#263C6D] bg-[#0E144E] px-4 py-3 text-[15px] placeholder:text-[#9A9CA8] focus:border-[#42E5F7] focus:outline-none"
                    rows={3}
                    value={questionText}
                    onChange={(e) => setQuestionText(e.target.value)}
                    placeholder="e.g. Can the second parking spot be added, and what would it cost?"
                  />
                  <button
                    type="button"
                    className={btnPrimary}
                    data-testid={`lbfm-question-send-${reply.id}`}
                    disabled={!questionText.trim() || busy === `question:${reply.id}`}
                    onClick={() => act('question', reply.id, { question: questionText.trim() })}
                  >
                    Send question
                  </button>
                </div>
              )}

              {showingFor === reply.id && (
                <div className="mt-4 space-y-3 rounded-2xl border border-[#466BA4] bg-[#060D36]/50 p-4">
                  <p className="text-[14px] font-bold">Request a showing — check who sees your details</p>
                  <p className="text-[14px] text-[#D9D9D9]">
                    Your name, email and phone will be shared with <strong className="text-white">{reply.repDisplayName} ({reply.builderName})</strong> only, so they can book the showing.
                    No other builder sees your details.
                  </p>
                  <div>
                    <label htmlFor={`sd-${reply.id}`} className="block text-[13px] font-bold mb-1.5">Preferred date (optional)</label>
                    <input
                      id={`sd-${reply.id}`}
                      data-testid={`lbfm-showing-date-${reply.id}`}
                      type="date"
                      className="w-full min-h-[48px] rounded-xl border border-[#263C6D] bg-[#0E144E] px-4 py-3 text-[15px] focus:border-[#42E5F7] focus:outline-none"
                      value={showingDate}
                      onChange={(e) => setShowingDate(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className={btnPrimary}
                    data-testid={`lbfm-showing-confirm-${reply.id}`}
                    disabled={busy === `showing:${reply.id}`}
                    onClick={() => {
                      if (!keysRef.current[reply.id]) {
                        keysRef.current[reply.id] = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `key-${Date.now()}-${reply.id}`;
                      }
                      act('showing', reply.id, { idempotencyKey: keysRef.current[reply.id], preferredDate: showingDate || null });
                    }}
                  >
                    Approve and request showing
                  </button>
                </div>
              )}
            </article>
          );
        })}

        {followUps.length > 0 && (
          <p className="text-[13px] text-[#9A9CA8] mt-6">
            {followUps.length} reply {followUps.length === 1 ? 'has' : 'have'} no specific unit yet — Sam is following {followUps.length === 1 ? 'it' : 'them'} up directly; {followUps.length === 1 ? 'it is' : 'they are'} not shown as {followUps.length === 1 ? 'an offer' : 'offers'}.
          </p>
        )}
        {passed.length > 0 && (
          <p className="text-[13px] text-[#9A9CA8] mt-2">
            You passed on {passed.length} offer{passed.length === 1 ? '' : 's'}.
          </p>
        )}
      </div>
    </main>
  );
}
