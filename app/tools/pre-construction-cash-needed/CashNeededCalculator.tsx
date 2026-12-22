'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  dollarsToCents,
  formatCentsCAD,
  type PriceBasis,
} from '../../../lib/finance';
import { calculateCashNeeded, RESERVE_DEFINITION } from '../../../lib/cash-needed';
import { projectUrl } from '../../../lib/project-url';
import AlertSubscribeBox from '../../components/AlertSubscribeBox';
import { trackEvent } from '../../../lib/analytics';

export interface ProjectPrefill {
  id: string;
  /** SEO Phase 1b: canonical slug — the "View the listing" link uses it. */
  slug?: string | null;
  title: string;
  city: string | null;
  developer: string | null;
  priceText: string | null;
  priceCents: number | null;
  basis: PriceBasis;
  depositOptions: { label: string; totalCents: number }[];
  depositRange: { lowCents: number; highCents: number; label: string } | null;
  hasDepositData: boolean;
}

function fmt(cents: number): string {
  return formatCentsCAD(cents);
}

/** "1,234.56" / "$1,234" -> dollars, or null when blank/invalid. Never
 *  NaN, never negative — invalid input is "not entered", not $0. */
function parseDollarsOrNull(v: string): number | null {
  const cleaned = v.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseDollars(v: string): number {
  return parseDollarsOrNull(v) ?? 0;
}

const BASIS_LABELS: Record<PriceBasis, string> = {
  net: 'Net of HST rebate — rebate already in the price',
  inclusive: 'HST included in the price',
  exclusive: 'HST on top of the price',
  unknown: 'Not stated — confirm with the builder',
};

// Worked example values (North Gate Trails 30' detached — verified, F02 log).
// Rectified (Phase B, audit §08): 20% down is $159,998; the $100,000
// deposit is credited INSIDE that down payment, so the remaining down
// payment is $59,998 and closing-day cash is $80,077.80.
const EXAMPLE = {
  price: '799990',
  basis: 'net' as PriceBasis,
  plannedDown: '159998',
  paidDeposit: '100000',
  futureDeposit: '0',
  ftb: true,
  legal: '2000',
  dev: '9605',
  reserve: '5000',
};

export default function CashNeededCalculator({ prefill }: { prefill: ProjectPrefill | null }) {
  const [price, setPrice] = useState(() =>
    prefill?.priceCents ? String(prefill.priceCents / 100) : '',
  );
  const [basis, setBasis] = useState<PriceBasis>(() => prefill?.basis ?? 'unknown');
  // Planned total down payment — the field F01 was missing. Deposits are
  // credited against it, never added on top of it.
  const [plannedDown, setPlannedDown] = useState('');
  const [paidDeposit, setPaidDeposit] = useState('');
  const [futureDeposit, setFutureDeposit] = useState(() =>
    prefill && prefill.depositOptions.length > 0
      ? String(prefill.depositOptions[0].totalCents / 100)
      : '',
  );
  const [depositOptionIdx, setDepositOptionIdx] = useState(0);
  const [ftb, setFtb] = useState(false);
  const [legal, setLegal] = useState('2000');
  const [devKnown, setDevKnown] = useState(false);
  const [devAmount, setDevAmount] = useState('');
  const [devUncapped, setDevUncapped] = useState(false);
  const [occApplicable, setOccApplicable] = useState(false);
  const [occMonthly, setOccMonthly] = useState('');
  const [occMonths, setOccMonths] = useState('12');
  const [toronto, setToronto] = useState(
    () => (prefill?.city ?? '').trim().toLowerCase() === 'toronto',
  );
  const [reserve, setReserve] = useState('5000');
  const [exampleLoaded, setExampleLoaded] = useState(false);

  // ONE calculation: the shared engine (lib/cash-needed.ts wraps
  // calculatePurchase). Nothing here re-derives LTT, HST or closing math.
  const calc = useMemo(() => {
    const priceDollars = parseDollarsOrNull(price);
    const priceCents = priceDollars !== null ? dollarsToCents(priceDollars) : null;
    const plannedDownDollars = parseDollarsOrNull(plannedDown);
    const occTotalDollars =
      occApplicable && occMonthly.trim() !== '' && occMonths.trim() !== ''
        ? parseDollars(occMonthly) * (parseFloat(occMonths) || 0)
        : null;
    return calculateCashNeeded({
      priceCents,
      priceBasis: basis,
      plannedDownCents: plannedDownDollars !== null ? dollarsToCents(plannedDownDollars) : null,
      paidDepositsCents: dollarsToCents(parseDollars(paidDeposit)),
      futureDepositsCents: dollarsToCents(parseDollars(futureDeposit)),
      firstTimeBuyer: ftb,
      legalCents: dollarsToCents(parseDollars(legal)),
      devChargesCents: devKnown ? dollarsToCents(parseDollars(devAmount)) : null,
      devChargesUncapped: devUncapped,
      occupancyCents: occApplicable
        ? occTotalDollars !== null
          ? dollarsToCents(occTotalDollars)
          : null
        : 0,
      occupancyApplicable: occApplicable,
      reserveCents: dollarsToCents(parseDollars(reserve)),
      toronto,
    });
  }, [price, basis, plannedDown, paidDeposit, futureDeposit, ftb, legal, devKnown, devAmount, devUncapped, occApplicable, occMonthly, occMonths, reserve, toronto]);

  const hasPrice = calc.engine.priceCents !== null;
  const calcTracked = useRef(false);
  useEffect(() => {
    if (hasPrice && !calcTracked.current) {
      calcTracked.current = true;
      trackEvent('calculator_complete', { page_type: 'calculator', method: 'cash_needed' });
    }
  }, [hasPrice]);
  const priceCents = calc.engine.priceCents;
  // HST payable on top of the price — the figure included in the totals
  // below (engine v1.3.0). The rebate is an estimate, never cash in hand,
  // and is never subtracted from the cash required, so it is shown only
  // as information beside the payable figure, never as a deduction.
  const hstDueCents = calc.engine.hstPayableCents;
  const hstRebateCents = calc.engine.hst.rebateCents;
  const twentyPctCents = priceCents !== null ? Math.round((priceCents * 20) / 100) : null;

  function loadExample() {
    setPrice(EXAMPLE.price);
    setBasis(EXAMPLE.basis);
    setPlannedDown(EXAMPLE.plannedDown);
    setPaidDeposit(EXAMPLE.paidDeposit);
    setFutureDeposit(EXAMPLE.futureDeposit);
    setDepositOptionIdx(0);
    setFtb(EXAMPLE.ftb);
    setLegal(EXAMPLE.legal);
    setDevKnown(true);
    setDevAmount(EXAMPLE.dev);
    setDevUncapped(false);
    setOccApplicable(false);
    setToronto(false);
    setReserve(EXAMPLE.reserve);
    setExampleLoaded(true);
  }

  function resetAll() {
    setPrice('');
    setBasis('unknown');
    setPlannedDown('');
    setPaidDeposit('');
    setFutureDeposit('');
    setDepositOptionIdx(0);
    setFtb(false);
    setLegal('2000');
    setDevKnown(false);
    setDevAmount('');
    setDevUncapped(false);
    setOccApplicable(false);
    setOccMonthly('');
    setOccMonths('12');
    setToronto(false);
    setReserve('5000');
    setExampleLoaded(false);
  }

  function onDepositOptionChange(idx: number) {
    setDepositOptionIdx(idx);
    const opt = prefill?.depositOptions[idx];
    if (opt) setFutureDeposit(String(opt.totalCents / 100));
  }

  return (
    <div>
      {/* Project prefill banner */}
      {prefill && (
        <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 mb-6">
          <div className="text-[11px] font-bold tracking-[0.2em] uppercase text-[#FFFFFF] mb-1">
            Prefilled from a real listing
          </div>
          <p className="text-[15px] font-bold text-[#FFFFFF]">
            {prefill.title}
            {prefill.city ? ` — ${prefill.city}` : ''}
            {prefill.developer ? ` · ${prefill.developer}` : ''}
          </p>
          <p className="text-[13px] text-[#9A9CA8] mt-1">
            {prefill.priceText
              ? `Listed price: ${prefill.priceText}.`
              : 'No price published for this project yet — enter one below.'}{' '}
            <Link
              href={projectUrl({ slug: prefill.slug, id: prefill.id })}
              className="font-semibold text-[#FFFFFF] underline decoration-[#42E5F7] underline-offset-2"
            >
              View the listing
            </Link>
          </p>
          {!prefill.hasDepositData && (
            <p className="text-[13px] text-[#F2C14E] bg-[#42E5F7]/10 border border-[#42E5F7]/40 rounded-lg px-3 py-2 mt-3">
              This project has no deposit data published on Findle — enter your
              deposit totals from the builder&apos;s price list below.
            </p>
          )}
          {prefill.hasDepositData && prefill.depositOptions.length === 0 && prefill.depositRange && (
            <p className="text-[13px] text-[#F2C14E] bg-[#42E5F7]/10 border border-[#42E5F7]/40 rounded-lg px-3 py-2 mt-3">
              This project&apos;s deposit is a range ({fmt(prefill.depositRange.lowCents)} –{' '}
              {fmt(prefill.depositRange.highCents)}) — enter the total for your
              model below.
            </p>
          )}
        </div>
      )}

      {exampleLoaded && (
        <div className="bg-[#151C67] rounded-2xl p-5 mb-6">
          <p className="text-white text-[14px] font-bold">
            Showing the worked example — North Gate Trails, 30&prime; detached
          </p>
          <p className="text-white/60 text-[13px] mt-1">
            $799,990 net of the HST rebate · 20% down ($159,998) · $100,000
            deposit credited inside the down payment · first-time buyer.
            Change any figure to make it your own, or{' '}
            <button type="button" onClick={resetAll} className="underline text-[#42E5F7]">
              reset to blank
            </button>
            .
          </p>
        </div>
      )}

      {/* Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
        <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5">
          <label htmlFor="cn-price" className="text-[11px] font-bold tracking-[0.15em] uppercase text-[#9A9CA8] block mb-2">
            Purchase price
          </label>
          <input
            id="cn-price"
            value={price}
            onChange={(e) => { setPrice(e.target.value); setExampleLoaded(false); }}
            inputMode="numeric"
            placeholder="e.g. 799990"
            className="w-full text-[20px] font-bold text-[#FFFFFF] outline-none bg-transparent"
            aria-label="Purchase price"
          />
        </div>
        <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5">
          <label htmlFor="cn-basis" className="text-[11px] font-bold tracking-[0.15em] uppercase text-[#9A9CA8] block mb-2">
            Price basis (HST)
          </label>
          <select
            id="cn-basis"
            value={basis}
            onChange={(e) => setBasis(e.target.value as PriceBasis)}
            className="w-full text-[15px] font-semibold text-[#FFFFFF] outline-none bg-transparent"
            aria-label="Price basis"
          >
            {(Object.keys(BASIS_LABELS) as PriceBasis[]).map((b) => (
              <option key={b} value={b}>{BASIS_LABELS[b]}</option>
            ))}
          </select>
        </div>
      </div>

      {basis === 'unknown' && hasPrice && (
        <p className="text-[13px] text-[#F2C14E] bg-[#42E5F7]/10 border border-[#42E5F7]/40 rounded-lg px-4 py-3 mb-4">
          Price basis not stated — the totals below assume HST is charged on
          top of the price, and are marked an incomplete estimate until the
          basis is confirmed with the builder.
        </p>
      )}
      {basis === 'net' && hasPrice && (
        <p className="text-[13px] text-[#D9D9D9] bg-[#0E144E] border border-[#263C6D] rounded-lg px-4 py-3 mb-4">
          Net of the HST rebate: the price already includes the rebate, so no
          further rebate applies. Never add a rebate on top of a net price.
        </p>
      )}

      {/* Planned down payment + deposits — deposits are credited against
       *  the down payment, never added on top of it. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
        <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5">
          <label htmlFor="cn-down" className="text-[11px] font-bold tracking-[0.15em] uppercase text-[#9A9CA8] block mb-2">
            Planned total down payment
          </label>
          <input
            id="cn-down"
            value={plannedDown}
            onChange={(e) => { setPlannedDown(e.target.value); setExampleLoaded(false); }}
            inputMode="numeric"
            placeholder="e.g. 159998"
            className="w-full text-[20px] font-bold text-[#FFFFFF] outline-none bg-transparent"
            aria-label="Planned total down payment"
          />
          {twentyPctCents !== null && (
            <button
              type="button"
              onClick={() => setPlannedDown(String(twentyPctCents / 100))}
              className="text-[12px] font-semibold rounded-full border border-[#466BA4]/30 px-3 py-1.5 mt-3 hover:bg-[#151C67] hover:text-white transition-colors"
            >
              Use 20% of the price — {fmt(twentyPctCents)}
            </button>
          )}
          <p className="text-[13px] text-[#9A9CA8] mt-3 leading-relaxed">
            The full down payment you plan — deposits you pay during
            construction count toward this, they are not extra.
          </p>
        </div>
        <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5">
          <label htmlFor="cn-paid-dep" className="text-[11px] font-bold tracking-[0.15em] uppercase text-[#9A9CA8] block mb-2">
            Deposits already paid
          </label>
          <input
            id="cn-paid-dep"
            value={paidDeposit}
            onChange={(e) => { setPaidDeposit(e.target.value); setExampleLoaded(false); }}
            inputMode="numeric"
            placeholder="e.g. 100000"
            className="w-full text-[20px] font-bold text-[#FFFFFF] outline-none bg-transparent"
            aria-label="Deposits already paid"
          />
          <p className="text-[13px] text-[#9A9CA8] mt-3 leading-relaxed">
            Deposits you have already paid — credited against the down
            payment above. Leave blank (or 0) if none are paid yet.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
        <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5">
          <label htmlFor="cn-future-dep" className="text-[11px] font-bold tracking-[0.15em] uppercase text-[#9A9CA8] block mb-2">
            Deposits still to pay (during construction)
          </label>
          {prefill && prefill.depositOptions.length > 1 && (
            <select
              value={depositOptionIdx}
              onChange={(e) => onDepositOptionChange(parseInt(e.target.value, 10))}
              className="w-full text-[13px] bg-[#0E144E] rounded-lg px-3 py-2 mb-3 outline-none"
              aria-label="Which deposit total applies"
            >
              {prefill.depositOptions.map((o, i) => (
                <option key={i} value={i}>
                  {o.label.length > 70 ? o.label.slice(0, 70) + '…' : o.label} — {fmt(o.totalCents)}
                </option>
              ))}
            </select>
          )}
          <input
            id="cn-future-dep"
            value={futureDeposit}
            onChange={(e) => { setFutureDeposit(e.target.value); setExampleLoaded(false); }}
            inputMode="numeric"
            placeholder="e.g. 60000"
            className="w-full text-[20px] font-bold text-[#FFFFFF] outline-none bg-transparent"
            aria-label="Deposits still to pay"
          />
          <p className="text-[13px] text-[#9A9CA8] mt-3 leading-relaxed">
            Future instalments in the builder&apos;s schedule — also part of
            the down payment, due before closing day.
          </p>
        </div>
        <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5">
          <label htmlFor="cn-legal" className="text-[11px] font-bold tracking-[0.15em] uppercase text-[#9A9CA8] block mb-2">
            Legal + disbursements (estimate)
          </label>
          <input
            id="cn-legal"
            value={legal}
            onChange={(e) => setLegal(e.target.value)}
            inputMode="numeric"
            className="w-full text-[20px] font-bold text-[#FFFFFF] outline-none bg-transparent"
            aria-label="Legal and disbursements"
          />
          <label className="flex items-center gap-2 mt-3 text-[13px] text-[#D9D9D9] cursor-pointer">
            <input
              type="checkbox"
              checked={ftb}
              onChange={(e) => setFtb(e.target.checked)}
              className="accent-[#42E5F7]"
            />
            I&apos;m a first-time buyer (LTT refund up to $4,000)
          </label>
          <label className="flex items-center gap-2 mt-3 text-[13px] text-[#D9D9D9] cursor-pointer">
            <input
              type="checkbox"
              checked={toronto}
              onChange={(e) => setToronto(e.target.checked)}
              className="accent-[#42E5F7]"
            />
            This home is in Toronto — include municipal land transfer tax
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
        <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5">
          <span className="text-[11px] font-bold tracking-[0.15em] uppercase text-[#9A9CA8] block mb-2">
            Development charges / levies
          </span>
          <label className="flex items-center gap-2 text-[13px] text-[#D9D9D9] cursor-pointer mb-2">
            <input
              type="checkbox"
              checked={!devKnown && !devUncapped}
              onChange={(e) => { if (e.target.checked) { setDevKnown(false); setDevUncapped(false); } }}
              className="accent-[#42E5F7]"
            />
            Not published for my project
          </label>
          <label className="flex items-center gap-2 text-[13px] text-[#D9D9D9] cursor-pointer mb-2">
            <input
              type="checkbox"
              checked={devUncapped}
              onChange={(e) => { setDevUncapped(e.target.checked); if (e.target.checked) setDevKnown(false); }}
              className="accent-[#42E5F7]"
            />
            Uncapped — no cap published (amount unknown)
          </label>
          <input
            value={devAmount}
            onChange={(e) => { setDevAmount(e.target.value); setDevKnown(true); setDevUncapped(false); }}
            inputMode="numeric"
            placeholder="e.g. 9605"
            disabled={!devKnown}
            className="w-full text-[20px] font-bold text-[#FFFFFF] outline-none bg-transparent disabled:text-[#9A9CA8]"
            aria-label="Development charges amount"
          />
          <div className="flex flex-wrap gap-2 mt-3">
            <button
              type="button"
              onClick={() => { setDevKnown(true); setDevUncapped(false); setDevAmount('0'); }}
              className="text-[12px] font-semibold rounded-full border border-[#466BA4]/30 px-3 py-1.5 hover:bg-[#151C67] hover:text-white transition-colors"
            >
              $0 — e.g. OG Urban Towns ($0 cap)
            </button>
            <button
              type="button"
              onClick={() => { setDevKnown(true); setDevUncapped(false); setDevAmount('9605'); }}
              className="text-[12px] font-semibold rounded-full border border-[#466BA4]/30 px-3 py-1.5 hover:bg-[#151C67] hover:text-white transition-colors"
            >
              $9,605 — e.g. NGT 30&prime;/37&prime; ($8,500 + HST cap)
            </button>
          </div>
          <p className="text-[13px] text-[#9A9CA8] mt-3 leading-relaxed">
            A known $0 cap is $0. “Not published” and “uncapped” are both
            unknown amounts — the totals are marked an incomplete estimate
            until the figure is confirmed.
          </p>
        </div>
        <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5">
          <span className="text-[11px] font-bold tracking-[0.15em] uppercase text-[#9A9CA8] block mb-2">
            Interim occupancy (condos only)
          </span>
          <label className="flex items-center gap-2 text-[13px] text-[#D9D9D9] cursor-pointer mb-2">
            <input
              type="checkbox"
              checked={occApplicable}
              onChange={(e) => setOccApplicable(e.target.checked)}
              className="accent-[#42E5F7]"
            />
            This is a condo with interim occupancy
          </label>
          {occApplicable ? (
            <div className="flex gap-3">
              <div className="flex-1">
                <label htmlFor="cn-occ-m" className="text-[12px] text-[#9A9CA8] block mb-1">Monthly fee</label>
                <input
                  id="cn-occ-m"
                  value={occMonthly}
                  onChange={(e) => setOccMonthly(e.target.value)}
                  inputMode="numeric"
                  placeholder="e.g. 2500"
                  className="w-full text-[18px] font-bold text-[#FFFFFF] outline-none bg-transparent"
                  aria-label="Monthly occupancy fee"
                />
              </div>
              <div className="w-24">
                <label htmlFor="cn-occ-n" className="text-[12px] text-[#9A9CA8] block mb-1">Months</label>
                <input
                  id="cn-occ-n"
                  value={occMonths}
                  onChange={(e) => setOccMonths(e.target.value)}
                  inputMode="numeric"
                  className="w-full text-[18px] font-bold text-[#FFFFFF] outline-none bg-transparent"
                  aria-label="Months of interim occupancy"
                />
              </div>
            </div>
          ) : (
            <p className="text-[13px] text-[#9A9CA8]">
              Freehold homes have no interim occupancy — occupancy is the
              final closing. Not applicable here: $0, not unknown.
            </p>
          )}
        </div>
      </div>

      <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 mb-6">
        <label htmlFor="cn-reserve" className="text-[11px] font-bold tracking-[0.15em] uppercase text-[#9A9CA8] block mb-2">
          Reserve — your safety buffer (your choice, not a rule)
        </label>
        <input
          id="cn-reserve"
          value={reserve}
          onChange={(e) => setReserve(e.target.value)}
          inputMode="numeric"
          className="w-full text-[20px] font-bold text-[#FFFFFF] outline-none bg-transparent"
          aria-label="Reserve amount"
        />
        <p className="text-[13px] text-[#9A9CA8] mt-2 leading-relaxed">{RESERVE_DEFINITION}</p>
      </div>

      <div className="flex flex-wrap gap-3 mb-10">
        <button
          type="button"
          onClick={loadExample}
          className="rounded-full bg-[#151C67] px-6 py-3 text-white font-bold text-[14px] hover:bg-[#151C67]/90 transition-colors"
        >
          Load the worked example
        </button>
        <button
          type="button"
          onClick={resetAll}
          className="rounded-full border border-[#466BA4] px-6 py-3 text-[14px] font-bold text-[#FFFFFF] hover:bg-[#151C67] hover:text-white transition-colors"
        >
          Reset
        </button>
      </div>

      {/* Results */}
      {!hasPrice ? (
        <div className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 sm:p-8 mb-6">
          <p className="text-[15px] text-[#D9D9D9]">
            Enter a purchase price above to see your full cash needed — or load
            the worked example to see a real project&apos;s numbers.
          </p>
        </div>
      ) : (
        <div>
          <h2 className="text-[20px] font-bold text-[#FFFFFF] mb-4">Your cash needed</h2>

          {calc.plannedDownCents === null && (
            <p className="text-[14px] text-[#F2C14E] bg-[#42E5F7]/10 border border-[#42E5F7]/40 rounded-2xl px-5 py-4 mb-4" role="alert">
              Add your planned total down payment above — without it the cash
              figures below cannot be calculated. Deposits alone are not the
              down payment.
            </p>
          )}

          {calc.depositConflict && (
            <p className="text-[14px] text-[#F19494] bg-[#33121C] border border-[#6E2434] rounded-2xl px-5 py-4 mb-4" role="alert">
              <strong>Conflicting inputs:</strong> your deposits ({fmt(calc.totalDepositsCents)})
              exceed your planned down payment ({fmt(calc.plannedDownCents ?? 0)}) by{' '}
              {fmt(calc.depositExcessCents)}. The excess is not counted toward
              closing costs and closing-day cash is shown as $0.00 for the
              down-payment balance — confirm with the builder whether the
              excess is refundable or applied elsewhere. It is never shown as
              a negative amount or an implied refund.
            </p>
          )}

          {calc.incompleteTotal && (
            <p className="text-[14px] text-[#F2C14E] bg-[#141B52] border border-[#466BA4] rounded-2xl px-5 py-4 mb-4" role="status">
              <strong>Incomplete estimate</strong> — the totals below exclude:{' '}
              {calc.incompleteCostReasons.join('; ')}. Confirm these with the
              builder or your lawyer before relying on the figures.
            </p>
          )}

          <div className="bg-[#151C67] rounded-3xl p-6 sm:p-8 mb-4">
            <div className="space-y-3 text-[14px]">
              <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                <span className="text-white/70">Planned total down payment</span>
                <span className="text-white font-bold text-right">
                  {calc.plannedDownCents !== null ? fmt(calc.plannedDownCents) : 'Not entered yet'}
                </span>
              </div>
              <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                <span className="text-white/70">Deposits already paid / credited</span>
                <span className="text-white font-bold text-right">{fmt(calc.paidDepositsCents)}</span>
              </div>
              <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                <span className="text-white/70">Future deposits still to pay</span>
                <span className="text-white font-bold text-right">{fmt(calc.futureDepositsCents)}</span>
              </div>
              <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                <span className="text-white/70">Remaining down payment at closing</span>
                <span className="text-white font-bold text-right">
                  {calc.remainingDownAtClosingCents !== null ? fmt(calc.remainingDownAtClosingCents) : 'Not entered yet'}
                </span>
              </div>
              <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                <span className="text-white/70">Land transfer tax (Ontario)</span>
                <span className="text-white font-bold text-right">{fmt(calc.engine.closingCosts.landTransferTaxCents)}</span>
              </div>
              {ftb && (
                <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                  <span className="text-white/70">First-time buyer LTT refund</span>
                  <span className="text-[#42E5F7] font-bold text-right">−{fmt(calc.engine.closingCosts.lttRebateCents)}</span>
                </div>
              )}
              {toronto && (
                <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                  <span className="text-white/70">Toronto municipal land transfer tax</span>
                  <span className="text-white font-bold text-right">{fmt(calc.engine.closingCosts.municipalLttCents ?? 0)}</span>
                </div>
              )}
              <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                <span className="text-white/70">Legal + disbursements (estimate)</span>
                <span className="text-white font-bold text-right">{fmt(calc.engine.closingCosts.legalAndDisbursementsCents)}</span>
              </div>
              <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                <span className="text-white/70">Development charges / levies</span>
                <span className="text-white font-bold text-right">
                  {calc.engine.closingCosts.devChargesCents !== null
                    ? fmt(calc.engine.closingCosts.devChargesCents)
                    : devUncapped
                      ? 'Uncapped — not published'
                      : 'Not published'}
                </span>
              </div>
              <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                <span className="text-white/70">Interim occupancy</span>
                <span className="text-white font-bold text-right">
                  {occApplicable
                    ? calc.engine.closingCosts.otherAdjustmentsCents !== null
                      ? fmt(calc.engine.closingCosts.otherAdjustmentsCents)
                      : 'Amount not entered'
                    : '$0.00 — not applicable'}
                </span>
              </div>
              <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                <span className="text-white/70">HST payable on top of the price</span>
                <span className="text-white font-bold text-right">
                  {hstDueCents > 0 ? fmt(hstDueCents) : '$0.00'}
                  <span className="block text-[11px] font-normal text-white/50">Included in the totals below{hstRebateCents > 0 ? ` · Estimated HST rebate ${fmt(hstRebateCents)} is not cash in hand — never subtracted` : ''}</span>
                </span>
              </div>
              <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                <span className="text-white/70">Closing costs</span>
                <span className="text-white font-bold text-right">{fmt(calc.closingCostsCents)}</span>
              </div>
              <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                <span className="text-white/70">Total planned purchase cash</span>
                <span className="text-white font-bold text-right">
                  {calc.totalPurchaseCashCents !== null ? fmt(calc.totalPurchaseCashCents) : 'Not entered yet'}
                </span>
              </div>
              <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                <span className="text-white/70">Remaining purchase cash from today</span>
                <span className="text-white font-bold text-right">
                  {calc.remainingPurchaseCashCents !== null ? fmt(calc.remainingPurchaseCashCents) : 'Not entered yet'}
                </span>
              </div>
              <div className="flex justify-between gap-4 border-b border-white/10 pb-3">
                <span className="text-white/70">Projected closing-day cash</span>
                <span className="text-white font-bold text-right">
                  {calc.closingDayCashCents !== null ? fmt(calc.closingDayCashCents) : 'Not entered yet'}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-white/70">Reserve (your buffer)</span>
                <span className="text-white font-bold text-right">{fmt(calc.reserveCents)}</span>
              </div>
            </div>
            <div className="flex items-center justify-between mt-6 pt-6 border-t border-white/15">
              <span className="text-white/70 text-[14px]">
                Cash to plan for, reserve included
                {calc.incompleteTotal && ' — Incomplete estimate'}
              </span>
              <span className="text-white text-[22px] font-bold">
                {calc.cashToPlanForCents !== null ? fmt(calc.cashToPlanForCents) : 'Not entered yet'}
              </span>
            </div>
          </div>

          {calc.plannedDownCents !== null && (
            <p className="text-[15px] text-[#FFFFFF] bg-[#42E5F7]/10 border border-[#42E5F7]/40 rounded-2xl px-5 py-4 mb-4">
              Your deposit total of <strong>{fmt(calc.totalDepositsCents)}</strong> is part of
              your <strong>{fmt(calc.plannedDownCents)}</strong> down payment — counted once,
              never added on top. The remaining down payment at closing is{' '}
              <strong>{calc.remainingDownAtClosingCents !== null ? fmt(calc.remainingDownAtClosingCents) : 'unknown'}</strong>,
              and the projected closing-day cash is{' '}
              <strong>{calc.closingDayCashCents !== null ? fmt(calc.closingDayCashCents) : 'unknown'}</strong>.
            </p>
          )}
          {basis === 'inclusive' && calc.engine.hst.rebateCents > 0 && (
            <p className="text-[13px] text-[#D9D9D9] mb-4">
              HST of {fmt(calc.engine.hst.rebateCents)} is already built into this
              price — the rebate is the HST in the price, not money back on
              top of it.
            </p>
          )}
          {basis === 'unknown' && hasPrice && (
            <p className="text-[13px] text-[#F2C14E] mb-4">
              HST basis not stated: the HST line above assumes HST is charged
              on top of the price ({fmt(hstDueCents)} due, shown separately
              and not in the closing-costs total). Confirm the basis with the
              builder — the figure changes if the price is net of the rebate
              or HST-inclusive.
            </p>
          )}
          {!toronto && (
            <p className="text-[13px] text-[#9A9CA8] mb-4">
              Toronto municipal land transfer tax is not included — tick
              “This home is in Toronto” above if the home is in Toronto.
              CMHC premium (where the down payment is under 20%) is usually
              added to the mortgage, not paid in cash at closing, so it is
              not in this total.
            </p>
          )}
          <p className="text-[12px] text-[#9A9CA8] leading-relaxed mb-10">
            {RESERVE_DEFINITION} Educational estimate only — Ontario land
            transfer tax at 2026 rates; HST per the price basis you selected;
            CMHC premium (where the down payment is under 20%) is usually
            added to the mortgage, not paid in cash at closing. Confirm every
            figure with your lawyer and mortgage professional before you sign.
          </p>
        </div>
      )}

      <div className="mb-6">
        <AlertSubscribeBox kind="calculator_result" cta="Email me this result"
          heading="Email me this result" payload={{ tool: 'cash-needed' }} />
      </div>
      <div className="bg-[#141B52] border border-[#466BA4] rounded-3xl p-7 text-center">
        <h3 className="text-[19px] font-bold text-[#FFFFFF] mb-2">Want these numbers checked against a real project?</h3>
        <p className="text-[14px] text-[#D9D9D9] mb-5">
          Send me the project name — I&apos;ll verify the deposit, closing
          costs and HST basis against the builder&apos;s price list.
        </p>
        <a
          href="https://wa.me/14374320003?text=Hi%20Sam%2C%20can%20you%20verify%20my%20cash-needed%20numbers%20for%20a%20project%3F"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block rounded-full bg-[#151C67] px-8 py-3.5 text-white font-bold text-[14px] hover:bg-[#151C67]/90 transition-colors"
        >
          WhatsApp Sam
        </a>
      </div>
    </div>
  );
}
