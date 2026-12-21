// app/components/finance/ClosingShieldView.tsx — the Closing Shield:
// the 7 illustrative scenarios from closingShield(), with labels,
// "illustrative" wording and status chips. Statuses are planning
// observations only — never a credit/risk score, never "approved" or
// "affordable".

'use client';

import { useState } from 'react';
import { formatCentsCAD } from '../../../lib/finance';
import { closingShield, type PurchaseResult, type ShieldResult } from '../../../lib/finance-engine';
import type { FinanceDraft } from './finance-ui';
import { draftToPurchaseInput } from './finance-ui';
import { logFinanceEvent } from '../../../lib/finance-events';

const STATUS_STYLE: Record<string, string> = {
  'information-missing': 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
  'timing-gap': 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
  'within-budget': 'bg-[#E0F7FA] text-[#0E7490] border-[#42E5F7]',
  'review-needed': 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]',
};

const STATUS_LABEL: Record<string, string> = {
  'information-missing': 'Information missing',
  'timing-gap': 'Timing gap',
  'within-budget': 'Within budget',
  'review-needed': 'Review needed',
};

export default function ClosingShieldView({
  draft,
  baseResult,
  surface,
}: {
  draft: FinanceDraft;
  baseResult: PurchaseResult;
  surface: string;
}) {
  const [allowance, setAllowance] = useState(
    draft.extraClosingAllowanceCents !== null ? String(draft.extraClosingAllowanceCents / 100) : '',
  );
  const [shield, setShield] = useState<ShieldResult>(() =>
    closingShield(draftToPurchaseInput(draft), baseResult, {
      extraClosingAllowanceCents: draft.extraClosingAllowanceCents,
      comfortableMonthlyCents: draft.comfortableMonthlyCents,
    }),
  );

  const applyAllowance = () => {
    const cents = allowance.trim() === '' ? null : Math.round(Number(allowance.replace(/[$,\s]/g, '')) * 100);
    const next = closingShield(draftToPurchaseInput(draft), baseResult, {
      extraClosingAllowanceCents: Number.isFinite(cents as number) && (cents as number) > 0 ? cents : null,
      comfortableMonthlyCents: draft.comfortableMonthlyCents,
    });
    setShield(next);
    logFinanceEvent('closing_readiness_viewed', {
      surface,
      completeness: baseResult.completeness.status,
      engineVersion: baseResult.engineVersion,
    });
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm px-4 py-3 text-[13px] text-[#101828] leading-relaxed">
        <strong>What-if scenarios — planning illustrations only.</strong> These are planning
        observations, not offers, approvals or affordability assessments. A rate rise, a lower
        appraisal or a delayed closing changes the cash you need — the scenarios below show by
        how much, on the assumptions you entered.
      </div>

      {/* Phase B (§11 / F04): the budget criterion, stated before any
       *  verdict. "Within budget" is a comparison against YOUR entered
       *  monthly budget — with no budget entered, no scenario is called
       *  within budget, and each one says so. */}
      <p className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm px-4 py-3 text-[13px] text-[#101828] leading-relaxed">
        {draft.comfortableMonthlyCents !== null ? (
          <>
            Your comfortable monthly budget: <strong>{formatCentsCAD(draft.comfortableMonthlyCents)}</strong>.
            A scenario is “within budget” only when its monthly figure is at or below that budget
            and your funds cover its closing cash.
          </>
        ) : (
          <>
            <strong>Monthly budget not entered.</strong> No scenario below is called “within
            budget” — a funds check alone is not a comparison against your budget. Add your
            comfortable monthly budget in Step 2 to compare each scenario against it.
          </>
        )}
      </p>

      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
        <div className="flex-1">
          <label htmlFor="shield-allowance" className="block text-[13px] font-semibold text-[#475467] mb-1.5">
            Extra closing allowance ($) — optional, buyer-entered
          </label>
          <input
            id="shield-allowance"
            type="text"
            inputMode="decimal"
            value={allowance}
            onChange={(e) => setAllowance(e.target.value)}
            placeholder="e.g. 5000"
            className="w-full bg-white border border-[#E5E7EB] rounded-2xl shadow-sm px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
          />
        </div>
        <button
          type="button"
          onClick={applyAllowance}
          className="px-6 py-2.5 rounded-full bg-[#42E5F7] text-[#060D36] text-[14px] font-bold hover:bg-[#35D3E6] transition-colors"
        >
          Apply allowance
        </button>
      </div>

      <ul className="space-y-3">
        {shield.scenarios.map((s) => (
          <li key={s.id} className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="font-bold text-[15px] text-[#101828]">{s.label}</div>
              <span
                className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-bold ${STATUS_STYLE[s.status] ?? ''}`}
              >
                ● {STATUS_LABEL[s.status] ?? s.status}
              </span>
            </div>
            <dl className="mt-3 space-y-1.5 text-[14px]">
              <div className="flex justify-between gap-3">
                <dt className="text-[#475467]">Monthly ownership (illustrative)</dt>
                <dd className="font-semibold">{s.monthlyOwnershipCents !== null ? formatCentsCAD(s.monthlyOwnershipCents) : 'Unknown'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-[#475467]">Additional closing cash (illustrative)</dt>
                <dd className="font-semibold">{s.additionalClosingCashCents !== null ? formatCentsCAD(s.additionalClosingCashCents) : 'Unknown'}</dd>
              </div>
              {s.fundingGapCents !== null && s.fundingGapCents !== undefined && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#475467]">Funding gap at closing</dt>
                  <dd className="font-semibold">{formatCentsCAD(s.fundingGapCents)}</dd>
                </div>
              )}
              {s.budgetLabel !== null && (
                <div className="flex justify-between gap-3">
                  <dt className="text-[#475467]">Against your monthly budget</dt>
                  <dd className="font-semibold">{s.budgetLabel}</dd>
                </div>
              )}
            </dl>
            <p className="type-spec text-[12px] text-[#667085] mt-2 leading-relaxed">{s.note}</p>
          </li>
        ))}
      </ul>

      {shield.warnings.map((w, i) => (
        <p key={i} className="type-spec text-[12px] text-[#667085] leading-relaxed">{w}</p>
      ))}
      <p className="type-spec text-[12px] text-[#667085]">
        Engine v{shield.engineVersion} · Rules {shield.rulesVersion} · {new Date(shield.calculatedAt).toLocaleString('en-CA')}
      </p>
    </div>
  );
}
