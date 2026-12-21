'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  computeDepositSchedule,
  formatCentsCAD,
  type DepositMilestone,
} from '../../../lib/finance';
import { addCalendarDays } from '../../../lib/finance-engine';
import { buildDepositCalendarIcs } from '../../../lib/deposits';

interface Milestone {
  id: number;
  label: string;
  kind: 'percent' | 'dollars' | 'topup';
  value: string;
  due: string; // e.g. "signing", "30", "120", "occupancy"
}

let nextId = 100;

const DEFAULTS: Milestone[] = [
  { id: 1, label: 'On signing', kind: 'dollars', value: '5000', due: 'signing' },
  { id: 2, label: 'Balance to 5% — 30 days', kind: 'topup', value: '5', due: '30' },
  { id: 3, label: '5% — 120 days', kind: 'percent', value: '5', due: '120' },
  { id: 4, label: '5% — 240 days', kind: 'percent', value: '5', due: '240' },
  { id: 5, label: '5% — on occupancy', kind: 'percent', value: '5', due: 'occupancy' },
];

// The §8 deposit-calendar fixture: $1,000,000 signed Nov 10, 2026 —
// $5,000 on signing; top-up to 5% at day 30 = $45,000 (Dec 10, 2026);
// 5% at day 120 = $50,000 (Mar 10, 2027); 5% at day 240 = $50,000
// (Jul 8, 2027); 5% on occupancy = $50,000, undated. Total $200,000.
const FIXTURE = {
  price: '1000000',
  signDate: '2026-11-10',
  rows: DEFAULTS,
};

// FND-004: amounts are integer cents (lib/finance.ts). Cents are shown so
// displayed rows sum EXACTLY to the displayed total.
function fmt(cents: number): string {
  return formatCentsCAD(cents);
}

function fmtDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-CA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export default function DepositSchedulePage() {
  // First load opens on the $1,000,000 worked example the button below
  // names (FIXTURE, §8) — the default used to be $799,990 while the
  // button said "$1,000,000", so first load showed $799,990 numbers
  // under a $1M label. The signing date still defaults to today: the
  // fixture's Nov 10, 2026 dates load only when the button is clicked.
  const [price, setPrice] = useState('1000000');
  const [signDate, setSignDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [rows, setRows] = useState<Milestone[]>(DEFAULTS);
  const [payee, setPayee] = useState('');
  const [fixtureLoaded, setFixtureLoaded] = useState(false);

  const priceNum = parseFloat(price.replace(/[^0-9.]/g, '')) || 0;

  const schedule = useMemo(() => {
    const priceCents = Math.round(priceNum * 100);
    const milestones: DepositMilestone[] = rows.map((r) => ({
      kind: r.kind,
      value: parseFloat(r.value) || 0,
    }));
    const computed = computeDepositSchedule(priceCents, milestones);
    return rows.map((r, i) => {
      const amount = computed.rows[i]?.amountCents ?? 0;
      const running = computed.rows[i]?.runningCents ?? 0;
      // Phase B (§8): calendar days from the signing date, resolved by
      // the shared engine (addCalendarDays) — pure date arithmetic, so
      // Toronto DST can never shift a date, and contractual dates are
      // never moved to business days. No signing date → no dates are
      // invented: day-offset rows stay undated. Occupancy stays undated
      // unless a date is entered/sourced — it is an event, not a date.
      let dueDate: string;
      let dueIso: string | null = null;
      if (r.due === 'signing') {
        dueDate = signDate ? fmtDate(signDate) : 'On signing — no signing date entered';
        dueIso = signDate || null;
      } else if (r.due === 'occupancy') {
        dueDate = 'On occupancy — no date';
      } else {
        const days = parseInt(r.due, 10);
        if (isNaN(days)) {
          dueDate = r.due;
        } else if (!signDate) {
          dueDate = `${days} days after signing — no signing date entered`;
        } else {
          const resolved = addCalendarDays(signDate, days);
          dueDate = resolved ? fmtDate(resolved) : `${days} days after signing`;
          dueIso = resolved;
        }
      }
      return { ...r, amount, running, dueDate, dueIso };
    });
  }, [rows, priceNum, signDate]);

  const computedTotal = useMemo(() => {
    const priceCents = Math.round(priceNum * 100);
    const milestones: DepositMilestone[] = rows.map((r) => ({
      kind: r.kind,
      value: parseFloat(r.value) || 0,
    }));
    return computeDepositSchedule(priceCents, milestones);
  }, [rows, priceNum]);

  const total = computedTotal.totalCents;
  const totalPct = computedTotal.totalPct;
  const datedEvents = schedule.filter((s) => s.dueIso !== null);

  const updateRow = (id: number, patch: Partial<Milestone>) =>
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const addRow = () =>
    setRows((rs) => [...rs, { id: nextId++, label: 'Additional deposit', kind: 'percent', value: '5', due: '365' }]);

  const removeRow = (id: number) => setRows((rs) => rs.filter((r) => r.id !== id));

  const loadFixture = () => {
    setPrice(FIXTURE.price);
    setSignDate(FIXTURE.signDate);
    setRows(FIXTURE.rows.map((r) => ({ ...r })));
    setFixtureLoaded(true);
  };

  const downloadIcs = () => {
    const ics = buildDepositCalendarIcs(
      datedEvents.map((s) => ({ date: s.dueIso as string, label: s.label, amountCents: s.amount })),
      'Deposit schedule',
      payee.trim() || null,
    );
    if (!ics) return;
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'findle-deposit-calendar.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  return (
    <main className="min-h-screen bg-[#060D36]">
      <div className="max-w-3xl mx-auto px-4 py-10 sm:py-14">
        <nav className="type-spec text-[13px] text-[#9A9CA8] mb-6">
          <Link href="/" className="hover:text-[#FFFFFF]">Home</Link>
          <span className="mx-2">/</span>
          <span className="text-[#FFFFFF] font-semibold">Deposit schedule builder</span>
        </nav>

        <div className="type-caption text-[#FFFFFF] mb-3">Free tool</div>
        <h1 className="type-h1 text-3xl sm:text-4xl text-[#FFFFFF] mb-4">
          Build your deposit schedule
        </h1>
        <p className="type-body text-[15px] text-[#D9D9D9] mb-10 max-w-xl">
          Enter the purchase price and the builder&apos;s deposit milestones.
          Get a dated, dollar-by-dollar payment calendar — so you know exactly
          when each cheque is due.
        </p>

        {/* C5 (Phase C): how to use — 74 words. First mention carries the
            D1 positioning; "Findle" thereafter. */}
        <p className="type-body text-[15px] text-[#D9D9D9] mb-10 max-w-xl">
          Start with the purchase price and your signing date, then enter each
          deposit milestone from the builder&apos;s agreement — a percent, a dollar
          amount, or a top-up to a percent. This tool from Findle Global,
          Ontario&apos;s pre-construction marketplace, turns those milestones into a
          dated calendar with a running total after each payment. If you are not
          sure where to begin, load the $1,000,000 worked example and change the
          numbers to match your own deal.
        </p>

        {fixtureLoaded && (
          <div className="bg-[#151C67] rounded-2xl p-5 mb-6">
            <p className="text-white text-[14px] font-bold">
              Showing the worked example — $1,000,000 signed November 10, 2026
            </p>
            <p className="text-white/60 text-[13px] mt-1">
              $5,000 on signing · top-up to 5% at 30 days ($45,000, Dec 10,
              2026) · 5% at 120 days ($50,000, Mar 10, 2027) · 5% at 240 days
              ($50,000, Jul 8, 2027) · 5% on occupancy ($50,000, undated).
              Total $200,000.
            </p>
          </div>
        )}

        {/* Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
          <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5">
            <label className="type-caption text-[#9A9CA8] block mb-2">Purchase price</label>
            <input
              value={price}
              onChange={(e) => { setPrice(e.target.value); setFixtureLoaded(false); }}
              inputMode="numeric"
              className="w-full text-[20px] font-bold text-[#FFFFFF] outline-none bg-transparent"
              aria-label="Purchase price"
            />
          </div>
          <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5">
            <label className="type-caption text-[#9A9CA8] block mb-2">Agreement signing date</label>
            <input
              type="date"
              value={signDate}
              onChange={(e) => { setSignDate(e.target.value); setFixtureLoaded(false); }}
              className="w-full text-[16px] text-[#FFFFFF] outline-none bg-transparent"
              aria-label="Signing date"
            />
            <p className="text-[12px] text-[#9A9CA8] mt-2 leading-relaxed">
              Day-offset deposits are dated from this day. Leave it blank and
              they stay undated — dates are never invented.
            </p>
          </div>
        </div>

        <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 mb-8">
          <label className="type-caption text-[#9A9CA8] block mb-2">Cheques payable to (optional — as published)</label>
          <input
            value={payee}
            onChange={(e) => setPayee(e.target.value)}
            placeholder="e.g. Estates of Northgate Inc."
            className="w-full text-[15px] text-[#FFFFFF] outline-none bg-transparent"
            aria-label="Cheques payable to"
          />
          <p className="text-[12px] text-[#9A9CA8] mt-2 leading-relaxed">
            Shown as you enter it. Leave it blank and the payee stays missing
            — no placeholder payee is ever invented.
          </p>
        </div>

        <div className="flex flex-wrap gap-3 mb-8">
          <button
            type="button"
            onClick={loadFixture}
            className="rounded-full bg-[#151C67] px-6 py-3 text-white font-bold text-[14px] hover:bg-[#151C67]/90 transition-colors"
          >
            Load the $1,000,000 worked example
          </button>
        </div>

        {/* Milestones editor */}
        <h2 className="type-h3 text-[20px] text-[#FFFFFF] mb-4">Deposit milestones</h2>
        <div className="space-y-3 mb-4">
          {rows.map((r) => (
            <div key={r.id} className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-4 flex flex-wrap items-center gap-3">
              <input
                value={r.label}
                onChange={(e) => updateRow(r.id, { label: e.target.value })}
                className="flex-1 min-w-[140px] text-[14px] font-semibold text-[#FFFFFF] outline-none bg-transparent"
                aria-label="Milestone label"
              />
              <div className="flex items-center gap-2">
                <input
                  value={r.value}
                  onChange={(e) => updateRow(r.id, { value: e.target.value })}
                  inputMode="decimal"
                  className="w-20 text-[14px] text-[#FFFFFF] outline-none bg-[#0E144E] rounded-lg px-3 py-2 text-right"
                  aria-label="Amount"
                />
                <select
                  value={r.kind}
                  onChange={(e) => updateRow(r.id, { kind: e.target.value as 'percent' | 'dollars' | 'topup' })}
                  className="text-[14px] bg-[#0E144E] rounded-lg px-2 py-2 outline-none"
                  aria-label="Amount type"
                >
                  <option value="percent">%</option>
                  <option value="dollars">$</option>
                  <option value="topup">top-up to %</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <span className="type-spec text-[12px] text-[#9A9CA8]">due</span>
                <select
                  value={r.due}
                  onChange={(e) => updateRow(r.id, { due: e.target.value })}
                  className="text-[14px] bg-[#0E144E] rounded-lg px-2 py-2 outline-none"
                  aria-label="Due when"
                >
                  <option value="signing">on signing</option>
                  <option value="30">30 days</option>
                  <option value="60">60 days</option>
                  <option value="90">90 days</option>
                  <option value="120">120 days</option>
                  <option value="180">180 days</option>
                  <option value="240">240 days</option>
                  <option value="365">365 days</option>
                  <option value="occupancy">on occupancy</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => removeRow(r.id)}
                className="text-[#9A9CA8] hover:text-red-600 text-[18px] leading-none px-2"
                aria-label="Remove milestone"
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={addRow}
          className="mb-10 rounded-full border border-[#466BA4] px-5 py-2.5 text-[13px] font-bold text-[#FFFFFF] hover:bg-[#151C67] hover:text-white transition-colors"
        >
          + Add milestone
        </button>

        {/* Result */}
        <h2 className="type-h3 text-[20px] text-[#FFFFFF] mb-4">Your payment calendar</h2>
        <div className="bg-[#151C67] rounded-3xl p-6 sm:p-8 mb-6">
          <div className="space-y-4">
            {schedule.map((s, i) => (
              <div key={s.id} className="flex items-center justify-between gap-4 border-b border-white/10 pb-4 last:border-0 last:pb-0">
                <div className="flex items-center gap-4 min-w-0">
                  <span className="shrink-0 w-8 h-8 rounded-full bg-[#42E5F7] text-[#060D36] flex items-center justify-center text-[13px] font-bold">
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-white text-[14px] font-semibold truncate">{s.label}</div>
                    <div className="text-white/50 text-[12px]">Due {s.dueDate}</div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[#42E5F7] text-[16px] font-bold">{fmt(s.amount)}</div>
                  <div className="text-white/40 text-[11px]">total {fmt(s.running)}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between mt-6 pt-6 border-t border-white/15">
            <span className="text-white/70 text-[14px]">Total deposit</span>
            <span className="text-white text-[22px] font-bold">
              {fmt(total)} <span className="text-[14px] font-normal text-white/50">({totalPct.toFixed(1)}%)</span>
            </span>
          </div>
        </div>

        {payee.trim() && (
          <p className="text-[14px] text-[#D9D9D9] mb-4">
            Cheques payable to: <strong>{payee.trim()}</strong>
          </p>
        )}

        {/* Legend — how to read the schedule above. No asterisks are
            used on this page: the marks below are the only notation. */}
        <div className="bg-[#0E144E] border border-[#263C6D] rounded-2xl p-5 mb-4">
          <h3 className="type-caption text-[#FFFFFF] mb-3">How to read this schedule</h3>
          <ul className="type-spec text-[12px] text-[#D9D9D9] leading-relaxed space-y-2 list-none">
            <li>
              <strong className="text-[#FFFFFF]">Total under each row</strong> — the running
              total paid so far, including that milestone.
            </li>
            <li>
              <strong className="text-[#FFFFFF]">Amounts to the cent</strong> — every row is
              shown to the cent so the rows sum exactly to the total deposit.
            </li>
            <li>
              <strong className="text-[#FFFFFF]">On occupancy — no date</strong> — an
              event-based milestone stays undated until a date is entered or sourced.
            </li>
            <li>
              <strong className="text-[#FFFFFF]">Top-up to X%</strong> — pays only the balance
              needed to reach X% of the price, so milestones are never double counted.
            </li>
          </ul>
        </div>

        <p className="type-spec text-[12px] text-[#9A9CA8] leading-relaxed mb-4">
          Dates are calendar days from the signing date — a contractual date
          is never moved to the next business day, and daylight-saving
          changes never shift a date. “Top-up to X%” pays only the balance
          needed to reach X% of the price, so milestones are never double
          counted. Event-based milestones (like occupancy) stay undated
          unless a date is entered or sourced.
        </p>

        <div className="flex flex-wrap gap-3 mb-10">
          <button
            type="button"
            onClick={downloadIcs}
            disabled={datedEvents.length === 0}
            title={datedEvents.length === 0 ? 'No dated milestones — event-based milestones without dates are excluded, never invented' : 'Download dated deposit events as a calendar file'}
            className="rounded-full bg-[#151C67] px-6 py-3 text-white text-[14px] font-bold hover:bg-[#060D36] transition-colors disabled:opacity-40"
          >
            Download deposit calendar (.ics)
          </button>
          {datedEvents.length === 0 && (
            <p className="type-spec text-[12px] text-[#9A9CA8] self-center">
              No dated milestones to export — add a signing date so day-offset
              deposits resolve to calendar dates.
            </p>
          )}
        </div>

        <p className="type-spec text-[12px] text-[#9A9CA8] leading-relaxed mb-10">
          Educational estimate only — always confirm the exact schedule, amounts and payee
          against the builder&apos;s agreement before signing. Deposit cheques are typically
          made out to the builder&apos;s lawyer in trust.
        </p>

        {/* C5 (Phase C): explainer — 533 words. Worked example uses only the
            page's own $1,000,000 fixture figures, labelled hypothetical.
            Tarion figures from facts-research.md §3 (verified Dec 1, 2026),
            already published on the site's /faq. Deposit-counts-toward-down-
            payment wording matches the cash-needed tool's own published
            example ("the $100,000 deposit is credited inside it"). */}
        <section className="max-w-xl mb-10">
          <h2 className="type-h2 text-[22px] text-[#FFFFFF] mb-4">How does a deposit schedule work in practice?</h2>
          <p className="type-body text-[15px] text-[#D9D9D9] leading-relaxed mb-4">
            <strong className="text-[#FFFFFF]">Hypothetical example — used only to show how the tool works.</strong>{' '}
            A buyer signs an agreement on November 10, 2026, for a $1,000,000 home. They pay
            $5,000 on signing. Thirty days later, on December 10, 2026, they top up to 5% of
            the price — another $45,000. At 120 days, on March 10, 2027, they pay 5%, or
            $50,000. At 240 days, on July 8, 2027, they pay another 5%, or $50,000. The final
            5%, $50,000, is due on occupancy, which has no date yet. The total deposit is
            $200,000 — 20% of the purchase price.
          </p>
          <h3 className="type-h3 text-[19px] text-[#FFFFFF] mb-2 mt-6">What does the calendar show you?</h3>
          <p className="type-body text-[15px] text-[#D9D9D9] leading-relaxed mb-4">
            Each row shows the amount due and the running total paid so far, including that
            milestone — so you can see at a glance how much cash is committed by any date. A
            top-up row pays only the balance needed to reach its percentage, so the same
            dollars are never counted twice. Occupancy stays undated because it is an event,
            not a date: the tool will not guess when it happens. Once your dated milestones
            are set, download the calendar (.ics) and add the payment dates to your own
            calendar, so nothing slips past.
          </p>
          <p className="type-body text-[15px] text-[#D9D9D9] leading-relaxed mb-4">
            To see how deposits vary across builders, compare them in{' '}
            <a href="/research/ontario-deposit-tracker" className="text-[#FFFFFF] underline underline-offset-2">Findle&apos;s Ontario Deposit Tracker</a>.
            The <a href="/guide" className="text-[#FFFFFF] underline underline-offset-2">Findle guide</a> explains
            the rest of the buying journey, and the{' '}
            <a href="/tools/pre-construction-cash-needed" className="text-[#FFFFFF] underline underline-offset-2">pre-construction cash-needed tool</a>{' '}
            adds up everything else you will need before closing.
          </p>
          <h3 className="type-h3 text-[19px] text-[#FFFFFF] mb-2 mt-6">What is a deposit schedule?</h3>
          <p className="type-body text-[15px] text-[#D9D9D9] leading-relaxed mb-4">
            A deposit schedule is the builder&apos;s payment plan for your deposit: the amounts
            you pay, and the date or event each one is due. It sits inside your agreement of
            purchase and sale. On a pre-construction home, the deposit is usually split across
            several dates — from signing through occupancy — instead of one lump sum.
          </p>
          <h3 className="type-h3 text-[19px] text-[#FFFFFF] mb-2 mt-6">Is the deposit part of my down payment?</h3>
          <p className="type-body text-[15px] text-[#D9D9D9] leading-relaxed mb-4">
            Yes. Your deposit is money paid toward the purchase price before closing, so it
            counts toward your down payment rather than being extra. The rest of the down
            payment — and your mortgage — is due at closing. That is why the schedule matters
            early: it tells you how much cash you need, and when, before you get the keys.
          </p>
          <h3 className="type-h3 text-[19px] text-[#FFFFFF] mb-2 mt-6">What if a milestone has no date?</h3>
          <p className="type-body text-[15px] text-[#D9D9D9] leading-relaxed mb-4">
            Some milestones are tied to an event, not a date — occupancy is the usual one. The
            tool leaves those undated rather than guessing, and it leaves them out of the
            calendar download. Enter a date only when the builder has given you one, and check
            the agreement for how the builder defines the event.
          </p>
          <h3 className="type-h3 text-[19px] text-[#FFFFFF] mb-2 mt-6">Who holds my deposit money?</h3>
          <p className="type-body text-[15px] text-[#D9D9D9] leading-relaxed mb-4">
            Deposit cheques are typically made out to the builder&apos;s lawyer, who holds the
            money in trust. If the builder goes bankrupt or fundamentally breaches the
            agreement, Tarion protects the deposit: up to $60,000 on a freehold home priced
            at $600,000 or less, or 10% of the price up to $100,000 above that. A condo unit
            is protected up to $20,000.
          </p>
          <p className="type-spec text-[12px] text-[#9A9CA8]">Last reviewed: December 1, 2026</p>
        </section>

        <div className="bg-[#141B52] border border-[#466BA4] rounded-3xl p-7 text-center">
          <h3 className="type-h3 text-[19px] text-[#FFFFFF] mb-2">Want this checked against a real project?</h3>
          <p className="type-spec text-[14px] text-[#D9D9D9] mb-5">
            Send me the project name — I&apos;ll verify the deposit structure against the builder&apos;s price list.
          </p>
          <a
            href="https://wa.me/14374320003?text=Hi%20Sam%2C%20can%20you%20verify%20a%20deposit%20schedule%20for%20me%3F"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block rounded-full bg-[#151C67] px-8 py-3.5 text-white font-bold text-[14px] hover:bg-[#151C67] hover:text-[#FFFFFF] transition-colors"
          >
            WhatsApp Sam
          </a>
        </div>
      </div>
    </main>
  );
}
