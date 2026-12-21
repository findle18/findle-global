'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  canadianMonthlyRate,
  cmhcPremiumCents,
  dollarsToCents,
  downPaymentScenariosCents,
  formatCentsCAD,
  monthlyMortgagePaymentCents,
} from '../../../lib/finance';
import { NIDHI_WHATSAPP_URL } from '../../../lib/finance-provider';

/**
 * MonthlyPaymentCalculator — standalone monthly mortgage payment +
 * amortization table. Uses the shared Canadian semi-annual compounding
 * payment formula (lib/finance.ts) — the same one Test My Purchase uses,
 * so the two never disagree. The rate is visitor-entered (no default);
 * without a rate no payment is shown, never a guessed one.
 */

function parseDollars(raw: string): number | null {
  const n = Number(raw.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

interface YearRow {
  year: number;
  interestCents: number;
  principalCents: number;
  paidCents: number;
  balanceCents: number;
}

function buildAmortization(
  principalCents: number,
  annualRatePct: number,
  amortYears: number,
  monthlyPaymentCents: number,
): { years: YearRow[]; totalInterestCents: number; totalPaidCents: number } {
  const r = canadianMonthlyRate(annualRatePct);
  const n = Math.round(amortYears * 12);
  let balance = principalCents;
  const years: YearRow[] = [];
  let totalInterestCents = 0;
  let totalPaidCents = 0;
  for (let m = 1; m <= n && balance > 0; m++) {
    const interest = Math.round(balance * r);
    let principalPaid = monthlyPaymentCents - interest;
    let paid = monthlyPaymentCents;
    // Final month: pay exactly the remaining balance — the rounded
    // monthly payment never leaves a residual balance behind.
    if (m === n || principalPaid >= balance) {
      principalPaid = balance;
      paid = interest + principalPaid;
    }
    balance -= principalPaid;
    totalInterestCents += interest;
    totalPaidCents += paid;
    const y = Math.ceil(m / 12);
    const row = years[y - 1] ?? { year: y, interestCents: 0, principalCents: 0, paidCents: 0, balanceCents: 0 };
    row.interestCents += interest;
    row.principalCents += principalPaid;
    row.paidCents += paid;
    row.balanceCents = balance;
    years[y - 1] = row;
  }
  return { years, totalInterestCents, totalPaidCents };
}

const inputCls =
  'w-full bg-white border border-[#E5E7EB] rounded-2xl px-4 py-2 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[12px] font-bold text-[#475467] mb-1';

export default function MonthlyPaymentCalculator({
  initialPrice = '',
  initialDown = '',
  initialRate = '',
  initialAmort = '25',
  hideSchedule = false,
  compact = false,
  rateNote = 'No rate is assumed — enter the rate your lender quoted.',
}: {
  /** Prefilled example values (hero use only) — the visitor can change any of them. */
  initialPrice?: string;
  initialDown?: string;
  initialRate?: string;
  initialAmort?: string;
  /** Hide the year-by-year amortization table (hero use: keep the result cards only). */
  hideSchedule?: boolean;
  /**
   * Compact result layout (hero use, Nov 27 alignment fix): the card
   * sits in a narrow half-width column, so three side-by-side figures
   * clip — "$1,230,570.30" overflowed its card at 1919px. Compact
   * renders the monthly payment full-width, with the two secondary
   * figures as a two-column strip below (fluid type + break-words, so
   * nothing clips at any width).
   */
  compact?: boolean;
  /** Note under the rate field. */
  rateNote?: string;
} = {}) {
  const [price, setPrice] = useState(initialPrice);
  const [down, setDown] = useState(initialDown);
  const [rate, setRate] = useState(initialRate);
  const [amort, setAmort] = useState(initialAmort);

  const calc = useMemo(() => {
    const priceCents = parseDollars(price) !== null ? dollarsToCents(parseDollars(price) as number) : null;
    const downCents = parseDollars(down) !== null ? dollarsToCents(parseDollars(down) as number) : null;
    const ratePct = rate.trim() !== '' && Number.isFinite(Number(rate)) && Number(rate) >= 0 ? Number(rate) : null;
    const amortYears = Number(amort) > 0 && Number.isFinite(Number(amort)) ? Number(amort) : null;
    if (priceCents === null || downCents === null || downCents >= priceCents) {
      return { priceCents, downCents, ratePct, amortYears, mortgageCents: null, cmhcCents: null, financedMortgageCents: null, paymentCents: null, schedule: null };
    }
    const mortgageCents = priceCents - downCents;
    // CMHC premium (under 20% down) is FINANCED — added to the mortgage,
    // so the payment and amortization below are on the financed amount
    // (base + premium), per the verified bands. Same math as Test My
    // Purchase (engine v1.4.0), so the two never disagree.
    const downPctNum = (downCents / priceCents) * 100;
    const cmhcCents = cmhcPremiumCents(priceCents, downPctNum);
    const financedMortgageCents = mortgageCents + cmhcCents;
    const paymentCents =
      ratePct !== null && amortYears !== null ? monthlyMortgagePaymentCents(financedMortgageCents, ratePct, amortYears) : null;
    const schedule =
      paymentCents !== null && paymentCents > 0 && ratePct !== null && amortYears !== null
        ? buildAmortization(financedMortgageCents, ratePct, amortYears, paymentCents)
        : null;
    return { priceCents, downCents, ratePct, amortYears, mortgageCents, cmhcCents, financedMortgageCents, paymentCents, schedule };
  }, [price, down, rate, amort]);

  // Down-payment scenarios for this price — minimum, 10%, 15%, 20%
  // (deduped), each with its premium and total mortgage (Ratehub-style).
  // Shown on the standalone page only; the hero keeps its tight layout.
  const scenarios = useMemo(
    () => (calc.priceCents !== null ? downPaymentScenariosCents(calc.priceCents) : []),
    [calc.priceCents],
  );

  const downPct =
    calc.priceCents !== null && calc.downCents !== null
      ? ((calc.downCents / calc.priceCents) * 100).toFixed(1)
      : null;

  return (
    <div>
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="mp-price" className={labelCls}>Home price ($)</label>
          <input id="mp-price" type="text" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="e.g. 799,990" className={inputCls} />
        </div>
        <div>
          <label htmlFor="mp-down" className={labelCls}>Down payment ($){downPct !== null ? ` — ${downPct}% of price` : ''}</label>
          <input id="mp-down" type="text" inputMode="decimal" value={down} onChange={(e) => setDown(e.target.value)} placeholder="e.g. 159,998" className={inputCls} />
        </div>
        <div>
          <label htmlFor="mp-rate" className={labelCls}>Your mortgage rate (%)</label>
          <input id="mp-rate" type="text" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="Enter your rate" className={inputCls} />
          {/* Hero (compact): the example rate is already explained in the
              hero's example box, so the note is hidden here to keep the
              hero short enough that the search strip shows without
              scrolling (Defect 2). */}
          {!compact && <p className="text-[12px] text-[#667085] mt-1">{rateNote}</p>}
        </div>
        <div>
          <label htmlFor="mp-amort" className={labelCls}>Amortization (years)</label>
          <input id="mp-amort" type="text" inputMode="decimal" value={amort} onChange={(e) => setAmort(e.target.value)} className={inputCls} />
        </div>
      </div>

      {calc.paymentCents !== null && calc.mortgageCents !== null && calc.schedule ? (
        <div className="mt-4">
          {compact ? (
            <>
              <div className="rounded-3xl bg-[#060D36] p-5 text-white">
                <div className="text-[12px] text-white/70 mb-1">Monthly mortgage payment</div>
                <div className="text-[28px] font-bold leading-tight break-words">{formatCentsCAD(calc.paymentCents)}/mo</div>
                <p className="text-[12px] text-white/70 mt-2 leading-relaxed break-words">Mortgage {formatCentsCAD(calc.financedMortgageCents as number)}{(calc.cmhcCents as number) > 0 ? ` (incl. ${formatCentsCAD(calc.cmhcCents as number)} CMHC premium)` : ''} · {calc.ratePct}% · {calc.amortYears} years.</p>
              </div>
              <div className="grid grid-cols-2 gap-3 mt-3">
                <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-3 sm:p-4 min-w-0">
                  <div className="text-[12px] text-[#667085] mb-1">Total interest over {calc.amortYears} years</div>
                  <div className="text-[clamp(14px,4vw,20px)] font-bold text-[#101828] leading-tight break-words">{formatCentsCAD(calc.schedule.totalInterestCents)}</div>
                </div>
                <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-3 sm:p-4 min-w-0">
                  <div className="text-[12px] text-[#667085] mb-1">Total paid over {calc.amortYears} years</div>
                  <div className="text-[clamp(14px,4vw,20px)] font-bold text-[#101828] leading-tight break-words">{formatCentsCAD(calc.schedule.totalPaidCents)}</div>
                </div>
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-3xl bg-[#060D36] p-6 text-white min-w-0">
                <div className="text-[12px] text-white/70 mb-1">Monthly mortgage payment</div>
                <div className="text-[clamp(22px,3.2vw,28px)] font-bold leading-tight break-words">{formatCentsCAD(calc.paymentCents)}/mo</div>
                <p className="text-[12px] text-white/70 mt-2 leading-relaxed break-words">Mortgage {formatCentsCAD(calc.financedMortgageCents as number)}{(calc.cmhcCents as number) > 0 ? ` (incl. ${formatCentsCAD(calc.cmhcCents as number)} CMHC premium)` : ''} · {calc.ratePct}% · {calc.amortYears} years.</p>
              </div>
              <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6 min-w-0">
                <div className="text-[12px] text-[#667085] mb-1">Total interest over {calc.amortYears} years</div>
                <div className="text-[clamp(19px,2.6vw,24px)] font-bold text-[#101828] leading-tight break-words">{formatCentsCAD(calc.schedule.totalInterestCents)}</div>
                <p className="text-[12px] text-[#667085] mt-2 leading-relaxed">Interest only — on top of the mortgage amount.</p>
              </div>
              <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6 min-w-0">
                <div className="text-[12px] text-[#667085] mb-1">Total paid over {calc.amortYears} years</div>
                <div className="text-[clamp(19px,2.6vw,24px)] font-bold text-[#101828] leading-tight break-words">{formatCentsCAD(calc.schedule.totalPaidCents)}</div>
                <p className="text-[12px] text-[#667085] mt-2 leading-relaxed">Mortgage + interest, at this rate, with no prepayments.</p>
              </div>
            </div>
          )}

          {calc.ratePct === 0 && (
            <p className="text-[13px] text-[#475467] mt-4 leading-relaxed">
              0% rate entered — the payment above is principal only (the financed mortgage divided
              by the number of monthly payments), so total interest is $0. Enter the rate your
              lender quoted for a real-world estimate.
            </p>
          )}

          {/* CMHC premium — its own line item (Ratehub parity, Nov 27).
              The premium is added to the mortgage above, not paid in cash
              at closing. */}
          <p className="text-[13px] text-[#475467] mt-4 leading-relaxed">
            {(calc.cmhcCents as number) > 0 ? (
              <>
                CMHC premium: <strong className="text-[#101828]">{formatCentsCAD(calc.cmhcCents as number)}</strong>
                {' '}({(((calc.cmhcCents as number) / (calc.mortgageCents as number)) * 100).toFixed(2)}% of the {formatCentsCAD(calc.mortgageCents as number)} mortgage) — added to your mortgage, so your payment above is on the financed {formatCentsCAD(calc.financedMortgageCents as number)}, not the base mortgage. Premium bands: 4.00% at 5–9.99% down, 3.10% at 10–14.99%, 2.80% at 15–19.99% (Ratehub.ca, checked November 27, 2026).
              </>
            ) : (
              <>No CMHC premium — {downPct}% down is a conventional mortgage (20% or more down needs no mortgage default insurance).</>
            )}
          </p>

          {/* Down-payment scenarios for this price (standalone page only):
              minimum, 10%, 15%, 20% — each with its premium, total
              mortgage and monthly payment at the rate entered. */}
          {!compact && scenarios.length > 0 && (
            <>
              <h2 className="font-bold text-[17px] text-[#101828] mt-10 mb-3">Try a different down payment</h2>
              <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm overflow-x-auto">
                <table className="w-full text-[14px] min-w-[560px]">
                  <thead>
                    <tr className="text-left text-[12px] text-[#667085] border-b border-[#E5E7EB]">
                      <th className="px-5 py-3 font-bold">Down payment</th>
                      <th className="px-5 py-3 font-bold text-right">CMHC premium</th>
                      <th className="px-5 py-3 font-bold text-right">Total mortgage</th>
                      <th className="px-5 py-3 font-bold text-right">Monthly payment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scenarios.map((s) => {
                      const scenarioPayment =
                        calc.ratePct !== null && calc.amortYears !== null
                          ? monthlyMortgagePaymentCents(s.totalMortgageCents, calc.ratePct, calc.amortYears)
                          : null;
                      return (
                        <tr key={s.label} className="border-b border-[#F1F5F9] last:border-0">
                          <td className="px-5 py-2.5 font-semibold text-[#101828]">
                            {s.label} — {formatCentsCAD(s.downCents)}
                          </td>
                          <td className="px-5 py-2.5 text-right text-[#475467]">
                            {s.premiumCents > 0 ? formatCentsCAD(s.premiumCents) : 'None'}
                          </td>
                          <td className="px-5 py-2.5 text-right text-[#475467]">{formatCentsCAD(s.totalMortgageCents)}</td>
                          <td className="px-5 py-2.5 text-right font-semibold text-[#101828]">
                            {scenarioPayment !== null ? `${formatCentsCAD(scenarioPayment)}/mo` : 'Enter a rate'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="text-[12px] text-[#667085] mt-3 leading-relaxed">
                Scenarios use the same rate and amortization you entered above. The minimum follows
                Sam&apos;s tier rule (5% to $500,000; 5% of the first $500,000 plus 10% of the rest
                below $1.5 million; 20% at $1.5 million or more) and applies to both first-time and
                repeat buyers.
              </p>
            </>
          )}

          {!hideSchedule && (
            <>
              <h2 className="font-bold text-[17px] text-[#101828] mt-10 mb-3">Amortization table — year by year</h2>
              <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm overflow-x-auto">
                <table className="w-full text-[14px] min-w-[520px]">
                  <thead>
                    <tr className="text-left text-[12px] text-[#667085] border-b border-[#E5E7EB]">
                      <th className="px-5 py-3 font-bold">Year</th>
                      <th className="px-5 py-3 font-bold text-right">Interest paid</th>
                      <th className="px-5 py-3 font-bold text-right">Principal paid</th>
                      <th className="px-5 py-3 font-bold text-right">Balance left</th>
                    </tr>
                  </thead>
                  <tbody>
                    {calc.schedule.years.map((y) => (
                      <tr key={y.year} className="border-b border-[#F1F5F9] last:border-0">
                        <td className="px-5 py-2.5 font-semibold text-[#101828]">Year {y.year}</td>
                        <td className="px-5 py-2.5 text-right text-[#475467]">{formatCentsCAD(y.interestCents)}</td>
                        <td className="px-5 py-2.5 text-right text-[#475467]">{formatCentsCAD(y.principalCents)}</td>
                        <td className="px-5 py-2.5 text-right font-semibold text-[#101828]">{formatCentsCAD(y.balanceCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {/* The full-table link is NOT shown in the compact hero: the
              hero must stay short enough that the search strip shows
              without scrolling (Defect 2), and the tools grid below links
              to the same page. */}
          {hideSchedule && !compact && (
            <p className="mt-4">
              <Link href="/finance/monthly-payment" className="text-[13px] font-bold text-[#0E7490] hover:underline">
                See the full year-by-year amortization table →
              </Link>
            </p>
          )}
          <p className="text-[12px] text-[#667085] mt-3 leading-relaxed">
            Fixed rate, monthly payments, no prepayments. Canadian semi-annual compounding. The
            CMHC premium (under 20% down) is included in the payment above, not paid in cash.
          </p>
        </div>
      ) : (
        <p className="mt-8 rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6 text-[14px] text-[#475467] leading-relaxed">
          {rate.trim() !== '' && Number.isFinite(Number(rate)) && Number(rate) < 0
            ? 'A negative rate can’t be used here — enter 0% to see the principal-only payment, or the rate your lender quoted.'
            : 'Enter a price, a down payment smaller than the price, your rate and an amortization to see your monthly payment and amortization table. Nothing here is an offer or approval — and no rate is ever assumed for you.'}
        </p>
      )}

      <div className="flex flex-wrap gap-3 mt-6">
        <Link href="/finance/test-my-purchase" className="rounded-full bg-[#42E5F7] px-6 py-3 text-[14px] font-bold text-[#060D36] hover:bg-[#7DEEF9] transition-colors">
          Test the full purchase →
        </Link>
        <a
          href={NIDHI_WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-full border border-[#E5E7EB] px-6 py-3 text-[14px] font-bold text-[#101828] hover:border-[#42E5F7] transition-colors"
        >
          Ask Nidhi about rates →
        </a>
      </div>
    </div>
  );
}
