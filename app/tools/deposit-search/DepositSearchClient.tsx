'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { loadCompareEntries, mergeCompareSelection, writeCompareEntries } from '../../../lib/compare-store';
import { compareUrl } from '../../../lib/project-resolver';

// Deposit-schedule search client (2026-11-26).
//
// Cash as a TIMELINE: cash now + dated future cash, editable, with a
// signing date that turns day-counts into calendar dates. Results show
// the first payment due, the tightest point, and the source date for
// every home; missing price/instalment names the missing term and the
// fit stays unconfirmed. Deposit fit only — mortgage qualification
// stays separate (link to Test My Purchase, never mixed in).

interface SearchResult {
  projectId: string;
  slug: string;
  title: string;
  city: string;
  developer: string;
  priceText: string;
  priceBasis: string | null;
  statedTotalCents: number | null;
  firstPayment: { dueDays: number; dueLabel: string; cumulativeDueCents: number; cashAvailableCents: number; gapCents: number; calendarDate: string | null } | null;
  tightest: { dueDays: number; dueLabel: string; cumulativeDueCents: number; cashAvailableCents: number; gapCents: number; calendarDate: string | null } | null;
  points: { dueDays: number; dueLabel: string; cumulativeDueCents: number; cashAvailableCents: number; gapCents: number; calendarDate: string | null }[];
  fits: boolean | null;
  fitUnconfirmed: boolean;
  missingTerms: string[];
  sourceDate: string | null;
  sourceText: string | null;
}

function fmt(cents: number): string {
  return '$' + Math.round(cents / 100).toLocaleString('en-CA');
}

export default function DepositSearchClient() {
  const sp = useSearchParams();
  const [query, setQuery] = useState('I have $35,000 now and another $25,000 in six months. What can I buy in Brampton?');
  const [cashNow, setCashNow] = useState('35000');
  const [cashLater, setCashLater] = useState('25000');
  const [cashLaterMonths, setCashLaterMonths] = useState('6');
  const [signingDate, setSigningDate] = useState('');
  const [city, setCity] = useState(sp.get('city') || 'Brampton');
  const [projectFilter, setProjectFilter] = useState(sp.get('project') || '');
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [watchEmail, setWatchEmail] = useState('');
  const [watchFor, setWatchFor] = useState<string | null>(null);
  const [watchMsg, setWatchMsg] = useState<string | null>(null);
  const [checklistMsg, setChecklistMsg] = useState<string | null>(null);

  async function runSearch() {
    setLoading(true);
    setError(null);
    setResults(null);
    try {
      const params = new URLSearchParams({
        q: query,
        cashNow: String(Math.round(Number(cashNow || 0) * 100)),
        cashLater: String(Math.round(Number(cashLater || 0) * 100)),
        cashLaterDays: String(Number(cashLaterMonths || 0) * 30),
        city,
      });
      if (signingDate) params.set('signingDate', signingDate);
      if (projectFilter) params.set('project', projectFilter);
      const res = await fetch(`/api/deposit-search?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Search failed.');
        return;
      }
      setResults(data.results);
      setOutcome(data.outcome);
    } catch {
      setError('Search failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  function compareTwo(a: SearchResult, b: SearchResult) {
    // ONE shared compare store (lib/compare-store, F02). Adds merge
    // into the existing selection — never overwrite homes already
    // selected; the merged ids ride in the URL too.
    const merged = mergeCompareSelection(loadCompareEntries(), [
      { id: a.projectId, title: a.title },
      { id: b.projectId, title: b.title },
    ]).entries;
    writeCompareEntries(merged);
    window.location.href = compareUrl(merged.map((e) => e.id));
  }

  async function watchProject(r: SearchResult) {
    if (!watchEmail.trim()) {
      setWatchMsg('Add your email above the results to watch a floor plan.');
      return;
    }
    setWatchFor(r.projectId);
    setWatchMsg(null);
    const res = await fetch('/api/plan-watch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: watchEmail.trim(),
        projectId: r.projectId,
        floorPlanName: '3-storey town',
        scope: 'plan',
        watchTypes: ['back_in_inventory', 'price_change', 'parking_included'],
      }),
    });
    const data = await res.json().catch(() => ({}));
    setWatchMsg(res.ok ? `Watching ${r.title} — alerts are queued only in preview.` : (data.error as string) || 'Could not save the watch.');
    setWatchFor(null);
  }

  async function startChecklist(r: SearchResult) {
    setChecklistMsg(null);
    const res = await fetch('/api/reservation-checklist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: r.projectId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setChecklistMsg((data.error as string) || 'Could not start the checklist.');
      return;
    }
    window.location.href = `/reservation-checklist/${data.token}`;
  }

  const fitted = results?.filter((r) => r.fits === true) ?? [];
  const unconfirmed = results?.filter((r) => r.fitUnconfirmed) ?? [];

  return (
    <main className="min-h-screen bg-[#060D36]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <h1 className="type-h1 text-[28px] sm:text-[34px] text-[#FFFFFF] mb-3">Deposit search</h1>
        <p className="type-spec text-[14px] text-[#9A9CA8] leading-relaxed mb-8 max-w-2xl">
          Tell Findle what cash you have now and what arrives later. We check it against each
          home&apos;s deposit schedule, payment by payment — so a shortfall in 30 days is caught
          even when the total fits in six months. Deposit fit only: mortgage qualification is
          separate — see <Link href="/finance/test-my-purchase" className="text-[#FFFFFF] underline">Test My Purchase</Link>.
        </p>

        <div className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 sm:p-8 mb-8">
          <label htmlFor="ds-q" className="block type-spec text-[14px] font-bold text-[#FFFFFF] mb-2">
            What cash do you have, and when?
          </label>
          <textarea
            id="ds-q"
            data-testid="ds-query"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            rows={2}
            className="w-full rounded-2xl bg-[#060D36] border border-[#263C6D] px-4 py-3.5 text-[14px] text-white placeholder:text-[#9A9CA8] focus:border-[#42E5F7] focus:outline-none mb-4"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            <label className="block">
              <span className="type-spec text-[13px] text-[#9A9CA8]">Cash now ($)</span>
              <input data-testid="ds-cash-now" value={cashNow} onChange={(e) => setCashNow(e.target.value)} inputMode="numeric"
                className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#060D36] border border-[#263C6D] px-4 py-3.5 text-[14px] text-white focus:border-[#42E5F7] focus:outline-none" />
            </label>
            <label className="block">
              <span className="type-spec text-[13px] text-[#9A9CA8]">More cash arriving ($)</span>
              <input data-testid="ds-cash-later" value={cashLater} onChange={(e) => setCashLater(e.target.value)} inputMode="numeric"
                className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#060D36] border border-[#263C6D] px-4 py-3.5 text-[14px] text-white focus:border-[#42E5F7] focus:outline-none" />
            </label>
            <label className="block">
              <span className="type-spec text-[13px] text-[#9A9CA8]">That cash arrives in (months)</span>
              <input data-testid="ds-cash-later-months" value={cashLaterMonths} onChange={(e) => setCashLaterMonths(e.target.value)} inputMode="numeric"
                className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#060D36] border border-[#263C6D] px-4 py-3.5 text-[14px] text-white focus:border-[#42E5F7] focus:outline-none" />
            </label>
            <label className="block">
              <span className="type-spec text-[13px] text-[#9A9CA8]">Signing date (optional — turns day-counts into calendar dates)</span>
              <input data-testid="ds-signing-date" type="date" value={signingDate} onChange={(e) => setSigningDate(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#060D36] border border-[#263C6D] px-4 py-3.5 text-[14px] text-white focus:border-[#42E5F7] focus:outline-none" />
            </label>
            <label className="block">
              <span className="type-spec text-[13px] text-[#9A9CA8]">City</span>
              <input data-testid="ds-city" value={city} onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#060D36] border border-[#263C6D] px-4 py-3.5 text-[14px] text-white focus:border-[#42E5F7] focus:outline-none" />
            </label>
          </div>
          {error && <p role="alert" className="type-spec text-[13px] text-[#FFB4A2] mb-3">{error}</p>}
          <button type="button" data-testid="ds-search-button" onClick={runSearch} disabled={loading}
            className="min-h-[44px] rounded-full bg-[#42E5F7] px-6 py-3.5 text-[14px] font-bold text-[#060D36] hover:opacity-90 disabled:opacity-50">
            {loading ? 'Searching…' : 'Search deposits'}
          </button>
        </div>

        {results !== null && (
          <div data-testid="ds-results">
            <p className="type-spec text-[14px] text-[#D9D9D9] mb-4">
              {outcome === 'matched' && `${fitted.length} home${fitted.length === 1 ? '' : 's'} fit your cash timeline.`}
              {outcome === 'no_matching_inventory' && 'No home with a published deposit schedule fits your cash timeline.'}
              {outcome === 'inventory_incomplete' && 'No home in this search has a published dated deposit schedule yet — fit cannot be confirmed.'}
              {unconfirmed.length > 0 && ` ${unconfirmed.length} home${unconfirmed.length === 1 ? '' : 's'} could not be checked (missing figures, listed below).`}
            </p>
            <div className="mb-4">
              <label className="block">
                <span className="type-spec text-[13px] text-[#9A9CA8]">Email for floor-plan watches (optional)</span>
                <input data-testid="ds-watch-email" value={watchEmail} onChange={(e) => setWatchEmail(e.target.value)} type="email" placeholder="you@example.com"
                  className="mt-1 w-full sm:w-80 min-h-[44px] rounded-2xl bg-[#0E144E] border border-[#263C6D] px-4 py-3.5 text-[14px] text-white placeholder:text-[#9A9CA8] focus:border-[#42E5F7] focus:outline-none" />
              </label>
              {watchMsg && <p className="type-spec text-[13px] text-[#D9D9D9] mt-2">{watchMsg}</p>}
              {checklistMsg && <p className="type-spec text-[13px] text-[#D9D9D9] mt-2">{checklistMsg}</p>}
            </div>
            <div className="space-y-4">
              {results.map((r) => (
                <article key={r.projectId} data-testid={`ds-result-${r.slug}`} className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6">
                  <h2 className="type-spec text-[17px] font-bold text-[#FFFFFF] mb-1">
                    <Link href={`/projects/${r.slug}`} className="hover:underline">{r.title}</Link>
                  </h2>
                  <p className="type-spec text-[13px] text-[#9A9CA8] mb-3">
                    {r.city} · {r.developer} · {r.priceText}{r.priceBasis ? ` (${r.priceBasis})` : ''} — project-level starting price, not a verified unit price
                  </p>
                  {r.fitUnconfirmed ? (
                    <p className="type-spec text-[14px] text-white/90 leading-relaxed">
                      Deposit fit unconfirmed — missing: {r.missingTerms.join('; ') || 'deposit schedule'}.
                      Ask Sales to confirm the missing figure before you decide.
                    </p>
                  ) : (
                    <>
                      {r.firstPayment && (
                        <p className="type-spec text-[14px] text-white/90 leading-relaxed">
                          First payment due: {fmt(r.firstPayment.cumulativeDueCents)} {r.firstPayment.dueLabel.toLowerCase()}
                          {r.firstPayment.calendarDate ? ` (${r.firstPayment.calendarDate})` : ''} — you have {fmt(r.firstPayment.cashAvailableCents)} available then.
                        </p>
                      )}
                      {r.tightest && (
                        <p className={`type-spec text-[14px] leading-relaxed mt-1 ${r.fits ? 'text-[#42E5F7]' : 'text-[#FFB4A2]'}`}>
                          Tightest point: {r.fits ? 'fits' : `short by ${fmt(-r.tightest.gapCents)}`} at {r.tightest.dueLabel.toLowerCase()}
                          {r.tightest.calendarDate ? ` (${r.tightest.calendarDate})` : ''} — {fmt(r.tightest.cumulativeDueCents)} due vs {fmt(r.tightest.cashAvailableCents)} available.
                        </p>
                      )}
                      <details className="mt-3">
                        <summary className="type-spec text-[13px] font-bold text-[#FFFFFF] cursor-pointer min-h-[44px] flex items-center">Full schedule</summary>
                        <ul className="mt-2 space-y-1">
                          {r.points.map((p) => (
                            <li key={p.dueDays} className="type-spec text-[13px] text-[#D9D9D9]">
                              {p.dueLabel}{p.calendarDate ? ` (${p.calendarDate})` : ''}: {fmt(p.cumulativeDueCents)} due in total · {fmt(p.cashAvailableCents)} available · {p.gapCents >= 0 ? `${fmt(p.gapCents)} spare` : `${fmt(-p.gapCents)} short`}
                            </li>
                          ))}
                        </ul>
                      </details>
                    </>
                  )}
                  <p className="type-spec text-[12px] text-[#9A9CA8] mt-3">
                    Source: {r.sourceDate ? `builder price list dated ${r.sourceDate}` : 'Findle project record — no sheet date on file'}
                    {r.statedTotalCents !== null ? ` · Stated deposit total ${fmt(r.statedTotalCents)}` : ''}
                  </p>
                  <div className="flex flex-wrap gap-3 mt-4">
                    <Link href={`/projects/${r.slug}`} className="inline-flex items-center min-h-[44px] rounded-full bg-[#151C67] px-5 py-3.5 text-[13px] font-bold text-white hover:bg-[#060D36]">
                      Open full schedule →
                    </Link>
                    <button type="button" onClick={() => watchProject(r)} disabled={watchFor === r.projectId}
                      className="min-h-[44px] rounded-full border border-[#42E5F7] px-5 py-3.5 text-[13px] font-bold text-white hover:bg-[#151C67] disabled:opacity-50">
                      Watch this floor plan
                    </button>
                    <button type="button" onClick={() => startChecklist(r)}
                      className="min-h-[44px] rounded-full border border-[#263C6D] px-5 py-3.5 text-[13px] font-bold text-white hover:bg-[#151C67]">
                      My reservation checklist
                    </button>
                  </div>
                </article>
              ))}
            </div>
            {fitted.length >= 2 && (
              <div className="mt-6">
                <button type="button" data-testid="ds-compare-two" onClick={() => compareTwo(fitted[0], fitted[1])}
                  className="min-h-[44px] rounded-full bg-[#42E5F7] px-6 py-3.5 text-[14px] font-bold text-[#060D36] hover:opacity-90">
                  Compare the top two homes →
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
