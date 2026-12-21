'use client';

// Unified homepage hero (preview): the cinematic hero and the guided
// questionnaire are ONE first screen. Tagline + supporting line, one
// prominent natural-language search bar, and compact filter chips
// (City / Budget / Home Type / Bedrooms / More Filters) that expand
// the guided options on demand — no large questionnaire by default.
//
// Routing: a typed question goes to the existing Ask route with the
// query preserved verbatim (/ask?q=…); chip selections go to the
// existing guided shortlist (/shortlist?…) and persist to
// localStorage (findle_guided_journey_v1). No lead is submitted here.

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  EMPTY_GUIDED_INTENT,
  GUIDED_BUDGETS,
  GUIDED_CITIES,
  GUIDED_PURPOSES,
  GUIDED_TIMELINES,
  GUIDED_TYPES,
  guidedIntentLabels,
  guidedShortlistUrl,
  loadGuidedJourney,
  parseGuidedIntent,
  parseTypedGuidedQuery,
  guidedConflicts,
  saveGuidedJourney,
  type GuidedIntent,
} from '../../lib/guided-flow';
import './guided-flow.css';

type Panel = 'city' | 'budget' | 'type' | 'bedrooms' | 'more';

const BEDROOM_OPTIONS: { value: number; label: string }[] = [
  { value: 1, label: '1+' },
  { value: 2, label: '2+' },
  { value: 3, label: '3+' },
  { value: 4, label: '4+' },
  { value: 5, label: '5+' },
];

function ChipGroup<T extends string | number>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: { value: T; label: string }[];
  value: T | null;
  onChange: (v: T | null) => void;
}) {
  return (
    <fieldset className="gf-field">
      <legend>{legend}</legend>
      <div className="gf-chips">
        {options.map((o) => {
          const selected = value === o.value;
          return (
            <button
              key={String(o.value)}
              type="button"
              className="gf-chip"
              aria-pressed={selected}
              onClick={() => onChange(selected ? null : o.value)}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export default function GuidedIntake({ hideHeading = false }: { hideHeading?: boolean } = {}) {
  const router = useRouter();
  const [intent, setIntent] = useState<GuidedIntent>(EMPTY_GUIDED_INTENT);
  const [query, setQuery] = useState('');
  const [openPanel, setOpenPanel] = useState<Panel | null>(null);
  const [conflict, setConflict] = useState<string[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);

  // Returning from /shortlist (?guided=1&…) restores those answers;
  // otherwise the saved journey on this device pre-fills the chips.
  // Panels stay collapsed either way — selections show on the chips.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (
        params.has('guided') ||
        params.has('city') ||
        params.has('maxPrice') ||
        params.has('beds')
      ) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setIntent(parseGuidedIntent(params));
        return;
      }
      const saved = loadGuidedJourney(window.localStorage);
      if (saved) setIntent(saved.intent);
    } catch {
      // Defaults stand.
    }
  }, []);

  const set = (patch: Partial<GuidedIntent>) =>
    setIntent((prev) => ({ ...prev, ...patch }));

  const goShortlist = (next: GuidedIntent) => {
    try { saveGuidedJourney(window.localStorage, next, 'shortlist'); } catch {}
    router.push(guidedShortlistUrl(next));
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (q) {
      const typed = parseTypedGuidedQuery(q);
      const conflicts = guidedConflicts(intent, typed);
      if (conflicts.length) { setConflict(conflicts); return; }
      setConflict([]);
      const isQuestion = /\?|how much|what|when|why|deposit|closing cost|mortgage/i.test(q);
      if (!isQuestion && Object.keys(typed).length) { goShortlist({ ...intent, ...typed }); return; }
      router.push(`/ask?q=${encodeURIComponent(q)}`);
      return;
    }
    goShortlist(intent);
  };
  const examples: { label: string; intent: GuidedIntent }[] = [
    { label: 'Brampton townhomes under $900K', intent: { ...EMPTY_GUIDED_INTENT, city: 'Brampton', type: 'town', maxPrice: 900000 } },
    { label: 'Mississauga condos under $750K', intent: { ...EMPTY_GUIDED_INTENT, city: 'Mississauga', type: 'condo', maxPrice: 750000 } },
    { label: 'Oakville 3+ beds under $1.1M', intent: { ...EMPTY_GUIDED_INTENT, city: 'Oakville', minBeds: 3, maxPrice: 1100000 } },
  ];

  const helpMeChoose = () => {
    setOpenPanel('city');
    // Move focus into the expanded guided panel for keyboard users.
    requestAnimationFrame(() => {
      panelRef.current
        ?.querySelector<HTMLElement>('select, button')
        ?.focus({ preventScroll: false });
    });
  };

  const budgetLabel = GUIDED_BUDGETS.find((b) => b.value === intent.maxPrice)?.label;
  const typeLabel = GUIDED_TYPES.find((t) => t.value === intent.type)?.label;
  const moreCount =
    (intent.timeline ? 1 : 0) +
    (intent.purpose ? 1 : 0) +
    (intent.legalTenure ? 1 : 0);

  const filterChips: { panel: Panel; label: string; value?: string }[] = [
    { panel: 'city', label: 'City', value: intent.city ?? undefined },
    { panel: 'budget', label: 'Budget', value: budgetLabel },
    { panel: 'type', label: 'Home Type', value: typeLabel },
    {
      panel: 'bedrooms',
      label: 'Bedrooms',
      value: intent.minBeds ? `${intent.minBeds}+` : undefined,
    },
    {
      panel: 'more',
      label: 'More Filters',
      value: moreCount ? String(moreCount) : undefined,
    },
  ];

  const summary = guidedIntentLabels(intent);

  return (
    <div className="gf-hero" id="guided-intake">
      {/* Three-door homepage (Sam, Dec 14) supplies its own H1 above;
          hideHeading avoids a duplicate heading inside the Buy door. */}
      {hideHeading ? null : (
        <>
          <p className="gf-hero-eyebrow">Ontario pre-construction</p>
          <h1 id="gf-intake-title" className="gf-hero-title">
            Discover Tomorrow <em>Today.</em>
          </h1>
          <p className="gf-hero-supporting">
            Find your next home. Compare projects. Understand the costs.
          </p>
        </>
      )}

      <form className="gf-hero-panel" onSubmit={submit} role="search">
        <div className="gf-hero-search">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#667085"
            strokeWidth="2"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="City, home type, budget"
            aria-label="Ask Findle anything about your next home"
            autoComplete="off"
          />
          <button type="submit" className="gf-hero-search-go" aria-label="Search">
            →
          </button>
        </div>

        <div className="gf-hero-filter-chips" aria-label="Guided filters">
          {filterChips.map((chip) => {
            const open = openPanel === chip.panel;
            return (
              <button
                key={chip.panel}
                type="button"
                className="gf-hero-filter-chip"
                aria-expanded={open}
                aria-controls="gf-hero-filter-panel"
                data-selected={chip.value ? 'true' : undefined}
                onClick={() => setOpenPanel(open ? null : chip.panel)}
              >
                {chip.label}
                {chip.value ? <span>: {chip.value}</span> : null}
                <span aria-hidden="true">{open ? '▴' : '▾'}</span>
              </button>
            );
          })}
        </div>

        {openPanel ? (
          <div
            className="gf-hero-filter-panel"
            id="gf-hero-filter-panel"
            ref={panelRef}
          >
            {openPanel === 'city' ? (
              <div className="gf-field">
                <label htmlFor="gf-city">City</label>
                <select
                  id="gf-city"
                  className="gf-select"
                  value={intent.city ?? ''}
                  onChange={(e) => set({ city: e.target.value || null })}
                >
                  <option value="">Anywhere in Ontario</option>
                  {GUIDED_CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  {intent.city && !GUIDED_CITIES.includes(intent.city as never) ? (
                    <option value={intent.city}>{intent.city}</option>
                  ) : null}
                </select>
              </div>
            ) : null}
            {openPanel === 'budget' ? (
              <ChipGroup
                legend="Budget"
                options={GUIDED_BUDGETS}
                value={intent.maxPrice}
                onChange={(v) => set({ maxPrice: v })}
              />
            ) : null}
            {openPanel === 'type' ? (
              <ChipGroup
                legend="Home Type"
                options={GUIDED_TYPES}
                value={intent.type}
                onChange={(v) => set({ type: v })}
              />
            ) : null}
            {openPanel === 'bedrooms' ? (
              <ChipGroup
                legend="Bedrooms"
                options={BEDROOM_OPTIONS}
                value={intent.minBeds}
                onChange={(v) => set({ minBeds: v })}
              />
            ) : null}
            {openPanel === 'more' ? (
              <>
                <ChipGroup
                  legend="Timeline"
                  options={GUIDED_TIMELINES}
                  value={intent.timeline}
                  onChange={(v) => set({ timeline: v })}
                />
                <ChipGroup
                  legend="Tenure"
                  options={[
                    { value: 'freehold' as const, label: 'Freehold' },
                    { value: 'condo' as const, label: 'Condo tenure' },
                  ]}
                  value={intent.legalTenure}
                  onChange={(v) => set({ legalTenure: v })}
                />
                <ChipGroup
                  legend="Buying to…"
                  options={GUIDED_PURPOSES}
                  value={intent.purpose}
                  onChange={(v) => set({ purpose: v })}
                />
              </>
            ) : null}
          </div>
        ) : null}

        <div className="gf-hero-actions">
          <button type="submit" className="gf-hero-primary">
            Show homes
          </button>
          <button
            type="button"
            className="gf-hero-secondary"
            onClick={helpMeChoose}
          >
            Help me choose
          </button>
        </div>

        {conflict.length ? (
          <div className="gf-hero-note" role="alert">
            <p>Your typed search and filters disagree on {conflict.join(', ')}. Which should Findle use?</p>
            <button type="button" className="gf-hero-secondary" onClick={() => { const t=parseTypedGuidedQuery(query); setConflict([]); goShortlist({ ...intent, ...t }); }}>Use typed search</button>{' '}
            <button type="button" className="gf-hero-secondary" onClick={() => { setQuery(''); setConflict([]); goShortlist(intent); }}>Use filters</button>
          </div>
        ) : null}
        <div className="gf-hero-filter-chips gf-hero-examples" aria-label="Example searches">
          {examples.map((ex) => (
            <button key={ex.label} type="button" className="gf-hero-filter-chip" onClick={() => { setQuery(ex.label); setIntent(ex.intent); goShortlist(ex.intent); }}>{ex.label}</button>
          ))}
        </div>
        <p className="gf-hero-note" aria-live="polite">
          {summary.length > 1
            ? summary.join(' · ')
            : 'Skip anything you don’t know yet.'}
        </p>
      </form>
    </div>
  );
}
