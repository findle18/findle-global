'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  dollarsToCents,
  firstTimeBuyerRebateCents,
  formatCentsCAD,
  ontarioLandTransferTaxCents,
  torontoLandTransferTaxCents,
} from '../../../lib/finance';

/**
 * LandTransferTaxCalculator — Ontario LTT (+ Toronto municipal LTT and
 * the first-time buyer rebate) on any price. Uses the shared LTT
 * functions from lib/finance.ts — the same ones Test My Purchase uses,
 * so the two never disagree. Ontario marginal brackets: 0.5% to $55,000;
 * 1% to $250,000; 1.5% to $400,000; 2% to $2,000,000; 2.5% above.
 * First-time buyer rebate: up to $4,000.
 */

function parseDollars(raw: string): number | null {
  const n = Number(raw.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

const inputCls =
  'w-full bg-white border border-[#E5E7EB] rounded-2xl px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]';
const labelCls = 'block text-[12px] font-bold text-[#475467] mb-1.5';

export default function LandTransferTaxCalculator() {
  const [price, setPrice] = useState('');
  const [ftb, setFtb] = useState(false);
  const [toronto, setToronto] = useState(false);

  const calc = useMemo(() => {
    const priceCents = parseDollars(price) !== null ? dollarsToCents(parseDollars(price) as number) : null;
    if (priceCents === null) return null;
    const lttCents = ontarioLandTransferTaxCents(priceCents);
    const rebateCents = ftb ? firstTimeBuyerRebateCents(lttCents) : 0;
    const municipalCents = toronto ? torontoLandTransferTaxCents(priceCents) : 0;
    return {
      priceCents,
      lttCents,
      rebateCents,
      netOntarioCents: lttCents - rebateCents,
      municipalCents,
      totalCents: lttCents - rebateCents + municipalCents,
    };
  }, [price, ftb, toronto]);

  return (
    <div>
      <div className="grid sm:grid-cols-3 gap-4">
        <div>
          <label htmlFor="ltt-price" className={labelCls}>Home price ($)</label>
          <input id="ltt-price" type="text" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="e.g. 900,000" className={inputCls} />
        </div>
        <label className="flex items-center gap-2 text-[14px] text-[#101828] pt-7 cursor-pointer">
          <input type="checkbox" checked={ftb} onChange={(e) => setFtb(e.target.checked)} className="w-4 h-4 accent-[#42E5F7]" />
          First-time buyer
        </label>
        <label className="flex items-center gap-2 text-[14px] text-[#101828] pt-7 cursor-pointer">
          <input type="checkbox" checked={toronto} onChange={(e) => setToronto(e.target.checked)} className="w-4 h-4 accent-[#42E5F7]" />
          Home is in Toronto
        </label>
      </div>

      {calc ? (
        <div className="mt-8">
          <div className="rounded-3xl bg-[#060D36] p-6 sm:p-7 text-white">
            <div className="text-[12px] text-white/70 mb-1">Total land transfer tax payable</div>
            <div className="text-[30px] sm:text-[36px] font-bold leading-tight">{formatCentsCAD(calc.totalCents)}</div>
            <p className="text-[13px] text-white/70 mt-2 leading-relaxed">
              On a {formatCentsCAD(calc.priceCents)} home{toronto ? ', including Toronto municipal land transfer tax' : ''}
              {ftb ? ', after the first-time buyer rebate' : ''}. Planning estimate — confirm with your lawyer.
            </p>
          </div>
          <dl className="mt-4 space-y-2 text-[14px] rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6">
            <div className="flex justify-between gap-3">
              <dt className="text-[#475467]">Ontario land transfer tax</dt>
              <dd className="font-semibold">{formatCentsCAD(calc.lttCents)}</dd>
            </div>
            {ftb && (
              <div className="flex justify-between gap-3">
                <dt className="text-[#475467]">First-time buyer rebate</dt>
                <dd className="font-semibold text-[#0E7490]">−{formatCentsCAD(calc.rebateCents)}</dd>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <dt className="text-[#475467]">Ontario LTT after rebate</dt>
              <dd className="font-semibold">{formatCentsCAD(calc.netOntarioCents)}</dd>
            </div>
            {toronto && (
              <div className="flex justify-between gap-3">
                <dt className="text-[#475467]">Toronto municipal land transfer tax</dt>
                <dd className="font-semibold">{formatCentsCAD(calc.municipalCents)}</dd>
              </div>
            )}
            <div className="flex justify-between gap-3 border-t border-[#E5E7EB] pt-2">
              <dt className="font-bold text-[#101828]">Total payable</dt>
              <dd className="font-bold text-[#101828]">{formatCentsCAD(calc.totalCents)}</dd>
            </div>
          </dl>
          <p className="text-[12px] text-[#667085] mt-4 leading-relaxed">
            Ontario marginal brackets: 0.5% to $55,000; 1% to $250,000; 1.5% to $400,000; 2% to
            $2,000,000; 2.5% above. First-time buyer rebate up to $4,000 (Ontario Land Transfer Tax
            Act / ontario.ca). Toronto municipal land transfer tax uses the same marginal rates.
            Land transfer tax is paid at closing, on top of the price.
          </p>
        </div>
      ) : (
        <p className="mt-8 rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-6 text-[14px] text-[#475467] leading-relaxed">
          Enter a home price to see the land transfer tax. Nothing here is legal or tax advice —
          confirm with your lawyer.
        </p>
      )}

      <div className="flex flex-wrap gap-3 mt-8">
        <Link href="/finance/test-my-purchase" className="rounded-full bg-[#42E5F7] px-6 py-3 text-[14px] font-bold text-[#060D36] hover:bg-[#7DEEF9] transition-colors">
          Test the full purchase →
        </Link>
        <Link href="/tools/pre-construction-cash-needed" className="rounded-full border border-[#E5E7EB] px-6 py-3 text-[14px] font-bold text-[#101828] hover:border-[#42E5F7] transition-colors">
          Estimate all closing cash →
        </Link>
      </div>
    </div>
  );
}
