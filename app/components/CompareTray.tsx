'use client';

// Guided-flow compare tray (preview slice, Dec 2026): a visible,
// persistent tray on /compare showing the selected count, the
// Shortlist → Compare → Numbers → Next step progress, a cash-timeline
// summary (first deposit → deposit total → down still due → monthly,
// under ONE disclosed assumption set) and an add/replace search, so a
// buyer never has to leave the comparison to change it.
//
// Ownership note: the comparison table itself lives in
// app/futuristic-compare (outside this slice), so the tray renders
// from app/compare/page.tsx as a fixed bottom bar and navigates to
// /compare?ids=… after every change — the table re-reads the same
// lib/compare-store selection the tray just wrote. Body bottom
// padding is added while mounted so the fixed tray never covers the
// footer. A shared (?share=) comparison is read-only: the tray shows
// the count and progress but no add/replace/clear controls.
//
// Differences are highlighted with a "differs" marker only — no
// winner, cheapest or best claims anywhere in this component.

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import { parseDepositLines } from '../../lib/deposits';
import { monthlyMortgagePaymentCents } from '../../lib/finance';
import { classifyPriceEvidence } from '../../lib/project-conflicts';
import { parseProjectId } from '../../lib/project-resolver';
import {
  COMPARE_CHANGED_EVENT,
  COMPARE_MAX,
  clearCompareEntries,
  compareEntryKey,
  compareTrayLabel,
  loadCompareEntries,
  mergeCompareSelection,
  parseCompareEntries,
  replaceCompareEntry,
  writeCompareEntries,
  type CompareEntry,
} from '../../lib/compare-store';
import {
  downPaymentDollars,
  rateAssumptionLabel,
  readGuidedJourney,
  resolveGuidedAssumptionsWithSource,
  GUIDED_JOURNEY_KEY,
} from '../../lib/finance-assumptions';
import './compare-tray.css';

interface TrayProject {
  id: string; // bare uuid
  slug: string | null;
  title: string;
  city: string | null;
  price_text: string | null;
  price_basis: string | null;
  deposit_list: string[] | null;
  highlights?: string[] | null;
  incentives_list?: string[] | null;
}

interface Assumptions {
  downPct: number;
  ratePct: number;
  amortYears: number;
  source: string;
  rateIsExample: boolean;
}
const fmtCAD = (n: number) => '$' + Math.round(n).toLocaleString('en-CA');

function readAssumptions(params: URLSearchParams): Assumptions {
  // URL params win (they are what the table below is using), then the
  // guided journey, then the same disclosed defaults as the table.
  // ONE shared source: guided journey, then the disclosed example
  // assumptions (4.79% exactly) from lib/finance-assumptions.
  const guided = readGuidedJourney().assumptions;
  const resolved = resolveGuidedAssumptionsWithSource(guided);
  const pick = (
    param: string,
    guidedValue: unknown,
    min: number,
    max: number,
    fallback: number,
  ): { value: number; from: 'url' | 'journey' | 'default' } => {
    const raw = params.get(param);
    const fromUrl = raw === null ? NaN : Number(raw);
    if (Number.isFinite(fromUrl) && fromUrl >= min && fromUrl <= max)
      return { value: fromUrl, from: 'url' };
    if (typeof guidedValue === 'number' && guidedValue >= min && guidedValue <= max)
      return { value: guidedValue, from: 'journey' };
    return { value: fallback, from: 'default' };
  };
  const down = pick('down', guided.downPct, 0, 100, resolved.downPct);
  const rate = pick('rate', guided.ratePct, 0, 25, resolved.ratePct);
  const amort = pick('amort', guided.amortYears, 1, 40, resolved.amortYears);
  const sources = new Set([down.from, rate.from, amort.from]);
  return {
    downPct: down.value,
    ratePct: rate.value,
    amortYears: amort.value,
    source: sources.has('url')
      ? 'from this comparison link'
      : sources.has('journey')
        ? 'from your journey'
        : 'example assumptions',
    rateIsExample: rate.from === 'default' && resolved.rateIsExample,
  };
}

/** Shortlist link preserving the guided intent ({city, maxPrice, type,
 * timeline, purpose} object from the intake; string intent tolerated). */
function readShortlistHref(): string {
  const params = new URLSearchParams({ from: 'compare' });
  try {
    const raw = localStorage.getItem(GUIDED_JOURNEY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { intent?: unknown };
      const i = parsed.intent;
      if (i && typeof i === 'object') {
        const o = i as Record<string, unknown>;
        for (const key of ['city', 'type', 'timeline', 'purpose']) {
          if (typeof o[key] === 'string' && o[key]) params.set(key, o[key] as string);
        }
        if (typeof o.maxPrice === 'number' && o.maxPrice > 0)
          params.set('maxPrice', String(o.maxPrice));
      }
    }
  } catch {}
  return `/shortlist?${params.toString()}`;
}

export default function CompareTray() {
  const [entries, setEntries] = useState<CompareEntry[]>([]);
  const [projects, setProjects] = useState<Record<string, TrayProject>>({});
  const [assumptions, setAssumptions] = useState<Assumptions>(() => {
    const resolved = resolveGuidedAssumptionsWithSource(null);
    return {
      downPct: resolved.downPct,
      ratePct: resolved.ratePct,
      amortYears: resolved.amortYears,
      source: 'example assumptions',
      rateIsExample: resolved.rateIsExample,
    };
  });
  const [shortlistHref, setShortlistHref] = useState('/shortlist?from=compare');
  const [readOnly, setReadOnly] = useState(false);
  const [open, setOpen] = useState(false);
  const [cashOpen, setCashOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<TrayProject[]>([]);
  const [searching, setSearching] = useState(false);
  const [pendingReplace, setPendingReplace] = useState<TrayProject | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trayRef = useRef<HTMLDivElement | null>(null);

  // Initial selection: explicit ?ids= wins (same rule as the table),
  // else the shared compare store. The tray never writes the store on
  // load — the table already backfills it from ?ids=.
  useEffect(() => {
    const sync = (initial = false) => {
      const params = new URLSearchParams(window.location.search);
      setReadOnly(Boolean(params.get('share')));
      setAssumptions(readAssumptions(params));
      setShortlistHref(readShortlistHref());
      const idsParam = params.get('ids');
      if (initial && idsParam && !params.get('share')) {
        // Same merge rule as the table: URL ids add to, never replace,
        // the stored selection (FindleGPT single-id links included).
        setEntries(
          mergeCompareSelection(
            loadCompareEntries(),
            parseCompareEntries(idsParam.split(',').filter(Boolean)),
          ).entries,
        );
      } else if (idsParam && params.get('share')) {
        setEntries(parseCompareEntries(idsParam.split(',').filter(Boolean)));
      } else {
        setEntries(loadCompareEntries());
      }
    };
    const onSync = () => sync(false);
    sync(true);
    // Survives refresh (localStorage) and stays current across tabs /
    // same-tab adds from other surfaces.
    window.addEventListener('storage', onSync);
    window.addEventListener(COMPARE_CHANGED_EVENT, onSync);
    window.addEventListener('focus', onSync);
    return () => {
      window.removeEventListener('storage', onSync);
      window.removeEventListener(COMPARE_CHANGED_EVENT, onSync);
      window.removeEventListener('focus', onSync);
    };
  }, []);

  // Reserve exactly the tray's height at the page bottom so the fixed
  // tray never covers the footer, however tall the cash strip gets.
  useEffect(() => {
    const el = trayRef.current;
    if (!el) return;
    const previous = document.body.style.paddingBottom;
    const apply = () => {
      document.body.style.paddingBottom = `${el.offsetHeight + 24}px`;
      // Ask pill stacks ABOVE the tray, never over it (Phase 3).
      document.documentElement.style.setProperty(
        '--findle-tray-offset',
        `${el.offsetHeight + (parseFloat(getComputedStyle(el).bottom) || 12) + 12}px`,
      );
    };
    apply();
    const observer = new ResizeObserver(apply);
    if (el instanceof Element) observer.observe(el);
    return () => {
      observer.disconnect();
      document.body.style.paddingBottom = previous;
      document.documentElement.style.removeProperty('--findle-tray-offset');
    };
  }, []);

  // Hydrate titles + cash-timeline facts for the selection.
  useEffect(() => {
    if (!entries.length) return;
    let cancelled = false;
    (async () => {
      const uuids: string[] = [];
      const slugs: string[] = [];
      for (const e of entries) {
        const parsed = parseProjectId(e.id);
        if (parsed.bareUuid) uuids.push(parsed.bareUuid);
        else if (parsed.slug) slugs.push(parsed.slug);
      }
      const cols = 'id, slug, title, city, price_text, price_basis, deposit_list, highlights, incentives_list';
      const queries = [];
      if (uuids.length)
        queries.push(supabase.from('c21_portal_listings').select(cols).in('id', uuids));
      if (slugs.length)
        queries.push(supabase.from('c21_portal_listings').select(cols).in('slug', slugs));
      const results = await Promise.all(queries);
      if (cancelled) return;
      const byKey: Record<string, TrayProject> = {};
      for (const r of results) {
        for (const row of (r.data ?? []) as TrayProject[]) {
          byKey[compareEntryKey(`c21-${row.id}`)] = row;
          if (row.slug) byKey[compareEntryKey(row.slug)] = row;
        }
      }
      setProjects(byKey);
    })();
    return () => {
      cancelled = true;
    };
  }, [entries]);

  // Add-project search — same public listings pattern as the alerts
  // picker (title match on c21_portal_listings), plus city.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(async () => {
      const safe = q.replace(/[%_,()]/g, ' ').trim();
      if (!safe) {
        setHits([]);
        return;
      }
      setSearching(true);
      const { data } = await supabase
        .from('c21_portal_listings')
        .select('id, slug, title, city, price_text, price_basis, deposit_list, highlights, incentives_list')
        .or(`title.ilike.%${safe}%,city.ilike.%${safe}%`)
        .order('created_at', { ascending: false })
        .limit(6);
      setHits((data ?? []) as TrayProject[]);
      setSearching(false);
    }, 250);
    return () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [query]);

  const navigateWith = (next: CompareEntry[]) => {
    const params = new URLSearchParams(window.location.search);
    const keep = new URLSearchParams();
    for (const key of ['down', 'rate', 'amort', 'ftb', 'from']) {
      const v = params.get(key);
      if (v) keep.set(key, v);
    }
    if (!keep.has('from')) keep.set('from', '/shortlist');
    const ids = next.map((e) => e.id).join(',');
    window.location.assign(
      ids
        ? `/compare?ids=${encodeURIComponent(ids)}&${keep.toString()}`
        : `/compare?${keep.toString()}`,
    );
  };

  const addProject = (p: TrayProject) => {
    const entry = { id: `c21-${p.id}`, title: p.title };
    // Fresh store read: stale tray state must never overwrite homes
    // added on another surface/tab since this tray mounted.
    const current = readOnly ? entries : loadCompareEntries();
    if (current.some((e) => compareEntryKey(e.id) === compareEntryKey(entry.id))) {
      setNotice(`${p.title} is already in this comparison.`);
      return;
    }
    if (current.length >= COMPARE_MAX) {
      setPendingReplace(p);
      setNotice(null);
      return;
    }
    const next = writeCompareEntries(mergeCompareSelection(current, [entry]).entries);
    setEntries(next);
    navigateWith(next);
  };

  const replaceWith = (outgoing: CompareEntry) => {
    if (!pendingReplace) return;
    // Explicit replace only — the buyer picked which home leaves.
    // Fresh store read + pure helper: a stale outgoing pick or a
    // duplicate incoming home replaces nothing and says so.
    const { entries: swapped, replaced } = replaceCompareEntry(
      loadCompareEntries(),
      outgoing.id,
      { id: `c21-${pendingReplace.id}`, title: pendingReplace.title },
    );
    if (!replaced) {
      setPendingReplace(null);
      setNotice('That selection changed — nothing was replaced. Pick again.');
      setEntries(loadCompareEntries());
      return;
    }
    const next = writeCompareEntries(swapped);
    setPendingReplace(null);
    setEntries(next);
    navigateWith(next);
  };

  const removeEntry = (entry: CompareEntry) => {
    const next = writeCompareEntries(
      loadCompareEntries().filter((e) => compareEntryKey(e.id) !== compareEntryKey(entry.id)),
    );
    setEntries(next);
    navigateWith(next);
  };

  const clearAll = () => {
    clearCompareEntries();
    setEntries([]);
    navigateWith([]);
  };

  // Cash timeline per selected project, under the one assumption set.
  const timeline = useMemo(
    () =>
      entries.map((entry) => {
        const p = projects[compareEntryKey(entry.id)];
        const title = p?.title ?? entry.title ?? 'Selected project';
        // Single-source classification: band/TBA/conflicting prices
        // are withheld from cash math, never treated as exact.
        const priceClass = p
          ? classifyPriceEvidence(p.price_text, [...(p.highlights ?? []), ...(p.incentives_list ?? [])])
          : null;
        const priceCents =
          priceClass?.kind === 'exact' && priceClass.exactDollars !== null
            ? priceClass.exactDollars * 100
            : null;
        const plan = p?.deposit_list?.length
          ? parseDepositLines(p.deposit_list).plans.find((x) => x.kind !== 'supplement')
          : undefined;
        const first = plan?.instalments?.[0] ?? null;
        const depositTotal = plan?.total ?? null;
        const depositTotalText =
          plan?.totalText ??
          (depositTotal !== null ? fmtCAD(depositTotal) : null);
        const down =
          priceCents !== null ? downPaymentDollars(priceCents / 100, assumptions.downPct) : null;
        const remainingDown =
          down !== null && depositTotal !== null ? Math.max(0, down - depositTotal) : null;
        const monthly =
          priceCents !== null && down !== null
            ? monthlyMortgagePaymentCents(
                Math.round((priceCents / 100 - down) * 100),
                assumptions.ratePct,
                assumptions.amortYears,
              ) / 100
            : null;
        return {
          entry,
          title,
          city: p?.city ?? null,
          priceText: p?.price_text ?? null,
          priceBasis: p?.price_basis ?? null,
          first,
          depositTotal,
          depositTotalText,
          down,
          remainingDown,
          monthly,
          loaded: Boolean(p),
        };
      }),
    [entries, projects, assumptions],
  );

  // Which cash fields actually differ across the selection — marked,
  // never ranked.
  const differs = (values: (number | null)[]) => {
    const known = values.filter((v): v is number => v !== null);
    return known.length > 1 && new Set(known.map((v) => Math.round(v))).size > 1;
  };
  const diffFlags = {
    first: differs(timeline.map((t) => t.first?.amount ?? null)),
    total: differs(timeline.map((t) => t.depositTotal)),
    down: differs(timeline.map((t) => t.down)),
    remaining: differs(timeline.map((t) => t.remainingDown)),
    monthly: differs(timeline.map((t) => t.monthly)),
  };

  const steps = [
    { label: 'Shortlist', done: entries.length > 0 },
    { label: 'Compare', done: entries.length >= 2 },
    { label: 'Numbers', done: false },
    { label: 'Next step', done: false },
  ];
  const currentStep = steps.findIndex((s) => !s.done);

  return (
    <div className="ct-tray" role="region" aria-label="Compare tray" ref={trayRef}>
      {open && !readOnly && (
        <div className="ct-panel">
          <div className="ct-panel-head">
            <h2>Add or replace a project</h2>
            <span><Link href={shortlistHref} className="ct-link">Back to shortlist →</Link>{entries.length>0 && <> · <button type="button" className="ct-link" onClick={clearAll}>Clear all</button></>}</span>
          </div>
          <label className="ct-search-label" htmlFor="ct-add-search">
            Search by project or city
          </label>
          <input
            id="ct-add-search"
            className="ct-search"
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPendingReplace(null);
              setNotice(null);
            }}
            placeholder="e.g. Brampton, or a project name"
            autoComplete="off"
          />
          {searching && <p className="ct-note">Searching…</p>}
          {notice && (
            <p className="ct-note" role="status">
              {notice}
            </p>
          )}
          {pendingReplace && (
            <div className="ct-replace" role="group" aria-label="Choose a project to replace">
              <p>
                Compare holds {COMPARE_MAX} projects. Replace which one with{' '}
                <strong>{pendingReplace.title}</strong>?
              </p>
              <div className="ct-replace-btns">
                {timeline.map((t) => (
                  <button
                    key={t.entry.id}
                    type="button"
                    className="ct-btn"
                    onClick={() => replaceWith(t.entry)}
                  >
                    Replace {t.title}
                  </button>
                ))}
                <button
                  type="button"
                  className="ct-btn ct-btn-quiet"
                  onClick={() => setPendingReplace(null)}
                >
                  Keep current three
                </button>
              </div>
            </div>
          )}
          {query.trim().length >= 2 && hits.length > 0 && (
            <ul className="ct-hits">
              {hits.map((p) => {
                const already = entries.some(
                  (e) => compareEntryKey(e.id) === compareEntryKey(`c21-${p.id}`),
                );
                return (
                  <li key={p.id} className="ct-hit">
                    <div className="ct-hit-main">
                      <span className="ct-hit-title">{p.title}</span>
                      <span className="ct-hit-sub">
                        {[p.city, p.price_text].filter(Boolean).join(' · ') ||
                          'Details not published'}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="ct-btn"
                      disabled={already}
                      onClick={() => addProject(p)}
                    >
                      {already
                        ? 'Already comparing'
                        : entries.length >= COMPARE_MAX
                          ? 'Replace…'
                          : 'Add'}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {query.trim().length >= 2 && !searching && hits.length === 0 && (
            <p className="ct-note">
              No projects match “{query.trim()}”. Try a city name, or{' '}
              <Link href={shortlistHref}>pick from your shortlist</Link>.
            </p>
          )}
        </div>
      )}

      <div className="ct-bar">
        <div className="ct-bar-top">
          <div className="ct-count">
            <strong>
              {compareTrayLabel(entries.length)} · Compare now
            </strong>
            <span className="ct-titles">
              {timeline.length
                ? timeline.map((t) => t.title).join('  ·  ')
                : 'Nothing selected yet — add a project to start.'}
            </span>
          </div>
          <ol className="ct-steps" aria-label="Guided journey progress">
            {steps.map((s, i) => (
              <li
                key={s.label}
                className={`ct-step${s.done ? ' is-done' : ''}${i === currentStep ? ' is-current' : ''}`}
                aria-current={i === currentStep ? 'step' : undefined}
              >
                {s.done ? '✓ ' : ''}
                {s.label}
              </li>
            ))}
          </ol>
          <div className="ct-actions">
            {!readOnly && (
              <>
                <button
                  type="button"
                  className="ct-btn"
                  aria-expanded={open}
                  onClick={() => setOpen((v) => !v)}
                >
                  {open ? 'Close add / replace' : 'Add / replace'}
                </button>

              </>
            )}
            {entries.length >= 1 ? (
              <>
                <Link
                  className="ct-btn ct-btn-primary"
                  href={`/compare?ids=${entries.map((e) => encodeURIComponent(e.id)).join(',')}`}
                >
                  Compare now
                </Link>
                <button type="button" className="ct-btn" aria-expanded={cashOpen} onClick={() => setCashOpen(v=>!v)}>{cashOpen?'Hide details':'Details'}</button>
              </>
            ) : (
              <span className="ct-hint">
                {readOnly
                  ? 'Shared comparison — read-only'
                  : entries.length === 1
                    ? 'Add one more to compare side by side'
                    : 'Add two projects to compare'}
              </span>
            )}
          </div>
        </div>

        {timeline.length > 0 && cashOpen && (
          <div className="ct-cash" aria-label="Cash timeline summary">
            <p className="ct-cash-note">
              Cash timeline — same assumptions for every project: {assumptions.downPct}% down ·{' '}
              {rateAssumptionLabel(assumptions.ratePct, assumptions.rateIsExample)} ·{' '}
              {assumptions.amortYears}-year amortization ({assumptions.source}). Estimates only;
              deposits count toward the down payment.
              Fields marked <span className="ct-diff">differs</span> are not the same across
              these projects.
            </p>
            <div className="ct-cash-scroll">
              {timeline.map((t) => (
                <div key={t.entry.id} className="ct-cash-card">
                  <div className="ct-cash-title">
                    <span>
                      {t.title}
                      {t.city ? <span className="ct-cash-city"> · {t.city}</span> : null}
                    </span>
                    {!readOnly && (
                      <button
                        type="button"
                        className="ct-remove"
                        aria-label={`Remove ${t.title} from compare`}
                        onClick={() => removeEntry(t.entry)}
                      >
                        ×
                      </button>
                    )}
                  </div>
                  <dl className="ct-cash-rows">
                    <div>
                      <dt>Price</dt>
                      <dd>
                        {t.priceText || 'Not published'}
                        {t.priceBasis ? (
                          <span className="ct-cash-sub"> · {t.priceBasis}</span>
                        ) : null}
                      </dd>
                    </div>
                    <div>
                      <dt>
                        First deposit {diffFlags.first && <span className="ct-diff">differs</span>}
                      </dt>
                      <dd>
                        {t.first
                          ? `${fmtCAD(t.first.amount)} ${t.first.when.toLowerCase()}`
                          : 'Not published'}
                      </dd>
                    </div>
                    <div>
                      <dt>
                        Deposit total {diffFlags.total && <span className="ct-diff">differs</span>}
                      </dt>
                      <dd>{t.depositTotalText ?? 'Not published'}</dd>
                    </div>
                    <div>
                      <dt>
                        Down payment total (est.){' '}
                        {diffFlags.down && <span className="ct-diff">differs</span>}
                      </dt>
                      <dd>{t.down !== null ? fmtCAD(t.down) : '—'}</dd>
                    </div>
                    <div>
                      <dt>
                        Down still due at closing (est.){' '}
                        {diffFlags.remaining && <span className="ct-diff">differs</span>}
                      </dt>
                      <dd>{t.remainingDown !== null ? fmtCAD(t.remainingDown) : '—'}</dd>
                    </div>
                    <div>
                      <dt>
                        Monthly mortgage (est.){' '}
                        {diffFlags.monthly && <span className="ct-diff">differs</span>}
                      </dt>
                      <dd>{t.monthly !== null ? `${fmtCAD(t.monthly)}/mo` : '—'}</dd>
                    </div>
                  </dl>
                  {!t.loaded && (
                    <p className="ct-cash-sub">Loading project details…</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


/**
 * Compact persistent tray for EVERY buyer surface (Phase 3): mounted
 * by SiteChrome, the homepage, and the own-chrome segment layouts
 * (directory / projects / blogs / shortlist). Reads the ONE shared
 * compare store on mount (survives refresh), follows same-tab and
 * cross-tab changes, renders nothing when empty, and stays off
 * /compare (the full tray owns that page) and off admin/CRM/auth
 * surfaces. While visible it reserves body bottom padding and
 * publishes --findle-tray-offset so the Ask pill stacks above it
 * instead of overlapping it. Copy is the shared
 * "N homes selected · Compare now".
 */
const TRAY_EXCLUDED = [
  '/compare', '/admin', '/crm', '/agents', '/mortgage', '/sign-in',
  '/sign-up', '/reset-password', '/forgot-password', '/portal',
  '/intake', '/app', '/messages',
];

export function PersistentCompareTray({ className = '' }: { className?: string }) {
  const pathname = usePathname() || '/';
  const [entries, setEntries] = useState<CompareEntry[]>([]);
  const trayRef = useRef<HTMLDivElement | null>(null);
  const excluded = TRAY_EXCLUDED.some(
    (p) => pathname === p || pathname.startsWith(p + '/'),
  );
  useEffect(() => {
    const sync = () => setEntries(loadCompareEntries());
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener(COMPARE_CHANGED_EVENT, sync);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(COMPARE_CHANGED_EVENT, sync);
      window.removeEventListener('focus', sync);
    };
  }, []);
  const visible = !excluded && entries.length > 0;
  useEffect(() => {
    const el = trayRef.current;
    if (!visible || !el) return;
    const previous = document.body.style.paddingBottom;
    const apply = () => {
      document.body.style.paddingBottom = `${el.offsetHeight + 24}px`;
      document.documentElement.style.setProperty(
        '--findle-tray-offset',
        `${el.offsetHeight + (parseFloat(getComputedStyle(el).bottom) || 12) + 12}px`,
      );
    };
    apply();
    const observer = new ResizeObserver(apply);
    if (el instanceof Element) observer.observe(el);
    return () => {
      observer.disconnect();
      document.body.style.paddingBottom = previous;
      document.documentElement.style.removeProperty('--findle-tray-offset');
    };
  }, [visible, entries.length]);
  if (!visible) return null;
  const href = `/compare?ids=${entries.map((e) => encodeURIComponent(e.id)).join(',')}`;
  // Project pages carry their own mobile bottom bar; sit above it.
  const projectClass = pathname.startsWith('/projects/') ? ' ct-persistent--project' : '';
  return (
    <div
      className={`ct-persistent${projectClass} ${className}`}
      role="region"
      aria-label="Compare tray"
      ref={trayRef}
    >
      <span>
        <strong>{compareTrayLabel(entries.length)}</strong>
        {entries.some((e) => e.title) && (
          <span className="ct-persistent-titles">
            {' '}· {entries.map((e) => e.title ?? 'Selected home').join(' · ')}
          </span>
        )}
      </span>
      <Link className="ct-btn ct-btn-primary" href={href}>
        Compare now
      </Link>
    </div>
  );
}
