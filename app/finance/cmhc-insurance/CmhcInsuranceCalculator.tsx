'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  cmhcPremiumBreakdownCents,
  dollarsToCents,
  formatCentsCAD,
  minimumDownPaymentCents,
} from '../../../lib/finance';
import { NIDHI_WHATSAPP_URL } from '../../../lib/finance-provider';

/**
 * CmhcInsuranceCalculator — home price + down payment -> the mortgage
 * default insurance premium from the verified bands (Ratehub.ca,
 * checked November 27, 2026): 5%–9.99% down -> 4.00% of the mortgage;
 * 10%–14.99% -> 3.10%; 15%–19.99% -> 2.80%; 20%+ -> not required.
 * The +0.20% additional premium for a 30-year amortization (eligible
 * first-time buyers / purchasers of a newly built home) is an opt-in
 * checkbox, off by default. The premium is added to the mortgage, not
 * paid upfront. Integer-cents math from lib/finance.ts.
 */

function parseDollars(raw: string): number | null {
  const n = Number(raw.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const inputCls =
  'w-full bg-white border border-[#E5E7EB] rounded-2xl px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[12px] font-bold text-[#475467] mb-1.5';

export default function CmhcInsuranceCalculator() {
  const [price, setPrice] = useState('');
  const [down, setDown] = useState('');
  const [downMode, setDownMode] = useState<'amount' | 'percent'>('amount');
  const [thirtyYear, setThirtyYear] = useState(false);

  const calc = useMemo(() => {
    const priceCents = parseDollars(price) !== null ? dollarsToCents(parseDollars(price) as number) : null;
    const downRaw = parseDollars(down);
    if (priceCents === null || downRaw === null) {
      return { priceCents, downCents: null as number | null, breakdown: null };
    }
    const downCents =
      downMode === 'percent' ? Math.round((priceCents * downRaw) / 100) : dollarsToCents(downRaw);
    if (downCents <= 0 || downCents >= priceCents) {
      return { priceCents, downCents, breakdown: null };
    }
    return {
      priceCents,
      downCents,
      breakdown: cmhcPremiumBreakdownCents(priceCents, downCents, {
        thirtyYearSurcharge: thirtyYear,
      }),
    };
  }, [price, down, downMode, thirtyYear]);

  const b = calc.breakdown;

  return (
    <div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="cmhc-price" className={labelCls}>Home price ($)</label>
          <input id="cmhc-price" type="text" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="e.g. 700,000" className={inputCls} />
        </div>
        <div>
          <label htmlFor="cmhc-down" className={labelCls}>
            Down payment ({downMode === 'amount' ? '$' : '%'})
          </label>
          <div className="flex gap-2">
            <input id="cmhc-down" type="text" inputMode="decimal" value={down} onChange={(e) => setDown(e.target.value)} placeholder={downMode === 'amount' ? 'e.g. 70,000' : 'e.g. 10'} className={inputCls} />
            <div className="flex rounded-2xl border border-[#E5E7EB] overflow-hidden shrink-0" role="group" aria-label="Down payment entry mode">
              <button
                type="button"
                onClick={() => setDownMode('amount')}
                aria-pressed={downMode === 'amount'}
                className={`px-3 text-[13px] font-bold ${downMode === 'amount' ? 'bg-[#060D36] text-white' : 'bg-white text-[#101828]'}`}
              >
                $
              </button>
              <button
                type="button"
                onClick={() => setDownMode('percent')}
                aria-pressed={downMode === 'percent'}
                className={`px-3 text-[13px] font-bold ${downMode === 'percent' ? 'bg-[#060D36] text-white' : 'bg-white text-[#101828]'}`}
              >
                %
              </button>
            </div>
          </div>
        </div>
      </div>

      <label className="flex items-start gap-3 mt-4 cursor-pointer">
        <input
          type="checkbox"
          checked={thirtyYear}
          onChange={(e) => setThirtyYear(e.target.checked)}
          className="w-4 h-4 mt-0.5 accent-[#42E5F7]"
        />
        <span className="text-[13px] text-[#475467] leading-relaxed">
          30-year amortization as an eligible first-time buyer or purchaser of a newly built home —
          adds a 0.20% premium surcharge. Leave off unless that applies to you.
        </span>
      </label>

      {b !== null && calc.priceCents !== null && calc.downCents !== null ? (
        <div className="mt-6">
          {b.notInsurable ? (
            <div className="rounded-3xl border border-[#FDE68A] bg-[#FFFBEB] p-6 sm:p-7">
              <div className="text-[12px] text-[#92400E] mb-1">Down payment below the minimum</div>
              <div className="text-[22px] font-bold text-[#101828] leading-tight">
                {b.downPct.toFixed(2)}% down is below the 5% minimum
              </div>
              <p className="text-[13px] text-[#475467] mt-2 leading-relaxed">
                The minimum down payment on an eligible owner-occupied home is 5% on homes
                $500,000 or less — a down payment under 5% is not insurable under this model.
                The minimum on a {formatCentsCAD(calc.priceCents)} home is{' '}
                {formatCentsCAD(minimumDownPaymentCents(calc.priceCents))} — see the Minimum
                Down Payment calculator for the tier breakdown.
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-3xl bg-[#060D36] p-6 sm:p-7 text-white">
                <div className="text-[12px] text-white/70 mb-1">CMHC insurance premium</div>
                <div className="text-[30px] sm:text-[36px] font-bold leading-tight break-words">
                  {b.required ? formatCentsCAD(b.totalPremiumCents) : 'Not required'}
                </div>
                <p className="text-[13px] text-white/70 mt-2 leading-relaxed">
                  {b.required ? (
                    <>
                      {b.rateBp / 100}% of the {formatCentsCAD(b.loanCents)} mortgage
                      {b.surchargeCents > 0 ? `, plus a ${formatCentsCAD(b.surchargeCents)} 30-year surcharge (+0.20%)` : ''}.
                      The premium is added to your mortgage — not paid in cash at closing.
                    </>
                  ) : (
                    <>20% or more down is a conventional mortgage — no mortgage default insurance is required.</>
                  )}
                </p>
              </div>

              <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6 mt-4">
                <dl className="space-y-2 text-[14px]">
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#475467]">Home price</dt>
                    <dd className="font-semibold text-[#101828]">{formatCentsCAD(calc.priceCents)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#475467]">Down payment ({b.downPct.toFixed(2)}%)</dt>
                    <dd className="font-semibold text-[#101828]">{formatCentsCAD(calc.downCents)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#475467]">Mortgage before premium</dt>
                    <dd className="font-semibold text-[#101828]">{formatCentsCAD(b.loanCents)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[#475467]">Premium rate</dt>
                    <dd className="font-semibold text-[#101828]">{b.rateBp > 0 ? `${(b.rateBp / 100).toFixed(2)}%` : 'Not required'}</dd>
                  </div>
                  {b.surchargeCents > 0 && (
                    <div className="flex justify-between gap-4">
                      <dt className="text-[#475467]">30-year surcharge (+0.20%)</dt>
                      <dd className="font-semibold text-[#101828]">{formatCentsCAD(b.surchargeCents)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-4 border-t border-[#E5E7EB] pt-2">
                    <dt className="text-[#475467]">Total mortgage (with premium)</dt>
                    <dd className="font-bold text-[#101828]">{formatCentsCAD(b.totalMortgageCents)}</dd>
                  </div>
                </dl>
                <p className="text-[13px] text-[#667085] mt-4 leading-relaxed">
                  Premium bands: 5%–9.99% down → 4.00%; 10%–14.99% → 3.10%; 15%–19.99% → 2.80%;
                  20%+ → not required. A mortgage with less than 20% down is a high-ratio mortgage
                  and needs insurance; 20% or more is conventional. (Ratehub.ca, checked November
                  27, 2026.)
                </p>
              </div>
            </>
          )}
        </div>
      ) : (
        <p className="mt-6 rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6 text-[14px] text-[#475467] leading-relaxed">
          Enter a home price and a down payment smaller than the price to see the insurance
          premium. Planning estimate only — a lender confirms whether insurance applies.
        </p>
      )}

      <div className="flex flex-wrap gap-3 mt-6">
        <Link href="/finance/monthly-payment" className="rounded-full bg-[#42E5F7] px-6 py-3 text-[14px] font-bold text-[#060D36] hover:bg-[#7DEEF9] transition-colors">
          See the monthly payment →
        </Link>
        <Link href="/finance/test-my-purchase" className="rounded-full border border-[#E5E7EB] px-6 py-3 text-[14px] font-bold text-[#101828] hover:border-[#42E5F7] transition-colors">
          Test the full purchase →
        </Link>
        <a
          href={NIDHI_WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-full border border-[#E5E7EB] px-6 py-3 text-[14px] font-bold text-[#101828] hover:border-[#42E5F7] transition-colors"
        >
          Ask Nidhi about insurance →
        </a>
      </div>
    </div>
  );
}
