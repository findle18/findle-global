'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  dollarsToCents,
  downPaymentScenariosCents,
  formatCentsCAD,
  minimumDownPaymentCents,
} from '../../../lib/finance';
import { NIDHI_WHATSAPP_URL } from '../../../lib/finance-provider';

/**
 * MinimumDownPaymentCalculator — home price -> the minimum down payment
 * under Sam's tier rule (Nov 27, 2026): 5% at $500,000 or less; 5% of
 * the first $500,000 plus 10% of the rest below $1.5M; 20% at $1.5M or
 * more. The tiers apply to BOTH first-time and repeat buyers for an
 * eligible owner-occupied home — never a different minimum by buyer
 * type. Integer-cents math from lib/finance.ts; the scenarios table
 * reuses downPaymentScenariosCents, so it agrees with the Monthly
 * Payment calculator exactly.
 */

function parseDollars(raw: string): number | null {
  const n = Number(raw.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

const inputCls =
  'w-full bg-white border border-[#E5E7EB] rounded-2xl px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[12px] font-bold text-[#475467] mb-1.5';

export default function MinimumDownPaymentCalculator() {
  const [price, setPrice] = useState('');

  const calc = useMemo(() => {
    const priceCents = parseDollars(price) !== null ? dollarsToCents(parseDollars(price) as number) : null;
    if (priceCents === null) return { priceCents, minCents: null, scenarios: [] as ReturnType<typeof downPaymentScenariosCents> };
    return {
      priceCents,
      minCents: minimumDownPaymentCents(priceCents),
      scenarios: downPaymentScenariosCents(priceCents),
    };
  }, [price]);

  // Tier breakdown lines for the entered price (Sam's wording).
  const breakdown: string[] =
    calc.priceCents === null || calc.minCents === null
      ? []
      : calc.priceCents <= 50_000_000
        ? [`5% of ${formatCentsCAD(calc.priceCents)} = ${formatCentsCAD(calc.minCents)}`]
        : calc.priceCents < 150_000_000
          ? [
              `5% of the first $500,000 = $25,000.00`,
              `10% of the remaining ${formatCentsCAD(calc.priceCents - 50_000_000)} = ${formatCentsCAD(calc.minCents - 2_500_000)}`,
            ]
          : [`20% of ${formatCentsCAD(calc.priceCents)} = ${formatCentsCAD(calc.minCents)}`];

  return (
    <div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="mdp-price" className={labelCls}>Home price ($)</label>
          <input id="mdp-price" type="text" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="e.g. 700,000" className={inputCls} />
        </div>
      </div>

      {calc.priceCents !== null && calc.minCents !== null ? (
        <div className="mt-6">
          <div className="rounded-3xl bg-[#060D36] p-6 sm:p-7 text-white">
            <div className="text-[12px] text-white/70 mb-1">Minimum down payment</div>
            <div className="text-[30px] sm:text-[36px] font-bold leading-tight break-words">{formatCentsCAD(calc.minCents)}</div>
            <p className="text-[13px] text-white/70 mt-2 leading-relaxed">
              On a {formatCentsCAD(calc.priceCents)} home — for an eligible owner-occupied home.
              These rules apply to both first-time and repeat buyers, subject to lender and
              mortgage-insurance eligibility. Higher amounts may be required.
            </p>
          </div>

          <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6 mt-4">
            <h2 className="font-bold text-[16px] text-[#101828] mb-3">How the minimum is worked out</h2>
            <ul className="space-y-2 text-[14px] text-[#475467]">
              {breakdown.map((line) => (
                <li key={line} className="leading-relaxed">• {line}</li>
              ))}
            </ul>
            <p className="text-[13px] text-[#667085] mt-4 leading-relaxed">
              Tiers: $500,000 or less — 5%; above $500,000 and below $1.5 million — 5% of the
              first $500,000, plus 10% of the remaining amount; $1.5 million or more — 20%.
              Buying pre-construction? Check the builder&apos;s deposit schedule in your purchase
              agreement — builder deposits and mortgage down-payment requirements are separate
              considerations.
            </p>
          </div>

          {calc.scenarios.length > 0 && (
            <>
              <h2 className="font-bold text-[17px] text-[#101828] mt-10 mb-3">What each down payment means</h2>
              <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm overflow-x-auto">
                <table className="w-full text-[14px] min-w-[520px]">
                  <thead>
                    <tr className="text-left text-[12px] text-[#667085] border-b border-[#E5E7EB]">
                      <th className="px-5 py-3 font-bold">Down payment</th>
                      <th className="px-5 py-3 font-bold text-right">CMHC premium</th>
                      <th className="px-5 py-3 font-bold text-right">Total mortgage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {calc.scenarios.map((s) => (
                      <tr key={s.label} className="border-b border-[#F1F5F9] last:border-0">
                        <td className="px-5 py-2.5 font-semibold text-[#101828]">
                          {s.label} — {formatCentsCAD(s.downCents)}
                        </td>
                        <td className="px-5 py-2.5 text-right text-[#475467]">
                          {s.premiumCents > 0 ? formatCentsCAD(s.premiumCents) : 'None'}
                        </td>
                        <td className="px-5 py-2.5 text-right font-semibold text-[#101828]">{formatCentsCAD(s.totalMortgageCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-[12px] text-[#667085] mt-3 leading-relaxed">
                The CMHC premium is added to the mortgage, not paid in cash at closing. A bigger
                down payment means a smaller premium — and no premium at all at 20% or more.
                Example: a $700,000 home at 10% down ($70,000) carries a $19,530 premium and a
                $649,530 mortgage.
              </p>
            </>
          )}
        </div>
      ) : (
        <p className="mt-6 rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6 text-[14px] text-[#475467] leading-relaxed">
          Enter a home price to see the minimum down payment. Planning estimate only — a lender
          may require more, and the minimum never differs between first-time and repeat buyers.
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
          Ask Nidhi for a quote →
        </a>
      </div>
    </div>
  );
}
