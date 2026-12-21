// app/components/finance/FinancePreview.tsx — compact finance preview
// card for a project detail page. Sourced deposit total + next milestone
// from the published deposit schedule via the engine. A monthly
// ownership cost is not a published builder figure: the card says so
// and labels the mortgage widget below as assumption-based (Dec 3,
// 2026 audit — it previously said "not calculable" directly above a
// computed $ figure). No monthly payment appears on listing
// cards anywhere; this card lives on the detail page only.

'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { formatCentsCAD, parsePriceCents, parsePriceBasis, priceTextKind, type PriceBasis } from '../../../lib/finance';
import { buildDepositMilestones } from '../../../lib/finance-engine';
import { calculateCashNeeded } from '../../../lib/cash-needed';
import { parseDepositLines } from '../../../lib/deposits';
import { isPilotProject, reconciledPilotNote } from '../../../lib/finance-pilot';
import { NIDHI_WHATSAPP_URL } from '../../../lib/finance-provider';
import { trackSiteEvent } from '../trackSiteEvent';
import { EXAMPLE_DOWN_PCT } from '../../../lib/finance-assumptions';

export default function FinancePreview({
  projectId,
  projectSlug,
  title,
  priceText,
  depositLines,
  city,
  priceBasis,
  exactPriceDollars,
}: {
  projectId: string;
  projectSlug?: string;
  title: string;
  priceText: string;
  depositLines: string[];
  city: string;
  /**
   * Typed price basis resolved server-side from the price_basis column
   * (remediation 2026-11-13, Q4). When provided it wins over the
   * text-derived basis — the column is the recorded fact.
   */
  priceBasis?: PriceBasis;
  /** Server-classified exact price; null withholds band/TBA/conflict. */
  exactPriceDollars?: number | null;
}) {
  const preview = useMemo(() => {
    const priceCents = exactPriceDollars !== undefined ? (exactPriceDollars === null ? null : Math.round(exactPriceDollars * 100)) : parsePriceCents(priceText);
    const parsed = parseDepositLines(depositLines);
    if (priceCents === null) {
      // Remediation 2026-11-13 (Q2): a fixed-dollar deposit total does
      // NOT need an exact purchase price. When the price is a published
      // band (or unpublished) but the schedule states fixed totals, the
      // totals are still shown per plan — only percentage-based figures
      // wait for an exact price.
      return {
        priceCents,
        totalCents: null,
        totalKnown: false,
        alternativePlans: parsed.plans.length > 1,
        perPlanTotals: parsed.plans
          .filter((p) => p.kind !== 'supplement')
          .map((p) => ({
            label: p.label || 'Deposit schedule',
            totalCents: p.total !== null ? Math.round(p.total * 100) : null,
          })),
        next: null as null | { label: string; dueLabel: string; amountCents: number | null },
        warnings: [] as string[],
      };
    }
    if (parsed.plans.length === 0) {
      return { priceCents, totalCents: null, totalKnown: false, alternativePlans: false, perPlanTotals: [] as { label: string; totalCents: number | null }[], next: null as null | { label: string; dueLabel: string; amountCents: number | null }, warnings: [] as string[] };
    }
    const built = buildDepositMilestones(parsed.plans, priceCents, null);
    // No plan is picked on a detail page, so alternative schedules have no
    // single total and no single next milestone — per-plan totals only.
    const next = built.alternativePlans ? null : (built.milestones.find((m) => m.amountCents !== null) ?? null);
    return {
      priceCents,
      totalCents: built.totalCents,
      totalKnown: built.totalKnown,
      alternativePlans: built.alternativePlans,
      perPlanTotals: built.perPlanTotals,
      next,
      warnings: built.warnings,
    };
  }, [priceText, depositLines, exactPriceDollars]);

  // Estimated total cash (Nov 24, 2026): shown ONLY when the two real
  // inputs exist — an exact published starting price and a single
  // published deposit schedule with a known total. The math is the
  // shared cash-needed engine (lib/cash-needed.ts); nothing is derived
  // here. Assumptions are stated beside the figures: 20% down payment
  // with the builder's deposits credited inside it, Ontario land
  // transfer tax (plus Toronto municipal LTT for Toronto projects) and
  // the cash-needed tool's own $2,000 legal default. Costs the builder
  // has not published (development charges, interim occupancy) stay OUT
  // of the total and are named as excluded; no first-time-buyer rebate
  // is assumed. When the published deposits exceed a 20% down payment
  // the engine reports a conflict and no total is shown.
  const isToronto = (city || '').trim().toLowerCase() === 'toronto';
  const estimate = useMemo(() => {
    if (
      preview.priceCents === null ||
      preview.totalCents === null ||
      !preview.totalKnown ||
      preview.alternativePlans
    ) {
      return null;
    }
    const result = calculateCashNeeded({
      priceCents: preview.priceCents,
      priceBasis: priceBasis ?? parsePriceBasis(priceText),
      plannedDownCents: Math.round((preview.priceCents * EXAMPLE_DOWN_PCT) / 100),
      paidDepositsCents: 0,
      futureDepositsCents: preview.totalCents,
      firstTimeBuyer: false,
      legalCents: 200_000,
      devChargesCents: null,
      occupancyCents: 0,
      occupancyApplicable: false,
      reserveCents: 0,
      toronto: isToronto,
    });
    if (
      result.depositConflict ||
      result.totalPurchaseCashCents === null ||
      result.closingDayCashCents === null ||
      result.plannedDownCents === null
    ) {
      return null;
    }
    return result;
  }, [preview, priceText, priceBasis, isToronto]);

  const bareId = projectId.replace(/^c21-/, '');
  const pilot = isPilotProject(bareId);
  // The pilot note is a dated snapshot; the record's deposit schedule
  // is the source of truth. A note claiming no deposit structure is
  // dropped when this page is showing one (Dec 3, 2026 audit).
  const pilotNote = reconciledPilotNote(
    bareId,
    parseDepositLines(depositLines).plans.length > 0,
  );

  return (
    <div className="bg-[#FFFFFF] border border-[#E5E7EB] rounded-3xl shadow-sm p-7 sm:p-8">
      <div className="type-caption text-[#101828] mb-2">Finance preview</div>
      <h2 className="type-h3 text-[22px] text-[#101828] mb-5">What the cash looks like</h2>

      {preview.priceCents === null ? (
        <div>
          <p className="text-[14px] text-[#475467] leading-relaxed">
            {priceTextKind(priceText) === 'band' ? (
              <>
                The starting price for {title} is published as a descriptive range —{' '}
                <span className="font-semibold text-[#101828]">{priceText}</span> — not an exact
                price, so percentage-based figures can&apos;t be calculated yet. Enter an exact
                model price in Test My Purchase to run the numbers.
              </>
            ) : (
              <>
                No starting price is published for {title}, so no deposit total can be calculated yet.
                Run a test with your own price estimate instead.
              </>
            )}
          </p>
          {preview.perPlanTotals.length > 0 && (
            <dl className="space-y-2 text-[14px] mt-4">
              <div>
                <dt className="text-[#475467]">
                  Deposits (published fixed amounts — these do not depend on the exact price)
                  {preview.alternativePlans && (
                    <span className="block text-[12px] font-normal text-[#667085]">Alternatives for one purchase — no combined total.</span>
                  )}
                </dt>
                <dd className="font-semibold mt-1 space-y-1">
                  {preview.perPlanTotals.map((p) => (
                    <span key={p.label} className="flex justify-between gap-3">
                      <span className="font-normal text-[#475467]">{p.label}</span>
                      <span className="whitespace-nowrap">{p.totalCents !== null ? formatCentsCAD(p.totalCents) : 'Not published'}</span>
                    </span>
                  ))}
                </dd>
              </div>
            </dl>
          )}
        </div>
      ) : preview.alternativePlans ? (
        <dl className="space-y-2 text-[14px]">
          <div className="flex justify-between gap-3">
            <dt className="text-[#475467]">Starting price (as listed)</dt>
            <dd className="font-semibold whitespace-nowrap">{formatCentsCAD(preview.priceCents)}</dd>
          </div>
          <div className="pt-1">
            <dt className="text-[#475467]">
              Deposits by collection
              <span className="block text-[12px] font-normal text-[#667085]">Alternatives for one purchase — no combined total.</span>
            </dt>
            <dd className="font-semibold mt-1 space-y-1">
              {preview.perPlanTotals.map((p) => (
                <span key={p.label} className="flex justify-between gap-3">
                  <span className="font-normal text-[#475467]">{p.label}</span>
                  <span className="whitespace-nowrap">{p.totalCents !== null ? formatCentsCAD(p.totalCents) : 'Not published'}</span>
                </span>
              ))}
            </dd>
          </div>
          <p className="text-[13px] text-[#475467] leading-relaxed pt-1">
            Pick your collection in Test My Purchase to see its deposit schedule.
          </p>
        </dl>
      ) : preview.totalCents === null ? (
        <p className="text-[14px] text-[#475467] leading-relaxed">
          Deposit total: <span className="italic text-[#667085]">Not published</span> — the deposit
          terms on file are not in a form that adds up to a total. Nothing is guessed here.
        </p>
      ) : (
        <dl className="space-y-2 text-[14px]">
          <div className="flex justify-between gap-3">
            <dt className="text-[#475467]">Starting price (as listed)</dt>
            <dd className="font-semibold whitespace-nowrap">{formatCentsCAD(preview.priceCents)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[#475467]">Total deposits (published schedule)</dt>
            <dd className="font-semibold whitespace-nowrap">{formatCentsCAD(preview.totalCents)}</dd>
          </div>
          {preview.next && (
            <div className="flex justify-between gap-3">
              <dt className="text-[#475467]">First milestone — {preview.next.label}</dt>
              <dd className="font-semibold whitespace-nowrap">
                {preview.next.amountCents !== null ? formatCentsCAD(preview.next.amountCents) : 'Not published'} · {preview.next.dueLabel}
              </dd>
            </div>
          )}
        </dl>
      )}

      {estimate && (
        <div className="mt-5 border-t border-[#E5E7EB] pt-4">
          <dl className="space-y-2 text-[14px]">
            <div className="flex justify-between gap-3">
              <dt className="text-[#475467]">Estimated total purchase cash</dt>
              <dd className="font-semibold whitespace-nowrap">
                {formatCentsCAD(estimate.totalPurchaseCashCents as number)}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-[#475467]">Estimated cash due on closing day</dt>
              <dd className="font-semibold whitespace-nowrap">
                {formatCentsCAD(estimate.closingDayCashCents as number)}
              </dd>
            </div>
          </dl>
          <p className="text-[12px] text-[#667085] leading-relaxed mt-3">
            Estimate only, from the published figures above — assumes a {EXAMPLE_DOWN_PCT}% down payment (
            {formatCentsCAD(estimate.plannedDownCents as number)} on the starting price) with the
            builder&apos;s deposits credited inside it, Ontario land transfer tax
            {isToronto ? ' (provincial and Toronto municipal)' : ''} and a $2,000 legal estimate.
            HST payable on top of the price IS included in the estimate; when the price already
            includes HST, no extra HST is added. Not included: development charges and interim
            occupancy fees (not published for this project), and any first-time-buyer rebate.
            Run your own numbers in Test My Purchase or the{' '}
            <Link href="/tools/pre-construction-cash-needed" className="underline hover:text-[#101828]">
              cash-needed calculator
            </Link>
            .
          </p>
        </div>
      )}

      {preview.warnings.length > 0 && (
        <ul className="mt-3 space-y-1 text-[13px] text-[#667085] leading-relaxed list-disc pl-5">
          {preview.warnings.map((w, i) => <li key={i}>{w}</li>)}
        </ul>
      )}

      <p className="text-[14px] text-[#475467] leading-relaxed mt-4">
        Monthly ownership cost is not published by the builder — the mortgage estimate below is{' '}
        <span className="font-semibold text-[#101828]">assumption-based</span> (your rate, down
        payment and amortization, shown with the estimate), not a builder figure. Enter your own
        numbers in Test My Purchase for a full monthly estimate.
      </p>

      {pilot && pilotNote ? (
        <p className="type-spec text-[12px] text-[#667085] mt-3 leading-relaxed">
          {pilotNote}
        </p>
      ) : (
        <p className="type-spec text-[12px] text-[#667085] mt-3 leading-relaxed">
          Figures below come only from what the builder has published, and
          anything missing is shown as missing, never filled in.
        </p>
      )}

      {/* Talk to Nidhi (2026-11-26, Sam: Finance must be unmissable and
          visitors should reach Nidhi directly) — mortgage, rates and
          pre-approval, straight to her WhatsApp (her only number,
          437-580-0999 — see NIDHI_WHATSAPP_URL). */}
      <p className="text-[14px] text-[#475467] leading-relaxed mt-5">
        Mortgage, rates or pre-approval questions? Talk to Nidhi Sharma, Mortgage Agent Level 2,
        Mortgage Alliance (FSRA Brokerage Licence #10530).
      </p>
      <div className="flex flex-wrap gap-3 mt-3">
        {projectSlug && (
          <Link
            href={`/finance/readiness?project=${encodeURIComponent(projectSlug)}&source=project-page`}
            onClick={() =>
              trackSiteEvent({
                event: 'finance_cta_click',
                project_slug: projectSlug,
                metadata: { source: 'project-page', surface: 'finance-preview', project_slug: projectSlug },
              })
            }
            className="rounded-full bg-[#060D36] px-6 py-3 text-[14px] font-bold text-white hover:opacity-90 transition-colors"
          >
            Can I afford this? →
          </Link>
        )}
        <a
          href={NIDHI_WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-full border border-[#42E5F7] px-6 py-3 text-[14px] font-bold text-[#076B7A] hover:bg-[#ECFEFF] transition-colors"
        >
          Chat with Nidhi on WhatsApp
        </a>
        <Link
          href={`/finance/test-my-purchase?project=${encodeURIComponent(projectId)}`}
          className="rounded-full bg-[#42E5F7] px-6 py-3 text-[#060D36] text-[14px] font-bold hover:opacity-90 transition-colors"
        >
          Test My Purchase →
        </Link>
        <Link
          href="/finance"
          className="rounded-full border border-[#E5E7EB] px-6 py-3 text-[14px] font-bold text-[#101828] hover:bg-[#ECFEFF] transition-colors"
        >
          Finance hub
        </Link>
      </div>
      <p className="type-spec text-[12px] text-[#667085] mt-4 leading-relaxed">
        Planning estimates only — not an offer, approval or affordability assessment. Price basis:{' '}
        {(priceBasis ?? parsePriceBasis(priceText)) === 'unknown' ? 'not stated — confirm with the builder' : (priceBasis ?? parsePriceBasis(priceText))}.
        {city ? ` ${city}, Ontario.` : ''}
      </p>
    </div>
  );
}
