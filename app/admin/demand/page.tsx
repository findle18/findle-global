'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, isAdmin } from '../../../lib/supabase';
import { DEMAND_SUPPRESSION_MIN_BUYERS } from '../../../lib/qr-assistant';

// Admin-only builder demand dashboard (2026-11-26).
//
// ADMIN-ONLY by design: builders has no user_id/login and no FK to
// projects, and the only role in the system is admin — so until a
// builder auth/role model exists, this page stays under app/admin/ and
// is never exposed to builders. Aggregates only: recurring unmet
// searches by area / home type / beds / price range / deposit timing,
// split "no matching inventory" vs "inventory data incomplete". Searches
// vs unique buyers are labelled separately. Cells with fewer than 5
// unique buyers are suppressed (never shown). NO names, contact details,
// individual budgets, or raw conversations appear anywhere here.
// QR inquiries themselves live in app/admin/crm (leads source
// 'qr_assistant', campaign = qr-sign / qr-brochure).

interface SearchEvent {
  buyer_key: string | null;
  city: string | null;
  home_type: string | null;
  beds: number | null;
  price_min_cents: number | null;
  price_max_cents: number | null;
  deposit_timing: string | null;
  outcome: string;
  surface: string | null;
  created_at: string;
}

interface QuestionCount {
  builder: string;
  category: string;
  question_count: number;
  last_asked_at: string;
}

interface FlaggedItem {
  id: string;
  checklist_id: string;
  kind: string;
  label: string;
  question: string | null;
  created_at: string;
}

function aggregate(events: SearchEvent[]) {
  const byKey = new Map<string, { searches: number; buyers: Set<string>; label: string }>();
  const add = (label: string, e: SearchEvent) => {
    const cur = byKey.get(label) ?? { searches: 0, buyers: new Set<string>(), label };
    cur.searches += 1;
    if (e.buyer_key) cur.buyers.add(e.buyer_key);
    byKey.set(label, cur);
  };
  for (const e of events) {
    if (e.outcome === 'matched') continue; // demand dashboard = UNMET searches only
    add(`${e.city || 'Area not stated'} · ${e.outcome === 'no_matching_inventory' ? 'no matching inventory' : 'inventory data incomplete'}`, e);
    if (e.beds !== null) add(`${e.beds} bed · ${e.outcome}`, e);
    if (e.deposit_timing) add(`Deposit ${e.deposit_timing.replace(/_/g, ' ')} · ${e.outcome}`, e);
  }
  return [...byKey.values()].sort((a, b) => b.searches - a.searches);
}

export default function AdminDemandPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [events, setEvents] = useState<SearchEvent[]>([]);
  const [counts, setCounts] = useState<QuestionCount[]>([]);
  const [flagged, setFlagged] = useState<FlaggedItem[]>([]);

  const load = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { router.push('/admin/login?next=' + encodeURIComponent(window.location.pathname + window.location.search)); return; }
    const { data: { user } } = await supabase.auth.getUser();
    if (!isAdmin(user)) { setError('Admin role required.'); setLoading(false); return; }
    const [ev, qc, fl] = await Promise.all([
      supabase.from('search_events').select('*').order('created_at', { ascending: false }).limit(500),
      supabase.from('builder_question_counts').select('*').order('question_count', { ascending: false }),
      supabase.from('reservation_checklist_items').select('id, checklist_id, kind, label, question, created_at').eq('question_status', 'pending').order('created_at', { ascending: false }).limit(50),
    ]);
    if (ev.error) { setError(`Could not load search events: ${ev.error.message}`); setLoading(false); return; }
    setEvents((ev.data ?? []) as SearchEvent[]);
    setCounts((qc.data ?? []) as QuestionCount[]);
    setFlagged((fl.data ?? []) as FlaggedItem[]);
    setLoading(false);
  }, [router]);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return <main className="min-h-screen bg-[#060D36] flex items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-2 border-[#42E5F7]/30 border-t-[#42E5F7]" /></main>;
  }

  const rows = aggregate(events);
  const unmet = events.filter((e) => e.outcome !== 'matched');
  const uniqueBuyers = new Set(unmet.map((e) => e.buyer_key).filter(Boolean)).size;
  const suppressed = rows.filter((r) => r.buyers.size < DEMAND_SUPPRESSION_MIN_BUYERS).length;

  return (
    <main className="min-h-screen bg-[#060D36]">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <h1 className="type-h1 text-[28px] sm:text-[34px] text-[#FFFFFF] mb-2">Builder demand — admin only</h1>
        <p className="type-spec text-[14px] text-[#9A9CA8] leading-relaxed mb-2 max-w-3xl">
          Recurring unmet searches, aggregated. This page is admin-only: there is no builder
          login or builder role yet, so no builder sees this. Cells with fewer than{' '}
          {DEMAND_SUPPRESSION_MIN_BUYERS} unique buyers are suppressed.
        </p>
        <p className="type-spec text-[13px] text-[#9A9CA8] mb-8">
          QR inquiries are reviewed in <span className="text-white font-bold">Admin → CRM</span> (leads
          with source <span className="text-white font-bold">qr_assistant</span>, campaign qr-sign / qr-brochure).
        </p>
        {error && <p role="alert" className="type-spec text-[14px] text-[#FFB4A2] mb-4">{error}</p>}

        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 mb-6">
          <h2 className="type-spec text-[16px] font-bold text-[#FFFFFF] mb-3">Unmet searches</h2>
          <p data-testid="demand-totals" className="type-spec text-[14px] text-[#D9D9D9] mb-4">
            {unmet.length} unmet searches from {uniqueBuyers} unique buyers
            {' '}({events.filter((e) => e.outcome === 'no_matching_inventory').length} no matching inventory ·{' '}
            {events.filter((e) => e.outcome === 'inventory_incomplete').length} inventory data incomplete ·{' '}
            {events.filter((e) => e.outcome === 'matched').length} matched).
            {suppressed > 0 && ` ${suppressed} small cell${suppressed === 1 ? '' : 's'} suppressed (under ${DEMAND_SUPPRESSION_MIN_BUYERS} buyers).`}
          </p>
          {rows.length === 0 ? (
            <p className="type-spec text-[14px] text-[#9A9CA8]">No unmet searches recorded yet.</p>
          ) : (
            <ul className="space-y-2">
              {rows.map((r) => (
                <li key={r.label} data-testid="demand-row" className="type-spec text-[14px] text-[#D9D9D9] bg-[#060D36] border border-[#263C6D] rounded-2xl px-4 py-3">
                  {r.buyers.size < DEMAND_SUPPRESSION_MIN_BUYERS ? (
                    <>Suppressed — fewer than {DEMAND_SUPPRESSION_MIN_BUYERS} unique buyers in this cell.</>
                  ) : (
                    <>{r.label} — {r.searches} searches · {r.buyers.size} unique buyers</>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 mb-6">
          <h2 className="type-spec text-[16px] font-bold text-[#FFFFFF] mb-3">Recurring questions per builder</h2>
          {counts.length === 0 ? (
            <p className="type-spec text-[14px] text-[#9A9CA8]">No builder answers recorded yet.</p>
          ) : (
            <ul className="space-y-2">
              {counts.map((c, i) => (
                <li key={i} className="type-spec text-[14px] text-[#D9D9D9]">
                  {c.builder} — {c.category}: {c.question_count} question{c.question_count === 1 ? '' : 's'}
                  {c.last_asked_at ? ` (last ${c.last_asked_at.slice(0, 10)})` : ''}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6">
          <h2 className="type-spec text-[16px] font-bold text-[#FFFFFF] mb-3">Checklist questions flagged for Sam</h2>
          {flagged.length === 0 ? (
            <p className="type-spec text-[14px] text-[#9A9CA8]">No flagged checklist questions.</p>
          ) : (
            <ul className="space-y-2">
              {flagged.map((f) => (
                <li key={f.id} className="type-spec text-[14px] text-[#D9D9D9] bg-[#060D36] border border-[#263C6D] rounded-2xl px-4 py-3">
                  {f.kind}: {f.label} — &ldquo;{f.question}&rdquo;
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
