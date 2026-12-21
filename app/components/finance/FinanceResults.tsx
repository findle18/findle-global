// app/components/finance/FinanceResults.tsx — the four primary results,
// monthly breakdown, dated cash ledger, assumptions / warnings / missing
// info for a PurchaseResult. Shared by Test My Purchase (Step 3) and the
// My Move finance section. Money is always formatted from integer cents;
// unknown values render as "Not published" / "Unknown", never $0.
//
// An "Unknown" headline result is never a dead end: when the caller passes
// missingActions, each null value shows the exact input that is missing
// and a button that jumps to it. My Move passes none (read-only there).

import { formatCentsCAD } from '../../../lib/finance';
import type { PurchaseResult, ShieldResult } from '../../../lib/finance-engine';
import { hstRebateLine } from './finance-ui';
import FinanceCharts from './FinanceCharts';

export interface MissingAction {
  /**
   * The missing-input string this action fixes (engine completeness
   * wording). Matched exactly, or as a prefix when the engine appends
   * detail in parentheses / after an em dash.
   */
  match: string;
  label: string;
  onClick: () => void;
}

function Money({ cents }: { cents: number | null | undefined }) {
  if (cents === null || cents === undefined) {
    return <span className="italic text-[#667085]">Unknown</span>;
  }
  return <span>{formatCentsCAD(cents)}</span>;
}

function ActionButton({ action }: { action: MissingAction | undefined }) {
  if (!action) return null;
  return (
    <button
      type="button"
      onClick={action.onClick}
      className="mt-2 inline-block rounded-full border border-[#42E5F7] px-3.5 py-1.5 text-[12px] font-bold text-[#101828] hover:bg-[#42E5F7] hover:text-[#060D36] transition-colors"
    >
      {action.label} →
    </button>
  );
}

const STATUS_LABEL: Record<string, string> = {
  complete: 'Complete',
  partial: 'Partial — some information missing',
  incomplete: 'Incomplete — key figures missing',
};

export default function FinanceResults({
  result,
  compact = false,
  missingActions,
  onAskNidhi,
  mortgageNote,
  shield,
}: {
  result: PurchaseResult;
  compact?: boolean;
  missingActions?: MissingAction[];
  /**
   * Optional handler for the "Ask Nidhi" path when the monthly total is
   * unknown. When the caller passes one (Test My Purchase: scrolls to the
   * optional introduction on the results screen), it renders as a button;
   * otherwise it renders as a link to the /finance introduction section.
   */
  onAskNidhi?: () => void;
  /**
   * Optional one-line mortgage labelling from the caller (rate,
   * amortization, payment frequency, compounding). The monthly figure is
   * meaningless without it — the rate and term are planning assumptions,
   * and a bi-weekly choice is a planning note only.
   */
  mortgageNote?: string;
  /**
   * Closing Shield scenarios, when the caller already computed them —
   * used only for the "If rates rise" chart. When absent the chart is
   * omitted, never drawn from guessed rates.
   */
  shield?: ShieldResult | null;
}) {
  const next = result.nextMilestone;
  // HST rebate line (Phase 1, Nov 27, 2026): one shared helper — when the
  // price basis is not stated, NO rebate amount is shown, only the
  // can't-estimate message.
  const hstLine = hstRebateLine(result);
  // Phase B (§7): the reserve definition, identical in the results, the
  // cash-needed tool, the saved plan and the plan report.
  const RESERVE_NOTE =
    'Reserve: money you set aside and do not spend at closing. It is included in "cash to plan for" and excluded from "total planned purchase cash", and it is never counted as spendable funds.';

  /** First action whose missing input is actually missing, trying the
   *  card's candidate keys in order. A missing entry matches when it is
   *  exactly the key or starts with "key (" / "key —" (engine detail). */
  const findAction = (keys: string[]): MissingAction | undefined => {
    if (!missingActions) return undefined;
    for (const k of keys) {
      const present = result.completeness.missing.some(
        (m) => m === k || m.startsWith(`${k} (`) || m.startsWith(`${k} —`),
      );
      if (!present) continue;
      const a = missingActions.find((x) => x.match === k);
      if (a) return a;
    }
    return undefined;
  };

  const primaries: { label: string; cents: number | null; meaning: string; note: string; missingKeys: string[]; incomplete?: boolean }[] = [
    {
      label: 'Next cash milestone',
      cents: next?.amountCents ?? null,
      meaning: 'The next deposit you have to pay, and when it is due.',
      note: next
        ? `${next.label} — ${next.dueLabel}${next.dueDate ? ` (${next.dueDate})` : ''}`
        : 'No unpaid deposit milestone with a known amount.',
      missingKeys: ['deposit schedule', 'deposit amount', 'deposit due date'],
    },
    {
      // Phase B (§11 / F04): "cash still to pay FROM TODAY" — it
      // includes future scheduled deposits. The closing-day figure is
      // the next card; the two must never be confused.
      label: 'Cash still to pay from today',
      cents: result.additionalClosingCashCents,
      meaning: 'What is still left to pay from today, including deposits due during construction.',
      note: 'Remaining down payment (including future deposits) + closing costs + HST payable on top of the price + lot supplements − credits − confirmed incentives.',
      missingKeys: ['planned down payment', 'price'],
      incomplete: result.incompleteTotal,
    },
    {
      label: 'Cash due on the actual closing day',
      cents: result.closingDayCashCents,
      meaning: 'What is due on closing day itself, after all deposits are paid.',
      note: 'Balance of the down payment still unpaid at closing + closing costs + HST payable on top of the price − credits − confirmed incentives. Never negative — deposits can never make closing-day cash negative or imply a refund.',
      missingKeys: ['planned down payment', 'price'],
      incomplete: result.incompleteTotal,
    },
    {
      label: 'Total planned purchase cash',
      cents: result.totalPurchaseCashCents,
      meaning: 'Everything you pay before you get the keys — down payment plus closing costs. Excludes the reserve.',
      note: 'Planned down payment + estimated closing costs + HST payable on top of the price + lot supplements − credits − confirmed incentives. Deposits are part of the down payment, never added on top.',
      missingKeys: ['planned down payment', 'price'],
      incomplete: result.incompleteTotal,
    },
    {
      label: 'Estimated monthly ownership cost',
      cents: result.monthlyOwnership.totalCents,
      meaning: 'Mortgage plus tax, fees, utilities and insurance, each month.',
      note: result.monthlyOwnership.partial
        ? 'Incomplete — one or more monthly costs are unknown and shown as unknown, not $0.'
        : 'Mortgage + tax + fees + utilities + insurance + other, as entered.',
      missingKeys: [
        'planned down payment',
        'mortgage rate',
        'amortization period',
        'monthly property tax',
        'monthly condo fees',
        'monthly utilities',
        'monthly insurance',
        'other monthly costs',
      ],
    },
  ];

  return (
    <div className="space-y-6">
      {/* Completeness */}
      <div
        className={`rounded-2xl border px-4 py-3 text-[13px] ${
          result.completeness.status === 'complete'
            ? 'border-[#42E5F7] bg-white text-[#101828]'
            : 'border-[#FDE68A] bg-[#FFFBEB] text-[#101828]'
        }`}
        role="status"
      >
        <span className="font-bold">{STATUS_LABEL[result.completeness.status] ?? result.completeness.status}</span>
        {result.completeness.missing.length > 0 && (
          <span> — missing: {result.completeness.missing.join('; ')}</span>
        )}
        <span className="block text-[12px] text-[#667085] mt-1">
          Calculated {new Date(result.calculatedAt).toLocaleString('en-CA')} · Engine v{result.engineVersion} · Rules {result.rulesVersion} · Planning estimate only — not an offer or approval.
        </span>
      </div>

      {/* Five primary results — the incomplete-estimate badge sits BESIDE
       *  the figure it qualifies (§7 / F03), never only in a banner or a
       *  warnings list further down the page. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {primaries.map((p) => {
          const action = p.cents === null ? findAction(p.missingKeys) : undefined;
          const isMonthlyUnknown = p.label === 'Estimated monthly ownership cost' && p.cents === null;
          return (
            <div key={p.label} className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-5">
              <div className="type-caption text-[#667085] mb-1">{p.label}</div>
              <div className="type-price text-[26px] text-[#101828]">
                <Money cents={p.cents} />
              </div>
              {p.incomplete && (
                <p className="mt-1 inline-block rounded-full bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-1 text-[11px] font-bold text-[#92400E]">
                  Incomplete estimate — excludes: {result.incompleteCostReasons.join('; ')}
                </p>
              )}
              <p className="text-[13px] font-semibold text-[#101828] mt-1 leading-relaxed">{p.meaning}</p>
              <p className="type-spec text-[12px] text-[#667085] mt-2 leading-relaxed">{p.note}</p>
              <ActionButton action={action} />
              {isMonthlyUnknown && (
                <p className="text-[13px] text-[#475467] mt-3 leading-relaxed">
                  Your monthly tax, fees, utilities or insurance aren&apos;t published for this
                  project, so the full monthly figure is unknown — not $0.{' '}
                  {onAskNidhi ? (
                    <button
                      type="button"
                      onClick={onAskNidhi}
                      className="font-bold text-[#101828] underline underline-offset-2"
                    >
                      Ask Nidhi for the full monthly picture →
                    </button>
                  ) : (
                    <a href="/finance#mortgage-help" className="font-bold text-[#101828] underline underline-offset-2">
                      Ask Nidhi for the full monthly picture →
                    </a>
                  )}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Paid vs remaining */}
      <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-5">
        <h3 className="font-bold text-[15px] text-[#101828] mb-3">Paid vs remaining</h3>
        <dl className="space-y-2 text-[14px]">
          <div className="flex justify-between gap-3">
            <dt className="text-[#475467]">Planned down payment</dt>
            <dd className="font-semibold text-right">
              <Money cents={result.plannedDownCents} />
              <ActionButton action={result.plannedDownCents === null ? findAction(['planned down payment']) : undefined} />
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[#475467]">Deposits already credited</dt>
            <dd className="font-semibold">{formatCentsCAD(result.creditedDepositsCents)}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[#475467]">Future deposits still to pay</dt>
            <dd className="font-semibold">
              <Money
                cents={
                  result.milestones.some((m) => !m.paid && m.amountCents === null)
                    ? null
                    : result.milestones.filter((m) => !m.paid).reduce((s, m) => s + (m.amountCents ?? 0), 0)
                }
              />
            </dd>
          </div>
          {result.depositAlternativePlans && result.depositPerPlanTotals.length > 0 ? (
            <div className="pt-1">
              <dt className="text-[#475467]">
                Deposits by collection
                <span className="block text-[12px] font-normal text-[#667085]">Alternatives for one purchase — no combined total.</span>
              </dt>
              <dd className="font-semibold mt-1 space-y-1">
                {result.depositPerPlanTotals.map((p) => (
                  <span key={p.label} className="flex justify-between gap-3">
                    <span className="font-normal text-[#475467]">{p.label}</span>
                    <span className="whitespace-nowrap">{p.totalCents !== null ? formatCentsCAD(p.totalCents) : 'Not published'}</span>
                  </span>
                ))}
              </dd>
            </div>
          ) : (
            <div className="flex justify-between gap-3">
              <dt className="text-[#475467]">Deposit total (published schedule)</dt>
              {/* Phase 3 (item 7): an unpublished deposit total is "Not
                  published", never $0 — $0 is a documented zero only. The
                  per-plan totals above already say "Not published". */}
              <dd className="font-semibold">{result.depositTotalCents !== null ? formatCentsCAD(result.depositTotalCents) : 'Not published'}</dd>
            </div>
          )}
          <div className="flex justify-between gap-3">
            {/* F2 (remediation 2026-11-13): this figure is the remaining
                TOTAL down payment still to pay from today — it INCLUDES
                the future deposits row above. The old label read as a
                second, separate amount (a double count). The closing-day
                balance gets its own row below. */}
            <dt className="text-[#475467]">Down payment still to pay in total (includes future deposits)</dt>
            <dd className="font-semibold text-right">
              <Money cents={result.additionalDownCents} />
              <ActionButton action={result.additionalDownCents === null ? findAction(['planned down payment']) : undefined} />
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[#475467]">Of that, down payment balance due on closing day</dt>
            <dd className="font-semibold text-right">
              <Money cents={result.closingDayDownBalanceCents} />
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-[#475467]">Cash due on the actual closing day</dt>
            <dd className="font-semibold text-right">
              <Money cents={result.closingDayCashCents} />
              {result.incompleteTotal && (
                <span className="block text-[11px] font-bold text-[#92400E]">Incomplete estimate — excludes: {result.incompleteCostReasons.join('; ')}</span>
              )}
            </dd>
          </div>
          {result.hstPayableCents > 0 && (
            <div className="flex justify-between gap-3">
              <dt className="text-[#475467]">
                HST payable on top of the price
                <span className="block text-[12px] font-normal text-[#667085]">Included in the cash totals above — paid at closing.</span>
              </dt>
              <dd className="font-semibold">{formatCentsCAD(result.hstPayableCents)}</dd>
            </div>
          )}
          {result.supplementCents > 0 && (
            <div className="flex justify-between gap-3">
              <dt className="text-[#475467]">
                Lot supplement{result.supplements.length > 1 ? 's' : ''}
                <span className="block text-[12px] font-normal text-[#667085]">
                  {result.supplements.map((s) => `${s.label}${s.appliesTo ? ` — ${s.appliesTo}` : ''}${s.dueLabel ? `, payable ${s.dueLabel}` : ''}`).join('; ')} — on top of the deposit schedule, included in the cash totals above.
                </span>
              </dt>
              <dd className="font-semibold">{formatCentsCAD(result.supplementCents)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-3">
            <dt className="text-[#475467]">Funds projected after closing</dt>
            <dd className="font-semibold text-right">
              <Money cents={result.postClosingFundsCents} />
              <ActionButton action={result.postClosingFundsCents === null ? findAction(['funds balance', 'planned down payment']) : undefined} />
            </dd>
          </div>
          {result.inputs.reserveCents !== null && result.inputs.reserveCents > 0 && (
            <>
              <div className="flex justify-between gap-3 border-t border-[#E5E7EB] pt-2">
                <dt className="text-[#475467]">Reserve (earmarked — not spendable)</dt>
                <dd className="font-semibold">{formatCentsCAD(result.inputs.reserveCents)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="font-bold text-[#101828]">Cash to plan for, reserve included</dt>
                <dd className="font-bold text-[#101828]">
                  <Money cents={result.totalPurchaseCashCents !== null ? result.totalPurchaseCashCents + result.inputs.reserveCents : null} />
                </dd>
              </div>
            </>
          )}
        </dl>
        <p className="type-spec text-[12px] text-[#667085] mt-3 leading-relaxed">
          {RESERVE_NOTE}
        </p>
        <p className="type-spec text-[12px] text-[#667085] mt-2 leading-relaxed">
          Not included in the totals above:{' '}
          {result.municipalLttCents !== null
            ? `Toronto municipal land transfer tax ${formatCentsCAD(result.municipalLttCents)} is included in closing costs.`
            : 'Toronto municipal land transfer tax (add it if the home is in Toronto).'}{' '}
          CMHC premium (where the down payment is under 20%) is added to the mortgage and included in the monthly payment above, not paid in cash at closing.{' '}
          {result.priceBasis === 'unknown'
            ? 'The price basis is not stated — HST is assumed charged on top of the price and IS included in the totals above; confirm with the builder.'
            : 'HST payable on top of the price IS included in the totals above; the rebate is an estimate, never cash in hand.'}
        </p>
        <p className="type-spec text-[12px] text-[#667085] mt-3 leading-relaxed">
          Base mortgage (price − planned down, before financed charges):{' '}
          <strong className="text-[#101828]"><Money cents={result.baseMortgageCents} /></strong>
          {result.financedMortgageCents !== null && result.cmhcCents !== null && result.cmhcCents > 0 && (
            <> · CMHC premium {formatCentsCAD(result.cmhcCents)} added — financed mortgage {formatCentsCAD(result.financedMortgageCents)} (premium tiers verified against Ratehub.ca, checked November 27, 2026).</>
          )}
          <ActionButton action={result.baseMortgageCents === null ? findAction(['planned down payment', 'price']) : undefined} />
        </p>
      </div>

      {/* Monthly breakdown */}
      <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-5">
        <h3 className="font-bold text-[15px] text-[#101828] mb-3">Monthly ownership — breakdown</h3>
        <dl className="space-y-2 text-[14px]">
          {(
            [
              ['Mortgage payment', result.monthlyOwnership.mortgageCents, ['planned down payment', 'mortgage rate', 'amortization period']],
              ['Property tax', result.monthlyOwnership.taxCents, ['monthly property tax']],
              ['Condo fees', result.monthlyOwnership.condoFeesCents, ['monthly condo fees']],
              ['Utilities', result.monthlyOwnership.utilitiesCents, ['monthly utilities']],
              ['Insurance', result.monthlyOwnership.insuranceCents, ['monthly insurance']],
              ['Other', result.monthlyOwnership.otherCents, ['other monthly costs']],
            ] as [string, number | null, string[]][]
          ).map(([label, cents, keys]) => (
            <div key={label} className="flex justify-between gap-3">
              <dt className="text-[#475467]">{label}</dt>
              <dd className="font-semibold text-right">
                <Money cents={cents} />
                <ActionButton action={cents === null ? findAction(keys) : undefined} />
              </dd>
            </div>
          ))}
          <div className="flex justify-between gap-3 border-t border-[#E5E7EB] pt-2">
            <dt className="font-bold text-[#101828]">Estimated monthly total</dt>
            <dd className="font-bold text-[#101828]"><Money cents={result.monthlyOwnership.totalCents} /></dd>
          </div>
        </dl>
        {result.monthlyOwnership.partial && (
          <p className="type-spec text-[12px] text-[#667085] mt-2">
            The total is incomplete because a monthly cost is unknown — it is shown as unknown, not as a partial sum.
          </p>
        )}
        {mortgageNote && (
          <p className="type-spec text-[12px] text-[#667085] mt-2 leading-relaxed">{mortgageNote}</p>
        )}
      </div>

      {!compact && (
        <>
          <FinanceCharts result={result} shield={shield} />

          {/* Payment timeline / ledger */}
          <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-5">
            <h3 className="font-bold text-[15px] text-[#101828] mb-3">Payment timeline</h3>
            {result.ledger.length === 0 ? (
              <p className="text-[14px] text-[#667085]">
                No dated cash events — add a funds balance date and deposit dates to build the timeline.
              </p>
            ) : (
              <ul className="space-y-2 text-[14px]">
                {result.ledger.map((row, i) => (
                  <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E5E7EB] pb-2 last:border-0">
                    <span className="text-[#475467]">
                      <span className="font-semibold text-[#101828]">{row.dateLabel}</span> — {row.label}
                      {row.note && <span className="block text-[12px] text-[#667085]">{row.note}</span>}
                      {row.shortfallCents !== null && row.shortfallCents > 0 && (
                        <span className="block text-[12px] font-bold text-[#DC2626]">
                          Timing shortfall: {formatCentsCAD(row.shortfallCents)}
                        </span>
                      )}
                    </span>
                    <span className="font-semibold whitespace-nowrap">
                      <Money cents={row.amountCents} />
                      {row.runningFundsCents !== null && (
                        <span className="block text-[12px] font-normal text-[#667085] text-right">
                          Funds after: {formatCentsCAD(row.runningFundsCents)}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="type-spec text-[12px] text-[#667085] mt-3 leading-relaxed">
              HST: {result.hst.explanation} {hstLine.text}
            </p>
          </div>

          {/* Assumptions / warnings / missing — items-start: the grid must
           *  NOT stretch the short card to the tall card's height (that
           *  left a vast blank white panel beside the warnings list). */}
          <div className="grid gap-3 sm:grid-cols-2 items-start">
            <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-5">
              <h3 className="font-bold text-[15px] text-[#101828] mb-3">Assumptions</h3>
              {result.assumptions.length === 0 ? (
                <p className="text-[14px] text-[#667085]">None recorded.</p>
              ) : (
                <ul className="space-y-2 text-[13px] text-[#475467] leading-relaxed list-disc pl-5">
                  {result.assumptions.map((a, i) => <li key={i}>{a}</li>)}
                </ul>
              )}
            </div>
            <div className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] shadow-sm p-5">
              <h3 className="font-bold text-[15px] text-[#101828] mb-3">Warnings &amp; missing information</h3>
              {result.warnings.length === 0 && result.completeness.missing.length === 0 ? (
                <p className="text-[14px] text-[#475467]">None.</p>
              ) : (
                <ul className="space-y-2 text-[13px] text-[#475467] leading-relaxed list-disc pl-5">
                  {result.warnings.map((w, i) => <li key={i}>{w}</li>)}
                  {result.completeness.missing.map((m, i) => <li key={`m-${i}`}>Missing: {m}</li>)}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
