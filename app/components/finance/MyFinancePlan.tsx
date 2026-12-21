// app/components/finance/MyFinancePlan.tsx — the "My Finance Plan"
// section for My Move. Named scenarios (saved API plans + the guest
// localStorage draft), project links, upcoming milestones, saved
// assumptions, checklist state (self-reported vs professionally
// confirmed), last calculation date, staleness notice when the project
// data / rules changed (snapshot-hash comparison), and a recalculation
// offer. Guests see the local draft; signed-in users see API plans with
// create/update/duplicate/delete. Saved-plan figures are ALWAYS
// recalculated fresh from the stored inputs on view — the stored
// snapshot is only a fallback — so this page and Test My Purchase can
// never disagree.

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatCentsCAD } from '../../../lib/finance';
import { supabase } from '../../../lib/supabase';
import { projectUrl } from '../../../lib/project-url';
import { logFinanceEvent } from '../../../lib/finance-events';
import {
  fetchSavedPlans,
  readDraft,
  writeDraft,
  clearDraft,
  calculateDraft,
  savePlanToApi,
  updatePlanOnApi,
  deletePlanOnApi,
  draftFromApiPlan,
  normalizeChecklistState,
  cycleChecklistState,
  FINANCE_CHECKLIST,
  type ApiPlan,
  type FinanceDraft,
  type ChecklistState,
} from './finance-ui';

// Phase B (§10 / F06): the buyer checklist is self-reported ONLY. There
// are two states — to do, and done (self-reported). A tap can never
// create a professional confirmation: there is no professional portal,
// and no buyer action is ever labelled "Confirmed by a professional".
const STATE_LABEL: Record<ChecklistState, string> = {
  todo: 'To do',
  self: 'Done — self-reported',
};

export default function MyFinancePlan() {
  const [plans, setPlans] = useState<ApiPlan[]>([]);
  const [signedIn, setSignedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<FinanceDraft | null>(null);
  const [note, setNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  // Phase B (§9): opening a saved account plan replaces the guest draft
  // on this device. When the two differ, the first tap asks first — the
  // guest draft is never silently discarded.
  const [confirmReplaceId, setConfirmReplaceId] = useState<string | null>(null);

  const guestDiffersFrom = (plan: ApiPlan): boolean => {
    if (!draft || !draft.projectTitle) return false;
    const inputs = (plan.inputs ?? {}) as Partial<FinanceDraft>;
    return inputs.projectId !== draft.projectId || inputs.priceCents !== draft.priceCents;
  };
  // SEO Phase 1b: uuid -> slug for the saved plans' "View project" links.
  // Loaded alongside the plans; a missing slug falls back to the
  // /directory/<uuid> URL, which 301s to the canonical /projects/{slug}.
  const [slugByProject, setSlugByProject] = useState<Record<string, string>>({});

  const load = async () => {
    setDraft(readDraft());
    try {
      const { plans: p, signedIn: s } = await fetchSavedPlans();
      setPlans(p);
      setSignedIn(s);
      const ids = [...new Set(p.map((plan) => (plan.inputs as { projectId?: string })?.projectId).filter(Boolean))] as string[];
      if (ids.length > 0) {
        const { data } = await supabase.from('c21_portal_listings').select('id, slug').in('id', ids);
        const map: Record<string, string> = {};
        for (const row of data || []) {
          if (row.slug) map[row.id as string] = row.slug as string;
        }
        setSlugByProject(map);
      }
    } catch {
      // API plans unavailable — the guest draft still renders.
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Draft staleness: recompute the hash from the current draft inputs and
  // compare with the hash stored when it was last calculated/saved.
  const draftCalc = draft && draft.priceCents !== null ? calculateDraft(draft) : null;
  const draftStale =
    draft !== null &&
    draftCalc !== null &&
    draft.snapshotHash !== null &&
    draft.snapshotHash !== draftCalc.hash;

  const toggleChecklist = async (plan: ApiPlan | null, key: string) => {
    if (plan) {
      const current = (plan.checklist as { key: string; state: ChecklistState }[]) ?? [];
      const next = FINANCE_CHECKLIST.map((c) => {
        const found = current.find((x) => x.key === c.key);
        const state: ChecklistState = found ? normalizeChecklistState(found.state) : 'todo';
        return { key: c.key, state: c.key === key ? cycleChecklistState(state) : state };
      });
      setBusyId(plan.id);
      try {
        const updated = await updatePlanOnApi(plan.id, { checklist: next });
        setPlans((prev) => prev.map((p) => (p.id === plan.id ? updated : p)));
      } catch {
        setNote('Could not update the checklist — please try again.');
      } finally {
        setBusyId(null);
      }
      return;
    }
    // Guest draft checklist lives in localStorage.
    setDraft((d) => {
      if (!d) return d;
      const next: FinanceDraft = {
        ...d,
        checklist: d.checklist.map((c) => (c.key === key ? { ...c, state: cycleChecklistState(normalizeChecklistState(c.state)) } : c)),
      };
      try {
        localStorage.setItem('findle_finance_draft', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const duplicatePlan = async (plan: ApiPlan) => {
    setBusyId(plan.id);
    setNote('');
    try {
      const d = draftFromApiPlan(plan);
      const calc = d.priceCents !== null ? calculateDraft(d) : null;
      if (!calc) throw new Error('This plan has no price to recalculate.');
      const { plan: copy } = await savePlanToApi(
        { ...d, snapshotHash: calc.hash, calculatedAt: calc.result.calculatedAt },
        calc.result,
        calc.hash,
        { duplicate: true },
      );
      setPlans((prev) => [copy, ...prev]);
      setNote(`Saved a copy as “${copy.name}”.`);
      logFinanceEvent('finance_plan_saved', { surface: 'my-move', planCount: String(plans.length + 1) });
    } catch {
      setNote('Could not duplicate the plan — please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const removePlan = async (plan: ApiPlan) => {
    setBusyId(plan.id);
    try {
      await deletePlanOnApi(plan.id);
      setPlans((prev) => prev.filter((p) => p.id !== plan.id));
      setNote('Plan deleted.');
    } catch {
      setNote('Could not delete the plan — please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const checklistRows = (checklist: { key: string; state: ChecklistState }[], plan: ApiPlan | null) => (
    <ul className="space-y-2 mt-3">
      {FINANCE_CHECKLIST.map((c) => {
        const found = checklist.find((x) => x.key === c.key);
        const state: ChecklistState = found ? normalizeChecklistState(found.state) : 'todo';
        return (
          <li key={c.key}>
            <button
              type="button"
              onClick={() => void toggleChecklist(plan, c.key)}
              disabled={busyId === plan?.id}
              className="w-full flex items-center gap-3 text-left text-[14px] hover:bg-[#ECFEFF] rounded-xl px-2 py-1.5 transition-colors disabled:opacity-50"
              aria-label={`${c.label}: ${STATE_LABEL[state]}. Tap to change.`}
            >
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                  state === 'self' ? 'bg-[#42E5F7] text-[#060D36]' : 'bg-white text-[#667085] border border-[#E5E7EB]'
                }`}
              >
                {state === 'todo' ? '' : '✓'}
              </span>
              <span className="text-[#101828]">{c.label}</span>
              <span className="ml-auto text-[11px] text-[#667085] shrink-0">{STATE_LABEL[state]}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  if (loading) {
    return <p className="text-[14px] text-[#667085]">Loading your finance plans…</p>;
  }

  const hasAnything = plans.length > 0 || (draft !== null && draft.projectTitle !== '');

  if (!hasAnything) {
    return (
      <div className="border border-dashed border-[#E5E7EB] rounded-2xl p-8 text-center bg-white">
        <p className="type-body text-[14px] text-[#475467]">
          No finance plan yet. Run{' '}
          <Link href="/finance/test-my-purchase" className="text-[#101828] font-semibold">Test My Purchase</Link>{' '}
          on a project and save the result — it will live here with its milestones and checklist.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {note && <p className="text-[13px] text-[#101828]" role="status">{note}</p>}

      {/* Guest draft */}
      {draft && draft.projectTitle && (
        <div className="bg-white border border-[#E5E7EB] rounded-2xl px-5 py-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-[15px] font-semibold text-[#101828]">
                Draft on this device: {draft.projectTitle}
              </div>
              <div className="text-[12px] text-[#667085] mt-0.5">
                {draft.city ? `${draft.city} · ` : ''}
                {draft.priceCents !== null ? formatCentsCAD(draft.priceCents) : 'No price entered'}
                {draft.calculatedAt ? ` · Last calculated ${new Date(draft.calculatedAt).toLocaleDateString('en-CA')}` : ''}
              </div>
            </div>
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-[#FFFBEB] text-[#92400E] font-bold">Guest draft</span>
          </div>

          {draftCalc && (
            <div className="mt-3 text-[14px] space-y-1">
              <div className="flex justify-between gap-3">
                <span className="text-[#475467]">Next cash milestone</span>
                <strong>{draftCalc.result.nextMilestone ? `${formatCentsCAD(draftCalc.result.nextMilestone.amountCents ?? 0)} — ${draftCalc.result.nextMilestone.dueLabel}` : 'None with a known amount'}</strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#475467]">Additional cash at closing</span>
                <strong>
                  {draftCalc.result.additionalClosingCashCents !== null ? formatCentsCAD(draftCalc.result.additionalClosingCashCents) : 'Unknown'}
                  {draftCalc.result.incompleteTotal && (
                    <span className="block text-[11px] font-bold text-[#92400E]">Incomplete estimate — excludes: {draftCalc.result.incompleteCostReasons.join('; ')}</span>
                  )}
                </strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#475467]">Estimated monthly ownership</span>
                <strong>{draftCalc.result.monthlyOwnership.totalCents !== null ? formatCentsCAD(draftCalc.result.monthlyOwnership.totalCents) : 'Unknown'}</strong>
              </div>
            </div>
          )}

          {draftStale && (
            <p className="mt-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 text-[13px] text-[#101828]" role="status">
              This draft’s numbers may be out of date — the inputs or rules changed since it was last
              calculated. Recalculate to refresh it.
            </p>
          )}

          <div className="mt-3">
            <h3 className="text-[13px] font-bold text-[#475467]">Checklist — your own notes, tap to mark done</h3>
            <p className="type-spec text-[12px] text-[#667085] mt-1">Self-reported only — marking an item done here is your own note, not professional verification. No item on this list is confirmed by a professional.</p>
            {checklistRows(draft.checklist, null)}
          </div>

          <div className="flex flex-wrap gap-2 mt-4">
            <Link
              href={draft.projectId ? `/finance/test-my-purchase?project=${draft.projectId}` : '/finance/test-my-purchase'}
              className="rounded-full bg-[#42E5F7] px-5 py-2.5 text-[13px] font-bold text-[#060D36] hover:bg-[#35D3E6] transition-colors"
            >
              {draftStale ? 'Recalculate this plan →' : 'Open this plan →'}
            </Link>
            <button
              type="button"
              onClick={() => {
                clearDraft();
                setDraft(null);
              }}
              className="rounded-full border border-[#E5E7EB] px-5 py-2.5 text-[13px] font-bold text-[#667085] hover:text-[#DC2626] transition-colors"
            >
              Discard draft
            </button>
          </div>
          {!signedIn && (
            <p className="type-spec text-[12px] text-[#667085] mt-3">
              Sign in to save this draft to your account — it is restored after sign-in.
            </p>
          )}
        </div>
      )}

      {/* Saved API plans */}
      {plans.map((plan) => {
        const inputs = (plan.inputs ?? {}) as Partial<FinanceDraft>;
        const snapshot = (plan.snapshot ?? {}) as {
          nextMilestone?: { amountCents?: number | null; dueLabel?: string } | null;
          additionalClosingCashCents?: number | null;
          monthlyOwnership?: { totalCents?: number | null } | null;
          calculatedAt?: string;
        };
        const storedHash = (inputs as { snapshotHash?: string }).snapshotHash ?? null;
        // Staleness: the stored snapshot's own hash is not in the API row,
        // so compare the stored hash against a fresh calculation of the
        // stored inputs when they carry a price. The same fresh
        // calculation carries the incomplete-estimate flag for the summary.
        // The card DISPLAYS the fresh figures, never the stored snapshot,
        // so My Finance Plan and Test My Purchase can never disagree. The
        // snapshot is only a fallback when the stored inputs cannot be
        // recalculated (no price, or an error).
        let stale = false;
        let savedIncomplete: string[] = [];
        let freshCalc: ReturnType<typeof calculateDraft> | null = null;
        try {
          const d = draftFromApiPlan(plan);
          if (d.priceCents !== null) {
            const calc = calculateDraft(d);
            freshCalc = calc;
            if (storedHash) stale = calc.hash !== storedHash;
            savedIncomplete = calc.result.incompleteCostReasons;
          }
        } catch {
          stale = false;
        }
        const checklist = (Array.isArray(plan.checklist) ? plan.checklist : []) as { key: string; state: ChecklistState }[];
        return (
          <div key={plan.id} className="bg-white border border-[#E5E7EB] rounded-2xl px-5 py-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="text-[15px] font-semibold text-[#101828]">{plan.name}</div>
                <div className="text-[12px] text-[#667085] mt-0.5">
                  {inputs.projectTitle ? `${inputs.projectTitle as string} · ` : ''}
                  {inputs.priceCents !== null && inputs.priceCents !== undefined ? formatCentsCAD(inputs.priceCents as number) : 'No price'}
                  {freshCalc
                    ? ` · Figures recalculated on this view (engine v${freshCalc.result.engineVersion})`
                    : snapshot.calculatedAt
                      ? ` · Last calculated ${new Date(snapshot.calculatedAt).toLocaleDateString('en-CA')}`
                      : ` · Updated ${new Date(plan.updated_at).toLocaleDateString('en-CA')}`}
                </div>
              </div>
              <span className="text-[11px] px-2.5 py-1 rounded-full bg-[#42E5F7] text-[#060D36] font-bold">Saved to account</span>
            </div>

            <div className="mt-3 text-[14px] space-y-1">
              <div className="flex justify-between gap-3">
                <span className="text-[#475467]">Next cash milestone</span>
                <strong>
                  {(() => {
                    const nm = freshCalc?.result.nextMilestone ?? snapshot.nextMilestone ?? null;
                    return nm?.amountCents !== null && nm?.amountCents !== undefined
                      ? `${formatCentsCAD(nm.amountCents)} — ${nm.dueLabel ?? ''}`
                      : 'None with a known amount';
                  })()}
                </strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#475467]">Additional cash at closing</span>
                <strong>
                  {(() => {
                    const v = freshCalc?.result.additionalClosingCashCents ?? snapshot.additionalClosingCashCents;
                    return v !== null && v !== undefined ? formatCentsCAD(v) : 'Unknown';
                  })()}
                  {savedIncomplete.length > 0 && (
                    <span className="block text-[11px] font-bold text-[#92400E]">Incomplete estimate — excludes: {savedIncomplete.join('; ')}</span>
                  )}
                </strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-[#475467]">Estimated monthly ownership</span>
                <strong>{(() => {
                  const v = freshCalc?.result.monthlyOwnership.totalCents ?? snapshot.monthlyOwnership?.totalCents;
                  return v !== null && v !== undefined ? formatCentsCAD(v) : 'Unknown';
                })()}</strong>
              </div>
            </div>

            {stale && (
              <p className="mt-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 text-[13px] text-[#101828]" role="status">
                This plan may be out of date — the project data or rules changed since it was saved.
                Recalculate to refresh it.
              </p>
            )}

            <div className="mt-3">
              <h3 className="text-[13px] font-bold text-[#475467]">Checklist — your own notes, tap to mark done</h3>
            <p className="type-spec text-[12px] text-[#667085] mt-1">Self-reported only — marking an item done here is your own note, not professional verification. No item on this list is confirmed by a professional.</p>
              {checklistRows(checklist, plan)}
            </div>

            {confirmReplaceId === plan.id && draft && (
              <p className="mt-3 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 text-[13px] text-[#101828]" role="alert">
                Opening this saved plan replaces the draft on this device ({draft.projectTitle}
                {draft.priceCents !== null ? `, ${formatCentsCAD(draft.priceCents)}` : ''}).
                Tap “{stale ? 'Recalculate' : 'Open / recalculate'}” again to replace it, or{' '}
                <button type="button" onClick={() => setConfirmReplaceId(null)} className="font-bold text-[#101828] underline underline-offset-2">
                  keep my draft
                </button>
                .
              </p>
            )}

            <div className="flex flex-wrap gap-2 mt-4">
              {inputs.projectId && (
                <Link
                  href={`/finance/test-my-purchase?project=${inputs.projectId as string}`}
                  // Phase A (§9): restore the SAVED plan's inputs into the
                  // guest draft before navigating, so the flow reopens
                  // exactly what was saved. The gated prefill then
                  // preserves those buyer values for the same project
                  // instead of overwriting them with the listing price.
                  // Phase B (§9): when the guest draft on this device
                  // differs, the first tap only asks — the draft is
                  // replaced only on the confirming second tap.
                  onClick={(e) => {
                    if (guestDiffersFrom(plan) && confirmReplaceId !== plan.id) {
                      e.preventDefault();
                      setConfirmReplaceId(plan.id);
                      return;
                    }
                    try {
                      writeDraft(draftFromApiPlan(plan));
                    } catch {
                      // Navigation still proceeds; the flow falls back
                      // to the prefill for the project.
                    }
                  }}
                  className="rounded-full bg-[#42E5F7] px-5 py-2.5 text-[13px] font-bold text-[#060D36] hover:bg-[#35D3E6] transition-colors"
                >
                  {stale ? 'Recalculate →' : 'Open / recalculate →'}
                </Link>
              )}
              {inputs.projectId && (
                <Link
                  href={projectUrl({ slug: slugByProject[inputs.projectId as string] ?? null, id: inputs.projectId as string })}
                  className="rounded-full border border-[#42E5F7] px-5 py-2.5 text-[13px] font-bold text-[#101828] hover:bg-[#42E5F7] hover:text-[#060D36] transition-colors"
                >
                  View project
                </Link>
              )}
              <button
                type="button"
                disabled={busyId === plan.id}
                onClick={() => void duplicatePlan(plan)}
                className="rounded-full border border-[#42E5F7] px-5 py-2.5 text-[13px] font-bold text-[#101828] hover:bg-[#42E5F7] hover:text-[#060D36] transition-colors disabled:opacity-50"
              >
                Duplicate
              </button>
              <button
                type="button"
                disabled={busyId === plan.id}
                onClick={() => void removePlan(plan)}
                className="rounded-full border border-[#E5E7EB] px-5 py-2.5 text-[13px] font-bold text-[#667085] hover:text-[#DC2626] transition-colors disabled:opacity-50"
              >
                Delete
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
