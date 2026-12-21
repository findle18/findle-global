'use client';

import React, { useState, useEffect } from 'react';
import {
  EXAMPLE_RATE_LABEL,
  readGuidedJourney,
  resolveGuidedAssumptionsWithSource,
} from '../../lib/finance-assumptions';

interface Result {
  monthly: { mortgage: number; propertyTax: number | null; condoFees: number | null; heat: number | null; total: number; complete?: boolean; excludes?: string[]; note: string | null };
  upfront: { downPayment: number; cmhcPremium: number; landTransferTax: number; lttRebate: number; legalAndDisbursements: number; estimatedClosing: number; cashRequired: number };
  assumptions: string[];
}

const fmt = (n: number | null) => (n === null ? '—' : '$' + Math.round(n).toLocaleString());

// Typography redesign §3 (2026-11-28): the calculator is a light card
// on the white site — Bricolage section title, Geist labels and
// tabular amounts, featured-price totals, token buttons. Calculation
// logic is untouched: inputs still go to /api/cost-estimate on
// Calculate, and the estimate disclosures render verbatim.
export default function CostCalculator({ open, onClose, defaultPrice }: { open: boolean; onClose: () => void; defaultPrice?: number }) {
  const [price, setPrice] = useState(String(defaultPrice || 900000));
  // ONE shared assumption source (example 4.79% / 20% until the
  // buyer's guided journey says otherwise) — exact strings, no rounding.
  const [downPct, setDownPct] = useState(() =>
    String(resolveGuidedAssumptionsWithSource(null).downPct),
  );
  const [rate, setRate] = useState(() =>
    String(resolveGuidedAssumptionsWithSource(null).ratePct),
  );
  const [rateIsExample, setRateIsExample] = useState(true);
  const [ftb, setFtb] = useState(false);
  const [condoFees, setCondoFees] = useState('0');
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);

  // Prefill with the selected property's price each time the modal opens —
  // useState alone only reads defaultPrice on first mount, so a second card
  // would otherwise keep the first card's price.
  useEffect(() => {
    if (open) {
      setPrice(String(defaultPrice || 900000));
      setResult(null);
      const resolved = resolveGuidedAssumptionsWithSource(readGuidedJourney().assumptions);
      setDownPct(String(resolved.downPct));
      setRate(String(resolved.ratePct));
      setRateIsExample(resolved.rateIsExample);
    }
  }, [open, defaultPrice]);

  if (!open) return null;

  const calc = async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/cost-estimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          price: parseFloat(price),
          downPaymentPct: parseFloat(downPct),
          rate: parseFloat(rate),
          firstTimeBuyer: ftb,
          condoFeesMonthly: parseFloat(condoFees) || 0,
        }),
      });
      const d = await r.json();
      setResult(d);
    } finally {
      setLoading(false);
    }
  };

  const inp = 'w-full bg-white border border-[#D1D5DB] rounded-xl px-4 py-3 text-[#101828] text-[15px] outline-none focus:border-[#42E5F7]';
  const lbl = 'type-label block mb-1.5';
  const row = 'flex justify-between py-1';
  const amount = 'findle-amount font-bold text-[#101828]';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm bg-[#151C67]/60 overflow-y-auto">
      <div className="relative w-full max-w-md bg-white border border-[#E5E7EB] rounded-3xl p-7 my-8 shadow-2xl">
        <button onClick={onClose} className="absolute top-5 right-5 text-[#667085] hover:text-[#101828]" aria-label="Close">✕</button>
        <h3 className="type-project-name mb-2">What will this really cost?</h3>
        <p className="type-label mb-6">Ontario estimates. Not lender qualification.</p>

        <div className="grid grid-cols-2 gap-3 mb-4">
          <div><label className={lbl}>Price<input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric" className={inp} /></label></div>
          <div><label className={lbl}>Down %<input value={downPct} onChange={(e) => setDownPct(e.target.value)} inputMode="decimal" className={inp} /></label></div>
          <div><label className={lbl}>Rate %{rateIsExample ? ' (example rate)' : ''}<input value={rate} onChange={(e) => { setRate(e.target.value); setRateIsExample(false); }} inputMode="decimal" className={inp} /></label></div>
          <div><label className={lbl}>Condo fees /mo<input value={condoFees} onChange={(e) => setCondoFees(e.target.value)} inputMode="numeric" className={inp} /></label></div>
        </div>
        {rateIsExample && <p className="type-label mb-3">{EXAMPLE_RATE_LABEL}.</p>}
        <label className="type-label flex items-center gap-2.5 mb-5 cursor-pointer">
          <input type="checkbox" checked={ftb} onChange={(e) => setFtb(e.target.checked)} className="accent-[#42E5F7] w-4 h-4" />
          First-time buyer (LTT rebate)
        </label>
        <button onClick={calc} disabled={loading} className="findle-btn-primary w-full mb-5 disabled:opacity-60">
          {loading ? 'Calculating…' : 'Calculate'}
        </button>

        {result && (
          <div className="space-y-4">
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5">
              <div className="type-label mb-3">Monthly</div>
              <div className={row}><span className="text-[#475467]">Mortgage</span><span className={amount}>{fmt(result.monthly.mortgage)}</span></div>
              <div className={row}><span className="text-[#475467]">Property tax</span><span className={amount}>{fmt(result.monthly.propertyTax)}</span></div>
              <div className={row}><span className="text-[#475467]">Condo fees</span><span className={amount}>{fmt(result.monthly.condoFees)}</span></div>
              <div className={row}><span className="text-[#475467]">Heat / utilities</span><span className={amount}>{fmt(result.monthly.heat)}</span></div>
              <div className={`${row} pt-3 border-t border-[#E5E7EB]`}><span className="font-bold text-[#101828]">{result.monthly.complete === false ? 'Total of known costs / month (partial)' : 'Total / month'}</span><span className="type-featured-price">{fmt(result.monthly.total)}</span></div>
              {result.monthly.note && <p className="type-label mt-1.5">{result.monthly.note}</p>}
            </div>
            <div className="bg-white border border-[#E5E7EB] rounded-2xl p-5">
              <div className="type-label mb-3">Cash needed upfront</div>
              <div className={row}><span className="text-[#475467]">Down payment</span><span className={amount}>{fmt(result.upfront.downPayment)}</span></div>
              {result.upfront.cmhcPremium > 0 && <div className={row}><span className="text-[#475467]">CMHC premium</span><span className={amount}>{fmt(result.upfront.cmhcPremium)}</span></div>}
              <div className={row}><span className="text-[#475467]">Land transfer tax</span><span className={amount}>{fmt(result.upfront.landTransferTax)}</span></div>
              {result.upfront.lttRebate > 0 && <div className={row}><span className="text-[#475467]">FTB rebate</span><span className={amount}>−{fmt(result.upfront.lttRebate)}</span></div>}
              <div className={row}><span className="text-[#475467]">Legal (est.)</span><span className={amount}>{fmt(result.upfront.legalAndDisbursements)}</span></div>
              <div className={`${row} pt-3 border-t border-[#E5E7EB]`}><span className="font-bold text-[#101828]">Cash required</span><span className="type-featured-price">{fmt(result.upfront.cashRequired)}</span></div>
            </div>
            <ul className="type-label space-y-1.5 leading-relaxed">
              {result.assumptions.map((a, i) => <li key={i}>• {a}</li>)}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
