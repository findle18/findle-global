'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  dollarsToCents,
  formatCentsCAD,
  maxMortgageFromPaymentCents,
} from '../../../lib/finance';
import { NIDHI_WHATSAPP_URL } from '../../../lib/finance-provider';

/**
 * AffordabilityCalculator — income → the price range to shop in.
 *
 * Method (stated on the page, never hidden): the CMHC gross debt service
 * guideline — monthly housing costs (mortgage + property tax + heating +
 * half of condo fees) at or under 32% of gross monthly income. The
 * maximum mortgage is the inverse of the shared payment formula
 * (lib/finance.ts), so a price computed here feeds back exactly into the
 * Monthly Payment calculator. Total debt service (housing + other debts)
 * is shown as information against the 44% guideline. This is a planning
 * estimate — NEVER a verdict, pre-approval or affordability approval.
 */

const GDS_PCT = 32;
const TDS_GUIDELINE_PCT = 44;

function parseDollars(raw: string): number | null {
  const n = Number(raw.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

const inputCls =
  'w-full bg-white border border-[#E5E7EB] rounded-2xl px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[12px] font-bold text-[#475467] mb-1.5';

export default function AffordabilityCalculator() {
  const [income, setIncome] = useState('');
  const [down, setDown] = useState('');
  const [rate, setRate] = useState('');
  const [amort, setAmort] = useState('25');
  const [tax, setTax] = useState('');
  const [heat, setHeat] = useState('');
  const [condoFees, setCondoFees] = useState('');
  const [otherDebts, setOtherDebts] = useState('');
  // Ratehub parity (Nov 27): monthly expenses as well as debts. Expenses
  // are NOT part of the GDS/TDS lender guidelines — they feed a budgeting
  // "left over" line only, never the ratios.
  const [expenses, setExpenses] = useState('');

  const calc = useMemo(() => {
    const incomeCents = parseDollars(income) !== null ? dollarsToCents(parseDollars(income) as number) : null;
    const downCents = parseDollars(down) !== null ? dollarsToCents(parseDollars(down) as number) : 0;
    const ratePct = rate.trim() !== '' && Number.isFinite(Number(rate)) && Number(rate) >= 0 ? Number(rate) : null;
    const amortYears = Number(amort) > 0 && Number.isFinite(Number(amort)) ? Number(amort) : null;
    const taxCents = parseDollars(tax) !== null ? dollarsToCents(parseDollars(tax) as number) : 0;
    const heatCents = parseDollars(heat) !== null ? dollarsToCents(parseDollars(heat) as number) : 0;
    const condoCents = parseDollars(condoFees) !== null ? dollarsToCents(parseDollars(condoFees) as number) : 0;
    const debtsCents = parseDollars(otherDebts) !== null ? dollarsToCents(parseDollars(otherDebts) as number) : 0;
    const expensesCents = parseDollars(expenses) !== null ? dollarsToCents(parseDollars(expenses) as number) : 0;
    if (incomeCents === null || ratePct === null || amortYears === null) {
      return { incomeCents, ratePct, amortYears, maxPriceCents: null, maxMortgageCents: null, maxHousingCents: null, maxMortgagePaymentCents: null, tdsPct: null, leftoverCents: null, grossMonthlyCents: incomeCents !== null ? Math.round(incomeCents / 12) : null };
    }
    const grossMonthlyCents = Math.round(incomeCents / 12);
    const maxHousingCents = Math.round((grossMonthlyCents * GDS_PCT) / 100);
    const maxMortgagePaymentCents = maxHousingCents - taxCents - heatCents - Math.round(condoCents / 2);
    if (maxMortgagePaymentCents <= 0) {
      return { incomeCents, ratePct, amortYears, maxPriceCents: null, maxMortgageCents: null, maxHousingCents, maxMortgagePaymentCents, tdsPct: null, leftoverCents: null, grossMonthlyCents };
    }
    const maxMortgageCents = maxMortgageFromPaymentCents(maxMortgagePaymentCents, ratePct, amortYears);
    const maxPriceCents = maxMortgageCents + downCents;
    const tdsPct =
      ((maxMortgagePaymentCents + taxCents + heatCents + condoCents + debtsCents) / grossMonthlyCents) * 100;
    // Budgeting check only: what is left each month after housing at the
    // guideline, other debts and the expenses entered. Not a lender rule.
    const leftoverCents = grossMonthlyCents - maxHousingCents - debtsCents - expensesCents;
    return { incomeCents, ratePct, amortYears, maxPriceCents, maxMortgageCents, maxHousingCents, maxMortgagePaymentCents, tdsPct, leftoverCents, grossMonthlyCents };
  }, [income, down, rate, amort, tax, heat, condoFees, otherDebts, expenses]);

  return (
    <div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label htmlFor="aff-income" className={labelCls}>Gross annual household income ($)</label>
          <input id="aff-income" type="text" inputMode="decimal" value={income} onChange={(e) => setIncome(e.target.value)} placeholder="e.g. 150,000" className={inputCls} />
        </div>
        <div>
          <label htmlFor="aff-down" className={labelCls}>Down payment saved ($)</label>
          <input id="aff-down" type="text" inputMode="decimal" value={down} onChange={(e) => setDown(e.target.value)} placeholder="e.g. 100,000" className={inputCls} />
        </div>
        <div>
          <label htmlFor="aff-rate" className={labelCls}>Your mortgage rate (%)</label>
          <input id="aff-rate" type="text" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="Enter your rate" className={inputCls} />
          <p className="text-[12px] text-[#667085] mt-1">No rate is assumed — enter the rate your lender quoted.</p>
        </div>
        <div>
          <label htmlFor="aff-amort" className={labelCls}>Amortization (years)</label>
          <input id="aff-amort" type="text" inputMode="decimal" value={amort} onChange={(e) => setAmort(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="aff-tax" className={labelCls}>Monthly property tax ($)</label>
          <input id="aff-tax" type="text" inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} placeholder="0 if unknown" className={inputCls} />
        </div>
        <div>
          <label htmlFor="aff-heat" className={labelCls}>Monthly heating ($)</label>
          <input id="aff-heat" type="text" inputMode="decimal" value={heat} onChange={(e) => setHeat(e.target.value)} placeholder="0 if unknown" className={inputCls} />
        </div>
        <div>
          <label htmlFor="aff-condo" className={labelCls}>Monthly condo fees ($)</label>
          <input id="aff-condo" type="text" inputMode="decimal" value={condoFees} onChange={(e) => setCondoFees(e.target.value)} placeholder="0 if none" className={inputCls} />
          <p className="text-[12px] text-[#667085] mt-1">Only half of condo fees count toward housing costs in the guideline.</p>
        </div>
        <div>
          <label htmlFor="aff-debts" className={labelCls}>Other monthly debts ($)</label>
          <input id="aff-debts" type="text" inputMode="decimal" value={otherDebts} onChange={(e) => setOtherDebts(e.target.value)} placeholder="Car loans, cards, lines of credit" className={inputCls} />
        </div>
        <div>
          <label htmlFor="aff-expenses" className={labelCls}>Other monthly expenses ($)</label>
          <input id="aff-expenses" type="text" inputMode="decimal" value={expenses} onChange={(e) => setExpenses(e.target.value)} placeholder="Groceries, transport, subscriptions" className={inputCls} />
          <p className="text-[12px] text-[#667085] mt-1">Budgeting only — expenses don&apos;t change the lender ratios below.</p>
        </div>
      </div>

      {calc.maxPriceCents !== null && calc.grossMonthlyCents !== null ? (
        <div className="mt-8">
          <div className="rounded-3xl bg-[#060D36] p-6 sm:p-7 text-white">
            <div className="text-[12px] text-white/70 mb-1">Price to shop in — planning estimate</div>
            <div className="text-[30px] sm:text-[36px] font-bold leading-tight">Up to {formatCentsCAD(calc.maxPriceCents)}</div>
            <p className="text-[13px] text-white/70 mt-2 leading-relaxed">
              Maximum mortgage {formatCentsCAD(calc.maxMortgageCents as number)} + your {formatCentsCAD(dollarsToCents(parseDollars(down) ?? 0))} down payment,
              at {calc.ratePct}% over {calc.amortYears} years. This is a planning estimate using the {GDS_PCT}% gross
              debt service guideline — never a verdict, pre-approval or affordability approval.
            </p>
          </div>
          <div className="grid sm:grid-cols-3 gap-4 mt-4">
            <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6">
              <div className="text-[12px] text-[#667085] mb-1">Max monthly housing cost</div>
              <div className="text-[24px] font-bold text-[#101828]">{formatCentsCAD(calc.maxHousingCents as number)}/mo</div>
              <p className="text-[12px] text-[#667085] mt-2">{GDS_PCT}% of your {formatCentsCAD(calc.grossMonthlyCents)}/mo gross income.</p>
            </div>
            <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6">
              <div className="text-[12px] text-[#667085] mb-1">Max monthly mortgage payment</div>
              <div className="text-[24px] font-bold text-[#101828]">{formatCentsCAD(calc.maxMortgagePaymentCents as number)}/mo</div>
              <p className="text-[12px] text-[#667085] mt-2">After tax, heating and half of condo fees.</p>
            </div>
            <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6">
              <div className="text-[12px] text-[#667085] mb-1">Total debt service at this price</div>
              <div className="text-[24px] font-bold text-[#101828]">{calc.tdsPct !== null ? `${calc.tdsPct.toFixed(1)}%` : '—'}</div>
              <p className="text-[12px] text-[#667085] mt-2">Housing + other debts vs gross income. Lenders typically look for {TDS_GUIDELINE_PCT}% or less — this is information, not a pass or fail.</p>
            </div>
            <div className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6">
              <div className="text-[12px] text-[#667085] mb-1">Left over each month</div>
              <div className="text-[24px] font-bold text-[#101828]">{calc.leftoverCents !== null ? formatCentsCAD(calc.leftoverCents) : '—'}/mo</div>
              <p className="text-[12px] text-[#667085] mt-2">After housing at the {GDS_PCT}% guideline, your other debts and the expenses you entered. A budgeting check — not a lender rule.</p>
            </div>
          </div>
          {calc.ratePct === 0 && (
            <p className="text-[13px] text-[#475467] mt-4 leading-relaxed">
              0% rate entered — the maximum mortgage above is the monthly payment multiplied by
              the number of payments (principal only, no interest). Enter the rate your lender
              quoted for a real-world estimate.
            </p>
          )}
          <p className="text-[12px] text-[#667085] mt-4 leading-relaxed">
            Method: CMHC gross debt service guideline — monthly housing costs (mortgage + property tax +
            heating + half of condo fees) at or under {GDS_PCT}% of gross monthly income. A lender also
            checks credit, employment, the stress test and the property itself. Closing costs, deposits
            and land transfer tax are separate — run them in Test My Purchase before you commit.
            The price above treats the maximum mortgage as the base mortgage (before any CMHC premium);
            with less than 20% down the premium is added to the mortgage — check the Monthly Payment
            calculator to see the payment with the premium included.
          </p>
        </div>
      ) : calc.maxMortgagePaymentCents !== null && calc.maxMortgagePaymentCents <= 0 ? (
        <p className="mt-8 rounded-3xl border border-[#FDE68A] bg-[#FFFBEB] p-6 text-[14px] text-[#101828] leading-relaxed">
          At the tax, heating and condo fees you entered, no mortgage payment fits the {GDS_PCT}%
          guideline on this income. Lower the monthly costs, or check the numbers with Nidhi — a
          planning estimate can&apos;t capture every lender rule.
        </p>
      ) : (
        <p className="mt-8 rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6 text-[14px] text-[#475467] leading-relaxed">
          {rate.trim() !== '' && Number.isFinite(Number(rate)) && Number(rate) < 0
            ? 'A negative rate can’t be used here — enter 0% to see the principal-only figure, or the rate your lender quoted.'
            : 'Enter your gross annual income, your rate and an amortization to see the price range to shop in. Nothing here is an approval — and no rate is ever assumed for you.'}
        </p>
      )}

      <div className="flex flex-wrap gap-3 mt-8">
        <Link href="/finance/test-my-purchase" className="rounded-full bg-[#42E5F7] px-6 py-3 text-[14px] font-bold text-[#060D36] hover:bg-[#7DEEF9] transition-colors">
          Test a project at this price →
        </Link>
        <a
          href={NIDHI_WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-full border border-[#E5E7EB] px-6 py-3 text-[14px] font-bold text-[#101828] hover:border-[#42E5F7] transition-colors"
        >
          Ask Nidhi to check it →
        </a>
      </div>
    </div>
  );
}
