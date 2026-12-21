'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatCentsCAD } from '../../../lib/finance';
import { NIDHI_WHATSAPP_URL } from '../../../lib/finance-provider';
import { readDraft, calculateDraft, emptyDraft } from './finance-ui';
import { EXAMPLE_RATE_PCT, EXAMPLE_AMORT_YEARS } from '../../../lib/finance-assumptions';

/**
 * FinanceDashboard — the /finance hub's number cards + action buttons.
 * Reads the visitor's own guest draft (localStorage) on the device and
 * recomputes it with the shared engine. No draft (or no price) → a
 * clearly-labelled neutral starting state, never invented figures. The
 * server renders the neutral state first; the draft fills in after
 * mount, so there is no hydration mismatch and no number is ever
 * server-guessed.
 */

interface DashState {
  projectTitle: string | null;
  cashToClose: number | null;
  monthly: number | null;
  nextMilestoneAmount: number | null;
  nextMilestoneLabel: string | null;
  incompleteReasons: string[];
  /** HST the engine assumed on top of the price (example only — the
   *  real-draft cards never name an HST figure). */
  hstCents: number | null;
}

const ACTIONS: { label: string; href: string; sub: string }[] = [
  { label: 'Test My Purchase', href: '/finance/test-my-purchase', sub: 'Full plan, one project' },
  { label: 'Monthly Payment', href: '/finance/monthly-payment', sub: 'Mortgage + amortization' },
  { label: 'Closing Cash', href: '/tools/pre-construction-cash-needed', sub: 'Cash needed at closing' },
  { label: 'Deposit Schedule', href: '/tools/deposit-schedule', sub: 'Dated payment calendar' },
  { label: 'Compare', href: '/tools/pre-construction-comparison', sub: 'Line up 2–3 projects' },
];

export default function FinanceDashboard() {
  const [dash, setDash] = useState<DashState | null>(null);
  /** In-memory example plan (Sam, Nov 27 alignment fix) — shown only
   *  when the visitor has no saved plan, and never written to storage:
   *  it must never overwrite, or be mistaken for, the visitor's own
   *  draft. Figures come from the engine, never hardcoded. */
  const [example, setExample] = useState<DashState | null>(null);

  useEffect(() => {
    try {
      const draft = readDraft();
      if (!draft || draft.priceCents === null) return;
      const calc = calculateDraft(draft);
      setDash({
        projectTitle: draft.projectTitle || null,
        cashToClose: calc.result.additionalClosingCashCents,
        monthly: calc.result.monthlyOwnership.totalCents,
        nextMilestoneAmount: calc.result.nextMilestone?.amountCents ?? null,
        nextMilestoneLabel: calc.result.nextMilestone
          ? `${calc.result.nextMilestone.label} — ${calc.result.nextMilestone.dueLabel}`
          : null,
        incompleteReasons: calc.result.incompleteCostReasons,
        hstCents: null,
      });
    } catch {
      // No draft / unreadable draft → neutral state. Never a guessed number.
    }
  }, []);

  /** Load the verified example ($900,000 home, $180,000 down, 4.79%
   *  example rate, 25 years) through the engine: monthly mortgage
   *  $4,101.90 (verified against lib/finance.ts), cash and HST from
   *  the same calculation. The monthly total is null without monthly
   *  costs entered, so the example shows the mortgage figure, labelled
   *  as mortgage-only. The example has no deposit schedule, so the
   *  next-deposit card honestly says none is known. */
  const showExample = () => {
    const draft = emptyDraft();
    draft.priceCents = 90_000_000;
    draft.plannedDownCents = 18_000_000;
    draft.ratePct = EXAMPLE_RATE_PCT;
    draft.amortYears = EXAMPLE_AMORT_YEARS;
    draft.priceBasis = 'unknown';
    const calc = calculateDraft(draft);
    setExample({
      projectTitle: null,
      cashToClose: calc.result.additionalClosingCashCents,
      monthly: calc.result.monthlyOwnership.mortgageCents,
      nextMilestoneAmount: null,
      nextMilestoneLabel: null,
      incompleteReasons: calc.result.incompleteCostReasons,
      hstCents: calc.result.hst.hstCents,
    });
  };

  const active = dash ?? example;
  const isExample = dash === null && example !== null;

  const cards: { label: string; value: string; note: string }[] = active
    ? [
        {
          label: 'Cash still to pay',
          value: active.cashToClose !== null ? formatCentsCAD(active.cashToClose) : 'Not calculated yet',
          note:
            active.cashToClose !== null
              ? isExample
                ? `Example — $900,000 home, $180,000 down. Includes ${active.hstCents !== null ? formatCentsCAD(active.hstCents) : 'an estimated amount of'} HST assumed on top (price basis not stated).`
                : `From today, incl. future deposits${active.projectTitle ? ` · ${active.projectTitle}` : ''}`
              : 'Add a down payment and price in Test My Purchase.',
        },
        {
          label: 'Monthly ownership',
          value: active.monthly !== null ? `${formatCentsCAD(active.monthly)}/mo` : 'Not calculated yet',
          note:
            active.monthly !== null
              ? isExample
                ? `Example — mortgage only, at the ${EXAMPLE_RATE_PCT}% example rate. Add tax, fees and utilities in Test My Purchase for the full monthly figure.`
                : 'Mortgage + tax + fees + utilities + insurance, estimated.'
              : 'Add a rate and monthly costs in Test My Purchase.',
        },
        {
          label: 'Next deposit due',
          value: active.nextMilestoneAmount !== null ? formatCentsCAD(active.nextMilestoneAmount) : 'None with a known amount',
          note: isExample
            ? 'This example has no builder deposit schedule — pick a project in Test My Purchase to see dated deposits.'
            : (active.nextMilestoneLabel ?? 'No unpaid deposit milestone with a known amount.'),
        },
      ]
    : [
        { label: 'Cash still to pay', value: 'No plan yet', note: 'Run Test My Purchase to see your cash to close.' },
        { label: 'Monthly ownership', value: 'No plan yet', note: 'Run Test My Purchase for your monthly estimate.' },
        { label: 'Next deposit due', value: 'No plan yet', note: 'Run Test My Purchase to see your next deposit.' },
      ];

  return (
    <section aria-label="Your finance dashboard" className="mt-10">
      {isExample && (
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <span className="rounded-full bg-[#FFFBEB] border border-[#FDE68A] px-3 py-1 text-[12px] font-bold text-[#92400E]">
            Example plan — not your plan
          </span>
          <span className="type-spec text-[12px] text-[#667085]">
            {EXAMPLE_RATE_PCT}% is an example rate, not a current market rate.
          </span>
          <button
            type="button"
            onClick={() => setExample(null)}
            className="text-[12px] font-bold text-[#0E7490] hover:underline"
          >
            Clear example
          </button>
        </div>
      )}
      <div className="grid sm:grid-cols-3 gap-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6">
            <div className="type-caption text-[#667085] mb-1">{c.label}</div>
            <div className="text-[26px] sm:text-[30px] font-bold text-[#101828] leading-tight break-words">{c.value}</div>
            <p className="type-spec text-[13px] text-[#667085] mt-2 leading-relaxed min-h-[3.25em]">{c.note}</p>
          </div>
        ))}
      </div>
      {active && active.incompleteReasons.length > 0 && (
        <p className="mt-3 inline-block rounded-full bg-[#FFFBEB] border border-[#FDE68A] px-3 py-1 text-[12px] font-bold text-[#92400E]">
          Incomplete estimate — excludes: {active.incompleteReasons.join('; ')}
        </p>
      )}
      <div className="flex flex-wrap gap-3 mt-5">
        {ACTIONS.map((a) => (
          <Link
            key={a.label}
            href={a.href}
            className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm px-5 py-3.5 text-left hover:border-[#42E5F7] transition-colors"
          >
            <span className="block text-[14px] font-bold text-[#101828]">{a.label} →</span>
            <span className="block text-[12px] text-[#667085] mt-0.5">{a.sub}</span>
          </Link>
        ))}
        <a
          href={NIDHI_WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-2xl bg-[#42E5F7] px-5 py-3.5 text-left hover:bg-[#7DEEF9] transition-colors"
        >
          <span className="block text-[14px] font-bold text-[#060D36]">Talk to Nidhi on WhatsApp →</span>
          <span className="block text-[12px] text-[#060D36]/70 mt-0.5">Mortgage, rates &amp; pre-approval</span>
        </a>
      </div>
      {!active && (
        <>
          <p className="type-spec text-[12px] text-[#667085] mt-4 leading-relaxed">
            Your numbers appear here once you build a plan — they come from your own saved plan, never from a guess.
          </p>
          <div className="flex flex-wrap items-center gap-3 mt-3">
            <button
              type="button"
              onClick={showExample}
              className="rounded-full bg-[#42E5F7] px-6 py-3 text-[14px] font-bold text-[#060D36] hover:bg-[#7DEEF9] transition-colors"
            >
              See the example plan →
            </button>
            <span className="type-spec text-[12px] text-[#667085]">
              Example figures — $900,000 home, $180,000 down, {EXAMPLE_RATE_PCT}% example rate. Not your plan.
            </span>
          </div>
        </>
      )}
      {isExample && (
        <p className="type-spec text-[12px] text-[#667085] mt-4 leading-relaxed">
          This is an example — your numbers appear here once you build a plan.
        </p>
      )}
    </section>
  );
}
