'use client';

import React, { useState, useRef, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import AuthHeaderSlot from '../components/AuthHeaderSlot';
import PropertyCard, { CardListing } from '../components/PropertyCard';
import CostCalculator from '../components/CostCalculator';
import VipModal from '../components/VipModal';
import ProjectCtaRow, { type ProjectCardData } from '../components/ProjectCtaRow';
import { supabase } from '../../lib/supabase';
import { compareUrl, normalizeCompareIds, routeIdForUuid } from '../../lib/project-resolver';
import { queueCompareNotice, compareAddedNoticeText } from '../../lib/compare-notice';
import {
  compareIdsOf,
  loadCompareEntries,
  toggleCompareEntry,
  writeCompareEntries,
} from '../../lib/compare-store';
import {
  readSavedIds,
  addSavedAcrossStores,
  removeSavedAcrossStores,
  canonicalSavedKey,
} from '../../lib/saved-homes';
import { classifyFindleGPTQuery } from '../../lib/search-tracking';
import { trackSearch } from '../components/trackSiteEvent';

interface Msg {
  role: 'user' | 'assistant';
  content: string;
  properties?: CardListing[];
  nextAction?: string;
}

interface Filters {
  city: string | null;
  maxPrice: number | null;
  minBeds: number | null;
  minBaths: number | null;
  minParking: number | null;
  propertyType: string | null;
  tenure: string | null;
  transit: boolean;
  accessibility: boolean;
  mustHaves: string[];
  // Remediation 2026-11-13 (§4): strict-matching constraints the API
  // round-trips — declared so the chips below can show and clear them.
  strict?: boolean;
  legalTenure?: string | null;
  priceBasis?: string | null;
}

// Adapt an /api/ask card to the shared CTA row's shape (Phase A).
// The row needs only the id (breakdown deep link) and title (VIP
// package); display fields the ask card doesn't carry stay null.
function ctaProject(p: CardListing): ProjectCardData {
  return {
    id: p.id,
    slug: p.link ? p.link.split('/projects/')[1] || '' : '',
    title: p.title,
    city: p.city,
    priceText: p.priceText,
    priceBasis: null,
    bedsText: null,
    sqftText: null,
    imageUrl: null,
    sellingStatus: null,
  };
}

// Leading $ number from a card price ("From $799,990", "$899,900").
// Null when no parseable price exists — never invent one.
function parseCardPrice(priceText: string): number | null {
  const m = priceText.replace(/,/g, '').match(/\$?\s*(\d{5,7})/);
  return m ? parseInt(m[1], 10) : null;
}

interface Chip {
  key: keyof Filters;
  value?: string; // for mustHaves: the single entry this chip removes
  label: string;
}

function chipsFor(f: Filters): Chip[] {
  const out: Chip[] = [];
  if (f.city) out.push({ key: 'city', label: `${f.city}` });
  if (f.maxPrice) out.push({ key: 'maxPrice', label: `Under $${f.maxPrice.toLocaleString('en-CA')}` });
  if (f.minBeds) out.push({ key: 'minBeds', label: `${f.minBeds}+ beds` });
  if (f.minBaths) out.push({ key: 'minBaths', label: `${f.minBaths}+ baths` });
  if (f.minParking) out.push({ key: 'minParking', label: `${f.minParking}+ parking` });
  if (f.propertyType) out.push({ key: 'propertyType', label: `${f.propertyType}` });
  if (f.tenure === 'resale') out.push({ key: 'tenure', label: 'Resale' });
  if (f.tenure === 'pre-con') out.push({ key: 'tenure', label: 'Pre-con' });
  if (f.tenure === 'rent') out.push({ key: 'tenure', label: 'Rental' });
  if (f.transit) out.push({ key: 'transit', label: 'Near transit' });
  if (f.accessibility) out.push({ key: 'accessibility', label: '♿ Accessible' });
  if (f.legalTenure === 'freehold') out.push({ key: 'legalTenure', label: 'Freehold' });
  if (f.priceBasis === 'net') out.push({ key: 'priceBasis', label: 'Net of HST rebate' });
  if (f.priceBasis === 'inclusive') out.push({ key: 'priceBasis', label: 'HST included' });
  if (f.priceBasis === 'exclusive') out.push({ key: 'priceBasis', label: 'Plus HST' });
  if (f.strict) out.push({ key: 'strict', label: 'Exact matches only' });
  for (const m of f.mustHaves || []) out.push({ key: 'mustHaves', value: m, label: `✓ ${m}` });
  return out;
}

const STARTERS = [
  'Find a three-bedroom home in Brampton under $900,000.',
  'Should I buy resale or pre-construction?',
  'What would this home really cost each month?',
  'Find a townhome near GO transit in Oakville.',
  'I need to sell my home before buying.',
  'Find commercial space for my business.',
];

export default function AskPage() {
  return (
    <div className="min-h-screen bg-[#060D36] text-[#FFFFFF]">
      {/* Remediation 2026-11-13 (W1): the page H1 and a useful intro
          live OUTSIDE the Suspense boundary. AskPageInner suspends on
          useSearchParams during prerender, so anything inside it —
          including the old header — never reached the server-rendered
          HTML: crawlers and first paint saw an empty navy page. This
          header/intro is static and contains no conversation content. */}
      {/* PR3: shared header comes from SiteChrome; no second sticky header. */}
      <section className="max-w-3xl mx-auto px-4 pt-6">
        {/* C4 (Phase C): keyword H1 + 150–300-word explainer. The header
            wordmark above is a div, not the H1. */}
        <h1 className="text-[26px] leading-tight font-bold text-[#FFFFFF] mb-4">
          FindleGPT: Ask Anything About Canada Pre-Construction Projects
        </h1>
        <div className="space-y-4 text-[15px] leading-relaxed text-[#D9D9D9]">
          <p>
            Findle Global is Canada&apos;s pre-construction marketplace, and FindleGPT
            is the fastest way to search it. Type a plain question — no
            filters, no jargon — and get an answer drawn from builder price lists
            and Findle&apos;s own project data. Ask about prices, floor plans,
            deposits, occupancy dates, or which cities have new launches coming up.
          </p>
          <p>
            Try questions like these: &ldquo;Find a three-bedroom townhome in
            Brampton under $900,000.&rdquo; &ldquo;What would this home really cost
            each month?&rdquo; &ldquo;Should I buy resale or pre-construction?&rdquo;
            You can also ask for strict matches only — say &ldquo;only exact
            matches&rdquo; and the tool will only show projects where the published
            listing proves every requirement.
          </p>
          <p>
            Answers are instant, and every match is labelled honestly. A project is
            a confirmed match only when the published listing proves it. Anything
            unproven is labelled a possible match. If a price, deposit or date has
            not been published, the tool says so instead of guessing.
          </p>
          <p>
            If you want the Sales Team to take it from here, use{' '}
            <a href="/talk-to-sam" className="text-[#FFFFFF] underline underline-offset-2">Talk to Sales Team</a>
            {' '}— a Sales Team follow-up goes through that request form, not this chat.
            And if you would rather browse than ask,{' '}
            <a href="/directory" className="text-[#FFFFFF] underline underline-offset-2">browse the project directory</a>
            {' '}to see every Canada-wide pre-construction project Findle tracks, then{' '}
            <a href="/compare" className="text-[#FFFFFF] underline underline-offset-2">compare up to three side by side</a>.
          </p>
          <p className="text-[13px] text-[#9A9CA8]">Last reviewed: December 19, 2026</p>
        </div>
      </section>
      <Suspense fallback={<div className="min-h-[40vh] bg-[#060D36]" />}>
        <AskPageInner />
      </Suspense>
    </div>
  );
}

function AskPageInner() {
  const searchParams = useSearchParams();
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: 'assistant',
      content:
        'Ask anything. Find your place. Know your next move.\n\nTry a starter below, or just type what you\u2019re looking for.',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState<Filters | null>(null);
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcPrice, setCalcPrice] = useState<number | undefined>(undefined);
  const [vipTitle, setVipTitle] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  // Compare tray: the ONE shared store (lib/compare-store, F02), max 3.
  // Demo cards are excluded: the resolver drops demo ids.
  const [compareIds, setCompareIds] = useState<string[]>([]);
  useEffect(() => {
    setCompareIds(compareIdsOf(loadCompareEntries()));
  }, []);
  const toggleCompare = (p: CardListing) => {
    if (p.demo) return;
    const routeId = routeIdForUuid(p.id);
    if (!routeId) return;
    setCompareIds((prev) => {
      const nextEntries = toggleCompareEntry(loadCompareEntries(), {
        id: routeId,
        title: p.title,
      });
      writeCompareEntries(nextEntries);
      const next = compareIdsOf(nextEntries);
      // Phase 3 defect fix round 2: same navigation-surviving toast as
      // the directory — the "Compare" link leaves for /compare, so the
      // toast is queued here and shown on arrival (see lib/compare-notice).
      if (!prev.includes(routeId) && next.length > prev.length) {
        queueCompareNotice(compareAddedNoticeText('project', next.length));
      }
      return next;
    });
  };
  const sentInitial = useRef(false);
  // Answer anchoring (Nov 24, 2026): the page used to scroll to the
  // very bottom on every message change, so a search threw the visitor
  // to the end of the page. Now, when a NEW assistant answer arrives,
  // the view anchors to the TOP of that answer block — the result for
  // what was searched stays in front of the visitor.
  const prevMsgCount = useRef(1);

  useEffect(() => {
    try {
      // Phase C (§14): saved state is shared across surfaces — read
      // both local stores (directory favourites + My Move records), so
      // a home saved on the directory shows as saved here.
      setSavedIds(readSavedIds(localStorage));
    } catch {}
    // Hero search passthrough (?q=...)
    const q = searchParams.get('q');
    if (q && !sentInitial.current) {
      sentInitial.current = true;
      send(q);
    }
  }, []);

  useEffect(() => {
    const lastIdx = messages.length - 1;
    const last = messages[lastIdx];
    const grew = messages.length > prevMsgCount.current;
    prevMsgCount.current = messages.length;
    if (!grew || !last || last.role !== 'assistant') return;
    const el = document.getElementById(`ask-answer-${lastIdx}`);
    if (el) {
      const top = el.getBoundingClientRect().top;
      // PR3: never yank the sticky shared header mid-screen; only
      // scroll when the answer starts below the fold.
      if (top > window.innerHeight * 0.6) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [messages]);

  const send = async (text?: string) => {
    const content = (text ?? input).trim();
    if (!content || loading) return;
    trackSearch({
      surface: 'ask_findlegpt',
      category: classifyFindleGPTQuery(content),
      query_length: content.length,
    });
    const next = [...messages, { role: 'user' as const, content }];
    setMessages(next);
    setInput('');
    setLoading(true);
    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: next.map((m) => ({ role: m.role, content: m.content })),
          filters,
        }),
      });
      const data = await res.json();
      if (data.filters) setFilters(data.filters);
      setMessages([
        ...next,
        {
          role: 'assistant',
          content: data.answer,
          properties: data.properties,
          nextAction: data.nextAction,
        },
      ]);
    } catch {
      setMessages([
        ...next,
        { role: 'assistant', content: 'Connection hiccup — please try again.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  // Re-run the last question against /api/ask with a changed filter set —
  // no new user bubble, just a fresh assistant answer.
  const research = async (nextFilters: Filters) => {
    if (loading || messages.length === 0) return;
    trackSearch({
      surface: 'ask_findlegpt',
      category: 'project_search',
      ...(nextFilters.city ? { city: nextFilters.city } : {}),
      ...(nextFilters.propertyType ? { type: nextFilters.propertyType } : {}),
      ...(nextFilters.minBeds ? { beds: nextFilters.minBeds } : {}),
      ...(nextFilters.maxPrice ? { max_price: nextFilters.maxPrice } : {}),
    });
    setLoading(true);
    try {
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: messages.map((m) => ({ role: m.role, content: m.content })),
          filters: nextFilters,
        }),
      });
      const data = await res.json();
      if (data.filters) setFilters(data.filters);
      setMessages([
        ...messages,
        {
          role: 'assistant',
          content: data.answer,
          properties: data.properties,
          nextAction: data.nextAction,
        },
      ]);
    } catch {
      setMessages([
        ...messages,
        { role: 'assistant', content: 'Connection hiccup — please try again.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const clearFilter = (chip: Chip) => {
    if (!filters) return;
    // Each chip carries its own key (and value for must-haves), so removing
    // one never clears a different filter — the old index-based mapping
    // removed the wrong filter whenever an earlier one was absent.
    const f: Filters = { ...filters };
    if (chip.key === 'mustHaves') {
      f.mustHaves = (filters.mustHaves || []).filter((m) => m !== chip.value);
    } else if (chip.key === 'transit' || chip.key === 'accessibility' || chip.key === 'strict') {
      (f as any)[chip.key] = false;
    } else {
      (f as any)[chip.key] = null;
    }
    setFilters(f);
    research(f);
  };

  const openCostFor = (p: CardListing) => {
    const price = parseCardPrice(p.priceText);
    if (price !== null) setCalcPrice(price);
    setCalcOpen(true);
  };

  const toggleSave = async (p: CardListing) => {
    const key = canonicalSavedKey(p.id);
    const isSaved = savedIds.has(key);
    const next = new Set(savedIds);
    if (isSaved) next.delete(key);
    else next.add(key);
    setSavedIds(next);
    try {
      // Phase C (§14): one shared save — both local stores, so the
      // directory, Ask Findle and My Move agree on saved state.
      if (isSaved) removeSavedAcrossStores(localStorage, p.id);
      else {
        addSavedAcrossStores(localStorage, {
          id: `local-${Date.now()}`,
          listing_id: p.id,
          listing_title: p.title,
          source: p.source,
          created_at: new Date().toISOString(),
        });
      }
      // Send the session token when signed in so the save hits the account
      // (server-side, RLS own-rows); guests keep the localStorage fallback.
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      try {
        const { data: session } = await supabase.auth.getSession();
        const token = session?.session?.access_token;
        if (token) headers['Authorization'] = `Bearer ${token}`;
      } catch {}
      await fetch('/api/save-home', {
        method: isSaved ? 'DELETE' : 'POST',
        headers,
        body: JSON.stringify({ listingId: p.id, title: p.title, source: p.source }),
      });
    } catch {}
  };

  return (
    <div className="bg-[#060D36] text-[#FFFFFF]">
      {/* Page header + H1 are server-rendered by AskPage above (W1) —
          this inner component suspends on useSearchParams, so nothing
          structural may live only in here. */}
      <main className="max-w-3xl mx-auto px-4 py-6 pb-56">
        {/* AI accuracy note */}
        <div className="rounded-2xl border border-[#466BA4] bg-[#141B52] px-4 py-3 mb-5 text-[13px] text-[#FFFFFF] leading-relaxed" role="note">
          FindleGPT uses AI and may be inaccurate. Verify pricing and incentives with a{' '}
          <a href="/talk-to-sam" className="font-bold text-[#FFFFFF] underline underline-offset-2">
            Findle Expert
          </a>
          . Don’t enter sensitive personal or financial information.{' '}
          <a href="/privacy" className="font-bold text-[#FFFFFF] underline underline-offset-2">
            Privacy Policy
          </a>
          <span className="block mt-1.5 text-[#D9D9D9]">
            Live results are Canada-wide pre-construction builder data. Resale and rentals are
            Ontario MLS® only and stay separate — browse them from the Resale and Rent doors.
          </span>
        </div>
        {/* Compare tray — same shared key as the directory. */}
        {compareIds.length > 0 && (
          <div className="mb-5 rounded-2xl border border-[#42E5F7]/50 bg-[#141B52] px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-[13px] font-bold text-[#FFFFFF]">
              {compareIds.length} project{compareIds.length > 1 ? 's' : ''} in your comparison
            </span>
            <a href={compareUrl(compareIds)} className="rounded-full bg-[#151C67] px-4 py-3 text-[13px] font-bold text-white hover:bg-[#060D36]">
              Help me choose →
            </a>
          </div>
        )}
        {/* Filter chips — tap to remove, re-runs the search */}
        {filters && chipsFor(filters).length > 0 && (
          <div className="flex flex-wrap gap-2 mb-4">
            {chipsFor(filters).map((chip) => (
              <button
                key={chip.key + (chip.value || '')}
                onClick={() => clearFilter(chip)}
                className="text-[12px] font-medium px-3 py-2 min-h-[44px] inline-flex items-center rounded-full bg-[#0E144E] border border-[#263C6D] text-[#D9D9D9] hover:border-red-400 shadow-sm"
                title="Tap to remove"
              >
                {chip.label} ✕
              </button>
            ))}
          </div>
        )}

        {/* Messages */}
        <div className="space-y-5">
          {messages.map((m, i) => (
            <div
              key={i}
              id={m.role === 'assistant' ? `ask-answer-${i}` : undefined}
              style={m.role === 'assistant' ? { scrollMarginTop: 150 } : undefined}
            >
              <div className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[90%] px-4 py-3 rounded-2xl text-[15px] leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#151C67] text-white font-medium'
                      : 'bg-[#0E144E] border border-[#263C6D] text-[#FFFFFF] shadow-sm'
                  }`}
                >
                  {m.content}
                </div>
              </div>
              {m.properties && m.properties.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                  {m.properties.map((p) => (
                    <div key={p.id} className="relative min-w-0">
                      <PropertyCard listing={p} />
                      <button
                        onClick={() => toggleSave(p)}
                        aria-label={savedIds.has(canonicalSavedKey(p.id)) ? 'Unsave' : 'Save'}
                        className={`absolute top-3 right-3 w-11 h-11 rounded-full flex items-center justify-center text-base transition-colors ${
                          savedIds.has(canonicalSavedKey(p.id))
                            ? 'bg-[#151C67] text-white'
                            : 'bg-[#0E144E]/90 text-[#9A9CA8] hover:text-[#FFFFFF] border border-[#263C6D]'
                        }`}
                      >
                        {savedIds.has(canonicalSavedKey(p.id)) ? '★' : '☆'}
                      </button>
                      {parseCardPrice(p.priceText) !== null && (
                        <button
                          onClick={() => openCostFor(p)}
                          className="mt-2 w-full text-[12px] font-bold px-3 py-3 min-h-[44px] rounded-full border border-[#263C6D] bg-[#0E144E] text-[#FFFFFF] hover:border-[#42E5F7] transition-colors shadow-sm"
                        >
                          Check costs
                        </button>
                      )}
                      {/* Phase A: the shared CTA row — VIP package +
                          full breakdown (Save lives on the star above).
                          Live projects only: demo samples have no VIP
                          package and no finance page to deep-link. */}
                      {!p.demo && (
                        <>
                          <ProjectCtaRow
                            project={ctaProject(p)}
                            hideSave
                            onVip={(proj) => setVipTitle(proj.title)}
                          />
                          <button
                            type="button"
                            onClick={() => toggleCompare(p)}
                            aria-pressed={compareIds.includes(routeIdForUuid(p.id) ?? '')}
                            data-testid={`ask-compare-${p.id}`}
                            className={`mt-2 w-full text-[12px] font-bold px-3 py-3 rounded-full border transition-colors ${
                              compareIds.includes(routeIdForUuid(p.id) ?? '')
                                ? 'border-[#42E5F7] bg-[#42E5F7] text-[#060D36]'
                                : 'border-[#263C6D] bg-[#0E144E] text-[#FFFFFF] hover:border-[#42E5F7]'
                            }`}
                          >
                            {compareIds.includes(routeIdForUuid(p.id) ?? '') ? '✓ Added to compare' : 'Compare'}
                          </button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {m.nextAction && (
                <div className="mt-2 ml-1 text-[12px] text-[#9A9CA8]">
                  → Next: {m.nextAction}
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="bg-[#0E144E] border border-[#263C6D] px-4 py-3 rounded-2xl text-[#D9D9D9] text-[14px] animate-pulse shadow-sm">
                Searching…
              </div>
            </div>
          )}
        </div>

        {/* Starters */}
        {messages.length <= 1 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-6">
            {STARTERS.map((s) => (
              <button
                key={s}
                onClick={() => send(s)}
                className="text-left text-[14px] px-4 py-3.5 rounded-2xl border border-[#263C6D] bg-[#0E144E] text-[#D9D9D9] hover:border-[#42E5F7] hover:text-[#FFFFFF] transition-colors shadow-sm"
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </main>

      {/* Input */}
      <div className="fixed bottom-0 left-0 right-0 bg-[#0E144E]/95 backdrop-blur border-t border-[#263C6D] p-4">
        <div className="max-w-3xl mx-auto flex gap-2 mb-2">
          <button
            onClick={() => setCalcOpen(true)}
            className="text-[12px] font-medium px-3.5 py-2 rounded-full border border-[#263C6D] text-[#D9D9D9] hover:border-[#42E5F7] hover:text-[#FFFFFF] transition-colors bg-[#0E144E]"
          >
            Check costs
          </button>
          <a
            href="/talk-to-sam"
            className="text-[12px] font-medium px-3.5 py-2 rounded-full border border-[#263C6D] text-[#D9D9D9] hover:border-[#42E5F7] hover:text-[#FFFFFF] transition-colors bg-[#0E144E]"
          >
            Talk to a Findle Expert
          </a>
        </div>
        <form
          onSubmit={(e) => { e.preventDefault(); send(); }}
          className="max-w-3xl mx-auto flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask FindleGPT about a home, neighbourhood, budget, or your next move…"
            className="flex-1 bg-[#060D36] border border-[#263C6D] rounded-2xl px-5 py-4 text-[16px] text-[#FFFFFF] outline-none focus:border-[#42E5F7] placeholder:text-[#9A9CA8]"
            aria-label="FindleGPT"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="px-6 rounded-2xl bg-[#151C67] hover:bg-[#060D36] disabled:opacity-40 text-white font-bold transition-colors"
            aria-label="Send"
          >
            ↑
          </button>
        </form>
        <p className="text-center text-[11px] text-[#9A9CA8] mt-2">
          Sam Sharma Realty · Century 21 Property Zone Realty Inc., Brokerage
        </p>
      </div>
      <CostCalculator open={calcOpen} onClose={() => setCalcOpen(false)} defaultPrice={calcPrice} />
      {vipTitle && (
        <VipModal open={!!vipTitle} onClose={() => setVipTitle(null)} projectTitle={vipTitle} />
      )}
    </div>
  );
}
