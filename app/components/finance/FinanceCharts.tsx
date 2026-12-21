'use client';

import type { PurchaseResult, ShieldResult } from '../../../lib/finance-engine';
import { formatCentsCAD } from '../../../lib/finance';

/**
 * FinanceCharts — lightweight custom charts for the Finance results.
 * No chart library: horizontal bars are plain divs, the donut and the
 * rate bars are inline SVG. Every figure comes from the engine result
 * (or its Closing Shield scenarios); nothing is recomputed or invented
 * here. A chart renders only when its figures exist — unknown figures
 * are never drawn as zero.
 */

// Navy / cyan palette — the Findle site palette. No gold, no Playfair.
const C_NAVY = '#060D36';
const C_NAVY2 = '#151C67';
const C_NAVY3 = '#2E3A8C';
const C_TEAL = '#0E7490';
const C_CYAN = '#42E5F7';
const C_CYAN_LIGHT = '#67E8F9';
const C_SLATE = '#94A3B8';

/** Deposit timeline — one horizontal bar per instalment with a known amount. */
function DepositTimelineChart({ result }: { result: PurchaseResult }) {
  const items = result.milestones.filter((m) => m.amountCents !== null);
  if (items.length === 0) return null;
  const max = Math.max(...items.map((m) => m.amountCents as number));
  return (
    <div>
      <h3 className="font-bold text-[15px] text-[#101828] mb-1">Deposit timeline</h3>
      <p className="text-[12px] text-[#667085] mb-3">Each instalment, by due date. Amounts as published by the builder.</p>
      <ul className="space-y-3">
        {items.map((m, i) => (
          <li key={i}>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-[13px]">
              <span className="text-[#475467]">
                {m.label} — {m.dueLabel}
                {m.dueDate ? ` (${m.dueDate})` : ''}
                {m.paid ? <span className="ml-2 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 text-[11px] font-bold text-[#065F46]">Paid</span> : null}
              </span>
              <span className="font-semibold text-[#101828]">{formatCentsCAD(m.amountCents as number)}</span>
            </div>
            <div className="mt-1 h-2.5 rounded-full bg-[#F1F5F9] overflow-hidden" aria-hidden="true">
              <div
                className="h-full rounded-full"
                style={{ width: `${Math.max(2, ((m.amountCents as number) / max) * 100)}%`, backgroundColor: m.paid ? C_SLATE : C_NAVY2 }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Cash-to-close donut — gross closing-day components, then credits /
 *  incentives, then the net closing-day cash. The donut total is the
 *  gross (before credits/incentives), stated as such. */
function CashDonut({ result }: { result: PurchaseResult }) {
  const lttNet =
    result.closingCosts.landTransferTaxCents - result.closingCosts.lttRebateCents;
  const parts: { label: string; cents: number; color: string }[] = [
    { label: 'Down payment balance', cents: result.closingDayDownBalanceCents ?? 0, color: C_NAVY },
    { label: 'Land transfer tax (net of rebate)', cents: lttNet, color: C_NAVY2 },
    { label: 'Legal & disbursements', cents: result.closingCosts.legalAndDisbursementsCents, color: C_NAVY3 },
    { label: 'Development charges', cents: result.closingCosts.devChargesCents ?? 0, color: C_TEAL },
    { label: 'Other closing adjustments', cents: result.closingCosts.otherAdjustmentsCents ?? 0, color: C_CYAN },
    { label: 'Toronto municipal LTT', cents: result.closingCosts.municipalLttCents ?? 0, color: C_CYAN_LIGHT },
    { label: 'HST payable on top of the price', cents: result.hstPayableCents, color: C_SLATE },
  ].filter((p) => p.cents > 0);
  const gross = parts.reduce((s, p) => s + p.cents, 0);
  if (parts.length === 0 || gross <= 0 || result.closingDayCashCents === null) return null;
  const r = 70;
  const c = 2 * Math.PI * r;
  let offset = 0;
  const credits = result.closingCosts.creditsCents;
  const incentives = result.countedIncentivesCents;
  return (
    <div>
      <h3 className="font-bold text-[15px] text-[#101828] mb-1">Cash due on closing day</h3>
      <p className="text-[12px] text-[#667085] mb-3">Where the closing-day cash goes. Deposits and lot supplements are paid during construction, not on closing day.</p>
      <div className="flex flex-wrap items-center gap-5">
        <svg width="180" height="180" viewBox="0 0 200 200" role="img" aria-label={`Closing-day cash, gross ${formatCentsCAD(gross)}`}>
          <circle cx="100" cy="100" r={r} fill="none" stroke="#F1F5F9" strokeWidth="28" />
          {parts.map((p) => {
            const len = (p.cents / gross) * c;
            const el = (
              <circle
                key={p.label}
                cx="100"
                cy="100"
                r={r}
                fill="none"
                stroke={p.color}
                strokeWidth="28"
                strokeDasharray={`${Math.max(0, len - 1)} ${c - Math.max(0, len - 1)}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 100 100)"
              />
            );
            offset += len;
            return el;
          })}
          <text x="100" y="96" textAnchor="middle" fontSize="17" fontWeight="700" fill="#101828">
            {formatCentsCAD(gross)}
          </text>
          <text x="100" y="116" textAnchor="middle" fontSize="11" fill="#667085">
            gross, before credits
          </text>
        </svg>
        <ul className="space-y-1.5 text-[13px] flex-1 min-w-[180px]">
          {parts.map((p) => (
            <li key={p.label} className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[#475467]">
                <span className="inline-block w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                {p.label}
              </span>
              <span className="font-semibold text-[#101828] shrink-0">{formatCentsCAD(p.cents)}</span>
            </li>
          ))}
          {credits > 0 && (
            <li className="flex items-center justify-between gap-2">
              <span className="text-[#475467]">Less credits</span>
              <span className="font-semibold text-[#101828] shrink-0">−{formatCentsCAD(credits)}</span>
            </li>
          )}
          {incentives > 0 && (
            <li className="flex items-center justify-between gap-2">
              <span className="text-[#475467]">Less confirmed incentives</span>
              <span className="font-semibold text-[#101828] shrink-0">−{formatCentsCAD(incentives)}</span>
            </li>
          )}
          <li className="flex items-center justify-between gap-2 border-t border-[#E5E7EB] pt-1.5">
            <span className="font-bold text-[#101828]">Cash due on closing day</span>
            <span className="font-bold text-[#101828] shrink-0">{formatCentsCAD(result.closingDayCashCents)}</span>
          </li>
        </ul>
      </div>
    </div>
  );
}

/** Monthly payment split — stacked bar of the monthly ownership
 *  components. Renders only when every component is known. */
function MonthlySplitBar({ result }: { result: PurchaseResult }) {
  const mo = result.monthlyOwnership;
  if (mo.totalCents === null) return null;
  const parts: { label: string; cents: number | null; color: string }[] = [
    { label: 'Mortgage', cents: mo.mortgageCents, color: C_NAVY },
    { label: 'Property tax', cents: mo.taxCents, color: C_NAVY2 },
    { label: 'Condo fees', cents: mo.condoFeesCents, color: C_NAVY3 },
    { label: 'Utilities', cents: mo.utilitiesCents, color: C_TEAL },
    { label: 'Insurance', cents: mo.insuranceCents, color: C_CYAN },
    { label: 'Other', cents: mo.otherCents, color: C_SLATE },
  ].filter((p) => (p.cents ?? 0) > 0);
  if (parts.length === 0) return null;
  const total = mo.totalCents;
  return (
    <div>
      <h3 className="font-bold text-[15px] text-[#101828] mb-1">Monthly payment split</h3>
      <p className="text-[12px] text-[#667085] mb-3">What makes up your estimated monthly ownership cost.</p>
      <div className="flex h-4 rounded-full overflow-hidden bg-[#F1F5F9]" aria-hidden="true">
        {parts.map((p) => (
          <div
            key={p.label}
            style={{ width: `${((p.cents as number) / total) * 100}%`, backgroundColor: p.color }}
            title={`${p.label}: ${formatCentsCAD(p.cents as number)}`}
          />
        ))}
      </div>
      <ul className="mt-3 space-y-1.5 text-[13px]">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[#475467]">
              <span className="inline-block w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
              {p.label}
            </span>
            <span className="font-semibold text-[#101828] shrink-0">{formatCentsCAD(p.cents as number)}</span>
          </li>
        ))}
        <li className="flex items-center justify-between gap-2 border-t border-[#E5E7EB] pt-1.5">
          <span className="font-bold text-[#101828]">Estimated monthly total</span>
          <span className="font-bold text-[#101828] shrink-0">{formatCentsCAD(total)}</span>
        </li>
      </ul>
    </div>
  );
}

/** Rate chart — monthly ownership at the visitor's rate, +1pp and +2pp,
 *  from the Closing Shield scenarios. Illustrative; the rate itself is
 *  the visitor's own entered rate. */
function RateChart({ result, shield }: { result: PurchaseResult; shield?: ShieldResult | null }) {
  if (!shield) return null;
  const base = result.monthlyOwnership.totalCents;
  const plus1 = shield.scenarios.find((s) => s.id === 'rate-plus-1pp')?.monthlyOwnershipCents ?? null;
  const plus2 = shield.scenarios.find((s) => s.id === 'rate-plus-2pp')?.monthlyOwnershipCents ?? null;
  if (base === null && plus1 === null && plus2 === null) return null;
  const rate = result.inputs.ratePct;
  const bars: { label: string; cents: number | null; color: string }[] = [
    { label: rate !== null ? `Your rate (${rate}%)` : 'Your rate', cents: base, color: C_NAVY },
    { label: '+1pp', cents: plus1, color: C_TEAL },
    { label: '+2pp', cents: plus2, color: C_CYAN },
  ];
  const max = Math.max(...bars.map((b) => b.cents ?? 0));
  if (max <= 0) return null;
  const W = 300;
  const H = 150;
  const barW = 56;
  const gap = (W - bars.length * barW) / (bars.length + 1);
  return (
    <div>
      <h3 className="font-bold text-[15px] text-[#101828] mb-1">If rates rise</h3>
      <p className="text-[12px] text-[#667085] mb-3">Estimated monthly ownership at your rate, and at +1pp / +2pp. Illustrative — same purchase, higher rate.</p>
      <svg width="100%" viewBox={`0 0 ${W} ${H + 44}`} role="img" aria-label="Monthly ownership at your rate, plus 1 and plus 2 percentage points">
        {bars.map((b, i) => {
          const h = b.cents !== null ? Math.max(4, (b.cents / max) * H) : 0;
          const x = gap + i * (barW + gap);
          const y = H - h;
          return (
            <g key={b.label}>
              <rect x={x} y={y} width={barW} height={h} rx="6" fill={b.color} />
              {b.cents !== null && (
                <text x={x + barW / 2} y={y - 6} textAnchor="middle" fontSize="12" fontWeight="700" fill="#101828">
                  {formatCentsCAD(b.cents)}
                </text>
              )}
              <text x={x + barW / 2} y={H + 18} textAnchor="middle" fontSize="12" fill="#475467">
                {b.label}
              </text>
              {b.cents === null && (
                <text x={x + barW / 2} y={H + 34} textAnchor="middle" fontSize="11" fill="#667085">
                  Unknown
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** All charts for a purchase result, in one section. Renders nothing
 *  when no chart has figures. */
export default function FinanceCharts({
  result,
  shield,
}: {
  result: PurchaseResult;
  shield?: ShieldResult | null;
}) {
  const hasTimeline = result.milestones.some((m) => m.amountCents !== null);
  const hasDonut = result.closingDayCashCents !== null;
  const hasMonthly = result.monthlyOwnership.totalCents !== null;
  const hasRate =
    !!shield &&
    (result.monthlyOwnership.totalCents !== null ||
      shield.scenarios.some((s) => (s.id === 'rate-plus-1pp' || s.id === 'rate-plus-2pp') && s.monthlyOwnershipCents !== null));
  if (!hasTimeline && !hasDonut && !hasMonthly && !hasRate) return null;
  return (
    <section className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-5 sm:p-6">
      <h2 className="font-bold text-[17px] text-[#101828]">Your numbers, visualised</h2>
      <p className="text-[13px] text-[#667085] mt-1 mb-5">
        The same engine figures as the breakdown above — drawn, not re-typed. Planning estimates, not offers.
      </p>
      <div className="grid gap-8 md:grid-cols-2">
        {hasTimeline && <DepositTimelineChart result={result} />}
        {hasDonut && <CashDonut result={result} />}
        {hasMonthly && <MonthlySplitBar result={result} />}
        {hasRate && <RateChart result={result} shield={shield} />}
      </div>
    </section>
  );
}
