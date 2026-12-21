// Futuristic White — Prompt 2 (Projects listing), client shell.
// Server-rendered data arrives as props; this component owns the nav,
// hero search, sticky filter bar, card grid / map view, save + compare
// state (local only — no account sync on this page) and the footer.
// Every filter change writes the URL (?q&city&status&minPrice&maxPrice
// &beds&type&developer&sort&occ&deposit&view&page) so views are
// shareable; the server re-renders the filtered rows.
'use client';

import SharedNav from '../components/SharedNav';
import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import NpMapLoading from './NpMapLoading';
import FwFooterSocial from '../components/FwFooterSocial';
import { mergeDirectoryParams } from '../../lib/project-matching';
import { compareUrl } from '../../lib/project-resolver';
import {
  clearCompareEntries,
  compareEntryKey,
  loadCompareEntries,
  toggleCompareEntry,
  writeCompareEntries,
  type CompareEntry,
} from '../../lib/compare-store';
import { haversineKm } from '../../lib/geo';
import { addSavedAcrossStores, canonicalSavedKey, readSavedIds, removeSavedAcrossStores } from '../../lib/saved-homes';
import { splitPriceRows } from '../../lib/ux-labels';
import type { FuturisticNewProjectsProps, NpProject } from './types';

// The map is client-only (MapLibre touches window/document at import
// and at construction): load it with ssr:false so the server render
// never evaluates it. The loading fallback keeps the map box from
// ever reading as an empty grey rectangle while the (1.1 MB) chunk
// downloads — map-paint fix, Nov 29.
const NpMap = dynamic(() => import('./NpMap'), {
  ssr: false,
  loading: () => <NpMapLoading />,
});

const PRICE_CHIPS: { value: string; label: string; min: string | null; max: string | null }[] = [
  { value: '', label: 'Any price', min: null, max: null },
  { value: 'under500', label: 'Under $500K', min: null, max: '500000' },
  { value: '500-750', label: '$500–750K', min: '500000', max: '750000' },
  { value: '750-1000', label: '$750K–1M', min: '750000', max: '1000000' },
  { value: '1000plus', label: '$1M+', min: '1000000', max: null },
];

const TYPE_CHIPS = [
  { value: '', label: 'Any home type' },
  { value: 'condo', label: 'Condo' },
  { value: 'town', label: 'Townhome' },
  { value: 'detached', label: 'Detached' },
  { value: 'semi', label: 'Semi' },
];

function formatDistanceKm(km: number): string {
  return `${km < 10 ? km.toFixed(1) : String(Math.round(km))} km away`;
}

function titleCaseCity(city: string): string {
  return city
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function priceChipValue(minPrice: string, maxPrice: string): string {
  const hit = PRICE_CHIPS.find((c) => (c.min ?? '') === minPrice && (c.max ?? '') === maxPrice);
  if (hit) return hit.value;
  // A budget from intent parsing / structured URL (e.g. under $900K)
  // matches no chip — show it as its own option instead of silently
  // reading "Any price" while results are budget-filtered.
  return minPrice || maxPrice ? 'custom' : '';
}

function customPriceLabel(minPrice: string, maxPrice: string): string {
  const fmt = (v: string) => `$${Math.round(Number(v) / 1000)}K`;
  if (minPrice && maxPrice) return `${fmt(minPrice)}–${fmt(maxPrice)}`;
  if (maxPrice) return `Under ${fmt(maxPrice)}`;
  return `${fmt(minPrice)}+`;
}

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function ProjectCard({
  project,
  saved,
  onToggleSave,
  compared,
  compareDisabled,
  onToggleCompare,
  hasPin,
  onShowOnMap,
  onHoverPin,
}: {
  project: NpProject;
  saved: boolean;
  onToggleSave: () => void;
  compared: boolean;
  compareDisabled: boolean;
  onToggleCompare: () => void;
  hasPin: boolean;
  onShowOnMap: () => void;
  onHoverPin: (slug: string | null) => void;
}) {
  const specs = [project.bedsLabel, project.sqftLabel].filter(Boolean).join(' · ');
  return (
    <article
      className="np-card np-glass"
      onMouseEnter={() => {
        if (hasPin && project.slug) onHoverPin(project.slug);
      }}
      onMouseLeave={() => {
        if (hasPin) onHoverPin(null);
      }}
    >
      <a
        href={project.projectUrl}
        className="np-card-img"
        aria-label={`${project.title} — view details`}
        tabIndex={-1}
      >
        {project.imageUrl ? (
          <img decoding="async" src={project.imageUrl} alt={`${project.title} in ${project.cityLabel}`} loading="lazy" />
        ) : null}
      </a>
      <div className="np-price">
        <div className="np-from">starting from</div>
        <div>
{splitPriceRows(project.priceLabel).map((row)=>(<span key={row} className={`np-amt${project.isPriced ? '' : ' tba'}`} style={{display:'block',overflowWrap:'anywhere'}}>{row}</span>))}
          {project.priceBasisLabel && <span className="np-basis">{project.priceBasisLabel}</span>}
        </div>
      </div>
      {project.verifiedLabel && (
        <div className="np-verify np-mono">{project.verifiedLabel}</div>
      )}
      <h3>
        <a href={project.projectUrl}>{project.title}</a>
      </h3>
      <div className="np-meta">
        {project.cityLabel}
        {project.builderLabel ? ` · ${project.builderLabel}` : ''}
      </div>
      {specs && <div className="np-specs">{specs}</div>}
      {project.matchLabel && (
        <div className={`np-match np-match-${project.matchLabel.kind}`}>
<strong>{project.matchLabel.heading}</strong>
          <details><summary>Details</summary><span>{project.matchLabel.detail}</span></details>
        </div>
      )}
      <div className="np-lines">
        <div className="np-line-row">
          <span className="k">Occupancy</span>
          <span className={`v${project.occupancyLine === 'Not published' ? ' missing' : ''}`}>
            {project.occupancyLine}
          </span>
        </div>
        <div className="np-line-row">
          <span className="k">Deposit</span>
          <span className={`v${project.depositLine === 'Not published' ? ' missing' : ''}`}>
            {project.depositLine}
          </span>
        </div>
      </div>
      <div className="np-actions">
        <a className="np-btn np-btn-dark np-btn-sm" href={project.projectUrl}>
          View home
        </a>
        {hasPin && (
          <button type="button" className="np-show-map" onClick={onShowOnMap}>
            <PinIcon /> Show on map
          </button>
        )}
        <button
          type="button"
          className={`np-save${saved ? ' on' : ''}`}
          aria-label={saved ? `Remove ${project.title} from saved` : `Save ${project.title}`}
          aria-pressed={saved}
          onClick={onToggleSave}
        >
          <HeartIcon filled={saved} />
        </button>
        <label
          className={`np-compare${compared ? ' on' : ''}${compareDisabled && !compared ? ' disabled' : ''}`}
        >
          <input
            type="checkbox"
            checked={compared}
            disabled={compareDisabled && !compared}
            onChange={onToggleCompare}
            aria-label={`Compare ${project.title}`}
          />
          Compare
        </label>
      </div>
    </article>
  );
}

export default function FuturisticNewProjects({
  listings,
  totalCount,
  liveCount,
  pricedCount,
  pins,
  matchSummary,
  didYouMean,
  options,
  initial,
  hasActiveFilters,
  hasMore,
  nextPageHref,
  pagination,
}: FuturisticNewProjectsProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState(initial.q);
  // Compare selection: the ONE shared store (lib/compare-store, F02) —
  // canonical 'findle_compare' entries, legacy 'fw-np-compare' migrated
  // on load, so directory picks reach /compare and picks made on ask /
  // detail surfaces show here. Each entry keeps its title so the
  // compare bar can name selections from earlier pages. Cap stays at 3.
  const [compareEntries, setCompareEntries] = useState<CompareEntry[]>([]);
  const compareKeys = new Set(compareEntries.map((e) => compareEntryKey(e.id)));
  const [savedIds, setSavedIds] = useState<string[]>([]);
  // Set when the map could not open ('load' = the MapLibre map/style
  // failed to initialise). The page switches back to list view and
  // this note stays under the count line so the user knows why the
  // map did not open.
  const [mapNotice, setMapNotice] = useState<'load' | null>(null);
  // Map-features round: user location is in-memory ONLY — never
  // localStorage, never the URL, never a fetch. Set only when the
  // user taps "Near me" and the browser grants geolocation.
  const [userLoc, setUserLoc] = useState<[number, number] | null>(null);
  // Slug of the pin to halo on the map (list hover / map strip hover).
  const [highlightSlug, setHighlightSlug] = useState<string | null>(null);
  // Pin to pan to + select on the map, stamped so repeat taps re-fire.
  const [mapFocus, setMapFocus] = useState<{ slug: string; at: number } | null>(null);
  // Inline "Near me" failure note (no error box, no fallback trigger).
  const [nearNote, setNearNote] = useState(false);
  const nearNoteTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Clear any pending near-me note timer on unmount.
  useEffect(() => {
    return () => {
      if (nearNoteTimer.current) clearTimeout(nearNoteTimer.current);
    };
  }, []);

  function showNearNote() {
    setNearNote(true);
    if (nearNoteTimer.current) clearTimeout(nearNoteTimer.current);
    nearNoteTimer.current = setTimeout(() => setNearNote(false), 5000);
  }

  function handleNearMe() {
    // A tap dismisses a visible note first; a fresh attempt follows.
    if (nearNote) setNearNote(false);
    if (nearNoteTimer.current) clearTimeout(nearNoteTimer.current);
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      showNearNote();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setNearNote(false);
        setUserLoc([pos.coords.longitude, pos.coords.latitude]);
      },
      () => {
        showNearNote();
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }

  function showOnMap(slug: string | null) {
    if (!slug) return;
    setMapFocus({ slug, at: Date.now() });
    pushParams({ view: 'map' });
  }

  // NpMap calls this when the map cannot open. Switch back to list
  // view (filters preserved via pushParams) and keep the note.
  function handleMapUnavailable(kind: 'load') {
    setMapNotice(kind);
    pushParams({ view: null });
  }

  // Warm the (1.1 MB) MapLibre chunk on intent: hovering or focusing
  // the Map toggle starts the download while the user is still
  // deciding, so the click -> mount gap shrinks. Cached after the
  // first download; a hover that never becomes a click costs one
  // chunk fetch. Map-paint fix, Nov 29.
  const mapWarmedRef = useRef(false);
  function warmMapChunk() {
    if (mapWarmedRef.current) return;
    mapWarmedRef.current = true;
    void import('./NpMap');
  }

  // Saved + compare state is local-only on this page (localStorage),
  // loaded after mount so the server render and the first client
  // render agree.
  useEffect(() => {
    try {
      setSavedIds([...readSavedIds(window.localStorage)]);
    } catch {
      // Saved state is a nicety; a corrupt store just starts empty.
    }
    setCompareEntries(loadCompareEntries());
  }, []);

  function toggleSave(id: string, title?: string) {
    const key = canonicalSavedKey(id);
    setSavedIds((prev) => {
      const isSaved = prev.includes(key);
      try {
        if (isSaved) removeSavedAcrossStores(window.localStorage, id);
        else addSavedAcrossStores(window.localStorage, { id: `local-${id}`, listing_id: id, listing_title: title ?? null, source: 'directory', created_at: new Date().toISOString() });
      } catch {}
      return isSaved ? prev.filter((v) => v !== key) : [...prev, key];
    });
  }

  function toggleCompare(id: string, title: string) {
    setCompareEntries((prev) => writeCompareEntries(toggleCompareEntry(prev, { id, title })));
  }

  function clearCompare() {
    clearCompareEntries();
    setCompareEntries([]);
  }

  // T17 filter race (same fix as DirectoryInteractive S01):
  // useSearchParams() is a snapshot from the last committed render, so
  // rapid filter changes built from it drop each other. Chain every
  // push off the last INTENDED params (this queue); entries leave as
  // their navigation lands, Back/Forward to an unrelated URL empties it.
  const pendingQueueRef = useRef<string[]>([]);
  useEffect(() => {
    const currentQs = searchParams.toString();
    const queue = pendingQueueRef.current;
    if (queue.length === 0) return;
    const landedAt = queue.indexOf(currentQs);
    pendingQueueRef.current = landedAt >= 0 ? queue.slice(landedAt + 1) : [];
  }, [searchParams]);

  function pushParams(overrides: Record<string, string | null>) {
    const queue = pendingQueueRef.current;
    const current: Record<string, string> =
      queue.length > 0
        ? Object.fromEntries(new URLSearchParams(queue[queue.length - 1]).entries())
        : Object.fromEntries(searchParams.entries());
    const qs = mergeDirectoryParams(current, overrides);
    pendingQueueRef.current = [...queue, qs];
    router.push(qs ? `/directory?${qs}` : '/directory');
  }

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    pushParams({ q: q ? q : null });
  }

  const isMap = initial.view === 'map';

  // Slugs of projects that have a pin (drives "Show on map" + hover).
  const pinSlugs = new Set(pins.map((p) => p.slug));

  // Near-me rows: verified-location pins only (approximate pins
  // excluded), closest first by haversine distance from userLoc.
  // `pins` is already filtered by the current filters.
  const nearRows = userLoc
    ? pins
        .filter((p) => !p.isApproximate)
        .map((pin) => ({
          pin,
          km: haversineKm({ lat: userLoc[1], lng: userLoc[0] }, { lat: pin.lat, lng: pin.lng }),
        }))
        .sort((a, b) => a.km - b.km)
    : [];
  const isNearMe = userLoc !== null && !isMap;

  return (
    <div className="fw-np">
      <SharedNav active="precon" />

      {/* Compact hero */}
      <header className="np-hero">
        <div className="np-grid-bg" />
        <div className="np-wrap">
          <div className="np-hero-grid">
            <div>
              <div className="np-eyebrow np-glass np-mono">
                <span className="np-dot" />
                Projects · Canada
              </div>
              <h1>
                {liveCount !== null ? `${liveCount} projects.` : 'New projects.'}
                <br />
                {' '}
                <span className="np-soft">Every detail sourced.</span>
              </h1>
              <p className="np-lead">
                Findle Global, Canada&apos;s pre-construction marketplace — every project with its
                price, deposit and occupancy, sourced from the builder and labelled when it is not.
              </p>

              <div className="np-ask np-glass" role="search">
                <div className="np-tabs">
                  <span className="np-tab">Projects</span>
                </div>
                <form onSubmit={submitSearch}>
                  <label className="np-field">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#6A7287" strokeWidth="2" aria-hidden="true">
                      <circle cx="11" cy="11" r="7" />
                      <path d="m20 20-3.5-3.5" />
                    </svg>
                    <input
                      ref={inputRef}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="FindleGPT…"
                      aria-label="Search new projects"
                    />
                    <button type="submit" className="np-ic-btn np-go" aria-label="Search">
                      →
                    </button>
                  </label>
                </form>
                <div className="np-try">
                  Try: <b>“Brampton”</b>
                </div>
              </div>
            </div>

            {/* Directory hero logo: transparent Findle logo (public/findle2.png),
                directly on the hero background — no white card. Replaces the
                flat SVG globe ring (np-mark / np-ring). Nov 29, 2026. */}
            <div className="np-logo-wrap" aria-hidden="true">
              <img decoding="async" className="np-logo-hero" src="/findle2-240.webp" alt="" width={240} height={240} />
            </div>
          </div>
        </div>
      </header>

      <div className="np-wrap">
        {/* Sticky filter bar */}
        <div className="np-filters">
          <div className="np-filterbar np-glass" role="group" aria-label="Project filters">
            {/* Nov 28 fix round 1, defect 2: the chips live in their own
                scrollable lane (flex: 1, min-width: 0) and the List/Map
                toggle is a fixed sibling outside it. Before, every
                control sat in one overflow-x row and the toggle was
                pushed past the container edge at desktop (1919px) —
                usable only via the DOM — and focusing it scrolled the
                chips lane, clipping the City control on the left in map
                view. The toggle can no longer be scrolled away. */}
            <div className="np-filter-scroll">
              <span className="np-chip-label">Filter</span>
            <select
              className={`np-chip${initial.province ? ' on' : ''}`}
              aria-label="Province"
              value={initial.province || ''}
              onChange={(e) => pushParams({ province: e.target.value ? e.target.value : null, city: null, page: null })}
            >
              <option value="">All Canada</option>
              <option value="ON">Ontario</option>
              <option value="BC">British Columbia</option>
              <option value="AB">Alberta</option>
              <option value="QC">Quebec</option>
              <option value="MB">Manitoba</option>
              <option value="SK">Saskatchewan</option>
              <option value="NS">Nova Scotia</option>
              <option value="NB">New Brunswick</option>
              <option value="PE">Prince Edward Island</option>
              <option value="NL">Newfoundland and Labrador</option>
            </select>
            <select
              className={`np-chip${initial.city && initial.city !== 'ALL' ? ' on' : ''}`}
              aria-label="City"
              value={initial.city || 'ALL'}
              onChange={(e) => {
                const v = e.target.value;
                pushParams({ city: v === 'ALL' ? null : v.toLowerCase(), page: null });
              }}
            >
              {options.cityOptions.map((c) => (
                <option key={c} value={c}>
                  {c === 'ALL' ? 'All cities' : titleCaseCity(c)}
                </option>
              ))}
            </select>
            <select
              className={`np-chip${priceChipValue(initial.minPrice, initial.maxPrice) ? ' on' : ''}`}
              aria-label="Price range"
              value={priceChipValue(initial.minPrice, initial.maxPrice)}
              onChange={(e) => {
                if (e.target.value === 'custom') return;
                const chip = PRICE_CHIPS.find((c) => c.value === e.target.value);
                pushParams({ minPrice: chip?.min ?? null, maxPrice: chip?.max ?? null, page: null });
              }}
            >
              {PRICE_CHIPS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
              {priceChipValue(initial.minPrice, initial.maxPrice) === 'custom' && (
                <option value="custom">
                  {customPriceLabel(initial.minPrice, initial.maxPrice)}
                </option>
              )}
            </select>
            <select
              className={`np-chip${initial.type ? ' on' : ''}`}
              aria-label="Home type"
              value={initial.type}
              onChange={(e) => pushParams({ type: e.target.value ? e.target.value : null, page: null })}
            >
              {TYPE_CHIPS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <select
              className={`np-chip np-chip-wide${initial.occ ? ' on' : ''}`}
              aria-label="Occupancy year"
              value={initial.occ}
              onChange={(e) => pushParams({ occ: e.target.value ? e.target.value : null, page: null })}
            >
              <option value="">Any occupancy year</option>
              {options.occupancyYears.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
              {options.has2029Plus && <option value="2029+">2029+</option>}
            </select>
            <select
              className={`np-chip${initial.deposit ? ' on' : ''}`}
              aria-label="Deposit"
              value={initial.deposit}
              onChange={(e) => pushParams({ deposit: e.target.value ? e.target.value : null, page: null })}
            >
              <option value="">Any deposit</option>
              <option value="published">Deposit published</option>
            </select>
            <select
              className={`np-chip${initial.developer ? ' on' : ''}`}
              aria-label="Builder"
              value={initial.developer}
              onChange={(e) => pushParams({ developer: e.target.value ? e.target.value : null, page: null })}
            >
              <option value="">All builders</option>
              {options.builders.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name} ({b.count})
                </option>
              ))}
            </select>
            <select
              className={`np-chip${initial.sort && initial.sort !== 'complete' ? ' on' : ''}`}
              aria-label="Sort"
              value={initial.sort || 'complete'}
              onChange={(e) => pushParams({ sort: e.target.value === 'complete' ? null : e.target.value, page: null })}
            >
              <option value="complete">Sort: Most complete / selling now</option>
              <option value="newest">Sort: Newest</option>
              <option value="price-asc">Sort: Price, low to high</option>
              <option value="price-desc">Sort: Price, high to low</option>
            </select>
            <button type="button" className="np-near-btn" onClick={handleNearMe}>
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="6" />
                <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
              </svg>
              Near me
            </button>
            {nearNote && (
              <p className="np-near-note">Location unavailable — check your browser permission.</p>
            )}
            </div>
            {/* Nov 29 map-features fix round, defect 2: the bounds chip
                used to be the LAST child of .np-filter-scroll, so at
                desktop width it sat scrolled out of view to the right —
                present in the accessibility tree and working, but
                invisible in the filter bar. It is now a fixed sibling
                of the .np-seg toggle (same treatment the toggle got in
                Nov 28 fix round 1, defect 2), so it is always visible
                whenever bounds are applied, at desktop and phone
                widths. Behaviour unchanged: click clears bounds. */}
            {initial.bounds ? (
              <button
                type="button"
                className="np-bounds-chip"
                onClick={() => pushParams({ bounds: null, page: null })}
              >
                In this area ✕
              </button>
            ) : null}
            <div className="np-seg" role="group" aria-label="List or map view">
              <button
                type="button"
                className={!isMap ? 'on' : ''}
                aria-pressed={!isMap}
                onClick={() => pushParams({ view: null })}
              >
                List
              </button>
              <button
                type="button"
                className={isMap ? 'on' : ''}
                aria-pressed={isMap}
                onMouseEnter={warmMapChunk}
                onFocus={warmMapChunk}
                onClick={() => pushParams({ view: 'map' })}
              >
                Map
              </button>
            </div>
          </div>
        </div>

        {/* Results count */}
        <p className="np-count">
          {hasActiveFilters && (
            matchSummary ? (
              <><b>{matchSummary.confirmed}</b> confirmed · <b>{matchSummary.possible}</b> possible ·{' '}</>
            ) : (
              <><b>{totalCount}</b> projects shown ·{' '}</>
            )
          )}
          {liveCount !== null ? (
            <>
              <b>{liveCount}</b> live projects · <b>{pricedCount}</b> with published prices
            </>
          ) : (
            <>Live projects · {pricedCount} with published prices</>
          )}
        </p>

        {didYouMean && (
          <p className="np-match-summary" role="status">
            No exact match for “{initial.q}” — showing closest matches. Did you mean{' '}
            <b>{didYouMean}</b>?
          </p>
        )}

        {matchSummary && (
          <p className="np-match-summary" role="status">
            {matchSummary.intentSummary && (
              <>
                Search read as: <b>{matchSummary.intentSummary}</b>.{' '}
              </>
            )}
            {matchSummary.planProjects > 0 && (
              <>
                <b>{matchSummary.planUnits}</b> plan-verified unit
                {matchSummary.planUnits === 1 ? '' : 's'} across{' '}
                <b>{matchSummary.planProjects}</b> project
                {matchSummary.planProjects === 1 ? '' : 's'}
                {matchSummary.beds ? ` with ${matchSummary.beds}+ bedrooms` : ''} (same unit
                carries bedrooms + price).{' '}
              </>
            )}
            {matchSummary.confirmed > 0 && (
              <>
                <b>{matchSummary.confirmed}</b> confirmed match
                {matchSummary.confirmed === 1 ? '' : 'es'}.{' '}
              </>
            )}
{matchSummary.confirmed===0 && matchSummary.possible>0 ? <><b>{matchSummary.possible}</b> options to explore. Model price needs confirmation.</> : matchSummary.possible>0 ? <><b>{matchSummary.possible}</b> possible — model price needs confirmation.</> : null}
          </p>
        )}

        {/* Map fallback note: shown in list view after the map could
            not open (a loader/style failure). The note stays until the
            user leaves the page. */}
        {mapNotice && !isMap && (
          <p className="np-map-notice np-glass" role="status">
            <span className="np-dot" aria-hidden="true" />
            Map could not load — the list view shows every matching project.
          </p>
        )}

        {/* Results */}
        {isMap ? (
          <>
            <NpMap
              pins={pins}
              onMapUnavailable={handleMapUnavailable}
              userLoc={userLoc}
              highlightSlug={highlightSlug}
              mapFocus={mapFocus}
              appliedBounds={initial.bounds || null}
              onSearchThisArea={(b: { minLat: number; minLng: number; maxLat: number; maxLng: number }) =>
                pushParams({ bounds: `${b.minLat},${b.minLng},${b.maxLat},${b.maxLng}`, page: null })
              }
            />
            {pins.length > 0 && (
              <div className="np-strip">
                {pins.map((pin) => (
                  <button
                    key={pin.slug}
                    type="button"
                    className="np-strip-item"
                    onMouseEnter={() => setHighlightSlug(pin.slug)}
                    onMouseLeave={() => setHighlightSlug(null)}
                    onClick={() => setMapFocus({ slug: pin.slug, at: Date.now() })}
                  >
                    <span>{pin.name}</span>
                    <span>{pin.priceLabel}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        ) : isNearMe ? (
          <div className="np-near-list">
            <div>
              <h3>Near me — closest first</h3>
              <p>Nearby shows projects with verified locations only.</p>
            </div>
            <button type="button" className="np-btn np-btn-ghost" onClick={() => setUserLoc(null)}>
              Clear
            </button>
            {nearRows.length === 0 ? (
              <p>No located projects match these filters.</p>
            ) : (
              nearRows.map(({ pin, km }) => (
                <div key={pin.slug} className="np-near-row">
                  <div>
                    <strong>{pin.name}</strong>
                    <div>
                      {pin.city}
                      {pin.builder ? ` · ${pin.builder}` : ''}
                    </div>
                  </div>
                  <span>{pin.priceLabel}</span>
                  <span>{formatDistanceKm(km)}</span>
                  <a className="np-btn np-btn-dark np-btn-sm" href={`/projects/${pin.slug}`}>
                    View home
                  </a>
                  <button type="button" className="np-btn np-btn-ghost" onClick={() => showOnMap(pin.slug)}>
                    Map
                  </button>
                </div>
              ))
            )}
          </div>
        ) : listings.length === 0 ? (
          <div className="np-empty">
            <div className="np-lens" aria-hidden="true" />
            <h3>No projects match these filters</h3>
            <p>Try a wider price range, another city, or clear the filters to see everything.</p>
            <a className="np-btn np-btn-ghost" href="/directory">
              Clear filters
            </a>
          </div>
        ) : (
          <>
            {(
              [
                ['plan-verified', 'Plan-verified matches'],
                ['confirmed', 'Confirmed matches'],
                ['possible', 'Possible matches'],
                [null, null],
              ] as const
            ).map(([kind, heading]) => {
              const group = listings.filter((p) => (p.matchLabel?.kind ?? null) === kind);
              if (!group.length) return null;
              return (
                <section key={kind ?? 'all'} className="np-match-group">
                  {heading && listings.some((p) => p.matchLabel) && (
                    <h2 className="np-match-heading">{heading}</h2>
                  )}
                  <div className="np-grid">
                    {group.map((p) => (
                      <ProjectCard
                        key={p.id}
                        project={p}
                        saved={savedIds.includes(canonicalSavedKey(p.id))}
                        onToggleSave={() => toggleSave(p.id, p.title)}
                        compared={compareKeys.has(compareEntryKey(p.id))}
                        compareDisabled={compareEntries.length >= 3}
                        onToggleCompare={() => toggleCompare(p.id, p.title)}
                        hasPin={p.slug !== null && pinSlugs.has(p.slug)}
                        onShowOnMap={() => showOnMap(p.slug)}
                        onHoverPin={setHighlightSlug}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
            {hasMore && (
              <div className="np-more">
                {/* Nov 29 map-features fix round, minor: was a plain
                    <a href={nextPageHref}> — full navigation reset
                    scroll to the top. A button with router.push(...,
                    { scroll: false }) keeps the user's scroll position
                    after loading more. Verified in this Next.js
                    version's docs (node_modules/next/dist/docs,
                    use-router: router.push(href, { scroll: boolean })).
                    Accumulative paging unchanged (page N shows the
                    first N*24 rows); pushParams filter behaviour
                    unchanged (filter changes may still scroll to top). */}
                <button
                  type="button"
                  className="np-btn np-btn-dark"
                  onClick={() => router.push(nextPageHref, { scroll: false })}
                >
                  Show more projects
                </button>
                <p className="np-showing np-mono">
                  Showing {listings.length} of {totalCount} projects
                </p>
              </div>
            )}
            {!hasMore && totalCount > 0 && (
              <p className="np-showing np-mono">
                Showing {listings.length} of {totalCount} projects
              </p>
            )}
            {pagination && pagination.totalPages > 1 && (
              <nav className="np-pagination" aria-label="Directory pages">
                {pagination.links.map((link) => (
                  <a
                    key={link.page}
                    href={link.href}
                    aria-current={link.page === pagination.page ? 'page' : undefined}
                    rel={
                      link.page === pagination.page - 1
                        ? 'prev'
                        : link.page === pagination.page + 1
                          ? 'next'
                          : undefined
                    }
                  >
                    {link.page}
                  </a>
                ))}
              </nav>
            )}
          </>
        )}
      </div>

      <footer className="np-footer">
        <div className="np-wrap">
          <div className="np-foot">
            <div>
              <a href="/" className="np-logo" aria-label="Findle Global home">
                <img decoding="async" className="np-logo-full" src="/assets/findle-logo.webp" alt="Findle" />
              </a>
              <p style={{ marginTop: 14, maxWidth: 280 }}>
                Pre-construction, resale MLS®, rentals and finance tools.
              </p>
            </div>
            <div>
              <h4>Explore</h4>
              <ul>
                <li>
                  <a href="/directory">Projects</a>
                </li>
                <li>
                  <a href="/ask">FindleGPT</a>
                </li>
                <li>
                  <a href="/finance">Finance</a>
                </li>
                <li>
                  <a href="/list-rental">List a rental</a>
                </li>
              </ul>
            </div>
            <div>
              <h4>Company</h4>
              <ul>
                <li>
                  <a href="/about">About</a>
                </li>
                <li>
                  <a href="/contact">Contact</a>
                </li>
                <li>
                  <a href="/blogs">Blog</a>
                </li>
                <li>
                  <a href="/faq">FAQ</a>
                </li>
              </ul>
            </div>
            <div>
              <h4>Contact</h4>
              <ul>
                <li>
                  <a href="tel:+19058054955">905-805-4955</a>
                </li>
                <li>
                  <a href="mailto:connect@findle.global">connect@findle.global</a>
                </li>
                <li>
                  <a href="/privacy">Privacy</a>
                </li>
                <li>
                  <a href="/terms">Terms</a>
                </li>
              </ul>
            </div>
          </div>
          <p className="np-disclaimer">
            Findle is owned and operated by Sam Sharma Realty. Sam Sharma, REALTOR&reg;, Century 21
            Property Zone Realty Inc., Brokerage, 5 Montpelier Street Unit 313, Brampton ON
            L6Y 6H4, RECO licence 9628895, 905-805-4955, connect@findle.global.
          </p>
          <p className="np-disclaimer">
            Planning estimates only — never an offer, never financial advice.
          </p>
          <p className="np-disclaimer">
            Findle Global is a real estate technology platform and is not a licensed real estate
            brokerage. All pre-construction project details — pricing, availability, floor plans,
            incentives — are sourced from developer and builder partners and subject to change
            without notice. Always conduct independent due diligence and consult a licensed real
            estate professional registered with RECO before making purchase decisions.
          </p>
          <div className="np-wordmark">Findle</div>
          <div className="np-foot-base np-mono">
            <span>© 2026 Findle Global</span>
            <FwFooterSocial />
            <span>Pre-construction · Resale · Rentals · Finance</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
