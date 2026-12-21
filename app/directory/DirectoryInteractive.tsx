'use client';

import { useState, useEffect, useRef, useMemo, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import VipModal from '../components/VipModal';
import SafeImage from '../components/SafeImage';
import { canonicalCitySlug } from '../../lib/city-slugs';
import { projectImageAlt } from '../../lib/project-image';
import ListingCard, { type ListingSummary } from '../components/ListingCard';
import { projectUrl } from '../../lib/project-url';
import { compareUrl } from '../../lib/project-resolver';
import { queueCompareNotice, compareAddedNoticeText } from '../../lib/compare-notice';
import {
  compareEntryKey,
  compareIdsOf,
  loadCompareEntries,
  toggleCompareEntry,
  writeCompareEntries,
} from '../../lib/compare-store';
import { mergeDirectoryParams } from '../../lib/project-matching';
import { placeholderLocalPath } from '../../lib/placeholder';
import { trackSearch } from '../components/trackSiteEvent';

export interface PossibleMatch {
  listing: DirectoryListing;
  /** Criteria the listing data does not verify (e.g. Bedrooms, Home type). */
  missing: string[];
}

export interface DirectoryListing extends ListingSummary {
  neighborhood?: string;
}

export interface SearchIndexEntry {
  title: string;
  slug: string | null;
  city: string;
}

type Suggestion =
  | { kind: 'project'; title: string; slug: string | null; city: string }
  | { kind: 'city'; city: string; count: number };

// One-tap filter chips (Nov 23, 2026 redesign): the values are the
// directory URL contract in lib/project-matching — the same type
// inference the AI uses, so a "Condos" chip and "condos" in Ask Findle
// mean the same thing.
const TYPE_CHIPS: { label: string; value: string }[] = [
  { label: 'All types', value: '' },
  { label: 'Condos', value: 'condo' },
  { label: 'Townhomes', value: 'town' },
  { label: 'Detached', value: 'detached' },
  { label: 'Semi-detached', value: 'semi' },
  { label: 'Stacked', value: 'stacked' },
  { label: 'Commercial', value: 'commercial' },
];

const BEDS_CHIPS: { label: string; value: string }[] = [
  { label: 'Any beds', value: '' },
  { label: '1+', value: '1' },
  { label: '2+', value: '2' },
  { label: '3+', value: '3' },
  { label: '4+', value: '4' },
  { label: '5+', value: '5' },
];

const PRICE_CHIPS: { label: string; min: string; max: string }[] = [
  { label: 'Any price', min: '', max: '' },
  { label: 'Under $500K', min: '', max: '500000' },
  { label: '$500–750K', min: '500000', max: '750000' },
  { label: '$750K–$1M', min: '750000', max: '1000000' },
  { label: '$1M+', min: '1000000', max: '' },
];

const SORT_OPTIONS: { label: string; value: string }[] = [
  { label: 'Newest first', value: 'newest' },
  { label: 'Price: low to high', value: 'price-asc' },
  { label: 'Price: high to low', value: 'price-desc' },
];

function titleCaseCity(city: string): string {
  return city
    .toLowerCase()
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const chipClass = (active: boolean) =>
  `shrink-0 min-h-[44px] px-4 rounded-full text-[13px] font-bold border transition-colors ${
    active
      ? 'bg-[#42E5F7] text-[#060D36] border-transparent'
      : 'bg-[#0E144E] text-[#D9D9D9] border-[#263C6D] hover:border-[#42E5F7]'
  }`;

export default function DirectoryInteractive({
  listings,
  featured,
  possibleMatches,
  hasActiveFilters,
  totalCount,
  cityOptions,
  cityCounts,
  searchIndex,
  stages,
  initialCity,
  initialStage,
  initialQuery,
  initialMaxPrice,
  initialMinPrice,
  initialBeds,
  initialType,
  initialSort,
}: {
  listings: DirectoryListing[];
  featured: DirectoryListing[];
  possibleMatches: PossibleMatch[];
  hasActiveFilters: boolean;
  totalCount: number;
  cityOptions: string[];
  cityCounts: Record<string, number>;
  searchIndex: SearchIndexEntry[];
  stages: string[];
  initialCity: string;
  initialStage: string;
  initialQuery: string;
  initialMaxPrice: number | null;
  initialMinPrice: number | null;
  initialBeds: number | null;
  initialType: string | null;
  initialSort: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [vipOpen, setVipOpen] = useState(false);
  const [vipProject, setVipProject] = useState('VIP General Registration — All Ontario Releases');
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  // Filters panel (Nov 23, 2026 simplification): closed by default —
  // presentation state only; the filters themselves live in the URL.
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Keep the input in sync when the user navigates (back button, pagination).
  useEffect(() => {
    setSearchQuery(initialQuery);
    setSuggestOpen(false);
    setActiveIdx(-1);
  }, [initialQuery]);

  useEffect(() => {
    if (searchParams.get('focus') === 'search') {
      setTimeout(() => {
        searchInputRef.current?.focus();
        searchInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 300);
    }
  }, [searchParams]);

  // S01 filter race: `useSearchParams()` is a snapshot from the last
  // committed render — it does not update between two rapid onChange
  // events. A pushParams that reads it directly therefore builds the
  // second navigation from stale params and drops the first change.
  // The fix chains every push off the last INTENDED params (this
  // queue), not the snapshot: rapid selections merge into each other.
  // Entries leave the queue as their navigation lands; a Back/Forward
  // to an unrelated URL empties it, so the next push starts from the
  // real URL again. The merge itself is the shared pure function in
  // lib/project-matching (T17 covers it).
  const pendingQueueRef = useRef<string[]>([]);
  useEffect(() => {
    const currentQs = searchParams.toString();
    const queue = pendingQueueRef.current;
    if (queue.length === 0) return;
    const landedAt = queue.indexOf(currentQs);
    if (landedAt >= 0) {
      // This navigation (and everything before it) has landed.
      pendingQueueRef.current = queue.slice(landedAt + 1);
    } else {
      // The URL moved somewhere no pending push aimed at (Back/Forward
      // or another navigation) — the queue is stale, drop it.
      pendingQueueRef.current = [];
    }
  }, [searchParams]);

  // B1 (Phase B): picking a city goes to its /cities/<slug> page, not a
  // /directory?city= URL. An active ?status= filter carries over (the city
  // page honours it); every other active filter means this is a combined
  // directory view, which keeps working here — the caller checks that.
  const goToCityPage = (cityName: string) => {
    trackSearch({ surface: 'directory', category: 'project_search', city: cityName, query: cityName });
    const status = searchParams.get('status');
    const norm = (status || '').trim().toLowerCase().replace(/\s+/g, '-');
    const keep = ['selling', 'coming-soon', 'registration', 'sold-out', 'on-hold', 'cancelled'].includes(norm)
      ? `?status=${norm}`
      : '';
    router.push(`/cities/${canonicalCitySlug(cityName)}${keep}`);
  };
  const hasNonCityFilters = () => {
    for (const key of searchParams.keys()) {
      const k = key.toLowerCase();
      if (k !== 'city' && k !== 'status' && k !== 'page' && searchParams.get(key)) return true;
    }
    return false;
  };

  const pushParams = (overrides: Record<string, string | null>) => {
    const queue = pendingQueueRef.current;
    const base =
      queue.length > 0
        ? Object.fromEntries(new URLSearchParams(queue[queue.length - 1]).entries())
        : Object.fromEntries(searchParams.entries());
    const qs = mergeDirectoryParams(base, overrides);
    // Exact directory search + resulting filters (consent-gated).
    // One event per user action: smart search, chips, sort, clear.
    const p = new URLSearchParams(qs);
    trackSearch({
      surface: 'directory',
      category: 'project_search',
      ...(p.get('q') ? { query: p.get('q') as string } : {}),
      ...(p.get('city') ? { city: p.get('city') as string } : {}),
      ...(p.get('type') ? { type: p.get('type') as string } : {}),
      ...(p.get('beds') ? { beds: Number(p.get('beds')) || (p.get('beds') as string) } : {}),
      ...(p.get('minPrice') ? { min_price: Number(p.get('minPrice')) || (p.get('minPrice') as string) } : {}),
      ...(p.get('maxPrice') ? { max_price: Number(p.get('maxPrice')) || (p.get('maxPrice') as string) } : {}),
      ...(p.get('status') ? { status: p.get('status') as string } : {}),
      ...(p.get('developer') ? { developer: p.get('developer') as string } : {}),
      ...(p.get('sort') ? { sort: p.get('sort') as string } : {}),
    });
    pendingQueueRef.current = [...queue, qs];
    router.push(`${pathname}${qs ? `?${qs}` : ''}`);
  };

  // Autocomplete (Nov 23, 2026): instant, local — project titles and
  // city names from the listings data the server already sent. Shown
  // only while the visitor is typing a NEW query (once a search has
  // landed, the input mirrors the URL and the dropdown stays shut).
  const suggestions: Suggestion[] = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (query.length < 2 || query === initialQuery.trim().toLowerCase()) return [];
    const out: Suggestion[] = [];
    const seenCities = new Set<string>();
    for (const [cityKey, count] of Object.entries(cityCounts)) {
      if (cityKey.toLowerCase().includes(query) && !seenCities.has(cityKey)) {
        seenCities.add(cityKey);
        out.push({ kind: 'city', city: titleCaseCity(cityKey), count });
      }
    }
    const citySuggestions = out.slice(0, 3);
    const projects: Suggestion[] = searchIndex
      .filter((e) => e.title.toLowerCase().includes(query))
      .slice(0, 6)
      .map((e) => ({ kind: 'project' as const, title: e.title, slug: e.slug, city: e.city }));
    return [...projects, ...citySuggestions];
  }, [searchQuery, initialQuery, cityCounts, searchIndex]);

  useEffect(() => {
    setSuggestOpen(suggestions.length > 0);
    setActiveIdx(-1);
  }, [suggestions]);

  const chooseSuggestion = (s: Suggestion) => {
    setSuggestOpen(false);
    setActiveIdx(-1);
    if (s.kind === 'project') {
      if (s.slug) {
        trackSearch({
          surface: 'directory', category: 'project_search',
          query: s.title, city: s.city, suggestion_kind: 'project',
        });
        router.push(projectUrl({ slug: s.slug, id: '' }));
      } else {
        setSearchQuery(s.title);
        pushParams({ q: s.title });
      }
    } else {
      // B1: selecting a city goes to its city page (combined views with
      // other filters active stay on the directory instead).
      setSearchQuery('');
      if (hasNonCityFilters()) pushParams({ city: s.city.toLowerCase(), q: null });
      else goToCityPage(s.city);
    }
  };

  // Smart search: AI-parse the query, then navigate with the parsed
  // filters in the URL (falls back to plain text search if parsing
  // fails). Runs on Enter / the Search button — typing alone now
  // drives the autocomplete instead of navigating mid-keystroke.
  const [brainChips, setBrainChips] = useState<{key:string;label:string;param:string|null}[]>([]);
  const runSmartSearch = async (raw: string) => {
    const query = raw.trim();
    setSuggestOpen(false);
    if (!query) return;
    try {
      const res = await fetch('/api/parse-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, prior: {
          city: searchParams.get('city'), maxPrice: Number(searchParams.get('maxPrice')) || null,
          minBeds: Number(searchParams.get('beds')) || null, propertyType: searchParams.get('type'),
        } }),
      });
      const data = await res.json();
      if (Array.isArray(data.chips)) setBrainChips(data.chips);
      const f = data.filters;
      if (f) {
        pushParams({
          q: query,
          city: f.city ? String(f.city).toLowerCase() : null,
          maxPrice: f.maxPrice ? String(f.maxPrice) : null,
          beds: f.bedrooms ? String(f.bedrooms) : null,
          type: f.type ? String(f.type) : null,
          status: Array.isArray(f.sellingStatus)
            ? String(f.sellingStatus[0] || '').toLowerCase().replace(/ /g, '-') || null
            : f.sellingStatus
              ? String(f.sellingStatus).toLowerCase().replace(/ /g, '-')
              : null,
          developer: f.developer ? String(f.developer) : null,
        });
        return;
      }
    } catch {}
    pushParams({ q: query });
  };

  const onSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && suggestions.length > 0) {
      e.preventDefault();
      setSuggestOpen(true);
      setActiveIdx((i) => (i + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp' && suggestions.length > 0) {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (suggestOpen && activeIdx >= 0 && suggestions[activeIdx]) {
        chooseSuggestion(suggestions[activeIdx]);
      } else {
        void runSmartSearch(searchQuery);
      }
    } else if (e.key === 'Escape') {
      setSuggestOpen(false);
      setActiveIdx(-1);
    }
  };

  const clearAll = () => {
    setSearchQuery('');
    setSuggestOpen(false);
    pushParams({
      city: null, minPrice: null, maxPrice: null, beds: null, type: null,
      status: null, developer: null, q: null, sort: null,
    });
  };

  // Compare tray (max 3)
  const [compareIds, setCompareIds] = useState<string[]>([]);
  useEffect(() => {
    setCompareIds(compareIdsOf(loadCompareEntries()));
  }, []);
  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      const nextEntries = toggleCompareEntry(loadCompareEntries(), { id });
      writeCompareEntries(nextEntries);
      const next = compareIdsOf(nextEntries);
      // Phase 3 defect fix round 2: ticking adds to the tray, but the
      // "Compare (n)" link then navigates to /compare — an in-page toast
      // could never survive that. Queue it so /compare shows it on
      // arrival. Queuing inside the updater follows the existing
      // localStorage pattern here and is idempotent (same text twice).
      if (!prev.includes(id) && next.length > prev.length) {
        queueCompareNotice(compareAddedNoticeText('project', next.length));
      }
      return next;
    });
  };

  const openEnquire = (listing: ListingSummary) => {
    setVipProject(listing.title);
    setVipOpen(true);
  };

  const selectedCity = initialCity;
  const selectedStage = initialStage;
  const bedsValue = initialBeds ? String(initialBeds) : '';
  const typeValue = initialType || '';
  const minPriceValue = initialMinPrice ? String(initialMinPrice) : '';
  const maxPriceValue = initialMaxPrice ? String(initialMaxPrice) : '';
  const showClearAll = hasActiveFilters || initialSort !== 'newest';

  // Filters-button badge: one count per active filter group inside the
  // panel (city, home type, beds, price, status, builder). The search
  // text sits in the search bar and the sort has its own control, so
  // neither counts toward the badge.
  const activeFilterCount =
    (selectedCity !== 'ALL' ? 1 : 0) +
    (typeValue ? 1 : 0) +
    (bedsValue ? 1 : 0) +
    (minPriceValue || maxPriceValue ? 1 : 0) +
    (selectedStage !== 'ALL' ? 1 : 0) +
    (searchParams.get('developer') ? 1 : 0);

  // Broaden-the-search options for the no-match state: each link drops
  // exactly ONE active filter (or all of them). Buyer limits are never
  // changed silently — every option is an explicit choice.
  const broadenOptions: { label: string; href: string }[] = (() => {
    const sp = searchParams;
    const opts: { label: string; href: string }[] = [];
    const without = (keys: string[]) => {
      const ps = new URLSearchParams(sp.toString());
      for (const k of keys) ps.delete(k);
      ps.delete('page');
      const qs = ps.toString();
      return `/directory${qs ? `?${qs}` : ''}`;
    };
    if (sp.get('maxPrice') || sp.get('minPrice')) opts.push({ label: 'Show any price', href: without(['maxPrice', 'minPrice']) });
    if (sp.get('beds')) opts.push({ label: 'Show any bedroom count', href: without(['beds']) });
    if (sp.get('type')) opts.push({ label: 'Show any home type', href: without(['type']) });
    if (sp.get('city')) opts.push({ label: 'Search all cities', href: without(['city']) });
    if (sp.get('status')) opts.push({ label: 'Show every status', href: without(['status']) });
    if (sp.get('q')) opts.push({ label: 'Drop the text search', href: without(['q']) });
    if (sp.get('developer')) opts.push({ label: 'Show every builder', href: without(['developer']) });
    opts.push({ label: 'Clear all filters', href: '/directory' });
    return opts;
  })();

  // "Let builders find me" entry: carry the active filters into the
  // brief as prefilled, editable criteria (city, price ceiling, beds,
  // home type). The brief is search-level, not per-project — no per-card
  // CTA. Shown in the zero-result card and, quietly, under the count
  // when only 1–3 projects confirmed-match.
  const briefHref = (() => {
    const ps = new URLSearchParams();
    if (selectedCity !== 'ALL') ps.set('city', selectedCity);
    if (maxPriceValue) ps.set('maxPrice', maxPriceValue);
    if (bedsValue) ps.set('beds', bedsValue);
    if (typeValue) ps.set('type', typeValue);
    const qs = ps.toString();
    return `/briefs/new${qs ? `?${qs}` : ''}`;
  })();

  return (
    <>
      {/* Sticky find bar (Nov 23, 2026, simplified at Sam's request):
          ONE search bar, ONE slim row with Filters + Sort, and nothing
          else above the grid. The filter chips live in a collapsible
          panel that is closed by default. */}
      <div className="sticky top-0 z-30 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 py-3 bg-[#060D36]/95 backdrop-blur-md mb-6">
        <div className="relative">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search a project, builder, or city…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={onSearchKeyDown}
                onFocus={() => { if (suggestions.length > 0) setSuggestOpen(true); }}
                onBlur={() => setTimeout(() => setSuggestOpen(false), 150)}
                className="w-full min-h-[52px] rounded-xl border border-[#263C6D] bg-[#0E144E] px-4 py-3 text-[16px] text-[#FFFFFF] outline-none placeholder:text-[#9A9CA8] focus:border-[#42E5F7] transition-colors"
                aria-label="Search listings"
                role="combobox"
                aria-expanded={suggestOpen}
                aria-controls="directory-suggestions"
                aria-activedescendant={activeIdx >= 0 ? `directory-suggestion-${activeIdx}` : undefined}
                autoComplete="off"
              />
              {suggestOpen && suggestions.length > 0 && (
                <ul
                  id="directory-suggestions"
                  role="listbox"
                  className="absolute left-0 right-0 top-full mt-2 z-40 rounded-xl border border-[#263C6D] bg-[#0E144E] shadow-2xl overflow-hidden"
                >
                  {suggestions.map((s, i) => (
                    <li key={s.kind === 'project' ? `p-${s.slug || s.title}` : `c-${s.city}`} role="option" id={`directory-suggestion-${i}`} aria-selected={i === activeIdx}>
                      <button
                        type="button"
                        onMouseDown={(e) => { e.preventDefault(); chooseSuggestion(s); }}
                        onMouseEnter={() => setActiveIdx(i)}
                        className={`w-full text-left px-4 py-3 min-h-[48px] flex items-center justify-between gap-3 transition-colors ${
                          i === activeIdx ? 'bg-[#151C67]' : 'bg-transparent'
                        }`}
                      >
                        {s.kind === 'project' ? (
                          <>
                            <span className="min-w-0">
                              <span className="block font-bold text-[14px] text-[#FFFFFF] truncate">{s.title}</span>
                              <span className="block type-spec text-[12px] text-[#9A9CA8]">{s.city}</span>
                            </span>
                            <span className="shrink-0 text-[11px] font-bold text-[#42E5F7]">PROJECT →</span>
                          </>
                        ) : (
                          <>
                            <span className="font-bold text-[14px] text-[#FFFFFF]">Projects in {s.city}</span>
                            <span className="shrink-0 type-spec text-[12px] text-[#9A9CA8]">{s.count} projects</span>
                          </>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button
              type="button"
              onClick={() => void runSmartSearch(searchQuery)}
              className="shrink-0 min-h-[52px] rounded-xl bg-[#42E5F7] hover:bg-[#7DEEF9] px-5 sm:px-7 text-[#060D36] font-bold text-[15px] transition-colors"
            >
              Search
            </button>
          </div>
        </div>

        {/* Slim control row: Filters (with an active-filter count) and
            Sort. Nothing else. */}
        {brainChips.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-3" aria-label="Recognized search">
            {brainChips.map((c) => (
              <span key={c.key} className="inline-flex items-center gap-1 rounded-full bg-[#42E5F7]/15 text-[#42E5F7] px-3 py-1 text-xs font-semibold">
                {c.label}
                {c.param && <button type="button" aria-label={`Remove ${c.label}`} className="min-w-[24px] min-h-[24px]" onClick={() => { setBrainChips((prev)=>prev.filter((x)=>x.key!==c.key)); pushParams({ [c.param as string]: null }); }}>×</button>}
              </span>
            ))}
            {['Make it cheaper','Remove condos','Add finished basement'].map((r)=>(
              <button key={r} type="button" className="rounded-full border border-[#263C6D] text-white px-3 py-1 text-xs min-h-[32px]" onClick={()=>void runSmartSearch(r)}>{r}</button>
            ))}
          </div>
        )}
        <div className="mt-2.5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFiltersOpen((o) => !o)}
            aria-expanded={filtersOpen}
            aria-controls="directory-filters"
            className="shrink-0 min-h-[44px] px-4 rounded-full text-[13px] font-bold border border-[#263C6D] bg-[#0E144E] text-[#FFFFFF] hover:border-[#42E5F7] transition-colors"
          >
            Filters{activeFilterCount > 0 ? ` · ${activeFilterCount}` : ''}{' '}
            <span aria-hidden="true">{filtersOpen ? '▴' : '▾'}</span>
          </button>
          <select
            value={initialSort}
            onChange={(e) => pushParams({ sort: e.target.value === 'newest' ? null : e.target.value })}
            className="ml-auto min-h-[44px] rounded-full border border-[#263C6D] bg-[#0E144E] px-4 py-2 text-[13px] font-bold text-[#FFFFFF] outline-none focus:border-[#42E5F7] cursor-pointer"
            aria-label="Sort results"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        {/* Filters panel — closed by default, pure presentation state.
            Closing it never clears a filter; the badge on the Filters
            button is what communicates active filters while it is shut.
            Every control inside still writes to the URL exactly as
            before, so filtered views stay shareable and crawlable. */}
        {filtersOpen && (
          <div
            id="directory-filters"
            className="mt-3 rounded-2xl border border-[#263C6D] bg-[#0E144E] p-4 sm:p-5 space-y-5"
          >
            <div>
              <div className="type-spec text-[12px] text-[#9A9CA8] mb-2">City</div>
              <select
                value={selectedCity}
                onChange={(e) => {
                  if (e.target.value === 'ALL') pushParams({ city: null });
                  else if (hasNonCityFilters()) pushParams({ city: e.target.value.toLowerCase() });
                  else goToCityPage(e.target.value);
                }}
                className="min-h-[44px] w-full sm:max-w-[280px] rounded-full border border-[#263C6D] bg-[#060D36] px-4 py-2.5 text-[13px] font-bold text-[#FFFFFF] outline-none focus:border-[#42E5F7] cursor-pointer"
                aria-label="Filter by city"
              >
                {cityOptions.map((city) => (
                  <option key={city} value={city}>
                    {city === 'ALL'
                      ? 'All cities'
                      : `${titleCaseCity(city)}${cityCounts[city] ? ` (${cityCounts[city]})` : ''}`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="type-spec text-[12px] text-[#9A9CA8] mb-2">Home type</div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by home type">
                {TYPE_CHIPS.map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    onClick={() => pushParams({ type: c.value || null })}
                    className={chipClass(typeValue === c.value)}
                    aria-pressed={typeValue === c.value}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="type-spec text-[12px] text-[#9A9CA8] mb-2">Bedrooms</div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by bedrooms">
                {BEDS_CHIPS.map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    onClick={() => pushParams({ beds: c.value || null })}
                    className={chipClass(bedsValue === c.value)}
                    aria-pressed={bedsValue === c.value}
                  >
                    {c.value ? `${c.label} beds` : c.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="type-spec text-[12px] text-[#9A9CA8] mb-2">Price</div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by price">
                {PRICE_CHIPS.map((c) => {
                  const active = minPriceValue === c.min && maxPriceValue === c.max;
                  return (
                    <button
                      key={c.label}
                      type="button"
                      onClick={() => pushParams({ minPrice: c.min || null, maxPrice: c.max || null })}
                      className={chipClass(active)}
                      aria-pressed={active}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="type-spec text-[12px] text-[#9A9CA8] mb-2">Status</div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
                {stages.map((stage) => (
                  <button
                    key={stage}
                    type="button"
                    onClick={() => pushParams({ status: stage === 'ALL' ? null : stage.toLowerCase().replace(/ /g, '-') })}
                    className={`px-3 min-h-[44px] py-2.5 rounded-full text-[12px] font-bold border transition-all ${
                      selectedStage === stage
                        ? 'bg-[#151C67] text-white border-transparent'
                        : 'bg-[#060D36] text-[#D9D9D9] border-[#263C6D] hover:border-[#42E5F7]'
                    }`}
                    aria-pressed={selectedStage === stage}
                  >
                    {stage === 'ALL' ? 'All statuses' : stage === 'COMING SOON' ? 'Coming soon' : stage.charAt(0) + stage.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>
            </div>

            {showClearAll && (
              <div className="pt-4 border-t border-[#263C6D]">
                <button
                  type="button"
                  onClick={clearAll}
                  className="min-h-[44px] px-4 rounded-full text-[13px] font-bold border border-[#F2C14E] text-[#F2C14E] bg-transparent hover:bg-[#F2C14E] hover:text-[#060D36] transition-colors"
                >
                  Clear all filters ✕
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* VIP banner */}
      <section className="mb-10 rounded-2xl bg-[#151C67] p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
        <div>
          <div className="type-caption text-[#42E5F7] mb-2">VIP Access</div>
          <h2 className="type-h3 text-[22px] text-white">
            Floor plans &amp; pricing before the public
          </h2>
          <p className="type-body text-[14px] text-white/70 mt-2 max-w-xl">
            Join the VIP list for early access to new releases, platinum pricing and
            builder incentives across Ontario.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setVipProject('VIP General Registration — All Ontario Releases');
            setVipOpen(true);
          }}
          className="shrink-0 rounded-full bg-[#42E5F7] hover:bg-[#7DEEF9] px-8 py-3.5 text-[#060D36] font-bold text-[14px] transition-colors"
        >
          Get VIP Access
        </button>
      </section>

      <VipModal open={vipOpen} onClose={() => setVipOpen(false)} projectTitle={vipProject} />

      {/* Featured strip — server-filtered (S01): every card here
          confirms the active filters. With no active filters this is
          the usual featured strip. */}
      {featured.length > 0 && (
        <section className="mb-12">
          <div className="type-caption text-[#FFFFFF] mb-4">
            Featured{hasActiveFilters ? ' — matches your filters' : ''}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {featured.map((f) => (
              <Link
                key={`featured-${f.id}`}
                href={projectUrl(f)}
                className="group flex flex-col sm:flex-row bg-[#0E144E] border border-[#263C6D] rounded-2xl overflow-hidden card-lift"
              >
                <div className="relative sm:w-2/5 aspect-[16/10] sm:aspect-auto overflow-hidden img-zoom bg-[#0E144E]">
                  <SafeImage
                    src={f.image_url || placeholderLocalPath(f.selling_status)}
                    alt={projectImageAlt({ title: f.title, city: f.city, developer: f.developer })}
                    className="h-full w-full object-cover"
                    fallbackSrc={placeholderLocalPath(f.selling_status)}
                  />
                </div>
                <div className="flex-1 p-6 flex flex-col justify-center">
                  <div className="type-caption text-[#FFFFFF] mb-2">{f.developer}</div>
                  <h3 className="type-h3 text-[20px] text-[#FFFFFF] group-hover:text-[#FFFFFF] transition-colors line-clamp-2">
                    {f.title}
                  </h3>
                  <p className="type-spec text-[13px] text-[#9A9CA8] mt-1.5">
                    {f.city}
                  </p>
                  <div className="type-price text-[22px] text-[#FFFFFF] mt-3">
                    {f.price_text}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Result count — one small muted line, live from the server
          render for the current URL filters. Counts the confirmed
          result set only; possible matches carry their own labelled
          section below and are never folded into this number. */}
      <div className="flex items-center justify-between mb-6">
        <p className="type-spec text-[13px] text-[#9A9CA8]">
          {totalCount} {totalCount === 1 ? 'project' : 'projects'}
          {selectedCity !== 'ALL' ? ` in ${titleCaseCity(selectedCity)}` : ''}
        </p>
        {compareIds.length > 0 && (
          <Link
            href={compareUrl(compareIds)}
            className="inline-flex items-center rounded-full bg-[#151C67] text-white px-5 py-2.5 min-h-[44px] text-[13px] font-bold hover:bg-[#151C67] transition-colors"
          >
            Compare ({compareIds.length})
          </Link>
        )}
      </div>

      {/* Few-match entry (1–3 confirmed): let builders find the buyer
          instead of broadening the search. */}
      {totalCount >= 1 && totalCount <= 3 && listings.length > 0 && (
        <p className="type-body text-[14px] text-[#D9D9D9] -mt-3 mb-6">
          Only {totalCount} confirmed {totalCount === 1 ? 'match' : 'matches'} —{' '}
          <Link href={briefHref} data-testid="lbfm-entry-few" className="underline text-[#42E5F7] font-bold">
            let builders find me
          </Link>{' '}
          with a brief based on this search.
        </p>
      )}

      {/* Grid */}
      {listings.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {listings.map((property) => (
            <div key={property.id} className="relative">
              <ListingCard
                listing={property}
                onEnquire={openEnquire}
                compareChecked={compareIds.some((cid) => compareEntryKey(cid) === compareEntryKey(property.id))}
                onToggleCompare={() => toggleCompare(property.id)}
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="border border-dashed border-[#263C6D] rounded-2xl p-10 sm:p-16 text-center bg-[#0E144E]">
          <div className="type-h3 text-[20px] text-[#FFFFFF] mb-2">No projects match your search yet</div>
          <p className="type-body text-[14px] text-[#D9D9D9] max-w-xl mx-auto">
            Nothing confirmed matches all of your filters right now. Your limits have not been
            changed — pick one option below only if you want to broaden the search yourself.
          </p>
          <div className="flex flex-wrap justify-center gap-2 mt-6">
            {broadenOptions.map((o) => (
              <Link
                key={o.label}
                href={o.href}
                className="rounded-full border border-[#466BA4] px-5 py-2.5 text-[13px] font-bold text-[#FFFFFF] hover:bg-[#151C67] hover:text-white transition-colors"
              >
                {o.label}
              </Link>
            ))}
          </div>
          <p className="type-body text-[13px] text-[#9A9CA8] mt-6 max-w-xl mx-auto">
            Starting prices are project-level — even for a matching project, the price of an
            exact layout still needs verification with the builder before it counts as within budget.
          </p>
          <div className="mt-6">
            <Link
              href={briefHref}
              data-testid="lbfm-entry-zero"
              className="inline-flex items-center rounded-full bg-[#151C67] text-white px-6 py-3 min-h-[48px] text-[14px] font-bold hover:bg-[#060D36] transition-colors"
            >
              Let builders find me
            </Link>
            <p className="type-body text-[13px] text-[#9A9CA8] mt-3 max-w-xl mx-auto">
              Describe the home you want — builders bring you a specific unit, price and deposit
              schedule. Your search filters carry over as a starting point you can edit.
            </p>
          </div>
        </div>
      )}

      {/* Possible matches — rows that pass every known criterion but
          have an unknown bedroom count, price or home type. Labelled,
          separated from the match count, and never called a match. */}
      {possibleMatches.length > 0 && (
        <section className="mt-12" aria-label="Possible matches — not yet verified">
          <h2 className="type-h3 text-[18px] text-[#FFFFFF] mb-2">
            Possible matches — check with the builder
          </h2>
          <p className="type-body text-[13px] text-[#D9D9D9] mb-5 max-w-2xl">
            These pass everything we could verify, but {possibleMatches.length === 1 ? 'its' : 'their'} bedrooms,
            price or home type is not published — so {possibleMatches.length === 1 ? 'it is' : 'they are'} not
            counted above and not called a match. Ask the builder before treating one as within budget.
          </p>
          <div className="space-y-3">
            {possibleMatches.map(({ listing, missing }) => (
              <Link
                key={`possible-${listing.id}`}
                href={projectUrl(listing)}
                className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 bg-[#0E144E] border border-dashed border-[#42E5F7] rounded-2xl p-4 sm:p-5 hover:border-[#466BA4] transition-colors"
              >
                <div className="relative w-full sm:w-32 aspect-[16/10] sm:aspect-auto sm:h-20 overflow-hidden rounded-xl bg-[#0E144E] shrink-0">
                  <SafeImage src={listing.image_url || placeholderLocalPath(listing.selling_status)} alt={projectImageAlt({ title: listing.title, city: listing.city, developer: listing.developer })} className="h-full w-full object-cover" fallbackSrc={placeholderLocalPath(listing.selling_status)} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[15px] text-[#FFFFFF] truncate">{listing.title}</div>
                  <div className="type-spec text-[13px] text-[#9A9CA8] mt-0.5">
                    {listing.city} · {listing.developer} · {listing.price_text}
                  </div>
                  <div className="text-[12px] text-[#F2C14E] font-semibold mt-1.5">
                    Not verified yet: {missing.join(', ').toLowerCase()}
                  </div>
                </div>
                <span className="text-[13px] font-bold text-[#FFFFFF] shrink-0">View home →</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Compare floating bar */}
      {compareIds.length > 0 && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40">
          <Link
            href={compareUrl(compareIds)}
            className="flex items-center gap-3 rounded-full bg-[#151C67] text-white pl-5 pr-2 py-2 shadow-xl"
          >
            <span className="text-[13px] font-bold">
              Compare {compareIds.length} project{compareIds.length > 1 ? 's' : ''}
            </span>
            <span className="rounded-full bg-[#151C67] px-4 py-2 text-[13px] font-bold text-white">
              View →
            </span>
          </Link>
        </div>
      )}
    </>
  );
}
