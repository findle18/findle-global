'use client';
// 8c HST calculator UI. Estimate only, may-qualify, assumptions shown.
import { useMemo, useState } from 'react';
import { estimateHst, HST_CONFIG } from '../../lib/seo-phase3';
import { money } from '../../lib/seo-phase2';

const inp = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[15px] text-[#0b1533]';

export default function HstCalculator() {
  const [price, setPrice] = useState('900000');
  const [primary, setPrimary] = useState(true);
  const [firstTime, setFirstTime] = useState(false);
  const [date, setDate] = useState('');
  const est = useMemo(
    () => estimateHst({
      price: Number(price.replace(/[^0-9.]/g, '')) || 0,
      primaryResidence: primary, firstTimeBuyer: firstTime,
      agreementDate: date || null,
    }),
    [price, primary, firstTime, date],
  );
  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium text-[#0b1533]">Purchase price (before HST)
          <input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} className={inp} aria-label="Purchase price before HST" /></label>
        <label className="grid gap-1 text-sm font-medium text-[#0b1533]">Agreement date (if signed / planned)
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inp} aria-label="Agreement date" /></label>
        <label className="flex items-start gap-2 text-sm text-[#41546a]">
          <input type="checkbox" checked={primary} onChange={(e) => setPrimary(e.target.checked)} className="mt-0.5 h-4 w-4" />
          <span>I (or a relation) intend to live in it as a primary residence</span></label>
        <label className="flex items-start gap-2 text-sm text-[#41546a]">
          <input type="checkbox" checked={firstTime} onChange={(e) => setFirstTime(e.target.checked)} className="mt-0.5 h-4 w-4" />
          <span>First-time home buyer</span></label>
      </div>
      {est.scenario !== 'invalid' ? (
        <div className="rounded-2xl border border-cyan-100 bg-cyan-50 p-4 text-[#0b1533]" aria-live="polite">
          <dl className="grid gap-2 text-[15px]">
            <div className="flex justify-between gap-3"><dt>HST at 13% (estimate)</dt><dd className="font-semibold">{money(Math.round(est.hst))}</dd></div>
            <div className="flex justify-between gap-3"><dt>Rebate / relief you may qualify for (estimate)</dt><dd className="font-semibold">−{money(Math.round(est.estimatedRelief))}</dd></div>
            <div className="flex justify-between gap-3 border-t border-cyan-100 pt-2"><dt>Net HST (estimate)</dt><dd className="font-bold">{money(Math.round(est.netHst))}</dd></div>
          </dl>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-snug text-[#41546a]">
            {est.assumptions.map((a) => <li key={a}>{a}</li>)}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-[#41546a]">Enter a purchase price above $0 to see the estimate.</p>
      )}
      <p className="text-xs leading-relaxed text-[#41546a]">
        {HST_CONFIG.disclaimer} Formula sources verified {HST_CONFIG.verifiedAt}:{' '}
        {HST_CONFIG.sources.map((s, i) => (
          <span key={s.label}>{i > 0 ? '; ' : ''}{s.url ? <a className="underline" href={s.url} target="_blank" rel="noreferrer">{s.label}</a> : s.label}</span>
        ))}.
      </p>
    </div>
  );
}
