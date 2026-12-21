'use client';

import { useState, useEffect, useRef, Suspense } from 'react';
import AuthHeaderSlot from '../components/AuthHeaderSlot';
import FwFooterSocial from '../components/FwFooterSocial';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { supabase } from '../../lib/supabase';
import { projectUrl } from '../../lib/project-url';
import { formatBeds } from '../../lib/format';
import {
  resolveCompareSelection,
  asLookupClient,
  parseProjectId,
  COMPARE_MAX,
  type CompareProblem,
} from '../../lib/project-resolver';
import { parseExactLeadingPrice as parseLeadingPrice } from '../../lib/project-matching';
import { priceVerificationLabel, splitPriceRows } from '../../lib/ux-labels';
import { parseDepositLines } from '../../lib/deposits';
import { findOccupancyLines } from '../../lib/help-me-choose';
import { takeCompareNotice } from '../../lib/compare-notice';
import { compareEntryKey, loadCompareEntries, mergeCompareSelection, parseCompareEntries, writeCompareEntries, type CompareEntry } from '../../lib/compare-store';
import HelpMeChoose from '../compare/HelpMeChoose';
import ShareAnswers from '../compare/ShareAnswers';
import VipModal from '../components/VipModal';
import SafeImage from '../components/SafeImage';
import { rateAssumptionLabel, resolveGuidedAssumptionsWithSource, readGuidedJourney } from '../../lib/finance-assumptions';
import './futuristic-compare.css';

// Futuristic White — Compare page (/compare). Scoped under .fw-cmp.
// CompareView is moved here verbatim from app/compare/page.tsx — same
// data loading, same rows, same cost estimates, same share flow — only
// the styling changed. HelpMeChoose, ShareAnswers and VipModal are
// imported untouched and restyled via descendant selectors in
// futuristic-compare.css (HelpMeChoose is also used by the admin
// help-me-choose page, so its source file must stay untouched).

// Ported from app/tools/pre-construction-comparison/ComparisonTool.tsx:
// occupancy, assignment, levies/caps, ongoing costs, sales contact and
// source are regex-mined from the builder's own highlights/incentives
// text — never invented. "Not published" when nothing is found.
function allText(p: any): string[] {
  return [...(p.highlights || []), ...(p.incentives_list || [])];
}
function findLines(p: any, re: RegExp, exclude?: RegExp): string[] {
  return allText(p).filter((line: string) => re.test(line) && !(exclude && exclude.test(line)));
}
function LineList({ lines }: { lines: string[] }) {
  if (!lines.length) return <span className="cmp-line-empty">Not published</span>;
  return (
    <ul className="space-y-1.5">
      {lines.map((line, i) => (
        <li key={i} className="cmp-line-item">{line}</li>
      ))}
    </ul>
  );
}

interface Row {
  label: string;
  get: (p: any) => React.ReactNode;
  priority?: boolean;
  text?: (p: any) => string;
}

// Cost estimates use the shared exact-price helper
// (lib/project-matching): a decade band ("Townhomes from the
// $600,000s") is NOT an exact price (F07), so banded prices return
// null here and the cost rows show "—" instead of an estimate built
// on the band floor.

const fmtCAD = (n: number) => '$' + Math.round(n).toLocaleString();

function CompareView() {
  const searchParams = useSearchParams();
  const idsParam = searchParams.get('ids') || '';
  // Finance assumptions handed over by the linking surface (F1,
  // remediation 2026-11-13): the detailed comparison tool passes the
  // rate/down-payment the buyer chose there. Invalid or absent values
  // fall back to the disclosed defaults below — and the footer states
  // the assumptions actually used, so a swap is never silent.
  const numParam = (name: string, min: number, max: number): number | null => {
    const raw = searchParams.get(name);
    if (raw === null) return null;
    const v = Number(raw);
    return Number.isFinite(v) && v >= min && v <= max ? v : null;
  };
  // ONE shared assumption source (lib/finance-assumptions): URL values
  // win, then the buyer's guided journey, then the disclosed example
  // (4.79% exactly — never rounded). Provenance is kept so the example
  // rate is labelled as an example, not guessed from the number.
  const journeyAssumptions = typeof window !== 'undefined' ? readGuidedJourney().assumptions : null;
  const resolvedAssumptions = resolveGuidedAssumptionsWithSource(journeyAssumptions);
  const urlRate = numParam('rate', 0, 25);
  const effRate = urlRate ?? resolvedAssumptions.ratePct;
  const effRateIsExample = urlRate === null && resolvedAssumptions.rateIsExample;
  const effDown = numParam('down', 0, 100) ?? resolvedAssumptions.downPct;
  const effAmort = numParam('amort', 1, 40) ?? resolvedAssumptions.amortYears;
  const effFtb = searchParams.get('ftb') === '1';
  // Raw ids straight from the URL — the resolver normalizes them
  // (order preserved, deduped by canonical identity, max 3) and
  // reports invalid entries instead of dropping the valid ones.
  const rawIds = idsParam.split(',').filter(Boolean);

  const [projects, setProjects] = useState<any[]>([]);
  const [problems, setProblems] = useState<CompareProblem[]>([]);
  const [loading, setLoading] = useState(true);
  // A failed project fetch is an explained state, never a silent empty
  // view: with ids in the URL, "Nothing to compare yet" would tell the
  // buyer they selected nothing when the load itself failed.
  const [loadError, setLoadError] = useState(false);
  const [vipOpen, setVipOpen] = useState(false);
  const [vipProject, setVipProject] = useState('');
  // Shared (read-only) comparison opened by token: /compare?share=<token>.
  // The session snapshot is shown as read-only; contact details and
  // private uploads are never in a share link.
  const shareToken = searchParams.get('share') || '';
  const rawFrom = searchParams.get('from') || '';
  const returnTo = rawFrom.startsWith('/') && !rawFrom.startsWith('//') ? rawFrom : '/directory';
  const [shareSummary, setShareSummary] = useState<string | null>(null);
  const [shareNotice, setShareNotice] = useState<string | null>(null);
  const [costs, setCosts] = useState<Record<string, { monthly: number; upfront: number; complete: boolean; excludes: string[] } | null>>({});
  const [costsLoading, setCostsLoading] = useState(false);
  // Phase 3 defect fix round 2: a project add navigates here immediately,
  // so the toast is queued in sessionStorage by the add surface and taken
  // on arrival. The ref guard keeps a double-invoked mount effect (dev
  // StrictMode) from consuming the notice before it renders.
  const [compareNotice, setCompareNotice] = useState<string | null>(null);
  const compareNoticeTaken = useRef(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [diffOnly, setDiffOnly] = useState(false);
  const [showAllRows, setShowAllRows] = useState(false);
  useEffect(() => {
    if (compareNoticeTaken.current) return;
    compareNoticeTaken.current = true;
    setCompareNotice(takeCompareNotice());
  }, []);

  useEffect(() => {
    document.title = 'Compare Projects | Findle';
  }, []);

  useEffect(() => {
    async function load() {
      try {
        setLoading(true);
        setLoadError(false);
        // Shared link first: resolve the session's projects, then compare
        // the live figures with the snapshot — newer information is
        // flagged, never silently swapped in.
        // Selection sources, in order (F02): explicit ?ids=, a shared
        // ?share= snapshot, else the ONE shared compare store — so
        // picks made in the directory (or ask/detail) open here even
        // on a bare /compare, instead of "Nothing to compare yet".
        let ids = rawIds;
        let mergedEntries: CompareEntry[] = [];
        if (!shareToken) {
          // Adds NEVER overwrite: explicit ?ids= (e.g. a FindleGPT card's
          // single-id Compare link) merge INTO the stored selection —
          // existing homes keep their slots, incoming homes fill free
          // slots up to the cap. A bare /compare just reopens the store.
          const merged = mergeCompareSelection(
            loadCompareEntries(),
            parseCompareEntries(rawIds),
          );
          mergedEntries = merged.entries;
          ids = merged.entries.map((e) => e.id);
          if (merged.skipped.length) {
            setCompareNotice(
              'Compare already holds 3 homes, so nothing was replaced. Remove one in the tray, then add the other home.',
            );
          }
        }
        if (shareToken) {
          try {
            const r = await fetch(`/api/help-me-choose/session?token=${encodeURIComponent(shareToken)}`);
            const d = await r.json().catch(() => ({}));
            if (r.ok && d?.session) {
              ids = Array.isArray(d.session.listing_ids) ? d.session.listing_ids : [];
              const snap = d.session.snapshot as { summary?: string; homes?: { label?: string; priceCents?: number | null }[] } | null;
              if (snap?.summary) setShareSummary(snap.summary);
              setShareNotice('Shared comparison — read-only. Figures are as shown when the link was created.');
            } else {
              setProblems([{ raw: shareToken, reason: d?.error || 'This comparison link has expired or does not exist.' }]);
            }
          } catch {
            setLoadError(true);
          }
        }
        // Phase A (§4): every id form resolves through the shared
        // resolver — c21-<uuid>, bare UUID, or slug — against
        // c21_portal_listings only. The legacy `projects` table (0 rows)
        // is never a read target, so a bare-UUID or slug link no longer
        // renders an empty state. Unresolvable ids are reported, and the
        // valid selections still load.
        const { rows, problems: found, loadFailed } = await resolveCompareSelection(ids, asLookupClient(supabase));
        // Invalid ?ids= entries are dropped by parseCompareEntries
        // before the resolver can report them (T03, Dec 21, 2026):
        // surface them as problems so a bad link is explained, never
        // a silent "Nothing to compare yet".
        const invalidUrlIds: CompareProblem[] = shareToken
          ? []
          : rawIds
              .filter((raw) => {
                const kind = parseProjectId(raw).kind;
                return kind === 'unknown' || kind === 'demo';
              })
              .map((raw) => ({
                raw,
                reason: 'This is not a valid project link, so it could not be added.',
              }));
        setProjects(rows);
        // Persist the MERGED selection (titles backfilled from the
        // resolved rows) so a later bare /compare / refresh reopens the
        // same comparison. Writing only the URL ids here was the
        // FindleGPT overwrite defect: one card link replaced the whole
        // tray. A shared snapshot never touches the visitor's store.
        if (!shareToken && mergedEntries.length) {
          const titleByKey = new Map(
            rows.map((row: any) => [compareEntryKey(row._routeId), row.title ?? null]),
          );
          writeCompareEntries(
            mergedEntries.map((e) => ({
              id: e.id,
              title: titleByKey.get(compareEntryKey(e.id)) ?? e.title,
            })),
          );
        }
        // Preserve a share-link problem alongside resolver problems.
        setProblems((prev) =>
          shareToken && prev.length ? [...prev, ...found] : [...invalidUrlIds, ...found],
        );
        // Flag newer information: a live starting price that differs
        // from the snapshot price means the sheet may have changed.
        if (shareToken && rows.length) {
          try {
            const r2 = await fetch(`/api/help-me-choose/session?token=${encodeURIComponent(shareToken)}`);
            const d2 = await r2.json().catch(() => ({}));
            const snapHomes = d2?.session?.snapshot?.homes as { priceCents?: number | null }[] | undefined;
            if (Array.isArray(snapHomes)) {
              const changed = rows.some((row: any, i: number) => {
                const live = parseLeadingPrice(row.price_text);
                const snapPrice = snapHomes[i]?.priceCents;
                return live !== null && snapPrice !== null && snapPrice !== undefined && live * 100 !== snapPrice;
              });
              if (changed) setShareNotice('Shared comparison — read-only. Newer pricing information exists since this link was created — confirm the current price with Sales before deciding.');
            }
          } catch { /* flag is best-effort */ }
        }
        // A failed fetch is a load error, not an empty selection: the
        // error box renders instead of "Nothing to compare yet".
        setLoadError(loadFailed && rows.length === 0);
      } catch (e) {
        console.error('Compare load failed:', e);
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    }
    // Always load: with no URL ids the shared store may still hold a
    // selection; load() resolves to the empty state when it does not.
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsParam, shareToken]);

  // Cost estimates come from the deterministic /api/cost-estimate endpoint
  // (same Ontario math as the Ask-page calculator) — never model arithmetic,
  // never a guessed number. Projects without a parseable price get "—".
  useEffect(() => {
    if (!projects.length) return;
    let cancelled = false;
    async function fetchCosts() {
      setCostsLoading(true);
      const out: Record<string, { monthly: number; upfront: number; complete: boolean; excludes: string[] } | null> = {};
      for (const p of projects) {
        const price = parseLeadingPrice(p.price_text);
        if (price === null) {
          out[p._routeId] = null;
          continue;
        }
        try {
          const r = await fetch('/api/cost-estimate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              price,
              rate: effRate,
              downPaymentPct: effDown,
              amortYears: effAmort,
              firstTimeBuyer: effFtb,
            }),
          });
          const d = await r.json();
          out[p._routeId] =
            d?.monthly && d?.upfront
              ? {
                  monthly: d.monthly.total,
                  upfront: d.upfront.cashRequired,
                  complete: d.monthly.complete !== false,
                  excludes: Array.isArray(d.monthly.excludes) ? d.monthly.excludes : [],
                }
              : null;
        } catch {
          out[p._routeId] = null;
        }
      }
      if (!cancelled) {
        setCosts(out);
        setCostsLoading(false);
      }
    }
    fetchCosts();
    return () => {
      cancelled = true;
    };
  }, [projects, effRate, effDown, effAmort, effFtb]);

  const rows: Row[] = [
    {
      label: 'Starting price', priority: true,
      get: (p) => (
        <div>
          {splitPriceRows(p.price_text||'Pricing TBA').map((row)=>(<span key={row} className="cmp-cell-price" style={{display:'block',overflowWrap:'anywhere'}}>{row}</span>))}
          <span className="cmp-cell-muted">
            Project starting price · Model price needs confirmation
          </span>
        </div>
      ),
    },
    {
      label: 'Estimated monthly mortgage', priority: true,
      get: (p) => {
        if (parseLeadingPrice(p.price_text) === null)
          return <span className="cmp-cell-text">Unknown</span>;
        const c = costs[p._routeId];
        if (c === undefined)
          return <span className="cmp-cell-muted">{costsLoading ? 'Calculating…' : '—'}</span>;
        if (c === null) return <span className="cmp-cell-text">Unknown</span>;
        return (
          <span className="cmp-cell-price">
            {fmtCAD(c.monthly)}
            <span className="cmp-per"> /mo</span>
            {!c.complete && (
              <span className="cmp-warn">
                Partial — excludes {c.excludes.join(', ')}
              </span>
            )}
          </span>
        );
      },
    },
    {
      label: 'Known closing cash (est.)', priority: true,
      get: (p) => {
        if (parseLeadingPrice(p.price_text) === null)
          return <span className="cmp-cell-text">Unknown</span>;
        const c = costs[p._routeId];
        if (c === undefined)
          return <span className="cmp-cell-muted">{costsLoading ? 'Calculating…' : '—'}</span>;
        if (c === null) return <span className="cmp-cell-text">Unknown</span>;
        return <span className="cmp-cell-price">{fmtCAD(c.upfront)}</span>;
      },
    },
    {
      label: 'First deposit', priority: true,
      text: (p) => { const plan=parseDepositLines(p.deposit_list||[]).plans.find((x:any)=>x.instalments?.length); return plan?.instalments?.[0] ? `${plan.instalments[0].amount}` : 'unknown'; },
      get: (p) => { const plan=parseDepositLines(p.deposit_list||[]).plans.find((x:any)=>x.instalments?.length); const f=plan?.instalments?.[0]; return <span className="cmp-cell-text">{f ? `${fmtCAD(f.amount)} — ${f.when}` : 'Unknown — not published'}</span>; },
    },
    {
      label: 'Total deposit', priority: true,
      text: (p) => { const plan=parseDepositLines(p.deposit_list||[]).plans.find((x:any)=>x.instalments?.length); return plan?.total!=null?`${plan.total}`:'unknown'; },
      get: (p) => { const plan=parseDepositLines(p.deposit_list||[]).plans.find((x:any)=>x.instalments?.length); return <span className="cmp-cell-text">{plan?.total!=null ? fmtCAD(plan.total) : 'Unknown — not published'}</span>; },
    },
    {
      label: 'Missing information', priority: true,
      text: (p) => [!p.price_text&&'price',!p.deposit_list?.length&&'deposits',!formatBeds(p.beds_text)&&'bedrooms'].filter(Boolean).join(',')||'none',
      get: (p) => { const m=[!p.price_text&&'starting price',!p.deposit_list?.length&&'deposit schedule',!formatBeds(p.beds_text)&&'bedrooms',!p.price_basis&&'price basis'].filter(Boolean) as string[]; return <span className="cmp-cell-text">{m.length?m.join(', '):'Model price needs confirmation'}</span>; },
    },
    {
      label: 'Developer',
      get: (p) => <span className="cmp-cell-text">{p.developer || '—'}</span>,
    },
    {
      label: 'City',
      get: (p) => <span className="cmp-cell-text">{p.city || '—'}</span>,
    },
    {
      label: 'Area',
      get: (p) => <span className="cmp-cell-text">{p.neighborhood || '—'}</span>,
    },
    {
      // Phase C (§15): this row shows the bedroom range, so it is
      // labelled Bedrooms — the old "Home types" label put bedroom
      // text under a home-type heading. Unknown bedrooms render as
      // "Not published", never as a status phrase or placeholder.
      label: 'Bedrooms',
      get: (p) => <span className="cmp-cell-text">{formatBeds(p.beds_text) || 'Not published'}</span>,
    },
    {
      label: 'Size',
      get: (p) => <span className="cmp-cell-text">{p.sqft_text || '—'}</span>,
    },
    {
      label: 'Status',
      get: (p) => (
        <span className="cmp-status">
          {p.selling_status || '—'}
        </span>
      ),
    },
    {
      label: 'Incentives',
      get: (p) =>
        p.incentives_list?.length ? (
          <ul className="space-y-1.5">
            {p.incentives_list.slice(0, 5).map((x: string, i: number) => (
              <li key={i} className="cmp-line-item">✓ {x}</li>
            ))}
          </ul>
        ) : (
          <span className="cmp-line-empty">Not published</span>
        ),
    },
    {
      label: 'Deposits',
      get: (p) => {
        if (!p.deposit_list?.length) {
          return <span className="cmp-line-item">Needs confirmation — deposit schedule not published.</span>;
        }
        const parsed = parseDepositLines(p.deposit_list);
        const plan = parsed.plans.find((x) => x.kind !== 'supplement' && x.instalments?.length);
        if (plan?.instalments?.length) {
          let running = 0;
          return (
            <ul className="space-y-1.5">
              {plan.instalments.map((inst, i) => {
                running += inst.amount;
                return (
                  <li key={i} className="cmp-line-item">
                    {fmtCAD(inst.amount)} — {inst.when}
                    <span className="cmp-line-run">Running total: {fmtCAD(running)}</span>
                  </li>
                );
              })}
              {plan.total !== null && (
                <li className="cmp-line-total">
                  Stated total: {fmtCAD(plan.total)}
                  {running !== plan.total && ' — instalments do not add to the stated total; confirm with the builder.'}
                </li>
              )}
            </ul>
          );
        }
        return (
          <ul className="space-y-1.5">
            {p.deposit_list.slice(0, 5).map((x: string, i: number) => (
              <li key={i} className="cmp-line-item">{x}</li>
            ))}
          </ul>
        );
      },
    },
    {
      label: 'Estimated occupancy', priority: true,
      get: (p) => <LineList lines={findOccupancyLines(p.highlights || [], p.incentives_list || [])} />,
    },
    {
      label: 'Assignment',
      get: (p) => <LineList lines={findLines(p, /assign/i, /rebate/i)} />,
    },
    {
      label: 'Development charges & closing-cost caps',
      get: (p) => {
        const lines = findLines(p, /development charge|dev charge|levy|levies|capped closing costs/i);
        const hasCapOnly = lines.length > 0 && lines.every((l: string) => /capped closing costs/i.test(l) && !/levy|development charge/i.test(l));
        return (
          <>
            <LineList lines={lines} />
            {hasCapOnly && (
              <span className="cmp-warn">
                Cap scope unverified — confirm which charges the cap covers with the builder.
              </span>
            )}
          </>
        );
      },
    },
    {
      label: 'Ongoing costs',
      get: (p) => <LineList lines={findLines(p, /potl|condo fee|no condo fee|\/mo\b|per month/i)} />,
    },
    {
      label: 'Sales contact',
      get: (p) => <LineList lines={findLines(p, /sales|contact|@|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b|\(\d{3}\)\s*\d{3}/i)} />,
    },
    {
      label: 'Source & last checked',
      get: (p) => (
        <span className="cmp-line-item">
          {priceVerificationLabel({ exactPricePublished: Boolean(p.price_text), priceBasisLabel: p.price_basis || null })}
          {p.price_basis ? ` Price basis: ${p.price_basis}.` : ''}
        </span>
      ),
    },
  ];
  const ORDER=['Starting price','First deposit','Total deposit','Estimated occupancy','Estimated monthly mortgage','Known closing cash (est.)','Missing information'];
  const orderedRows=[...rows].sort((a,b)=>{const ai=ORDER.indexOf(a.label),bi=ORDER.indexOf(b.label);return (ai<0?99:ai)-(bi<0?99:bi);});
  const visibleRows=orderedRows.filter(r=>{
    if(!showAllRows && !r.priority) return false;
    if(diffOnly && projects.length>1 && r.text){const vals=new Set(projects.map(r.text)); if(vals.size<2) return false;}
    return true;
  });

  return (
    <div className="fw-cmp">
      <nav className="cmp-nav">
        <div className="cmp-wrap">
          <div className="cmp-nav-in cmp-glass">
            <a href="/" className="cmp-logo" aria-label="Findle Global home">
              <img decoding="async" className="cmp-logo-full" src="/assets/findle-logo.webp" alt="Findle" />
            </a>
            <div className="cmp-links">
              <a href="/directory">Projects</a>
              <a href="/ask">FindleGPT</a>
              <a href="/finance">Finance</a>
              <a href="/cities">Cities</a>
              <a href="/my">Saved homes</a>
            </div>
            <div className="cmp-nav-cta">
              <AuthHeaderSlot signInClassName="cmp-btn cmp-btn-ghost" />
              <a className="cmp-btn cmp-btn-dark" href="/directory">
                Browse projects <span className="cmp-arr">↗</span>
              </a>
              <button
                type="button"
                className="cmp-menu-btn"
                aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((v) => !v)}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M4 7h16M4 12h16M4 17h16" />
                </svg>
              </button>
            </div>
          </div>
          <div className="cmp-menu-sheet cmp-glass" data-open={menuOpen}>
            <a href="/directory" onClick={() => setMenuOpen(false)}>
              Projects
            </a>
            <a href="/ask" onClick={() => setMenuOpen(false)}>
              FindleGPT
            </a>
            <a href="/finance" onClick={() => setMenuOpen(false)}>
              Finance
            </a>
            <a href="/cities" onClick={() => setMenuOpen(false)}>
              Cities
            </a>
            <a href="/my" onClick={() => setMenuOpen(false)}>
              Saved homes
            </a>
            <AuthHeaderSlot onNavigate={() => setMenuOpen(false)} />
          </div>
        </div>
      </nav>

      <main className="cmp-main">
        <div className="cmp-wrap">
          <div className="cmp-crumb-row">
            <nav className="cmp-mono cmp-crumb" aria-label="Breadcrumb">
              <Link href="/directory">Projects</Link>
              <span aria-hidden="true"> / </span>
              <span aria-current="page">Compare projects</span>
            </nav>
          </div>

          <div className="cmp-eyebrow">Side-by-side</div>
          <h1>Compare projects</h1>
          <p className="cmp-lede">
            Line up to three developments — prices, specs, incentives and deposits —
            to see which fits your move.
          </p>

          {compareNotice && (
            <div className="cmp-notice" role="status" data-testid="compare-notice">
              <p>
                {compareNotice}{' '}
                <button
                  type="button"
                  onClick={() => setCompareNotice(null)}
                  className="cmp-dismiss"
                >
                  Dismiss
                </button>
              </p>
            </div>
          )}

          {problems.length > 0 && !loadError && (
            <div className="cmp-problem" role="status">
              <p>
                {projects.length > 0
                  ? 'Some selections could not be added — the rest are shown below.'
                  : 'Nothing in that link could be opened.'}
              </p>
              <ul className="space-y-1">
                {problems.map((p, i) => (
                  <li key={i}>
                    <span className="font-semibold">{p.raw}</span> — {p.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {projects.length > 0 && projects.length < COMPARE_MAX && (
            <p className="cmp-add-line">
              Comparing {projects.length} project{projects.length > 1 ? 's' : ''} — you can add up to{' '}
              {COMPARE_MAX}.{' '}
              <Link href={returnTo}>
                {projects.length === 1 ? 'Add a second project to compare →' : 'Add another project →'}
              </Link>
            </p>
          )}

          {shareNotice && (
            <div className="cmp-notice" role="status" data-testid="share-notice">
              <p>{shareNotice}</p>
              {shareSummary && <p className="cmp-notice-sub">{shareSummary}</p>}
            </div>
          )}

          {/* Buyer-facing answers surface: on a shared comparison, answers
              from the Sales team / the builder appear here — who, when, which
              project/unit — with newer answers flagged. */}
          {shareToken && <ShareAnswers token={shareToken} />}

          {loading ? (
            <div className="cmp-spinner-wrap">
              <div className="cmp-spinner" />
            </div>
          ) : loadError ? (
            <div className="cmp-error">
              <h2>We couldn&apos;t load these projects</h2>
              <p>
                Your comparison link is fine — the project data didn&apos;t load. Check your connection and try again.
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="cmp-btn cmp-btn-dark"
              >
                Try again
              </button>
            </div>
          ) : projects.length === 0 ? (
            <div className="cmp-empty">
              <h2>Nothing to compare yet</h2>
              <p>
                Tick “Compare” on any listing to add it here.
              </p>
              <Link href="/directory" className="cmp-btn cmp-btn-dark">
                Browse listings
              </Link>
            </div>
          ) : (
            <>
              <div className="cmp-actions" style={{marginBottom:12}}>
                <label><input type="checkbox" checked={diffOnly} onChange={(e)=>setDiffOnly(e.target.checked)} /> Differences only</label>
                <button type="button" className="cmp-btn cmp-btn-ghost" aria-expanded={showAllRows} onClick={()=>setShowAllRows(v=>!v)}>{showAllRows?'Show priority rows':'Expand full details'}</button>
              </div>
              {/* Desktop: side-by-side table. Mobile: both answers grouped
                  under each comparison row (no sideways scrolling). */}
              <div className="hidden md:block cmp-table-card">
                <div className="cmp-table-scroll">
                  <table className="cmp-table">
                    <thead>
                      <tr>
                        <th className="w-[140px] align-bottom pb-4" />
                        {projects.map((p) => (
                          <th key={p._routeId} className="align-top min-w-[220px]">
                            <Link href={projectUrl(p)} className="cmp-pcard">
                              <div className="cmp-pcard-img">
                                <SafeImage
                                  src={p.image_url || '/fallback-navy.jpg'}
                                  alt={p.title}
                                />
                              </div>
                              <div className="cmp-pcard-body">
                                <div className="cmp-pcard-dev">{p.developer}</div>
                                <div className="cmp-pcard-title">
                                  {p.title}
                                </div>
                                <div className="cmp-pcard-city">
                                  {p.city || 'Ontario'}
                                  {p.neighborhood ? ` · ${p.neighborhood}` : ''}
                                </div>
                              </div>
                            </Link>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.map((row) => (
                        <tr key={row.label}>
                          <td className="cmp-row-label">
                            {row.label}
                          </td>
                          {projects.map((p) => (
                            <td key={p._routeId}>
                              {row.get(p)}
                            </td>
                          ))}
                        </tr>
                      ))}
                      <tr>
                        <td />
                        {projects.map((p) => (
                          <td key={p._routeId}>
                            <div className="cmp-actions">
                              <Link href={`/finance/test-my-purchase?project=${encodeURIComponent(p._routeId)}`} className="cmp-btn cmp-btn-dark">Check my costs</Link>
                              <Link href={projectUrl(p)} className="cmp-btn cmp-btn-ghost">View home</Link>
                            </div>
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="md:hidden space-y-4" data-testid="compare-mobile">
                {visibleRows.map((row) => (
                  <div key={row.label} className="cmp-mobile-card">
                    <div className="cmp-mobile-label">{row.label}</div>
                    <div className="space-y-3">
                      {projects.map((p) => (
                        <div key={p._routeId} className="cmp-mobile-entry">
                          <div className="cmp-mobile-title">{p.title}</div>
                          {row.get(p)}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                <div className="cmp-mobile-actions">
                  {projects.map((p) => (
                    <div key={p._routeId} className="cmp-mobile-action-row">
                      <Link href={`/finance/test-my-purchase?project=${encodeURIComponent(p._routeId)}`} className="cmp-btn cmp-btn-dark">Check my costs — {p.title}</Link>
                      <Link href={projectUrl(p)} className="cmp-btn cmp-btn-ghost">View home — {p.title}</Link>
                    </div>
                  ))}
                </div>
              </div>
              <p className="cmp-footnote">
                Figures shown are builder-published and subject to change. Confirm pricing, availability
                and incentives with the sales centre before making decisions.
              </p>
              <p className="cmp-footnote">
                Monthly and upfront cost estimates assume {effDown}% down, {rateAssumptionLabel(effRate, effRateIsExample)}, {effAmort}-year amortization
                and Ontario land transfer tax. Monthly figures are the mortgage payment only — property tax, condo fees and
                heat/utilities are not published per project and are excluded, so treat the monthly figure as partial.
                Estimates only — not lender qualification. Verify with a mortgage professional.
              </p>
              {!shareToken && <HelpMeChoose projects={projects} />}
            </>
          )}
        </div>
      </main>

      <footer className="cmp-footer">
        <div className="cmp-wrap">
          <div className="cmp-foot">
            <div>
              <a href="/" className="cmp-logo" aria-label="Findle Global home">
                <img decoding="async" className="cmp-logo-full" src="/assets/findle-logo.webp" alt="Findle" />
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
                  <a href="/privacy">Privacy</a>
                </li>
                <li>
                  <a href="/terms">Terms</a>
                </li>
              </ul>
            </div>
          </div>
          <p className="cmp-disclaimer">
            Planning
            estimates only — never an offer, never financial advice. Century 21 Property Zone Realty
            Inc., Brokerage.
          </p>
          <p className="cmp-disclaimer">
            Findle Global is a real estate technology platform and is not a licensed real estate
            brokerage. All pre-construction project details — pricing, availability, floor plans,
            incentives — are sourced from developer and builder partners and subject to change
            without notice. Always conduct independent due diligence and consult a licensed real
            estate professional registered with RECO before making purchase decisions.
          </p>
          <div className="cmp-wordmark">Findle</div>
          <div className="cmp-foot-base cmp-mono">
            <span>© 2026 Findle Global</span>
            <FwFooterSocial />
            <span>Pre-construction · Resale · Rentals · Finance</span>
          </div>
        </div>
      </footer>

      <VipModal open={vipOpen} onClose={() => setVipOpen(false)} projectTitle={vipProject} />
    </div>
  );
}

export default function FuturisticCompare() {
  return (
    <Suspense
      fallback={
        // Server-rendered intro (SEO index-everything, Dec 21): the
        // useSearchParams bailout otherwise ships an empty shell with
        // no H1. This fallback carries the same H1/lede as CompareView
        // and is replaced on hydration, so there is never a duplicate.
        <div className="fw-cmp">
          <main className="cmp-main">
            <div className="cmp-wrap">
              <div className="cmp-eyebrow">Side-by-side</div>
              <h1>Compare projects</h1>
              <p className="cmp-lede">
                Line up to three pre-construction developments — prices, specs, incentives and
                deposits — to see which fits your move. Price basis, occupancy, assignment and
                development charges are shown side by side, with unknowns marked not published,
                never guessed. Add projects from the directory, or open a shared comparison link
                to see a saved selection here.
              </p>
              <div className="cmp-spinner-wrap">
                <div className="cmp-spinner" />
              </div>
            </div>
          </main>
        </div>
      }
    >
      <CompareView />
    </Suspense>
  );
}
