// app/components/finance/TestMyPurchaseFlow.tsx — the 3-step Test My
// Purchase flow (guest-capable; no login, name, phone or income required
// for a basic estimate).
//
// Step 1 project · Step 2 your numbers · Step 3 your answer (with an
// OPTIONAL introduction to Nidhi after the results). When a project is
// preselected (?project=), missing assumptions seed from the shared
// guided store, falling back to the disclosed editable example
// (lib/finance-assumptions.ts) labelled on the first screen — never a
// live rate. Buyer-entered values always win.
// Every assumption edit recalculates immediately via calculatePurchase
// (lib/finance-engine.ts). Draft autosaves to localStorage
// ('findle_finance_draft') and is restored after sign-in. Saving never
// silently replaces an existing saved plan — a changed plan saves as a
// copy with a new name. No financial values in URLs (only ?project=<id>).

'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../../lib/supabase';
import { projectUrl } from '../../../lib/project-url';
import { formatCentsCAD, torontoLandTransferTaxCents, type PriceBasis } from '../../../lib/finance';
import { PILOT_PROJECT_META, isPilotProject } from '../../../lib/finance-pilot';
import { priceVerificationLabel } from '../../../lib/ux-labels';
import { ENGINE_VERSION } from '../../../lib/finance-engine';
import { logFinanceEvent } from '../../../lib/finance-events';
import {
  EXAMPLE_RATE_PCT,
  readGuidedJourney,
  writeGuidedAssumptions,
} from '../../../lib/finance-assumptions';
import { FINANCE_PROVIDER } from '../../../lib/finance-provider';
import type { PurchaseResult } from '../../../lib/finance-engine';
import {
  emptyDraft,
  readDraft,
  writeDraft,
  fetchProjectPrefill,
  fetchProjectUnit,
  fetchProjectUnits,
  applyUnitSwap,
  applyPrefillToDraft,
  listingPriceUpdateOffer,
  applyListingPriceUpdate,
  singleSchedulePublishedTotal,
  isRangeOrFromPrice,
  calculateDraft,
  seedGuidedAssumptions,
  guidedAssumptionsFromDraft,
  cashTotalLabel,
  savePlanToApi,
  buildPlanReport,
  buildDepositIcs,
  downloadTextFile,
  parseDollarsToCents,
  centsToDollarsInput,
  parsePct,
  downPaymentCentsFromPct,
  downPaymentPctFromCents,
  formatWholeDollars,
  buildVerdict,
  BASIS_LABELS,
  PRICE_SOURCE_LABELS,
  type FinanceDraft,
  type PriceSource,
  type DateStatus,
  type ProjectPrefill,
  type VerifiedUnit,
} from './finance-ui';
import FinanceResults from './FinanceResults';
import ClosingShieldView from './ClosingShieldView';
import IntroductionRequestForm from './IntroductionRequestForm';

const STEPS = ['Your home', 'Your numbers', 'Your estimate'];

function MoneyInput({
  id,
  label,
  cents,
  onChange,
  placeholder,
  hint,
}: {
  id: string;
  label: string;
  cents: number | null;
  onChange: (cents: number | null) => void;
  placeholder?: string;
  hint?: string;
}) {
  const [text, setText] = useState(centsToDollarsInput(cents));
  // Sync when the value changes from outside (project prefill, plan load)
  // — but never while the user is mid-typing the same value.
  useEffect(() => {
    if (parseDollarsToCents(text) !== cents) setText(centsToDollarsInput(cents));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cents]);
  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-semibold text-[#475467] mb-1.5">
        {label}
      </label>
      <div className="relative">
        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[14px] text-[#667085]">$</span>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={text}
          placeholder={placeholder ?? '0.00'}
          onChange={(e) => {
            setText(e.target.value);
            onChange(parseDollarsToCents(e.target.value));
          }}
          className="w-full bg-white border border-[#E5E7EB] rounded-2xl shadow-sm pl-8 pr-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
        />
      </div>
      {hint && <p className="type-spec text-[12px] text-[#667085] mt-1 leading-relaxed">{hint}</p>}
    </div>
  );
}

// Decimal-safe percent/number input. The value is a NUMBER in the draft,
// so a directly controlled input would swallow the decimal point mid-typing
// ("4." parses to 4, re-renders as "4", and "4.79" becomes "479"). Keeping
// the raw text in local state — the same pattern MoneyInput uses — lets
// the user type "4.79" and have it stay 4.79.
function PctInput({
  id,
  label,
  value,
  onChange,
  placeholder,
  hint,
}: {
  id: string;
  label: string;
  value: number | null;
  onChange: (n: number | null) => void;
  placeholder?: string;
  hint?: string;
}) {
  const [text, setText] = useState(value !== null ? String(value) : '');
  // Sync when the value changes from outside (prefill, plan load) — but
  // never while the user is mid-typing the same value ("4." stays "4.").
  useEffect(() => {
    if (parsePct(text) !== value) setText(value !== null ? String(value) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-semibold text-[#475467] mb-1.5">
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          onChange(parsePct(e.target.value));
        }}
        className="w-full bg-white border border-[#E5E7EB] rounded-2xl shadow-sm px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
      />
      {hint && <p className="type-spec text-[12px] text-[#667085] mt-1 leading-relaxed">{hint}</p>}
    </div>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-semibold text-[#475467] mb-1.5">
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-white border border-[#E5E7EB] rounded-2xl shadow-sm px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
      />
      {hint && <p className="type-spec text-[12px] text-[#667085] mt-1 leading-relaxed">{hint}</p>}
    </div>
  );
}

function SelectField({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-[13px] font-semibold text-[#475467] mb-1.5">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-white border border-[#E5E7EB] rounded-2xl shadow-sm px-4 py-2.5 text-[14px] text-[#101828] outline-none focus:border-[#42E5F7]"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-5 sm:p-6">
      <h2 className="font-bold text-[17px] text-[#101828] mb-4">{title}</h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

const JOURNEY_STEPS = ['Shortlist', 'Compare', 'Numbers', 'Next step'];

/**
 * First-screen summary for a preselected project: journey progress,
 * disclosed assumptions, cash, deposit timeline and monthly estimate —
 * all from the same engine result as Step 3. Unknown costs are named as
 * excluded, never shown as $0; deposits are credited inside the down
 * payment, never added on top.
 */
function GuidedSummary({
  draft,
  result,
  onEditNumbers,
}: {
  draft: FinanceDraft;
  result: PurchaseResult;
  onEditNumbers: () => void;
}) {
  const downPct = draft.plannedDownPct;
  const isExampleRate = draft.ratePct === EXAMPLE_RATE_PCT;
  const occupancy = draft.occupancyDate || draft.occupancySource || 'Not published — confirm with the builder';
  return (
    <section aria-label="Your numbers at a glance" className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-5 sm:p-6 space-y-4">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]" aria-label="Journey progress">
        {JOURNEY_STEPS.map((label, i) => (
          <li key={label} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden="true" className="text-[#667085]">→</span>}
            <span
              aria-current={label === 'Numbers' ? 'step' : undefined}
              className={label === 'Numbers' ? 'font-bold text-[#101828] underline underline-offset-4 decoration-[#42E5F7] decoration-2' : 'text-[#667085]'}
            >
              {label}
            </span>
          </li>
        ))}
      </ol>

      <div>
        <h2 className="font-bold text-[18px] text-[#101828]">{draft.projectTitle || 'Selected project'}</h2>
        <p className="text-[13px] text-[#667085] mt-1 leading-relaxed">
          {draft.priceCents !== null ? `${formatCentsCAD(draft.priceCents)} · ${PRICE_SOURCE_LABELS[draft.priceSource]}` : 'Price not published — enter your estimate below'}
          {' · '}{BASIS_LABELS[draft.priceBasis]}
          <span className="block">Occupancy: {occupancy}</span>
        </p>
      </div>

      <p className="rounded-2xl bg-[#ECFEFF] border border-[#A5F3FC] px-4 py-3 text-[13px] text-[#101828] leading-relaxed" role="note">
        <strong>Assumptions used:</strong>{' '}
        {downPct !== null ? `${downPct}% down` : 'down payment not set'}
        {draft.ratePct !== null
          ? ` · ${draft.ratePct}% ${isExampleRate ? 'example rate (editable — not a live rate or lender quote)' : 'rate you entered'}`
          : ' · rate not set'}
        {draft.amortYears !== null ? ` · ${draft.amortYears}-year amortization` : ''}
        . Deposits are credited inside the down payment, not added on top.{' '}
        <button type="button" onClick={onEditNumbers} className="font-bold underline underline-offset-2">
          Edit assumptions
        </button>
      </p>

      <dl className="grid sm:grid-cols-3 gap-4 text-[14px]">
        <div>
          <dt className="text-[#475467]">{cashTotalLabel(result)}</dt>
          <dd className="font-bold text-[18px] text-[#101828]">
            {result.totalPurchaseCashCents !== null ? formatCentsCAD(result.totalPurchaseCashCents) : 'Not calculable yet'}
          </dd>
          <dd className="text-[12px] text-[#667085]">
            {result.closingDayCashCents !== null
              ? `${formatCentsCAD(result.closingDayCashCents)} due on closing day`
              : 'Closing-day cash needs a price and down payment'}
          </dd>
        </div>
        <div>
          <dt className="text-[#475467]">Deposit timeline</dt>
          <dd className="font-bold text-[18px] text-[#101828]">
            {result.depositAlternativePlans && !draft.selectedDepositPlan
              ? 'Pick your collection'
              : result.depositTotalCents !== null
                ? formatCentsCAD(result.depositTotalCents)
                : 'Not published'}
          </dd>
          <dd className="text-[12px] text-[#667085]">
            {result.nextMilestone
              ? `Next: ${result.nextMilestone.label} — ${result.nextMilestone.dueLabel}${result.nextMilestone.amountCents !== null ? ` · ${formatCentsCAD(result.nextMilestone.amountCents)}` : ' · amount not published'}`
              : result.depositAlternativePlans && !draft.selectedDepositPlan
                ? 'Deposit schedules differ by collection — no combined total is shown'
                : 'No published deposit schedule on file — nothing is guessed'}
          </dd>
        </div>
        <div>
          <dt className="text-[#475467]">Monthly mortgage estimate</dt>
          <dd className="font-bold text-[18px] text-[#101828]">
            {result.monthlyOwnership.mortgageCents !== null
              ? `${formatCentsCAD(result.monthlyOwnership.mortgageCents)}/mo`
              : 'Not calculable yet'}
          </dd>
          <dd className="text-[12px] text-[#667085]">
            Mortgage only — tax, fees and utilities are unknown until entered, not $0
          </dd>
        </div>
      </dl>

      {result.milestones.length > 0 && (
        <ul className="space-y-1.5 text-[13px]" aria-label="Deposit milestones">
          {result.milestones.slice(0, 5).map((m, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-2 border-b border-[#E5E7EB] pb-1.5 last:border-0">
              <span className="text-[#475467]">{m.label} — {m.dueLabel}{m.dueDate ? ` (${m.dueDate})` : ''}</span>
              <span className="font-semibold">{m.amountCents !== null ? formatCentsCAD(m.amountCents) : 'Not published'}</span>
            </li>
          ))}
          {result.milestones.length > 5 && (
            <li className="text-[#667085]">Full schedule below — {result.milestones.length} milestones in total.</li>
          )}
        </ul>
      )}

      {result.incompleteTotal && (
        <p className="inline-block rounded-full bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-1 text-[11px] font-bold text-[#92400E]">
          Incomplete estimate — unknown costs are excluded, not counted as $0: {result.incompleteCostReasons.join('; ')}
        </p>
      )}

      <p className="text-[12px] text-[#667085] leading-relaxed">
        Mortgage questions only: {FINANCE_PROVIDER.representativeName}, {FINANCE_PROVIDER.representativeRole},{' '}
        {FINANCE_PROVIDER.brokerageTradingName} (FSRA Brokerage Licence #{FINANCE_PROVIDER.brokerageLicence}) —{' '}
        <a href={`tel:+1${FINANCE_PROVIDER.phone.replace(/-/g, '')}`} className="font-semibold text-[#101828] underline underline-offset-2">
          {FINANCE_PROVIDER.phone}
        </a>
        .
      </p>
    </section>
  );
}

export default function TestMyPurchaseFlow({
  projectParam,
  unitParam,
  initialPrefill,
}: {
  projectParam: string | null;
  // Phase 3 (item 12): ?unit=<project_units id> — a verified unit of the
  // prefilled project. Its price replaces the starting price (see
  // applyPrefillToDraft); a unit of another project is ignored.
  unitParam?: string | null;
  /** Server-prefilled project (from ?project=) — applied synchronously
   *  in the initial render, so the project is selected on first paint
   *  with no "Loading the project…" flash and no stale-draft window. */
  initialPrefill?: ProjectPrefill | null;
}) {
  const [draft, setDraft] = useState<FinanceDraft>(() => {
    const base = readDraft() ?? emptyDraft();
    return initialPrefill
      ? seedGuidedAssumptions(applyPrefillToDraft(base, initialPrefill), readGuidedJourney().assumptions)
      : base;
  });
  const [step, setStep] = useState(1);
  const [prefill, setPrefill] = useState<ProjectPrefill | null>(initialPrefill ?? null);
  const [unitOptions, setUnitOptions] = useState<{ projectId: string; units: VerifiedUnit[] } | null>(null);
  const [prefillLoading, setPrefillLoading] = useState(false);
  const [prefillError, setPrefillError] = useState('');
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ id: string; title: string; city: string | null; developer: string | null; price_text: string | null }[]>([]);
  const [searching, setSearching] = useState(false);
  const [stepError, setStepError] = useState('');
  const [saveNote, setSaveNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [showShield, setShowShield] = useState(false);
  // Streamline: extra inputs live behind one optional toggle, and the
  // introduction on the results screen is opt-in (collapsed by default).
  const [showDetails, setShowDetails] = useState(false);
  const [showIntro, setShowIntro] = useState(false);
  // Phase B (§9): the listing price changed since this draft was saved.
  // The buyer is offered the update explicitly — never silently applied.
  // Holds the toCents value the buyer declined, so "Keep my price" sticks
  // for that price (a later, different listing price offers again).
  const [dismissedPriceOffer, setDismissedPriceOffer] = useState<number | null>(null);
  const startedRef = useRef(false);
  const completedRef = useRef(false);

  const set = <K extends keyof FinanceDraft>(key: K, value: FinanceDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  // Autosave the draft on every change (localStorage only — no values leave the device).
  useEffect(() => {
    writeDraft(draft);
  }, [draft]);

  // Shared guided assumptions: persist down %/rate/amortization + the
  // selected project so compare/project surfaces and the next project
  // reuse the same disclosed assumptions. Merge-write — other journey
  // fields in the store are preserved, nulls never erase stored values.
  useEffect(() => {
    const assumptions = guidedAssumptionsFromDraft(draft);
    if (!draft.projectId && assumptions.downPct === null && assumptions.ratePct === null) return;
    writeGuidedAssumptions({ assumptions, selectedProjectId: draft.projectId });
  }, [draft]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSignedIn(!!data?.session?.user)).catch(() => {});
  }, []);

  // Project prefill from ?project=<id> (a project id only — never a value).
  // The server prefill (initialPrefill) already applied it synchronously;
  // the client fetch below is only the fallback when the server had no row.
  useEffect(() => {
    if (!projectParam) return;
    const bare = projectParam.replace(/^c21-/, '');
    if (initialPrefill && initialPrefill.id === bare) return;
    if (draft.projectId === bare && prefill) return;
    let cancelled = false;
    setPrefillLoading(true);
    setPrefillError('');
    fetchProjectPrefill(projectParam)
      .then(async (p) => {
        if (cancelled || !p) {
          if (!cancelled) setPrefillError('That project could not be found — pick a project below instead.');
          return;
        }
        // Phase 3 (item 12): client fallback for ?unit= — same validation
        // as the server page (unit must belong to this project).
        let withUnit = p;
        if (unitParam) {
          const u = await fetchProjectUnit(unitParam).catch(() => null);
          if (u && u.projectId === p.id && u.label) {
            withUnit = { ...p, unit: { id: u.id, label: u.label, priceCents: u.priceCents, priceBasis: u.priceBasis } };
          }
        }
        setPrefill(withUnit);
        setDraft((d) => seedGuidedAssumptions(applyPrefillToDraft(d, withUnit), readGuidedJourney().assumptions));
        if (!startedRef.current) {
          startedRef.current = true;
          logFinanceEvent('purchase_test_started', { surface: 'test-my-purchase', pilot: p.isPilot });
        }
      })
      .catch(() => {
        if (!cancelled) setPrefillError('Could not load that project — pick a project below instead.');
      })
      .finally(() => {
        if (!cancelled) setPrefillLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectParam, unitParam]);

  // Log the start event for the server-prefill path (the client-fetch path
  // logs it in the effect above).
  useEffect(() => {
    if (initialPrefill && !startedRef.current) {
      startedRef.current = true;
      logFinanceEvent('purchase_test_started', { surface: 'test-my-purchase', pilot: initialPrefill.isPilot });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Project search (same pattern as the comparison tool).
  useEffect(() => {
    const q = query.trim().replace(/[%_,]/g, '');
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    setSearching(true);
    const timer = setTimeout(async () => {
      const { data } = await supabase
        .from('c21_portal_listings')
        .select('id,title,developer,city,price_text')
        .or(`title.ilike.%${q}%,city.ilike.%${q}%,developer.ilike.%${q}%`)
        .order('created_at', { ascending: false })
        .limit(8);
      setSearchResults((data ?? []) as typeof searchResults);
      setSearching(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  // Verified units for the selected project (Phase 3 unit-swap). Keyed
  // by project id: options from a previous project are never shown or
  // applied to a new one.
  useEffect(() => {
    const pid = draft.projectId;
    if (!pid) return;
    let cancelled = false;
    fetchProjectUnits(pid)
      .then((units) => { if (!cancelled) setUnitOptions({ projectId: pid, units }); })
      .catch(() => { if (!cancelled) setUnitOptions({ projectId: pid, units: [] }); });
    return () => { cancelled = true; };
  }, [draft.projectId]);

  const unitsForProject =
    unitOptions && draft.projectId && unitOptions.projectId === draft.projectId
      ? unitOptions.units
      : [];
  const selectedUnitId = prefill?.unit?.id ?? '';

  // Explicit unit swap: price/basis/deposit/down update together via
  // applyUnitSwap; the URL keeps only ids so a refresh restores it.
  const swapUnit = (unitId: string) => {
    if (!prefill || prefill.id !== draft.projectId) return;
    const unit = unitId ? unitsForProject.find((u) => u.id === unitId) ?? null : null;
    if (unitId && !unit) return;
    setPrefill({ ...prefill, unit });
    setDraft((d) => seedGuidedAssumptions(applyUnitSwap(d, prefill, unit), readGuidedJourney().assumptions));
    try {
      const params = new URLSearchParams({ project: `c21-${prefill.id}` });
      if (unit) params.set('unit', unit.id);
      window.history.replaceState(null, '', `/finance/test-my-purchase?${params.toString()}`);
    } catch {}
  };

  // Live recalculation on every assumption edit.
  const calc = useMemo(() => calculateDraft(draft), [draft]);
  const { result, shield, hash } = calc;

  // Phase B (§9): the listing price changed after this draft was saved.
  // Offered only when the saved snapshot price differs from the current
  // listing price — the buyer's own price is never overwritten silently.
  const priceOffer = useMemo(
    () => (prefill ? listingPriceUpdateOffer(draft, prefill) : null),
    [draft, prefill],
  );
  const showPriceOffer = priceOffer !== null && dismissedPriceOffer !== priceOffer.toCents;

  // Phase B (§11): mortgage labelling — rate, amortization, frequency
  // and the compounding rule, stated once and passed to the results.
  const mortgageNote = useMemo(() => {
    if (draft.ratePct === null || draft.amortYears === null) return undefined;
    return `Monthly payment at ${draft.ratePct}% over ${draft.amortYears} years, Canadian semi-annual compounding.`;
  }, [draft.ratePct, draft.amortYears]);

  // Slider position: the effective down-payment percentage (the dollar
  // amount wins when both are set), or 20% as the control's resting
  // position before anything is entered (the draft stays unset until the
  // slider is moved or an amount is typed).
  const sliderPct = (() => {
    const fromCents = downPaymentPctFromCents(draft.priceCents, draft.plannedDownCents);
    if (fromCents !== null) return Math.min(50, Math.max(5, Math.round(fromCents)));
    if (draft.plannedDownPct !== null) return Math.min(50, Math.max(5, Math.round(draft.plannedDownPct)));
    return 20;
  })();

  // Headline verdict, computed from the same engine figures as the
  // breakdown below — never hardcoded.
  const verdict = buildVerdict(result);

  useEffect(() => {
    if (step >= 3 && !completedRef.current) {
      completedRef.current = true;
      logFinanceEvent('purchase_test_completed', {
        surface: 'test-my-purchase',
        pilot: draft.projectId ? isPilotProject(draft.projectId) : undefined,
        completeness: result.completeness.status,
        engineVersion: ENGINE_VERSION,
      });
    }
  }, [step, draft.projectId, result.completeness.status]);

  const pickPilot = (id: string) => {
    // Reuse the prefill path by reloading with the project param in the URL
    // (no values in the URL — id only).
    window.location.href = `/finance/test-my-purchase?project=${encodeURIComponent(`c21-${id}`)}`;
  };

  const pickSearchResult = (id: string) => {
    setQuery('');
    setSearchResults([]);
    window.location.href = `/finance/test-my-purchase?project=${encodeURIComponent(`c21-${id}`)}`;
  };

  const goStep2 = () => {
    setStepError('');
    if (!draft.projectId) {
      setStepError('Pick a project first — choose one of the 20 pilot projects or search below.');
      return;
    }
    if (draft.priceCents === null) {
      setStepError('Enter a price (starting price, selected-unit price, or your own estimate) to continue.');
      return;
    }
    if (result.depositAlternativePlans && !draft.selectedDepositPlan) {
      setStepError('Pick the collection you are buying — deposits differ by collection, and no deposit is counted until you do.');
      document.getElementById('fin-collection-first')?.focus();
      return;
    }
    setStep(2);
  };

  // Step 2 -> 3 gate: the headline figures need a planned down payment, a
  // rate and an amortization. Without them Step 3 is a wall of "Unknown",
  // so the flow asks for them here, with the field focused, instead.
  const goStep3 = () => {
    setStepError('');
    if (draft.plannedDownCents === null && draft.plannedDownPct === null) {
      setStepError('Add your planned total down payment (dollars or %) — the cash and mortgage figures need it. Deposits you have already paid count toward it.');
      document.getElementById('fin-down-cents')?.focus();
      return;
    }
    if (draft.ratePct === null) {
      setStepError('Add your rate assumption — the monthly mortgage figure needs it. It is an illustrative planning figure, never a live offer.');
      document.getElementById('fin-rate')?.focus();
      return;
    }
    if (draft.amortYears === null) {
      setStepError('Add the amortization period (years) — the monthly mortgage figure needs it.');
      document.getElementById('fin-amort')?.focus();
      return;
    }
    setStep(3);
  };

  // Inline "what's missing → add it" actions for Step 3. Each action jumps
  // to the step that owns the input and focuses the field. Step 2 detail
  // fields live behind the optional toggle, so jumping there opens it.
  const jumpTo = (stepNum: number, fieldId: string) => () => {
    if (stepNum === 2) setShowDetails(true);
    setStep(stepNum);
    window.setTimeout(() => document.getElementById(fieldId)?.focus(), 60);
  };

  /** "Ask Nidhi" path from the monthly-Unknown card: reveal the optional
   *  introduction on the results screen and scroll to it. */
  const askNidhi = () => {
    setShowIntro(true);
    window.setTimeout(() => document.getElementById('fin-intro')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };
  const missingActions: { match: string; label: string; onClick: () => void }[] = [
    { match: 'planned down payment', label: 'Add planned down payment', onClick: jumpTo(2, 'fin-down-cents') },
    { match: 'mortgage rate', label: 'Add rate assumption', onClick: jumpTo(2, 'fin-rate') },
    { match: 'amortization period', label: 'Add amortization', onClick: jumpTo(2, 'fin-amort') },
    { match: 'funds balance', label: 'Add funds balance', onClick: jumpTo(2, 'fin-funds') },
    { match: 'monthly property tax', label: 'Add property tax', onClick: jumpTo(2, 'fin-tax') },
    { match: 'monthly condo fees', label: 'Add condo fees', onClick: jumpTo(2, 'fin-condo') },
    { match: 'monthly utilities', label: 'Add utilities', onClick: jumpTo(2, 'fin-util') },
    { match: 'monthly insurance', label: 'Add insurance', onClick: jumpTo(2, 'fin-ins') },
    { match: 'other monthly costs', label: 'Add other monthly costs', onClick: jumpTo(2, 'fin-other-mo') },
    { match: 'deposit schedule', label: 'Pick your collection', onClick: jumpTo(1, 'fin-collection-first') },
    { match: 'deposit amount', label: 'Pick your collection', onClick: jumpTo(1, 'fin-collection-first') },
    { match: 'deposit due date', label: 'Pick your collection', onClick: jumpTo(1, 'fin-collection-first') },
    { match: 'price', label: 'Enter a price', onClick: jumpTo(1, 'fin-price') },
  ];

  const savePlan = async () => {
    setSaveNote('');
    if (!signedIn) {
      setSaveNote('Sign in to save this plan to your account — your draft stays on this device meanwhile and is restored after sign-in.');
      return;
    }
    setSaving(true);
    try {
      const isDuplicate = !!draft.savedPlanId && draft.snapshotHash !== hash;
      const { plan, deduped } = await savePlanToApi(
        { ...draft, snapshotHash: hash, calculatedAt: result.calculatedAt },
        result,
        hash,
        { duplicate: isDuplicate },
      );
      setDraft((d) => ({ ...d, savedPlanId: plan.id, snapshotHash: hash, calculatedAt: result.calculatedAt }));
      setSaveNote(
        deduped
          ? 'This exact plan is already saved — no duplicate was created.'
          : isDuplicate
            ? `Saved as a copy (“${plan.name}”) — your earlier plan was left untouched.`
            : `Plan saved as “${plan.name}”.`,
      );
      logFinanceEvent('finance_plan_saved', {
        surface: 'test-my-purchase',
        pilot: draft.projectId ? isPilotProject(draft.projectId) : undefined,
        completeness: result.completeness.status,
        engineVersion: ENGINE_VERSION,
      });
    } catch (err) {
      setSaveNote(err instanceof Error ? err.message : 'Could not save the plan — please try again.');
    } finally {
      setSaving(false);
    }
  };

  const downloadReport = () => {
    downloadTextFile(
      `findle-purchase-plan-${(draft.projectTitle || 'plan').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`,
      buildPlanReport(draft, result, shield),
      'text/markdown',
      { bom: true },
    );
    logFinanceEvent('planning_report_downloaded', {
      surface: 'test-my-purchase',
      completeness: result.completeness.status,
      engineVersion: ENGINE_VERSION,
    });
  };

  const downloadIcs = () => {
    const ics = buildDepositIcs(result, draft.projectTitle || 'Findle project');
    if (!ics) return;
    downloadTextFile('findle-deposit-calendar.ics', ics, 'text/calendar');
    logFinanceEvent('planning_report_downloaded', {
      surface: 'test-my-purchase',
      completeness: result.completeness.status,
      engineVersion: ENGINE_VERSION,
    });
  };

  const hasDatedDeposits = result.milestones.some((m) => m.dueDate && m.amountCents !== null && !m.paid);
  const depositTotal = result.depositTotalCents;
  // Phase 3 (item 7): a published fixed total on a no-exact-price
  // project (Rolling Woods) — the engine total is null only because no
  // price exists to build milestones against; the parsed plan's own
  // published total is shown instead, labelled as a total with no
  // instalment breakdown. Display-only; cash totals are unchanged.
  const publishedTotalOnly = singleSchedulePublishedTotal(
    draft.depositPlans,
    depositTotal,
    result.depositAlternativePlans,
  );

  // Sign-up CTA (Issue 1, Nov 10, 2026 — Sam's direction): after filling
  // the whole plan nobody goes back to the hub to sign in, so the plan
  // page's exit button is a sign-up CTA instead. It returns here after
  // account creation (?mode=signup&next=…); the guest draft lives in
  // localStorage and is restored on return (readDraft() on mount).
  const signUpHref = `/sign-in?mode=signup&next=${encodeURIComponent(
    `/finance/test-my-purchase${projectParam ? `?project=${projectParam}` : ''}`,
  )}`;

  return (
    <div className="space-y-6">
      {/* Progress — one path, three steps, with the current step named. */}
      <div aria-label="Progress">
        <div className="flex items-baseline justify-between gap-3 mb-2">
          <p className="text-[14px] font-bold text-[#101828]">
            Step {step} of 3 — {STEPS[step - 1]}
          </p>
          <p className="text-[12px] text-[#667085]">
            {step === 1 ? 'Pick the project and home type.' : step === 2 ? 'Three questions, then your numbers.' : 'Your answer, in plain words.'}
          </p>
        </div>
        <ol className="flex gap-2" aria-label="Progress">
          {STEPS.map((label, i) => {
            const n = i + 1;
            return (
              <li key={label} className="flex-1">
                <button
                  type="button"
                  onClick={() => {
                    if (n === 1 || (n === 2 && draft.projectId) || (n === 3 && draft.priceCents !== null)) setStep(n);
                  }}
                  aria-current={step === n ? 'step' : undefined}
                  className={`w-full h-2 rounded-full transition-colors ${
                    n < step ? 'bg-[#42E5F7]' : n === step ? 'bg-[#42E5F7]' : 'bg-[#E5E7EB]'
                  }`}
                  aria-label={`Step ${n} of 3: ${label}`}
                />
              </li>
            );
          })}
        </ol>
      </div>

      {draft.projectId && (
        <GuidedSummary draft={draft} result={result} onEditNumbers={() => setStep(2)} />
      )}

      {prefillLoading && <p className="text-[14px] text-[#667085]">Loading the project…</p>}
      {prefillError && <p className="text-[14px] text-[#DC2626]" role="alert">{prefillError}</p>}

      {/* ── Step 1: property ─────────────────────────────────────────── */}
      {step === 1 && (
        <div className="space-y-4">
          <Section title="Choose a project">
            <p className="text-[14px] text-[#475467] leading-relaxed">
Published deposits shown where available. Missing figures stay unknown.
            </p>
            <div className="flex flex-wrap gap-2">
              {PILOT_PROJECT_META.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => pickPilot(p.id)}
                  aria-pressed={draft.projectId === p.id}
                  className={`px-3.5 py-2 rounded-full text-[13px] font-semibold border transition-colors ${
                    draft.projectId === p.id
                      ? 'bg-[#42E5F7] text-[#060D36] border-[#42E5F7]'
                      : 'bg-white text-[#475467] border-[#E5E7EB] hover:border-[#42E5F7]'
                  }`}
                >
                  {p.title} · {p.city}
                </button>
              ))}
            </div>
            <div className="relative">
              <label htmlFor="fin-search" className="block text-[13px] font-semibold text-[#475467] mb-1.5">
                Or search any project
              </label>
              <input
                id="fin-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Project name, city or builder…"
                className="w-full bg-white border border-[#E5E7EB] rounded-full px-5 py-3 text-[15px] text-[#101828] outline-none focus:border-[#42E5F7]"
              />
              {searching && <span className="absolute right-5 top-11 text-[12px] text-[#667085]">Searching…</span>}
              {searchResults.length > 0 && (
                <ul className="absolute z-20 left-0 right-0 mt-2 bg-white border border-[#E5E7EB] rounded-2xl shadow-lg overflow-hidden">
                  {searchResults.map((r) => (
                    <li key={r.id}>
                      <button type="button" onClick={() => pickSearchResult(r.id)} className="w-full text-left px-5 py-3 hover:bg-[#ECFEFF]">
                        <span className="block text-[14px] font-bold text-[#101828]">{r.title}</span>
                        <span className="block text-[12px] text-[#667085]">
                          {r.developer || 'Builder not stated'}{r.city ? ` · ${r.city}` : ''}{r.price_text ? ` · ${r.price_text}` : ''}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {draft.projectId && (
              <div className="rounded-2xl bg-white border border-[#E5E7EB] p-4 text-[14px]">
                <strong>{draft.projectTitle}</strong>
                {draft.city ? ` — ${draft.city}` : ''}
                {prefill?.unit && (
                  <span className="block text-[13px] text-[#101828] mt-1">
                    Unit: {prefill.unit.label}
                    {prefill.unit.priceCents !== null
                      ? ` — ${formatCentsCAD(prefill.unit.priceCents)} (${BASIS_LABELS[prefill.unit.priceBasis] ?? 'basis not published'})`
                      : ' — price not published'}
                  </span>
                )}
                {prefill && (
                  <span className="block text-[13px] text-[#667085] mt-1">
                    {priceVerificationLabel({ exactPricePublished: prefill.priceVerified })}
                    {prefill.pilotNote ? ` ${prefill.pilotNote}` : ''}
                  </span>
                )}
                <Link href={prefill ? projectUrl(prefill) : `/directory/${draft.projectId}`} className="text-[13px] font-bold text-[#101828] underline underline-offset-2">
                  View project →
                </Link>
              </div>
            )}
            {showPriceOffer && priceOffer && (
              <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-4 text-[14px]" role="note">
                <p className="font-bold text-[#101828]">The listing price has changed since you saved this plan.</p>
                <p className="text-[#475467] mt-1 leading-relaxed">
                  Your plan still uses {formatCentsCAD(priceOffer.fromCents)}. The current listing price is{' '}
                  {formatCentsCAD(priceOffer.toCents)}. Your price, collection, rate and all other inputs stay
                  exactly as you left them unless you accept the update.
                </p>
                <div className="flex flex-wrap gap-2 mt-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (!prefill) return;
                      setDraft((d) => applyListingPriceUpdate(d, prefill));
                      setDismissedPriceOffer(null);
                    }}
                    className="rounded-full bg-[#42E5F7] px-5 py-2 text-[13px] font-bold text-[#060D36] hover:bg-[#35D3E6] transition-colors"
                  >
                    Update my price to {formatCentsCAD(priceOffer.toCents)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDismissedPriceOffer(priceOffer.toCents)}
                    className="rounded-full border border-[#42E5F7] px-5 py-2 text-[13px] font-bold text-[#101828] hover:bg-[#42E5F7] hover:text-[#060D36] transition-colors"
                  >
                    Keep my price
                  </button>
                </div>
              </div>
            )}
          </Section>

          {draft.projectId && (
            <>
              <Section title="Price">
                {unitsForProject.length > 0 && (
                  <SelectField
                    id="fin-verified-unit"
                    label="Verified unit / floor plan"
                    value={selectedUnitId}
                    onChange={swapUnit}
                    options={[
                      { value: '', label: `Project starting price${prefill?.priceCents !== null && prefill?.priceCents !== undefined ? ` — ${formatCentsCAD(prefill.priceCents)}` : ''}` },
                      ...unitsForProject.map((u) => ({
                        value: u.id,
                        label: `${u.label}${u.priceCents !== null ? ` — ${formatCentsCAD(u.priceCents)}` : ' — price not published'}`,
                      })),
                    ]}
                  />
                )}
                <div className="grid sm:grid-cols-2 gap-4">
                  <MoneyInput
                    id="fin-price"
                    label="Price ($)"
                    cents={draft.priceCents}
                    onChange={(c) => {
                      set('priceCents', c);
                      set('priceSource', 'buyer-estimate');
                    }}
                    hint={draft.priceText ? `As listed: ${draft.priceText}` : 'No price published — your estimate.'}
                  />
                  <SelectField
                    id="fin-price-source"
                    label="Price basis shown"
                    value={draft.priceSource}
                    onChange={(v) => set('priceSource', v as PriceSource)}
                    options={[
                      { value: 'starting-price', label: PRICE_SOURCE_LABELS['starting-price'] },
                      { value: 'selected-unit', label: PRICE_SOURCE_LABELS['selected-unit'] },
                      { value: 'buyer-estimate', label: PRICE_SOURCE_LABELS['buyer-estimate'] },
                    ]}
                  />
                </div>
                {isRangeOrFromPrice(draft.priceText) && (
                  <p className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm px-4 py-3 text-[13px] text-[#101828] leading-relaxed" role="note">
                    Listed as “{draft.priceText}” — the lowest starting price across collections,
                    not one unit&apos;s price. If you are buying a different collection, enter its
                    price above (or keep this as your working estimate) and pick the collection
                    under “Verified deposit milestones” below.
                  </p>
                )}
                {draft.selectedDepositPlan && draft.priceSource === 'starting-price' && (
                  <p className="type-spec text-[13px] text-[#475467] leading-relaxed">
                    You picked {draft.selectedDepositPlan} — confirm the price above matches that
                    collection, or enter its price.
                  </p>
                )}
                <div className="grid sm:grid-cols-2 gap-4">
                  <SelectField
                    id="fin-price-basis"
                    label="HST basis"
                    value={draft.priceBasis}
                    onChange={(v) => set('priceBasis', v as PriceBasis)}
                    options={(Object.keys(BASIS_LABELS) as PriceBasis[]).map((b) => ({ value: b, label: BASIS_LABELS[b] }))}
                  />
                  <TextField
                    id="fin-unit"
                    label="Unit / model (where verified data exists)"
                    value={draft.unitLabel}
                    onChange={(v) => set('unitLabel', v)}
                    placeholder="e.g. 38' Legacy, Lot 12"
                    hint="No per-unit pricing is published for most projects — enter the unit you are considering."
                  />
                </div>
                <div className="grid sm:grid-cols-3 gap-4">
                  <TextField id="fin-municipality" label="Municipality" value={draft.city} onChange={(v) => set('city', v)} placeholder="Brampton" />
                  <TextField id="fin-prop-type" label="Property type" value={draft.propertyType} onChange={(v) => set('propertyType', v)} placeholder="Townhouse, detached, condo…" />
                  <SelectField
                    id="fin-intent"
                    label="Intended use"
                    value={draft.intent}
                    onChange={(v) => set('intent', v as FinanceDraft['intent'])}
                    options={[
                      { value: 'END_USER', label: 'Primary residence' },
                      { value: 'INVESTOR', label: 'Rental / investment' },
                    ]}
                  />
                </div>
                <p className="type-spec text-[12px] text-[#667085]">Province: Ontario. All figures are planning estimates, not offers.</p>
              </Section>

              <Section title="Dates">
                <div className="grid sm:grid-cols-2 gap-4">
                  <TextField id="fin-occ-date" label="Occupancy date" type="date" value={draft.occupancyDate} onChange={(v) => set('occupancyDate', v)} hint={draft.occupancySource || 'Not published — enter the date the builder gave you, or leave blank.'} />
                  <SelectField
                    id="fin-occ-status"
                    label="Occupancy date certainty"
                    value={draft.occupancyStatus}
                    onChange={(v) => set('occupancyStatus', v as DateStatus)}
                    options={[
                      { value: 'confirmed', label: 'Confirmed' },
                      { value: 'estimated', label: 'Estimated' },
                      { value: 'unknown', label: 'Unknown' },
                    ]}
                  />
                  <TextField id="fin-close-date" label="Final closing date" type="date" value={draft.finalClosingDate} onChange={(v) => set('finalClosingDate', v)} hint={draft.closingSource || 'Not published — enter the date the builder gave you, or leave blank.'} />
                  <SelectField
                    id="fin-close-status"
                    label="Final closing date certainty"
                    value={draft.closingStatus}
                    onChange={(v) => set('closingStatus', v as DateStatus)}
                    options={[
                      { value: 'confirmed', label: 'Confirmed' },
                      { value: 'estimated', label: 'Estimated' },
                      { value: 'unknown', label: 'Unknown' },
                    ]}
                  />
                </div>
                <TextField
                  id="fin-start-date"
                  label="Deposit schedule start date (signing date)"
                  type="date"
                  value={draft.startDate}
                  onChange={(v) => set('startDate', v)}
                  hint="Day-offset deposits (e.g. “30 days”) are dated from this day. Leave blank and they stay undated — dates are never invented."
                />
              </Section>

              <Section title="Verified deposit milestones">
                {draft.depositPlans.length === 0 ? (
                  <p className="text-[14px] text-[#475467]">
                    Deposit structure: <span className="italic text-[#667085]">Not published</span> for this
                    project. No deposit is counted in the cash totals — enter deposits you have been quoted
                    in Step 2 as paid deposits, or ask the builder for the schedule.
                  </p>
                ) : result.depositAlternativePlans ? (
                  <div>
                    <p className="text-[14px] text-[#475467] mb-3 leading-relaxed">
                      This project publishes a different deposit schedule for each collection.
                      Each total below is for <strong>one</strong> collection — they are alternatives,
                      not parts of one purchase, so no combined total is shown. Pick yours to apply
                      its schedule.
                    </p>
                    <div role="radiogroup" aria-label="Which collection are you buying?" className="space-y-2">
                      {result.depositPerPlanTotals.map((p, i) => (
                        <label
                          key={p.label}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 cursor-pointer text-[14px] transition-colors ${
                            draft.selectedDepositPlan === p.label
                              ? 'border-[#42E5F7] bg-white'
                              : 'border-[#E5E7EB] bg-white hover:border-[#42E5F7]'
                          }`}
                        >
                          <span className="flex items-center gap-2 text-[#101828]">
                            <input
                              type="radio"
                              id={i === 0 ? 'fin-collection-first' : undefined}
                              name="fin-collection"
                              checked={draft.selectedDepositPlan === p.label}
                              onChange={() => set('selectedDepositPlan', p.label)}
                              className="w-4 h-4 accent-[#42E5F7]"
                            />
                            <span className="font-semibold">{p.label}</span>
                          </span>
                          <span className="font-semibold text-[#101828]">
                            {p.totalCents !== null ? formatCentsCAD(p.totalCents) : 'Amount not published'}
                          </span>
                        </label>
                      ))}
                    </div>
                    {draft.selectedDepositPlan && result.milestones.length > 0 && (
                      <div className="mt-4">
                        <p className="text-[14px] text-[#475467] mb-3">
                          Deposit total for {draft.selectedDepositPlan}:{' '}
                          <strong>{result.depositTotalCents !== null ? formatCentsCAD(result.depositTotalCents) : 'Not published — a milestone amount is unknown'}</strong>
                        </p>
                        <ul className="space-y-2 text-[14px]">
                          {result.milestones.map((m, i) => (
                            <li key={i} className="flex flex-wrap justify-between gap-2 border-b border-[#E5E7EB] pb-2 last:border-0">
                              <span className="text-[#475467]">{m.label} — {m.dueLabel}{m.dueDate ? ` (${m.dueDate})` : ''}</span>
                              <span className="font-semibold">{m.amountCents !== null ? formatCentsCAD(m.amountCents) : 'Not published'}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {!draft.selectedDepositPlan && (
                      <p className="type-spec text-[13px] text-[#667085] mt-3">
                        No deposit is counted in the cash totals until you pick a collection.
                      </p>
                    )}
                    {prefill?.depositPayee && (
                      <p className="type-spec text-[12px] text-[#667085] mt-3">Cheques payable to: {prefill.depositPayee}</p>
                    )}
                  </div>
                ) : (
                  <div>
                    <p className="text-[14px] text-[#475467] mb-3">
                      Deposit total (published schedule):{' '}
                      <strong>
                        {depositTotal !== null
                          ? formatCentsCAD(depositTotal)
                          : publishedTotalOnly
                            ? `${formatCentsCAD(publishedTotalOnly.cents)} (published total — no instalment breakdown on file)`
                            : 'Not published — a milestone amount is unknown'}
                      </strong>
                    </p>
                    <ul className="space-y-2 text-[14px]">
                      {result.milestones.map((m, i) => (
                        <li key={i} className="flex flex-wrap justify-between gap-2 border-b border-[#E5E7EB] pb-2 last:border-0">
                          <span className="text-[#475467]">{m.label} — {m.dueLabel}{m.dueDate ? ` (${m.dueDate})` : ''}</span>
                          <span className="font-semibold">{m.amountCents !== null ? formatCentsCAD(m.amountCents) : 'Not published'}</span>
                        </li>
                      ))}
                      {result.milestones.length === 0 && publishedTotalOnly && (
                        <li className="flex flex-wrap justify-between gap-2 border-b border-[#E5E7EB] pb-2 last:border-0">
                          <span className="text-[#475467]">
                            Deposit — As published{publishedTotalOnly.summary ? ` (${publishedTotalOnly.summary})` : ''}
                          </span>
                          <span className="font-semibold">{formatCentsCAD(publishedTotalOnly.cents)}</span>
                        </li>
                      )}
                    </ul>
                    {prefill?.depositPayee && (
                      <p className="type-spec text-[12px] text-[#667085] mt-3">Cheques payable to: {prefill.depositPayee}</p>
                    )}
                  </div>
                )}
              </Section>

              <Section title="Incentives & known closing adjustments">
                {draft.incentives.length === 0 ? (
                  <p className="text-[14px] text-[#667085]">No incentives on file for this project. Only confirmed incentives ever count as cash — conditional or expired ones never do.</p>
                ) : (
                  <ul className="space-y-2 text-[14px]">
                    {draft.incentives.map((inc, i) => (
                      <li key={i} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-2 last:border-0">
                        <span className="text-[#475467]">{inc.label}</span>
                        <span className="text-[13px] font-semibold">{inc.status === 'confirmed' && inc.amountCents !== null ? formatCentsCAD(inc.amountCents) : `Status: ${inc.status} — not counted as cash`}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="type-spec text-[12px] text-[#667085] leading-relaxed">
                  Incentive amounts and closing adjustments are shown as sourced. Government HST relief is
                  not a builder incentive and is handled separately by the engine.
                </p>
              </Section>
            </>
          )}

          {stepError && <p className="text-[13px] text-red-600" role="alert">{stepError}</p>}
          <div className="flex justify-start">
            <button type="button" onClick={goStep2} className="px-7 py-3 rounded-full bg-[#42E5F7] text-[#060D36] text-[14px] font-bold hover:bg-[#35D3E6] transition-colors">
              Continue to your plan →
            </button>
          </div>
        </div>
      )}

      {/* ── Step 2: your numbers ─────────────────────────────────────── */}
      {step === 2 && (
        <div className="space-y-4">
          <Section title="Your down payment">
            <div>
              <label htmlFor="fin-down-slider" className="block text-[13px] font-semibold text-[#475467] mb-1.5">
                How much will you put down?
              </label>
              <input
                id="fin-down-slider"
                type="range"
                min={5}
                max={50}
                step={1}
                value={sliderPct}
                onChange={(e) => {
                  const pct = Number(e.target.value);
                  set('plannedDownPct', pct);
                  set('plannedDownCents', downPaymentCentsFromPct(draft.priceCents, pct));
                }}
                className="w-full accent-[#42E5F7]"
                aria-describedby="fin-down-live"
              />
              <p id="fin-down-live" className="text-[15px] font-bold text-[#101828] mt-1" aria-live="polite">
                {draft.plannedDownCents !== null && draft.priceCents !== null
                  ? `${formatCentsCAD(draft.plannedDownCents)} · ${sliderPct}% of ${formatCentsCAD(draft.priceCents)}`
                  : 'Not set yet — move the slider or enter an amount below.'}
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <MoneyInput
                id="fin-down-cents"
                label="Planned total down payment ($)"
                cents={draft.plannedDownCents}
                onChange={(c) => {
                  set('plannedDownCents', c);
                  set('plannedDownPct', downPaymentPctFromCents(draft.priceCents, c));
                }}
                hint="Includes deposits already credited — deposits are part of the down payment, never added on top."
              />
              <PctInput
                id="fin-down-pct"
                label="Or as a percentage (%)"
                value={draft.plannedDownPct}
                onChange={(v) => {
                  set('plannedDownPct', v);
                  set('plannedDownCents', downPaymentCentsFromPct(draft.priceCents, v));
                }}
                placeholder="e.g. 20"
                hint="Move the slider, or type an exact amount — all three stay in sync."
              />
            </div>
            <label className="flex items-center gap-2 text-[14px] text-[#475467]">
              <input type="checkbox" checked={draft.firstTimeBuyer} onChange={(e) => set('firstTimeBuyer', e.target.checked)} className="w-4 h-4 accent-[#42E5F7]" />
              First-time buyer (Ontario land transfer tax rebate, up to $4,000)
            </label>
            {result.totalPurchaseCashCents !== null && (
              <p className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm px-4 py-3 text-[14px] text-[#101828] leading-relaxed" aria-live="polite">
                With this down payment, you need about {formatWholeDollars(result.totalPurchaseCashCents)} in cash before the keys
                {result.monthlyOwnership.mortgageCents !== null
                  ? ` and about ${formatWholeDollars(result.monthlyOwnership.mortgageCents)} a month for the mortgage.`
                  : ' — add your rate below to see the monthly figure.'}
              </p>
            )}
          </Section>

          <Section title="Rate & term (assumptions)">
            <div className="grid sm:grid-cols-2 gap-4">
              <PctInput
                id="fin-rate"
                label="Rate assumption (%)"
                value={draft.ratePct}
                onChange={(v) => set('ratePct', v)}
                placeholder={`e.g. ${EXAMPLE_RATE_PCT}`}
                hint={`Seeded with the ${EXAMPLE_RATE_PCT}% example rate when a project is preselected — editable, not a live rate or lender quote. Replace it with the rate your lender quoted.`}
              />
              <PctInput
                id="fin-amort"
                label="Amortization (years)"
                value={draft.amortYears}
                onChange={(v) => set('amortYears', v !== null ? Math.floor(v) : null)}
                placeholder="e.g. 25"
                hint="25 years is the standard choice — change it if your plan differs."
              />
            </div>
            <p className="type-spec text-[12px] text-[#667085] leading-relaxed">
              Monthly payment uses Canadian semi-annual compounding. Your rate and
              term are planning assumptions — never a live offer, rate hold or approval.
            </p>
          </Section>

          <div>
            <button
              type="button"
              onClick={() => setShowDetails((v) => !v)}
              aria-expanded={showDetails}
              className="rounded-full border border-[#42E5F7] px-5 py-2.5 text-[13px] font-bold text-[#101828] hover:bg-[#42E5F7] hover:text-[#060D36] transition-colors"
            >
              {showDetails ? 'Hide extra detail ↑' : 'Add more detail — optional ↓'}
            </button>
            <p className="type-spec text-[12px] text-[#667085] mt-2 leading-relaxed">
              Your funds, monthly costs and closing adjustments — only if you want a fuller picture.
              Everything here is optional; skipping it never invents a figure.
            </p>
          </div>

          {showDetails && (
            <div className="space-y-4">
              <Section title="Your funds">
                <div className="grid sm:grid-cols-2 gap-4">
                  <MoneyInput id="fin-funds" label="Liquid funds available ($)" cents={draft.fundsCents} onChange={(c) => set('fundsCents', c)} hint="Cash you can put toward this purchase — not including your emergency reserve." />
                  <TextField id="fin-funds-date" label="Balance date" type="date" value={draft.fundsDate} onChange={(v) => set('fundsDate', v)} hint="The date this balance was measured. The cash ledger is built from this date." />
                </div>
                <div>
                  <h3 className="font-semibold text-[14px] text-[#101828] mb-2">Deposits already paid</h3>
                  {draft.paidDeposits.length === 0 && (
                    <p className="text-[13px] text-[#667085] mb-2">None yet — add any deposits you have already paid.</p>
                  )}
                  {draft.paidDeposits.map((p, i) => (
                    <div key={i} className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end mb-2">
                      <MoneyInput
                        id={`fin-paid-${i}`}
                        label="Amount ($)"
                        cents={p.amountCents}
                        onChange={(c) =>
                          set('paidDeposits', draft.paidDeposits.map((x, j) => (j === i ? { ...x, amountCents: c ?? 0 } : x)))
                        }
                      />
                      <TextField
                        id={`fin-paid-date-${i}`}
                        label="Date paid"
                        type="date"
                        value={p.date ?? ''}
                        onChange={(v) => set('paidDeposits', draft.paidDeposits.map((x, j) => (j === i ? { ...x, date: v || null } : x)))}
                      />
                      <label className="flex items-center gap-2 text-[13px] text-[#475467] pb-2.5">
                        <input
                          type="checkbox"
                          checked={p.deductedFromFunds}
                          onChange={(e) => set('paidDeposits', draft.paidDeposits.map((x, j) => (j === i ? { ...x, deductedFromFunds: e.target.checked } : x)))}
                          className="w-4 h-4 accent-[#42E5F7]"
                        />
                        Already deducted from stated funds
                      </label>
                      <button type="button" onClick={() => set('paidDeposits', draft.paidDeposits.filter((_, j) => j !== i))} className="text-[13px] text-[#667085] hover:text-[#DC2626] underline underline-offset-2 pb-2.5 text-left">
                        Remove
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => set('paidDeposits', [...draft.paidDeposits, { amountCents: 0, date: null, deductedFromFunds: false, label: 'Deposit paid' }])}
                    className="rounded-full border border-[#42E5F7] px-4 py-2 text-[13px] font-bold text-[#101828] hover:bg-[#42E5F7] hover:text-[#060D36] transition-colors"
                  >
                    + Add a paid deposit
                  </button>
                </div>
                <div className="grid sm:grid-cols-3 gap-4">
                  <MoneyInput id="fin-contrib" label="Monthly contribution ($/mo, optional)" cents={draft.monthlyContributionCents} onChange={(c) => set('monthlyContributionCents', c)} hint="Extra savings you plan to set aside each month before closing." />
                  <MoneyInput id="fin-reserve" label="Emergency reserve ($, untouched)" cents={draft.reserveCents} onChange={(c) => set('reserveCents', c)} hint="Earmarked and NEVER counted as spendable funds." />
                  <MoneyInput id="fin-comfort" label="Comfortable monthly budget ($, optional)" cents={draft.comfortableMonthlyCents} onChange={(c) => set('comfortableMonthlyCents', c)} hint="What you are comfortable paying each month. Shown beside the estimate — never a verdict." />
                </div>
              </Section>

              <Section title="Monthly ownership costs">
                <div className="grid sm:grid-cols-2 gap-4">
                  <MoneyInput id="fin-tax" label="Property tax ($/mo)" cents={draft.monthlyTaxCents} onChange={(c) => set('monthlyTaxCents', c)} />
                  <MoneyInput id="fin-condo" label="Condo / shared-ownership (POTL) fees ($/mo)" cents={draft.monthlyCondoFeesCents} onChange={(c) => set('monthlyCondoFeesCents', c)} hint="Enter $0 only if the home genuinely has no fees — otherwise leave blank and it shows as unknown." />
                  <MoneyInput id="fin-util" label="Utilities ($/mo)" cents={draft.monthlyUtilitiesCents} onChange={(c) => set('monthlyUtilitiesCents', c)} />
                  <MoneyInput id="fin-ins" label="Insurance ($/mo)" cents={draft.monthlyInsuranceCents} onChange={(c) => set('monthlyInsuranceCents', c)} />
                  <MoneyInput id="fin-other-mo" label="Other monthly costs ($/mo)" cents={draft.monthlyOtherCents} onChange={(c) => set('monthlyOtherCents', c)} />
                </div>
                <p className="type-spec text-[12px] text-[#667085]">Anything left blank stays unknown — the monthly total is shown as incomplete, never as a partial sum.</p>
              </Section>

              <Section title="Closing adjustments">
                <div className="grid sm:grid-cols-2 gap-4">
                  <MoneyInput id="fin-legal" label="Legal & disbursements ($)" cents={draft.legalCents} onChange={(c) => set('legalCents', c)} hint="Not provided: the standard $2,000 estimate is used and labelled as an assumption." />
                  <MoneyInput id="fin-dev" label="Development charges ($)" cents={draft.devChargesCents} onChange={(c) => set('devChargesCents', c)} hint="Not provided: counted as $0 with an explicit warning — confirm the capped amount with the builder." />
                  <MoneyInput id="fin-other-close" label="Other closing adjustments ($)" cents={draft.otherClosingCents} onChange={(c) => set('otherClosingCents', c)} />
                  <MoneyInput id="fin-credits" label="Credits ($)" cents={draft.closingCreditsCents} onChange={(c) => set('closingCreditsCents', c)} />
                  <MoneyInput
                    id="fin-municipal-ltt"
                    label="Toronto municipal land transfer tax ($)"
                    cents={draft.municipalLttCents}
                    onChange={(c) => set('municipalLttCents', c)}
                    hint="Toronto only — leave blank otherwise. The City has its own first-time buyer rebate rules; this figure is the tax before any City rebate."
                  />
                </div>
                {draft.city.trim().toLowerCase() === 'toronto' && draft.priceCents !== null && (
                  <button
                    type="button"
                    onClick={() => set('municipalLttCents', torontoLandTransferTaxCents(draft.priceCents as number))}
                    className="mt-3 rounded-full border border-[#42E5F7] px-4 py-2 text-[13px] font-bold text-[#101828] hover:bg-[#42E5F7] hover:text-[#060D36] transition-colors"
                  >
                    Calculate Toronto tax from the price ({formatCentsCAD(torontoLandTransferTaxCents(draft.priceCents))})
                  </button>
                )}
              </Section>

              <Section title="Payment frequency">
                <SelectField
                  id="fin-freq"
                  label="Payment frequency"
                  value={draft.paymentFrequency}
                  onChange={(v) => set('paymentFrequency', v as FinanceDraft['paymentFrequency'])}
                  options={[
                    { value: 'monthly', label: 'Monthly' },
                    { value: 'bi-weekly', label: 'Bi-weekly' },
                    { value: 'accelerated-bi-weekly', label: 'Accelerated bi-weekly' },
                  ]}
                />
                <p className="type-spec text-[12px] text-[#667085] leading-relaxed">
                  Bi-weekly / accelerated bi-weekly is a planning note only — the monthly figure is a monthly
                  payment; bi-weekly payments are not calculated here.
                </p>
              </Section>
            </div>
          )}

          {stepError && <p className="text-[13px] text-red-600" role="alert">{stepError}</p>}
          <div className="flex justify-between">
            <button type="button" onClick={() => setStep(1)} className="px-6 py-3 rounded-full border border-[#42E5F7] text-[14px] font-bold text-[#101828] hover:bg-[#42E5F7] hover:text-[#060D36] transition-colors">
              ← Back
            </button>
            <button type="button" onClick={goStep3} className="px-7 py-3 rounded-full bg-[#42E5F7] text-[#060D36] text-[14px] font-bold hover:bg-[#35D3E6] transition-colors">
              See my numbers →
            </button>
          </div>
        </div>
      )}

      {/* ── Step 3: your answer ──────────────────────────────────────── */}
      {step === 3 && (
        <div className="space-y-4">
          {/* Verdict first — one headline in plain words, computed from the
           *  same engine figures as the breakdown below, never hardcoded. */}
          <div className="rounded-3xl bg-white border border-[#E5E7EB] p-5 sm:p-6 text-[#101828]" data-testid="verdict">
            <p className="text-[11px] tracking-[0.2em] uppercase text-[#0E7490] font-bold mb-2">Your answer</p>
            <p className="text-[22px] sm:text-[26px] font-bold leading-snug">{verdict.headline}</p>
            {verdict.subline && <p className="text-[14px] text-[#475467] mt-2 leading-relaxed">{verdict.subline}</p>}
            {/* F03: the headline cash figure is itself an affected total —
              a material cost unknown (blank dev charges / other
              adjustments / Toronto MLTT / unknown price basis) makes it an
              incomplete estimate, so the label sits beside the headline,
              not only on the cards below. */}
            {result.incompleteTotal && (
              <p className="mt-3 inline-block rounded-full bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-1 text-[11px] font-bold text-[#92400E]">
                Incomplete estimate — excludes: {result.incompleteCostReasons.join('; ')}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-[#E5E7EB] bg-white shadow-sm p-5">
            <h2 className="font-bold text-[17px] text-[#101828]">{draft.projectTitle || 'Your purchase plan'}</h2>
            <p className="type-spec text-[13px] text-[#667085] mt-1">
              {draft.priceCents !== null ? formatCentsCAD(draft.priceCents) : 'No price'} · {PRICE_SOURCE_LABELS[draft.priceSource]} · {BASIS_LABELS[draft.priceBasis]}
              {draft.comfortableMonthlyCents !== null && result.monthlyOwnership.totalCents !== null && (
                <span className="block mt-1">
                  Your comfortable monthly budget: {formatCentsCAD(draft.comfortableMonthlyCents)} vs estimated{' '}
                  {formatCentsCAD(result.monthlyOwnership.totalCents)} — compare, don&apos;t conclude: this is a
                  planning estimate, not an affordability verdict.
                </span>
              )}
            </p>
            <div className="flex flex-wrap gap-2 mt-3">
              <button type="button" onClick={() => setStep(1)} className="rounded-full border border-[#E5E7EB] px-4 py-2 text-[13px] font-bold text-[#475467] hover:border-[#42E5F7]">Edit property</button>
              <button type="button" onClick={() => setStep(2)} className="rounded-full border border-[#E5E7EB] px-4 py-2 text-[13px] font-bold text-[#475467] hover:border-[#42E5F7]">Edit numbers</button>
            </div>
          </div>

          <FinanceResults result={result} missingActions={missingActions} onAskNidhi={askNidhi} mortgageNote={mortgageNote} shield={shield} />

          <section className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h2 className="font-bold text-[17px] text-[#101828]">Closing readiness</h2>
              <button
                type="button"
                onClick={() => {
                  const next = !showShield;
                  setShowShield(next);
                  if (next) {
                    logFinanceEvent('closing_readiness_viewed', {
                      surface: 'test-my-purchase',
                      completeness: result.completeness.status,
                      engineVersion: ENGINE_VERSION,
                    });
                  }
                }}
                aria-expanded={showShield}
                className="rounded-full bg-[#42E5F7] px-5 py-2.5 text-[13px] font-bold text-[#060D36] hover:bg-[#35D3E6] transition-colors"
              >
                {showShield ? 'Hide scenarios' : 'Review closing readiness →'}
              </button>
            </div>
            {showShield && (
              <div className="mt-4">
                <ClosingShieldView draft={draft} baseResult={result} surface="test-my-purchase" />
              </div>
            )}
          </section>

          {/* Optional introduction — AFTER the results, one tap, opt-in.
           *  Consent stays required, server-enforced, unchecked by default;
           *  the provider block + disclosure stay visible in the form. */}
          <section id="fin-intro" className="rounded-3xl border border-[#E5E7EB] bg-white shadow-sm p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="max-w-xl">
                <h2 className="font-bold text-[17px] text-[#101828]">Want Nidhi to check this for you?</h2>
                <p className="text-[14px] text-[#475467] mt-1 leading-relaxed">
                  Optional — the numbers above are yours either way. Nidhi Sharma, Mortgage Agent Level 2
                  (Mortgage Alliance, FSRA Brokerage Licence #10530), can review them against a
                  lender&apos;s current requirements.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIntro((v) => !v)}
                aria-expanded={showIntro}
                className="rounded-full bg-[#42E5F7] px-5 py-2.5 text-[13px] font-bold text-[#060D36] hover:bg-[#35D3E6] transition-colors"
              >
                {showIntro ? 'Hide the request ↑' : 'Ask Nidhi to review →'}
              </button>
            </div>
            {showIntro && (
              <div className="mt-4">
                <IntroductionRequestForm projectTitle={draft.projectTitle} projectId={draft.projectId} surface="test-my-purchase" />
                <p className="type-spec text-[12px] text-[#667085] mt-3">
                  Prefer the mortgage-services page?{' '}
                  <Link href="/finance/mortgages" className="font-semibold text-[#101828] underline underline-offset-2">
                    Findle Finance — mortgage services →
                  </Link>
                </p>
              </div>
            )}
          </section>

          <Section title="Keep or share your plan">
            <TextField
              id="fin-plan-name"
              label="Plan name"
              value={draft.planName}
              onChange={(v) => set('planName', v)}
              placeholder={`${draft.projectTitle || 'My'} purchase plan`}
            />
            <p className="text-[13px] text-[#475467] leading-relaxed">
              {signedIn
                ? 'Saving stores this plan on your account (via /api/finance/plans). A changed plan saves as a copy with a new name — your earlier plan is never silently replaced.'
                : 'You are browsing as a guest. Your draft is saved on this device; sign in to save it to your account and open it on any device. Signing in restores this draft.'}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={savePlan}
                disabled={saving}
                className="px-7 py-3 rounded-full bg-[#42E5F7] text-[#060D36] text-[14px] font-bold hover:bg-[#35D3E6] disabled:opacity-50 transition-colors"
              >
                {saving ? 'Saving…' : signedIn ? 'Save my plan' : 'Save my plan (sign-in required)'}
              </button>
              {!signedIn && (
                <Link href="/sign-in" className="rounded-full border border-[#42E5F7] px-6 py-3 text-[14px] font-bold text-[#101828] hover:bg-[#42E5F7] hover:text-[#060D36] transition-colors">
                  Sign in
                </Link>
              )}
            </div>
            {saveNote && <p className="text-[13px] text-[#101828]" role="status">{saveNote}</p>}
            <p className="type-spec text-[12px] text-[#667085]">Snapshot hash: {hash} · Engine v{ENGINE_VERSION} · Rules {result.rulesVersion}</p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href={draft.projectId ? `/tools/pre-construction-comparison?projects=c21-${draft.projectId}` : '/tools/pre-construction-comparison'}
                className="rounded-full bg-[#42E5F7] px-6 py-3 text-[#060D36] text-[14px] font-bold hover:bg-[#35D3E6] transition-colors"
              >
                Compare another project →
              </Link>
              <button type="button" onClick={downloadReport} className="rounded-full border border-[#42E5F7] px-6 py-3 text-[14px] font-bold text-[#101828] hover:bg-[#42E5F7] hover:text-[#060D36] transition-colors">
                Download my plan (.md)
              </button>
              <button
                type="button"
                onClick={downloadIcs}
                disabled={!hasDatedDeposits}
                title={hasDatedDeposits ? 'Download deposit dates as a calendar file' : 'No dated deposits — event-based milestones without dates are excluded, never invented'}
                className="rounded-full border border-[#42E5F7] px-6 py-3 text-[14px] font-bold text-[#101828] hover:bg-[#42E5F7] hover:text-[#060D36] transition-colors disabled:opacity-40"
              >
                Download deposit calendar (.ics)
              </button>
            </div>
            {!hasDatedDeposits && (
              <p className="type-spec text-[12px] text-[#667085]">
                No dated deposits to export — add a signing date in Step 1 so day-offset deposits resolve
                to calendar dates. Event-based milestones without dates are excluded, never invented.
              </p>
            )}
            <p className="type-spec text-[12px] text-[#667085] leading-relaxed">
              The report includes the project and price basis, your inputs, dated deposits, closing items,
              monthly breakdown, scenario differences, missing information, sources and timestamp.
            </p>
          </Section>

          <div className="flex justify-between">
            <button type="button" onClick={() => setStep(2)} className="px-6 py-3 rounded-full border border-[#42E5F7] text-[14px] font-bold text-[#101828] hover:bg-[#42E5F7] hover:text-[#060D36] transition-colors">
              ← Back
            </button>
            {signedIn ? (
              <Link href="/finance" className="px-7 py-3 rounded-full bg-[#42E5F7] text-[#060D36] text-[14px] font-bold hover:bg-[#35D3E6] transition-colors">
                Back to Finance hub
              </Link>
            ) : (
              <Link href={signUpHref} className="px-7 py-3 rounded-full bg-[#42E5F7] text-[#060D36] text-[14px] font-bold hover:bg-[#35D3E6] transition-colors">
                Create account to save this plan →
              </Link>
            )}
          </div>
        </div>
      )}

      <p className="type-spec text-[12px] text-[#667085] leading-relaxed max-w-3xl">
        Planning estimates only — not an offer, approval, affordability assessment or financial advice.
        Verify pricing, deposits, dates and incentives with the builder and a Findle Expert, and have a
        lawyer review the agreement before signing. Engine v{ENGINE_VERSION} · Rules {result.rulesVersion}.
        Sam Sharma Realty · Century 21 Property Zone Realty Inc., Brokerage.
      </p>
    </div>
  );
}
