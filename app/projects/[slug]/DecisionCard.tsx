'use client';

// Guided-flow decision card (preview slice, Dec 2026): the project page
// answers "can I decide?" near the top — price + basis + confidence,
// deposit first/total, occupancy, floor-plan/availability status and a
// Cash Snapshot under ONE disclosed set of assumptions — before the
// long detail shell below. Missing facts stay missing: every unknown
// row says "Not published" and offers the ask-Findle action instead of
// a guessed figure. Save goes through lib/saved-homes (both local
// stores, canonical identity) and Compare through lib/compare-store
// (the ONE selection store), so both states match every other surface.
//
// Placement note for the coordinator: this renders from
// app/projects/[slug]/page.tsx ABOVE FuturisticProjectDetail (which is
// outside this slice's ownership), with top padding clearing that
// shell's fixed nav. No extra fixed/sticky bar is added — the detail
// shell already owns the mobile bottom bar, and a second one would
// cover it.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { monthlyMortgagePaymentCents } from '../../../lib/finance';
import {
  SAVED_CHANGED_EVENT,
  addSavedAcrossStores,
  canonicalSavedKey,
  readSavedIds,
  removeSavedAcrossStores,
} from '../../../lib/saved-homes';
import {
  GUIDED_JOURNEY_KEY,
  downPaymentDollars,
  rateAssumptionLabel,
  readGuidedJourney,
  resolveGuidedAssumptionsWithSource,
  writeGuidedAssumptions,
} from '../../../lib/finance-assumptions';
import {
  COMPARE_CHANGED_EVENT,
  COMPARE_MAX,
  compareEntryKey,
  loadCompareEntries,
  toggleCompareEntry,
  writeCompareEntries,
  type CompareEntry,
} from '../../../lib/compare-store';
import './decision-card.css';
import { announceGuestSave } from '../../../lib/signup-funnel';

export interface DecisionCardProps {
  /** Canonical `c21-<uuid>` route id. */
  id: string;
  slug: string;
  title: string;
  city: string | null;
  /** Display price exactly as published ("Pricing TBA" when unpublished). */
  priceLabel: string;
  /** Exact published starting price in dollars, or null (band/TBA/conflict). */
  exactPriceDollars: number | null;
  /** "Net of HST rebate" etc., or null when the basis is unpublished. */
  priceBasisLabel: string | null;
  /** Honest confidence line, e.g. "Not verified against a builder sheet yet". */
  priceConfidence: string;
  /** First explicit deposit instalment, or null when none is published. */
  depositFirst: { when: string; amount: number } | null;
  /** Numeric stated deposit total (first plan), or null. */
  depositTotalDollars: number | null;
  /** Deposit total/summary as published, or null when unpublished. */
  depositTotalText: string | null;
  /** How many deposit plans are on file (alternatives, never summed). */
  depositPlanCount: number;
  occupancyLine: string | null;
  floorPlanStatus: string;
  availabilityStatus: string;
  /** Ask-Findle action for confirming a missing fact. */
  waLink: string;
  /** One published highlight/incentive, verbatim — never invented. */
  whyLine?: string | null;
}

interface Assumptions {
  downPct: number;
  ratePct: number;
  amortYears: number;
  /** True when read from the guided journey, false for example defaults. */
  fromJourney: boolean;
  rateIsExample: boolean;
}

// ONE shared assumption source (lib/finance-assumptions): the buyer's
// guided journey wins, otherwise the disclosed example set — 4.79%
// exactly, labelled as an example rate. No local copy of the defaults.
function defaultAssumptions(): Assumptions {
  const resolved = resolveGuidedAssumptionsWithSource(null);
  return { ...resolved, fromJourney: false };
}

function readGuided(): { intent: string | null; assumptions: Assumptions } {
  let intentLabel: string | null = null;
  try {
    const raw = localStorage.getItem(GUIDED_JOURNEY_KEY);
    const parsed = raw ? (JSON.parse(raw) as { intent?: unknown }) : {};
    const i = parsed.intent;
    if (typeof i === 'string') intentLabel = i.trim() || null;
    else if (i && typeof i === 'object') {
      const o = i as Record<string, unknown>;
      const parts = [
        typeof o.city === 'string' && o.city ? o.city : null,
        typeof o.maxPrice === 'number' && o.maxPrice > 0
          ? `under $${o.maxPrice.toLocaleString('en-CA')}`
          : null,
        typeof o.type === 'string' && o.type ? o.type : null,
      ].filter(Boolean);
      intentLabel = parts.length ? parts.join(' · ') : null;
    }
  } catch {}
  const stored = readGuidedJourney().assumptions;
  const resolved = resolveGuidedAssumptionsWithSource(stored);
  return {
    intent: intentLabel,
    assumptions: {
      downPct: resolved.downPct,
      ratePct: resolved.ratePct,
      amortYears: resolved.amortYears,
      fromJourney:
        stored.downPct !== null || stored.ratePct !== null || stored.amortYears !== null,
      rateIsExample: resolved.rateIsExample,
    },
  };
}

/** Record this project as the journey's pick without clobbering intent/assumptions. */
function rememberSelection(id: string) {
  writeGuidedAssumptions({ selectedProjectId: id });
}

const fmtCAD = (n: number) =>
  n.toLocaleString('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });

export default function DecisionCard(props: DecisionCardProps) {
  const {
    id,
    title,
    city,
    priceLabel,
    exactPriceDollars,
    priceBasisLabel,
    priceConfidence,
    depositFirst,
    depositTotalDollars,
    depositTotalText,
    depositPlanCount,
    occupancyLine,
    floorPlanStatus,
    availabilityStatus,
    waLink,
  } = props;

  const [saved, setSaved] = useState(false);
  const [compareEntries, setCompareEntries] = useState<CompareEntry[]>([]);
  const [compareFull, setCompareFull] = useState(false);
  const [intent, setIntent] = useState<string | null>(null);
  const [assumptions, setAssumptions] = useState<Assumptions>(defaultAssumptions);

  useEffect(() => {
    const sync = () => {
      try {
        setSaved(readSavedIds(localStorage).has(canonicalSavedKey(id)));
      } catch {}
      setCompareEntries(loadCompareEntries());
      const guided = readGuided();
      setIntent(guided.intent);
      setAssumptions(guided.assumptions);
    };
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener(COMPARE_CHANGED_EVENT, sync);
    window.addEventListener(SAVED_CHANGED_EVENT, sync);
    window.addEventListener('focus', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(COMPARE_CHANGED_EVENT, sync);
      window.removeEventListener(SAVED_CHANGED_EVENT, sync);
      window.removeEventListener('focus', sync);
    };
  }, [id]);

  const inCompare = compareEntries.some((e) => compareEntryKey(e.id) === compareEntryKey(id));
  const financeHref = `/finance/test-my-purchase?project=${encodeURIComponent(id)}`;
  const compareHref = compareEntries.length
    ? `/compare?ids=${compareEntries.map((e) => encodeURIComponent(e.id)).join(',')}&from=/shortlist`
    : '/compare?from=/shortlist';

  const toggleSave = async () => {
    const next = !saved;
    setSaved(next);
    try {
      if (next) {
        addSavedAcrossStores(localStorage, {
          id: `local-${id}`,
          listing_id: id,
          listing_title: title,
          source: 'project-decision-card',
          created_at: new Date().toISOString(),
          slug: props.slug,
          city,
          price_text: priceLabel,
          price_basis_label: priceBasisLabel,
        });
      } else {
        removeSavedAcrossStores(localStorage, id);
      }
    } catch {}
    // Mirror FavoriteButton: also sync to the account when signed in.
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (next && !session) announceGuestSave('project-decision-card');
      if (session?.access_token) {
        await fetch('/api/save-home', {
          method: next ? 'POST' : 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ listingId: id, title }),
        });
      }
    } catch {}
  };

  const toggleCompare = () => {
    const current = loadCompareEntries();
    const next = toggleCompareEntry(current, { id, title });
    const added = next.some((e) => compareEntryKey(e.id) === compareEntryKey(id));
    if (!inCompare && !added) {
      // Selection is full — say so and point at the tray to replace one.
      setCompareFull(true);
      setCompareEntries(current);
      return;
    }
    setCompareFull(false);
    setCompareEntries(writeCompareEntries(next));
  };

  // Cash Snapshot — one disclosed assumption set. Deposits are part of
  // the down payment (credited once), never added on top of it. No
  // exact price = no snapshot numbers, only the action to run your own.
  const cash =
    exactPriceDollars !== null
      ? (() => {
          const down = downPaymentDollars(exactPriceDollars, assumptions.downPct);
          const principal = exactPriceDollars - down;
          const monthly =
            monthlyMortgagePaymentCents(
              Math.round(principal * 100),
              assumptions.ratePct,
              assumptions.amortYears,
            ) / 100;
          const remainingDown =
            depositTotalDollars !== null ? Math.max(0, down - depositTotalDollars) : null;
          return { down, monthly, remainingDown };
        })()
      : null;

  const steps = [
    { label: 'Shortlist', done: saved, href: '/shortlist?from=project' },
    { label: 'Compare', done: compareEntries.length >= 2, href: compareHref },
    { label: 'Numbers', done: false, href: financeHref },
    { label: 'Next step', done: false, href: waLink },
  ];
  const currentStep = steps.findIndex((s) => !s.done);

  const missingAction = (
    <a className="dc-ask" href={waLink} target="_blank" rel="noreferrer">
      Ask Findle to confirm
    </a>
  );

  return (
    <section className="dc-wrap" aria-label={`Decision summary for ${title}`}>
      <div className="dc-card">
        <div className="dc-head">
          <div>
            <p className="dc-eyebrow">Decision card{city ? ` · ${city}` : ''}</p>
            {/* p, not h2: the detail shell below owns the page h1 */}
            <p className="dc-title">{title}</p>
            {intent && <p className="dc-intent">Your journey: {intent}</p>}
          </div>
          <ol className="dc-steps" aria-label="Guided journey progress">
            {steps.map((s, i) => (
              <li
                key={s.label}
                className={`dc-step${s.done ? ' is-done' : ''}${i === currentStep ? ' is-current' : ''}`}
                aria-current={i === currentStep ? 'step' : undefined}
              >
                <Link href={s.href}>
                  <span className="dc-step-dot" aria-hidden="true">
                    {s.done ? '✓' : i + 1}
                  </span>
                  {s.label}
                </Link>
              </li>
            ))}
          </ol>
        </div>

        <dl className="dc-grid">
          <div className="dc-cell dc-cell-price">
            <dt>Starting price</dt>
            <dd className="dc-price">{priceLabel}</dd>
            <dd className="dc-sub">
              {priceBasisLabel ?? 'Price basis not published — confirm HST treatment'}
            </dd>
            <dd className="dc-sub">{priceConfidence}</dd>
          </div>

          <div className="dc-cell">
            <dt>Deposit</dt>
            {depositFirst || depositTotalText ? (
              <>
                <dd className="dc-value">
                  {depositFirst
                    ? `${fmtCAD(depositFirst.amount)} ${depositFirst.when.toLowerCase()}`
                    : 'First instalment not published'}
                </dd>
                <dd className="dc-sub">
                  {depositTotalText
                    ? `Total: ${depositTotalText}`
                    : 'Total not published'}
                  {depositPlanCount > 1
                    ? ` · ${depositPlanCount} plans on file — first shown, see deposit section below`
                    : ''}
                </dd>
              </>
            ) : (
              <>
                <dd className="dc-value dc-missing">Not published</dd>
                <dd className="dc-sub">Deposit schedule not on file. {missingAction}</dd>
              </>
            )}
          </div>

          <div className="dc-cell">
            <dt>Occupancy</dt>
            {occupancyLine ? (
              <dd className="dc-value dc-value-sm">{occupancyLine}</dd>
            ) : (
              <>
                <dd className="dc-value dc-missing">Not published</dd>
                <dd className="dc-sub">No occupancy date on file. {missingAction}</dd>
              </>
            )}
          </div>

          <div className="dc-cell">
            <dt>Floor plans &amp; availability</dt>
            <dd className="dc-value dc-value-sm">{floorPlanStatus}</dd>
            <dd className="dc-sub">{availabilityStatus}</dd>
          </div>
        </dl>

        <dl className="dc-why">
          <div>
            <dt>Why consider it</dt>
            <dd>
              {props.whyLine ??
                `${priceLabel}${city ? ` in ${city}` : ''}${occupancyLine ? ` · occupancy ${occupancyLine}` : ''} — published facts above, nothing added.`}
            </dd>
          </div>
          <div>
            <dt>What needs confirmation</dt>
            <dd>
              {priceConfidence}. {availabilityStatus}.
            </dd>
          </div>
        </dl>

        <div className="dc-cash" aria-label="Cash snapshot">
          <div className="dc-cash-head">
            <p className="dc-cash-title">Cash Snapshot</p>
            <p>
              Same assumptions everywhere: {assumptions.downPct}% down ·{' '}
              {rateAssumptionLabel(assumptions.ratePct, assumptions.rateIsExample)} ·{' '}
              {assumptions.amortYears}-year amortization
              {assumptions.fromJourney ? ' (from your journey)' : ' (example assumptions)'}.
              Estimates only — closing costs and HST treatment are worked out in Run my numbers.
            </p>
          </div>
          {cash ? (
            <dl className="dc-cash-grid">
              <div>
                <dt>Deposit credited toward down payment</dt>
                <dd>
                  {depositTotalDollars !== null
                    ? fmtCAD(depositTotalDollars)
                    : 'Not published — not included'}
                </dd>
              </div>
              <div>
                <dt>Down payment</dt>
                <dd>{fmtCAD(cash.down)}</dd>
              </div>
              <div>
                <dt>Down still due at closing (est.)</dt>
                <dd>{cash.remainingDown !== null ? fmtCAD(cash.remainingDown) : '—'}</dd>
              </div>
              <div>
                <dt>Mortgage payment (est.)</dt>
                <dd>
                  {fmtCAD(cash.monthly)}
                  <span className="dc-per"> /mo</span>
                </dd>
              </div>
            </dl>
          ) : (
            <p className="dc-cash-missing">
              No exact starting price is published for this project, so there is no honest cash
              snapshot yet. Run my numbers lets you enter your own price — labelled as yours,
              never presented as the builder&apos;s.
            </p>
          )}
        </div>

        <div className="dc-actions">
          <a className="dc-btn dc-btn-primary" href="#pd-vip">
            Get current pricing &amp; availability
          </a>
          <button
            type="button"
            className={`dc-btn${saved ? ' is-on' : ''}`}
            aria-pressed={saved}
            onClick={toggleSave}
          >
            {saved ? 'Saved ✓' : 'Save'}
          </button>
          <button
            type="button"
            className={`dc-btn${inCompare ? ' is-on' : ''}`}
            aria-pressed={inCompare}
            onClick={toggleCompare}
          >
            {inCompare
              ? `In compare (${compareEntries.length} of ${COMPARE_MAX}) — tap to remove`
              : `Compare (${compareEntries.length} of ${COMPARE_MAX})`}
          </button>
          <Link className="dc-btn" href="/alerts">
            Launch &amp; price alerts
          </Link>
          <Link
            className="dc-btn"
            href={financeHref}
            onClick={() => rememberSelection(id)}
          >
            Run my numbers
          </Link>
          {compareEntries.length >= 2 && (
            <Link className="dc-btn dc-btn-link" href={compareHref}>
              Open compare →
            </Link>
          )}
        </div>
        {compareFull && (
          <p className="dc-note" role="status">
            Compare already holds {COMPARE_MAX} projects. Open compare and use the tray to replace
            one with {title}.{' '}
            <Link href={compareHref}>Open compare →</Link>
          </p>
        )}
      </div>
    </section>
  );
}
