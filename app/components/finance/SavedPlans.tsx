// app/components/finance/SavedPlans.tsx — the saved-plan area for the
// /finance hub. Signed-in users see their plans from /api/finance/plans;
// guests see their localStorage draft and an invitation to save after
// running a test. Never silently replaces an existing plan: saving a
// draft with the same snapshot hash reuses the idempotent key instead
// of creating a duplicate.

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatCentsCAD } from '../../../lib/finance';
import {
  fetchSavedPlans,
  readDraft,
  writeDraft,
  draftFromApiPlan,
  deletePlanOnApi,
  type ApiPlan,
  type FinanceDraft,
} from './finance-ui';

function planSummary(plan: ApiPlan): string {
  const inputs = (plan.inputs ?? {}) as Partial<FinanceDraft>;
  const snapshot = (plan.snapshot ?? {}) as {
    totalPurchaseCashCents?: number | null;
    additionalClosingCashCents?: number | null;
    // Phase B (§7): the stored snapshot carries its own completeness —
    // the warning survives into the saved-plan summary.
    completeness?: { status?: string; missing?: string[] };
    incompleteCostReasons?: string[];
  };
  const bits: string[] = [];
  if (inputs.projectTitle) bits.push(inputs.projectTitle as string);
  if (typeof snapshot.totalPurchaseCashCents === 'number') {
    bits.push(`total purchase cash ${formatCentsCAD(snapshot.totalPurchaseCashCents)}`);
  }
  if (typeof snapshot.additionalClosingCashCents === 'number') {
    bits.push(`additional closing cash ${formatCentsCAD(snapshot.additionalClosingCashCents)}`);
  }
  const reasons = snapshot.incompleteCostReasons ?? [];
  if (reasons.length > 0) {
    bits.push(`Incomplete estimate — excludes: ${reasons.join('; ')}`);
  } else if (snapshot.completeness?.status && snapshot.completeness.status !== 'complete') {
    bits.push('Incomplete estimate — see the plan for missing costs');
  }
  return bits.join(' · ') || 'Purchase plan';
}

export default function SavedPlans() {
  const [plans, setPlans] = useState<ApiPlan[]>([]);
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<FinanceDraft | null>(null);
  const [note, setNote] = useState('');
  // Phase B (§9): opening a saved account plan replaces the guest draft
  // on this device. When the two differ, the first tap asks first.
  const [confirmReplaceId, setConfirmReplaceId] = useState<string | null>(null);

  const guestDiffersFrom = (p: ApiPlan): boolean => {
    if (!draft || !draft.projectTitle) return false;
    const inputs = (p.inputs ?? {}) as Partial<FinanceDraft>;
    return inputs.projectId !== draft.projectId || inputs.priceCents !== draft.priceCents;
  };

  useEffect(() => {
    setDraft(readDraft());
    let cancelled = false;
    fetchSavedPlans()
      .then(({ plans: p, signedIn: s }) => {
        if (cancelled) return;
        setPlans(p);
        setSignedIn(s);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const remove = async (id: string) => {
    setNote('');
    try {
      await deletePlanOnApi(id);
      setPlans((prev) => prev.filter((p) => p.id !== id));
      setNote('Plan deleted.');
    } catch {
      setNote('Could not delete the plan — please try again.');
    }
  };

  if (loading) {
    return <p className="text-[14px] text-[#667085]">Loading your saved plans…</p>;
  }

  if (!signedIn) {
    return (
      <div className="space-y-3">
        {draft && draft.projectTitle ? (
          <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-5">
            <div className="font-bold text-[15px] text-[#101828]">
              Draft on this device: {draft.projectTitle}
            </div>
            <p className="type-spec text-[13px] text-[#475467] mt-1">
              Saved on this device only — not on your account yet.
            </p>
            <Link
              href={draft.projectId ? `/finance/test-my-purchase?project=${draft.projectId}` : '/finance/test-my-purchase'}
              className="inline-block mt-3 rounded-full bg-[#42E5F7] px-5 py-2.5 text-[13px] font-bold text-[#060D36] hover:bg-[#7DEEF9] transition-colors"
            >
              Continue this plan →
            </Link>
          </div>
        ) : (
          <p className="text-[14px] text-[#475467]">
            No plan on this device yet. Run{' '}
            <Link href="/finance/test-my-purchase" className="font-bold text-[#101828] underline underline-offset-2">
              Test My Purchase
            </Link>{' '}
            and you can save the result — sign in to keep it on your account and open it on any device.
          </p>
        )}
        <p className="type-spec text-[13px] text-[#667085]">
          <a href="/sign-in" className="font-semibold text-[#101828] underline underline-offset-2">Sign in</a>{' '}
          to see plans saved to your account.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {plans.length === 0 ? (
        <p className="text-[14px] text-[#475467]">
          No saved plans yet. Run{' '}
          <Link href="/finance/test-my-purchase" className="font-bold text-[#101828] underline underline-offset-2">
            Test My Purchase
          </Link>{' '}
          and save the result — it will appear here.
        </p>
      ) : (
        plans.map((p) => (
          <div key={p.id} className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-5 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="font-bold text-[15px] text-[#101828]">{p.name}</div>
              <p className="type-spec text-[13px] text-[#475467] mt-1">{planSummary(p)}</p>
              <p className="type-spec text-[12px] text-[#667085] mt-1">
                Updated {new Date(p.updated_at).toLocaleDateString('en-CA')}
              </p>
              {confirmReplaceId === p.id && draft && (
                <p className="mt-2 rounded-xl bg-white border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#101828]" role="alert">
                  Opening this saved plan replaces the draft on this device ({draft.projectTitle}
                  {draft.priceCents !== null ? `, ${formatCentsCAD(draft.priceCents)}` : ''}).
                  Tap “Open” again to replace it, or{' '}
                  <button type="button" onClick={() => setConfirmReplaceId(null)} className="font-bold text-[#101828] underline underline-offset-2">
                    keep my draft
                  </button>
                  .
                </p>
              )}
            </div>
            <div className="flex gap-2 shrink-0">
              <Link
                href={
                  (p.inputs as Partial<FinanceDraft>).projectId
                    ? `/finance/test-my-purchase?project=${(p.inputs as Partial<FinanceDraft>).projectId}`
                    : '/finance/test-my-purchase'
                }
                // Phase A (§9): restore the saved plan's inputs into the
                // guest draft before navigating — see MyFinancePlan.
                // Phase B (§9): a differing guest draft is replaced only
                // on the confirming second tap.
                onClick={(e) => {
                  if (guestDiffersFrom(p) && confirmReplaceId !== p.id) {
                    e.preventDefault();
                    setConfirmReplaceId(p.id);
                    return;
                  }
                  try {
                    writeDraft(draftFromApiPlan(p));
                  } catch {}
                }}
                className="rounded-full bg-white border border-[#E5E7EB] px-4 py-2 text-[13px] font-bold text-[#101828] hover:border-[#42E5F7] transition-colors"
              >
                Open
              </Link>
              <button
                type="button"
                onClick={() => void remove(p.id)}
                className="rounded-full bg-white border border-[#E5E7EB] px-4 py-2 text-[13px] font-bold text-[#667085] hover:text-red-600 transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        ))
      )}
      {note && <p className="text-[13px] text-[#101828]" role="status">{note}</p>}
    </div>
  );
}
