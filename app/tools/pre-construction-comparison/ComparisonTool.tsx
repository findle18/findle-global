'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { projectUrl } from '../../../lib/project-url';
import { formatBeds, formatPrice, formatSqft } from '../../../lib/format';
import { placeholderLocalPath } from '../../../lib/placeholder';
import { projectImageAlt } from '../../../lib/project-image';
import { formatCentsCAD, parsePriceCents, parsePriceBasis, type PriceBasis } from '../../../lib/finance';
import {
  buildDepositMilestones,
  calculatePurchase,
  closingShield,
  ENGINE_VERSION,
  type PurchaseInput,
  type PurchaseResult,
} from '../../../lib/finance-engine';
import { parseDepositLines } from '../../../lib/deposits';
import { logFinanceEvent } from '../../../lib/finance-events';
import SafeImage from '../../components/SafeImage';

const MAX_COMPARE = 3;

// ---------------------------------------------------------------------------
// Source + last-checked notes for the top 20 verified projects (F02 log,
// Nov 5–6, 2026). Keyed by bare uuid. Everything else renders the
// "as listed" fallback — never a made-up source.
// ---------------------------------------------------------------------------
const VERIFIED_SOURCES: Record<string, string> = {
  'cb979544-f156-4be2-ab72-07b14750ae4e':
    'Caivan portal price lists, Oct 2026',
  '13e7a826-deb5-4886-aa8f-1291f6367b89':
    'Lakeview Homes price lists, Nov 3, 2026',
  'e48448b5-9708-4112-a3de-fb276723cd23':
    'Fieldgate price list, Oct 28, 2026',
  '61d5309c-0b19-416f-95bd-6bdce22c9d28':
    'Broker pages citing DiGreen Sept 2026 feature sheet — not builder-direct',
  '2f766731-3055-4591-848c-4eb262a6ba09':
    'Mattamy Homes site, checked Nov 6, 2026',
  'dfedf3af-a399-4818-877d-51eb7d042204':
    'Ballymore portal PDFs, Oct 13, 2026',
  '98c43e62-bd5a-4f2f-989c-84e377d9bfd3':
    'Hallett portal packages, Oct 2026',
  '3edf8641-ec7d-43f6-a03a-46c2cc252be8':
    'Empire price lists, Sep 14, 2026',
  '2f09688a-a685-4b81-a40b-447857fe5afa':
    'OPUS / Fairgate price list, Oct 25–29, 2026',
  'e71b8bad-9ea3-48f8-878b-ee29e3f03bd7':
    'Solmar price list, Oct 28, 2026',
  '03064c2d-722e-4b3c-ac26-246b2a854285':
    'Tiffany Park price list, Oct 23, 2026',
  'db9cafb9-5297-4861-8bc3-6aaaba8f69c8':
    'Camcos price list, Sep 25, 2026',
  '29dbd6ed-4e58-47ac-8f50-8114c55aa5ee':
    'Lakeview Homes broker email, Nov 5, 2026',
  '3cf4646d-1f8a-4470-be4d-6ac4785abd4b':
    'Royal Pine site, checked Nov 6, 2026',
  'f1157cb0-cdc2-447c-9741-371cf43e5cea':
    'Regency project sites, checked Nov 6, 2026',
  'c8e3faf3-8e82-401a-ae96-222f702146c0':
    'Brightstone price list, Jul 17, 2026 + broker email, Oct 30, 2026',
  '6fcb846e-a369-4432-a307-d47b7afb851e':
    'Builder launch ranges, verified Nov 4, 2026',
  '76e1059a-6bf4-4d29-b459-824fdfbdf4e2':
    'Great Gulf teaser, Nov 3, 2026 — no terms published',
  '866a63b5-d9e6-439e-9d18-eba65ca48356':
    'Camcos page, checked Nov 5–6, 2026 — no terms published',
  'e952536d-2758-4184-97d8-9be0e85490f2':
    'Camcos page + CondosDeal, checked Nov 5–6, 2026',
};

const STARTER_PAIRS: {
  label: string;
  note: string;
  ids: string[];
}[] = [
  {
    label: 'North Gate Trails vs Five Oaks',
    note: 'Freehold towns, Ajax vs Oakville — entry price against deposit depth and closing dates.',
    ids: [
      'c21-13e7a826-deb5-4886-aa8f-1291f6367b89',
      'c21-cb979544-f156-4be2-ab72-07b14750ae4e',
    ],
  },
  {
    label: 'Derry Lane vs UpTown Woodbridge',
    note: 'Mississauga towns vs Vaughan towns + singles — staged deposits and price basis, head to head.',
    ids: [
      'c21-dfedf3af-a399-4818-877d-51eb7d042204',
      'c21-e48448b5-9708-4112-a3de-fb276723cd23',
    ],
  },
];

interface ProjectRow {
  id: string;
  slug?: string | null;
  title?: string | null;
  price_text?: string | null;
  beds_text?: string | null;
  sqft_text?: string | null;
  image_url?: string | null;
  city?: string | null;
  developer?: string | null;
  selling_status?: string | null;
  neighborhood?: string | null;
  highlights?: string[] | null;
  incentives_list?: string[] | null;
  deposit_list?: string[] | null;
}

interface PickRow {
  id: string;
  title: string;
  developer: string | null;
  city: string | null;
  price_text: string | null;
}

import { parseProjectId, normalizeCompareIds, compareUrl } from '../../../lib/project-resolver';
import { compareIdsOf, loadCompareEntries } from '../../../lib/compare-store';
import {
  EXAMPLE_RATE_LABEL,
  readGuidedJourney,
  resolveGuidedAssumptionsWithSource,
} from '../../../lib/finance-assumptions';

function cleanId(raw: string): string {
  return raw.replace(/^c21-/, '').trim();
}

/** Canonical selection id for any id form: `c21-<uuid>` for UUID forms,
 *  the slug itself for slugs (resolved against the slug column on load),
 *  the raw input otherwise (reported as not found). */
function toRouteId(id: string): string {
  const parsed = parseProjectId(id);
  return parsed.canonicalRouteId ?? parsed.slug ?? id;
}

function allText(p: ProjectRow): string[] {
  return [...(p.highlights || []), ...(p.incentives_list || [])];
}

function findLines(p: ProjectRow, re: RegExp, exclude?: RegExp): string[] {
  return allText(p).filter((line) => re.test(line) && !(exclude && exclude.test(line)));
}

// Home types are derived ONLY from words the builder's own text uses
// (title + highlights). No keyword hit means "Not published" — never a guess.
function deriveHomeTypes(p: ProjectRow): string[] {
  const raw = `${p.title || ''} | ${(p.highlights || []).join(' | ')}`;
  // Negation-aware (remediation 2026-11-13, F7): "no condo fees" on a
  // freehold project previously produced a "Condo" home type. Strip
  // negated condo mentions before keyword matching.
  const hay = raw
    .replace(/no\s+condo\s+fees?/gi, ' ')
    .replace(/not\s+a\s+condo/gi, ' ')
    .replace(/condo-?free/gi, ' ');
  const found: string[] = [];
  if (/stacked/i.test(hay)) found.push('Stacked townhouse');
  else if (/town/i.test(hay)) found.push('Townhouse');
  if (/semi/i.test(hay)) found.push('Semi-detached');
  if (/\bdetached\b|singles?\b/i.test(hay)) found.push('Detached');
  if (/condo/i.test(hay)) found.push('Condo');
  return [...new Set(found)];
}

function priceBasis(p: ProjectRow): string | null {
  const t = p.price_text || '';
  if (/net of (the )?hst/i.test(t)) return 'Net of HST rebate';
  if (/incl\.?\s*hst/i.test(t)) return 'Incl. HST';
  if (/excl\.?\s*hst/i.test(t)) return 'Excl. HST';
  return null;
}

function Unknown() {
  return (
    <span className="type-spec text-[13px] italic text-[#9A9CA8]">Not published</span>
  );
}

/** Phase B (§7/§8): an "Incomplete estimate" qualifier naming the
 *  excluded costs, shown immediately beside a total that is missing
 *  material cost data — never a bare exact figure. */
function IncompleteTag({ reasons }: { reasons: string[] }) {
  if (!reasons.length) return null;
  return (
    <span className="block text-[12px] font-semibold text-[#F2C14E] mt-1">
      Incomplete estimate — excludes: {reasons.join('; ')}
    </span>
  );
}

/**
 * Phase B (§8): structured deposit display. One purchase = one applicable
 * collection schedule — alternatives are shown as per-collection totals,
 * never summed. A lot supplement is shown separately as an extra charge
 * for its stated lots only, never as a peer plan. Milestones show due
 * labels and amounts from the published text (no signing date is known
 * here, so no dates are invented). The payee is shown as published, or
 * stated as missing. The raw published lines stay one click away.
 */
function DepositDetail({ p }: { p: ProjectRow }) {
  const lines = p.deposit_list || [];
  const parsed = parseDepositLines(lines);
  if (!parsed.plans.length) return <Unknown />;
  const schedules = parsed.plans.filter((pl) => pl.kind !== 'supplement');
  const supplements = parsed.plans.filter((pl) => pl.kind === 'supplement');
  return (
    <div className="space-y-3">
      {schedules.map((pl, i) => (
        <div key={`${pl.label}-${i}`}>
          {pl.label && (
            <div className="type-spec text-[13px] font-bold text-[#FFFFFF]">{pl.label}</div>
          )}
          <div className="type-spec text-[14px] text-[#FFFFFF]">
            Total: {pl.total !== null ? formatCentsCAD(pl.total * 100) : pl.totalText ? pl.totalText : 'Not published'}
          </div>
          {pl.instalments && pl.instalments.length > 0 && (
            <ul className="mt-1 space-y-0.5">
              {pl.instalments.map((inst, j) => (
                <li key={j} className="type-spec text-[13px] text-[#D9D9D9]">
                  {formatCentsCAD(inst.amount * 100)} — {inst.when}
                </li>
              ))}
            </ul>
          )}
          {(!pl.instalments || pl.instalments.length === 0) && pl.summary && (
            <div className="type-spec text-[13px] text-[#D9D9D9]">{pl.summary}</div>
          )}
          {pl.note && (
            <div className="type-spec text-[12px] text-[#9A9CA8]">{pl.note}</div>
          )}
        </div>
      ))}
      {schedules.length > 1 && (
        <p className="type-spec text-[12px] text-[#9A9CA8]">
          One purchase uses one collection&apos;s schedule — the totals above are alternatives, never added together.
        </p>
      )}
      {supplements.map((pl, i) => (
        <div key={`supp-${i}`} className="border-t border-[#263C6D] pt-2">
          <div className="type-spec text-[13px] font-bold text-[#FFFFFF]">
            Lot supplement — not part of the base deposit
          </div>
          <div className="type-spec text-[13px] text-[#D9D9D9]">
            {pl.label || 'Lot supplement'}: {pl.total !== null ? formatCentsCAD(pl.total * 100) : pl.totalText ? pl.totalText : 'Not published'}
            {pl.appliesTo ? ` — applies to ${pl.appliesTo} only` : ''}
          </div>
          {pl.note && (
            <div className="type-spec text-[12px] text-[#9A9CA8]">{pl.note}</div>
          )}
        </div>
      ))}
      <div className="type-spec text-[13px] text-[#D9D9D9]">
        Cheques payable to: {parsed.payee ? <strong>{parsed.payee}</strong> : <span className="italic text-[#9A9CA8]">Payee not published</span>}
      </div>
      <details className="type-spec text-[12px] text-[#9A9CA8]">
        <summary className="cursor-pointer underline underline-offset-2">As published</summary>
        <ul className="mt-1 space-y-0.5">
          {lines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function LineList({ lines }: { lines: string[] }) {
  if (!lines.length) return <Unknown />;
  return (
    <ul className="space-y-1.5">
      {lines.map((line, i) => (
        <li key={i} className="type-spec text-[13px] text-[#D9D9D9] leading-relaxed">
          {line}
        </li>
      ))}
    </ul>
  );
}

interface RowDef {
  label: string;
  hint?: string;
  get: (p: ProjectRow) => React.ReactNode;
}

const ROWS: RowDef[] = [
  {
    label: 'Headline price',
    hint: 'Starting price as listed. Check the basis below it before comparing two prices.',
    get: (p) => (
      <div>
        <span className="type-price text-[20px] text-[#FFFFFF]">
          {formatPrice(p.price_text)}
        </span>
        <div className="type-spec text-[12px] text-[#9A9CA8] mt-1">
          {priceBasis(p) || 'Price basis not stated'}
        </div>
      </div>
    ),
  },
  {
    label: 'Home types',
    hint: 'As described in the builder’s own text.',
    get: (p) => {
      const types = deriveHomeTypes(p);
      return types.length ? (
        <span className="type-spec text-[14px]">{types.join(' · ')}</span>
      ) : (
        <Unknown />
      );
    },
  },
  {
    label: 'Bedrooms',
    get: (p) => {
      const beds = formatBeds(p.beds_text);
      return beds ? (
        <span className="type-spec text-[14px]">{beds}</span>
      ) : (
        <Unknown />
      );
    },
  },
  {
    label: 'Size range',
    get: (p) => {
      const sqft = formatSqft(p.sqft_text);
      return sqft ? (
        <span className="type-spec text-[14px]">{sqft}</span>
      ) : (
        <Unknown />
      );
    },
  },
  {
    label: 'Deposits',
    hint: 'Totals, milestones and payee as published — one schedule per collection, supplements shown separately.',
    get: (p) => <DepositDetail p={p} />,
  },
  {
    label: 'Occupancy / closing',
    get: (p) => (
      <LineList
        lines={findLines(p, /\bclos|\boccup|\bready\b|completion/i, /closing costs|capped/i)}
      />
    ),
  },
  {
    label: 'Assignment',
    hint: 'Whether the contract can be assigned before closing, and on what terms.',
    get: (p) => (
      <LineList
        lines={findLines(p, /assign/i, /rebate/i)}
      />
    ),
  },
  {
    label: 'Development charges & closing-cost caps',
    hint: 'Levies and caps as published. A cap on "closing costs" is shown as published text with a verification flag — the source does not state which charges it covers, so it is never treated as a levy figure.',
    get: (p) => {
      const lines = findLines(p, /development charge|dev charge|levy|levies|capped closing costs/i);
      const hasCapOnly = lines.length > 0 && lines.every((l) => /capped closing costs/i.test(l) && !/levy|development charge/i.test(l));
      return (
        <>
          <LineList lines={lines} />
          {hasCapOnly && (
            <span className="block mt-1 text-[11px] font-bold text-[#F2C14E]">
              Cap scope unverified — confirm which charges the cap covers with the builder.
            </span>
          )}
        </>
      );
    },
  },
  {
    label: 'Builder incentives',
    hint: 'Builder concessions only. Government HST relief is never listed here — it is not a builder incentive.',
    get: (p) => {
      // Safety net: government HST relief must never appear as a builder
      // incentive, even if a row ever carries it by mistake.
      const lines = (p.incentives_list || []).filter(
        (line) => !/hst relief|rebate/i.test(line)
      );
      return <LineList lines={lines} />;
    },
  },
  {
    label: 'Ongoing costs',
    hint: 'Monthly fees or charges the owner keeps paying — POTL, condo fees, or none.',
    get: (p) => (
      <LineList
        lines={findLines(
          p,
          /potl|condo fee|no condo fee|\/mo\b|per month/i
        )}
      />
    ),
  },
  {
    label: 'Sales contact',
    get: (p) => (
      <LineList
        lines={findLines(
          p,
          /sales|contact|@|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b|\(\d{3}\)\s*\d{3}/i
        )}
      />
    ),
  },
  {
    label: 'Source & last checked',
    get: (p) => (
      <span className="type-spec text-[13px] text-[#D9D9D9] leading-relaxed">
        {VERIFIED_SOURCES[cleanId(p.id)] ||
          'As listed on Findle — not yet verified against builder sources. Confirm with the builder before an offer.'}
      </span>
    ),
  },
];

export default function ComparisonTool() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialised = useRef(false);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [notFound, setNotFound] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [trayIds, setTrayIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PickRow[]>([]);
  const [searching, setSearching] = useState(false);
  const [copied, setCopied] = useState(false);

  // ---- Finance rows: SHARED buyer assumptions (same for every project) ----
  // ONE shared source (lib/finance-assumptions): seeded from the buyer's
  // guided journey, else the disclosed example set — 4.79% example rate
  // retained exactly and labelled, 20% down, 25 years. Clearing the rate
  // renders monthly rows as Unknown, never a guessed payment. Changing
  // them recalculates every finance row below; no per-project override.
  const [initialAssumptions] = useState(() =>
    resolveGuidedAssumptionsWithSource(readGuidedJourney().assumptions),
  );
  const [sharedRate, setSharedRate] = useState(() => String(initialAssumptions.ratePct));
  const [sharedRateIsExample, setSharedRateIsExample] = useState(
    initialAssumptions.rateIsExample,
  );
  const [sharedDownPct, setSharedDownPct] = useState(() =>
    String(initialAssumptions.downPct),
  );
  const [sharedAmortYears] = useState(initialAssumptions.amortYears);
  const [sharedFtb, setSharedFtb] = useState(false);

  const financeById = useMemo(() => {
    const map = new Map<string, { priceCents: number | null; basis: PriceBasis; result: PurchaseResult; alternativePlans: boolean; perPlanTotals: { label: string; totalCents: number | null }[] }>();
    const rate = Number(sharedRate);
    const downPct = Number(sharedDownPct);
    for (const p of projects) {
      const priceCents = parsePriceCents(p.price_text);
      const basis = parsePriceBasis(p.price_text);
      const plans = parseDepositLines(p.deposit_list || []).plans;
      const built =
        priceCents !== null
          ? buildDepositMilestones(plans, priceCents, null)
          : { milestones: [], alternativePlans: plans.length > 1, perPlanTotals: [] as { label: string; totalCents: number | null }[], supplements: [] };
      const milestones = built.milestones;
      const input: PurchaseInput = {
        priceCents,
        priceBasis: basis,
        intent: 'END_USER',
        depositMilestones: milestones,
        supplements: built.supplements,
        depositAlternativePlans: built.alternativePlans,
        depositPerPlanTotals: built.perPlanTotals,
        fundsCents: null,
        fundsDate: null,
        paidDeposits: [],
        plannedDownPct: Number.isFinite(downPct) && downPct > 0 ? downPct : null,
        monthlyContributionCents: null,
        reserveCents: null,
        ratePct: Number.isFinite(rate) && rate > 0 ? rate : null,
        amortYears: sharedAmortYears,
        monthlyCosts: {},
        closingAdjustments: {},
        firstTimeBuyer: sharedFtb,
        incentives: (p.incentives_list || [])
          .filter((line) => !/hst relief|rebate/i.test(line))
          .map((line) => ({ label: line, amountCents: null, status: 'unknown' as const })),
      };
      map.set(p.id, { priceCents, basis, result: calculatePurchase(input), alternativePlans: built.alternativePlans, perPlanTotals: built.perPlanTotals });
    }
    return map;
  }, [projects, sharedRate, sharedDownPct, sharedAmortYears, sharedFtb]);

  // Rate +1pp illustrative monthly ownership per project (Closing Shield).
  const shieldPlus1ById = useMemo(() => {
    const map = new Map<string, number | null>();
    for (const p of projects) {
      const f = financeById.get(p.id);
      if (!f) {
        map.set(p.id, null);
        continue;
      }
      const rate = Number(sharedRate);
      const input: PurchaseInput = {
        priceCents: f.priceCents,
        priceBasis: f.basis,
        intent: 'END_USER',
        depositMilestones: f.result.milestones,
        supplements: f.result.supplements,
        fundsCents: null,
        fundsDate: null,
        paidDeposits: [],
        plannedDownPct: Number(sharedDownPct) > 0 ? Number(sharedDownPct) : null,
        ratePct: Number.isFinite(rate) && rate > 0 ? rate : null,
        amortYears: sharedAmortYears,
        monthlyCosts: {},
        closingAdjustments: {},
        firstTimeBuyer: sharedFtb,
      };
      const shield = closingShield(input, f.result);
      map.set(p.id, shield.scenarios.find((s) => s.id === 'rate-plus-1pp')?.monthlyOwnershipCents ?? null);
    }
    return map;
  }, [projects, financeById, sharedRate, sharedDownPct, sharedAmortYears, sharedFtb]);

  const financeRows: RowDef[] = [
    {
      label: 'Price basis',
      hint: 'Whether the headline price already includes the HST rebate, or has HST on top.',
      get: (p) => {
        const f = financeById.get(p.id);
        const label: Record<PriceBasis, string> = {
          net: 'Net of HST rebate',
          inclusive: 'Incl. HST',
          exclusive: 'Excl. HST',
          unknown: 'Price basis not stated',
        };
        return <span className="type-spec text-[14px]">{f ? label[f.basis] : 'Price basis not stated'}</span>;
      },
    },
    {
      label: 'Upcoming deposit',
      hint: 'Next deposit milestone under the shared assumptions.',
      get: (p) => {
        const f = financeById.get(p.id);
        const next = f?.result.nextMilestone;
        if (!next) return <Unknown />;
        return (
          <span className="type-spec text-[14px]">
            {next.amountCents !== null ? formatCentsCAD(next.amountCents) : 'Not published'}
            <span className="block text-[12px] text-[#9A9CA8]">{next.label} — {next.dueLabel}</span>
          </span>
        );
      },
    },
    {
      label: 'Cumulative deposits',
      hint: 'Total of the published deposit schedule. Unknown when any milestone amount is unpublished. When a project publishes one schedule per collection, the per-collection totals are shown instead — alternatives, never summed.',
      get: (p) => {
        const f = financeById.get(p.id);
        if (f?.alternativePlans && f.perPlanTotals.length > 0) {
          return (
            <span className="type-spec text-[14px]">
              {f.perPlanTotals.map((pp) => (
                <span key={pp.label} className="block">
                  {pp.label}: {pp.totalCents !== null ? formatCentsCAD(pp.totalCents) : 'Not published'}
                </span>
              ))}
              <span className="block text-[12px] text-[#9A9CA8] mt-1">Per collection — pick one in Test My Purchase.</span>
            </span>
          );
        }
        const total = f?.result.depositTotalCents;
        return total !== null && total !== undefined ? (
          <span className="type-spec text-[14px]">{formatCentsCAD(total)}</span>
        ) : (
          <Unknown />
        );
      },
    },
    {
      label: 'Cash still to pay from today',
      hint: 'Still to pay from today under the shared assumptions (balance of down + future deposits + closing costs − credits).',
      get: (p) => {
        const r = financeById.get(p.id)?.result;
        const v = r?.additionalClosingCashCents;
        if (v === null || v === undefined) return <Unknown />;
        return (
          <span className="type-spec text-[14px]">
            {formatCentsCAD(v)}
            {r && r.incompleteTotal && <IncompleteTag reasons={r.incompleteCostReasons} />}
          </span>
        );
      },
    },
    {
      label: 'Cash due on closing day',
      hint: 'Projected cash due on the actual closing day — remaining down payment plus closing costs, after all scheduled deposits are paid.',
      get: (p) => {
        const r = financeById.get(p.id)?.result;
        const v = r?.closingDayCashCents;
        if (v === null || v === undefined) return <Unknown />;
        return (
          <span className="type-spec text-[14px]">
            {formatCentsCAD(v)}
            {r && r.incompleteTotal && <IncompleteTag reasons={r.incompleteCostReasons} />}
          </span>
        );
      },
    },
    {
      label: 'Monthly ownership (shared assumptions)',
      hint: 'Mortgage component only is comparable — tax, fees, utilities and insurance are not published, so the monthly total is incomplete, never a partial sum. Monthly payment, Canadian semi-annual compounding.',
      get: (p) => {
        const r = financeById.get(p.id)?.result;
        if (!r) return <Unknown />;
        return (
          <span className="type-spec text-[14px]">
            Mortgage: {r.monthlyOwnership.mortgageCents !== null ? formatCentsCAD(r.monthlyOwnership.mortgageCents) : 'Unknown'}
            <span className="block text-[12px] text-[#9A9CA8] mt-1">
              Tax / fees / utilities / insurance: not published — monthly total incomplete.
            </span>
          </span>
        );
      },
    },
    {
      label: 'Incentive type & timing',
      hint: 'Builder incentives as published. Government HST relief is never listed here.',
      get: (p) => {
        const lines = (p.incentives_list || []).filter((line) => !/hst relief|rebate/i.test(line));
        return <LineList lines={lines} />;
      },
    },
    {
      label: 'Expected dates',
      hint: 'Occupancy / closing wording as published — dates are planning dates, not contractual commitments.',
      get: (p) => <LineList lines={findLines(p, /\bclos|\boccup|\bready\b|completion/i, /closing costs|capped/i)} />,
    },
    {
      label: 'If rates rise +1pp (illustrative)',
      hint: 'Closing Shield scenario: monthly ownership recomputed at the shared rate +1pp. Illustrative only.',
      get: (p) => {
        const v = shieldPlus1ById.get(p.id);
        return v !== null && v !== undefined ? (
          <span className="type-spec text-[14px]">{formatCentsCAD(v)} /mo</span>
        ) : (
          <Unknown />
        );
      },
    },
    {
      label: 'Data completeness',
      hint: 'What the engine is still missing for this project under the shared assumptions.',
      get: (p) => {
        const r = financeById.get(p.id)?.result;
        if (!r) return <Unknown />;
        return (
          <span className="type-spec text-[13px] text-[#D9D9D9] leading-relaxed">
            {r.completeness.status === 'complete'
              ? 'Complete'
              : r.completeness.status === 'partial'
                ? `Partial — ${r.completeness.missing.length} item${r.completeness.missing.length === 1 ? '' : 's'} missing`
                : 'Incomplete — key figures missing'}
            {r.completeness.missing.length > 0 && (
              <span className="block text-[12px] text-[#9A9CA8] mt-1">{r.completeness.missing.slice(0, 3).join('; ')}</span>
            )}
          </span>
        );
      },
    },
  ];

  // Finance comparison completed (2+ projects on the table).
  const comparisonLoggedRef = useRef(false);
  useEffect(() => {
    if (projects.length >= 2 && !comparisonLoggedRef.current) {
      comparisonLoggedRef.current = true;
      logFinanceEvent('finance_comparison_completed', { surface: 'comparison', engineVersion: ENGINE_VERSION });
    }
    if (projects.length < 2) comparisonLoggedRef.current = false;
  }, [projects.length]);

  // Initial selection: ?projects= (or ?ids= for /compare compatibility).
  // Runs once — after that, state is the source of truth.
  useEffect(() => {
    if (initialised.current) return;
    initialised.current = true;
    const param = searchParams.get('projects') || searchParams.get('ids') || '';
    // Phase A (§4): one shared normalization — order preserved, deduped
    // by canonical identity, max 3. Slugs stay slugs until the load
    // effect resolves them against the slug column.
    const ids = normalizeCompareIds(param.split(',').map((s) => s.trim()).filter(Boolean)).ids;
    if (ids.length) setSelectedIds(ids);
    setTrayIds(normalizeCompareIds(compareIdsOf(loadCompareEntries())).ids);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const syncUrl = useCallback(
    (ids: string[]) => {
      const url = ids.length
        ? `/tools/pre-construction-comparison?projects=${ids.join(',')}`
        : '/tools/pre-construction-comparison';
      router.replace(url, { scroll: false });
    },
    [router]
  );

  const applySelection = useCallback(
    (ids: string[]) => {
      // Shared normalization: dedupe by canonical identity, max 3.
      const clean = normalizeCompareIds(ids).ids;
      setSelectedIds(clean);
      setNotFound([]);
      syncUrl(clean);
    },
    [syncUrl]
  );

  // Fetch the selected rows, preserving selection order. Ids with no row
  // are reported, not silently dropped. UUID forms look up by `id`;
  // slugs look up by `slug` (the shared resolver's rule).
  useEffect(() => {
    if (!selectedIds.length) {
      setProjects([]);
      setNotFound([]);
      return;
    }
    let cancelled = false;
    async function load() {
      setLoading(true);
      const parsed = selectedIds.map((id) => parseProjectId(id));
      const uuids = parsed.filter((p) => p.bareUuid).map((p) => p.bareUuid as string);
      const slugs = parsed.filter((p) => p.kind === 'slug').map((p) => p.slug as string);
      const [byIdRes, bySlugRes] = await Promise.all([
        uuids.length
          ? supabase.from('c21_portal_listings').select('*').in('id', uuids)
          : Promise.resolve({ data: [] as unknown[], error: null }),
        slugs.length
          ? supabase.from('c21_portal_listings').select('*').in('slug', slugs)
          : Promise.resolve({ data: [] as unknown[], error: null }),
      ]);
      if (cancelled) return;
      if (byIdRes.error || bySlugRes.error || !byIdRes.data || !bySlugRes.data) {
        setProjects([]);
        setNotFound(selectedIds);
        setLoading(false);
        return;
      }
      const byId = new Map<string, ProjectRow>(
        (byIdRes.data as ProjectRow[]).map((r) => [r.id, r])
      );
      const bySlug = new Map<string, ProjectRow>(
        (bySlugRes.data as ProjectRow[]).map((r) => [String(r.slug), r])
      );
      const ordered: ProjectRow[] = [];
      const missing: string[] = [];
      for (const p of parsed) {
        const row = p.bareUuid ? byId.get(p.bareUuid) : p.slug ? bySlug.get(p.slug) : undefined;
        if (row) ordered.push(row);
        else missing.push(p.raw);
      }
      setProjects(ordered);
      setNotFound(missing);
      setLoading(false);
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [selectedIds]);

  // Picker search (debounced) across title, city and developer.
  useEffect(() => {
    const q = query.trim().replace(/[%_,]/g, '');
    if (q.length < 2) {
      setResults([]);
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
      const picked = (data || []) as PickRow[];
      setResults(
        picked.filter((r) => !selectedIds.includes(toRouteId(r.id)))
      );
      setSearching(false);
    }, 300);
    return () => clearTimeout(timer);
  }, [query, selectedIds]);

  const addProject = (id: string) => {
    const routeId = toRouteId(id);
    if (selectedIds.includes(routeId) || selectedIds.length >= MAX_COMPARE) return;
    applySelection([...selectedIds, routeId]);
    setQuery('');
    setResults([]);
  };

  const removeProject = (id: string) => {
    applySelection(selectedIds.filter((x) => x !== id));
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const trayNew = trayIds.filter((id) => !selectedIds.includes(id));

  return (
    <div>
      {/* Picker */}
      <div className="bg-[#0E144E] border border-[#263C6D] rounded-3xl p-6 sm:p-7 mb-8">
        <h2 className="type-h3 text-[19px] text-[#FFFFFF] mb-1">
          Choose up to three projects
        </h2>
        <p className="type-spec text-[13px] text-[#9A9CA8] mb-5">
          Search by project name, city or builder — or load a starter pair
          below. Projects you ticked “Compare” on the directory are in your
          compare tray.
        </p>

        <div className="relative max-w-xl">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects by name or city…"
            disabled={selectedIds.length >= MAX_COMPARE}
            className="w-full bg-[#060D36] border border-[#263C6D] rounded-full px-5 py-3.5 text-[15px] text-[#FFFFFF] outline-none focus:border-[#42E5F7] disabled:opacity-50"
            aria-label="Search projects to compare"
          />
          {searching && (
            <span className="absolute right-5 top-1/2 -translate-y-1/2 type-spec text-[12px] text-[#9A9CA8]">
              Searching…
            </span>
          )}
          {results.length > 0 && (
            <ul className="absolute z-20 left-0 right-0 mt-2 bg-[#0E144E] border border-[#263C6D] rounded-2xl shadow-lg overflow-hidden">
              {results.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => addProject(r.id)}
                    className="w-full text-left px-5 py-3 hover:bg-[#060D36] transition-colors"
                  >
                    <span className="block text-[14px] font-bold text-[#FFFFFF]">
                      {r.title}
                    </span>
                    <span className="block type-spec text-[12px] text-[#9A9CA8]">
                      {r.developer || 'Builder not stated'}
                      {r.city ? ` · ${r.city}` : ''}
                      {r.price_text ? ` · ${r.price_text}` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Selected chips */}
        {selectedIds.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-5">
            {selectedIds.map((id) => {
              const p = projects.find((x) => toRouteId(x.id) === id);
              return (
                <span
                  key={id}
                  className="inline-flex items-center gap-2 rounded-full bg-[#151C67] text-white pl-4 pr-2 py-1.5 text-[13px] font-semibold"
                >
                  {p ? p.title : id.replace('c21-', '').slice(0, 8) + '…'}
                  <button
                    type="button"
                    onClick={() => removeProject(id)}
                    className="rounded-full bg-[#0E144E]/20 w-5 h-5 leading-none text-[13px] hover:bg-[#0E144E]/30"
                    aria-label={`Remove ${p ? p.title : id}`}
                  >
                    ×
                  </button>
                </span>
              );
            })}
            <button
              type="button"
              onClick={() => applySelection([])}
              className="rounded-full border border-[#466BA4] px-4 py-1.5 text-[13px] font-bold text-[#FFFFFF] hover:bg-[#151C67] hover:text-white transition-colors"
            >
              Clear all
            </button>
          </div>
        )}

        {/* Starter pairs + tray */}
        <div className="grid sm:grid-cols-2 gap-4 mt-7">
          {STARTER_PAIRS.map((pair) => (
            <button
              key={pair.label}
              type="button"
              onClick={() => applySelection(pair.ids)}
              className="text-left bg-[#141B52] border border-[#466BA4] rounded-2xl p-5 hover:border-[#42E5F7] transition-colors"
            >
              <span className="block font-bold text-[15px] text-[#FFFFFF] mb-1">
                {pair.label}
              </span>
              <span className="block type-spec text-[13px] text-[#D9D9D9]">
                {pair.note}
              </span>
              <span className="block type-caption text-[#FFFFFF] mt-3">
                Load this pair →
              </span>
            </button>
          ))}
        </div>

        {trayNew.length > 0 && (
          <button
            type="button"
            onClick={() => applySelection([...selectedIds, ...trayNew].slice(0, MAX_COMPARE))}
            className="mt-4 rounded-full bg-[#151C67] px-5 py-2.5 text-[13px] font-bold text-white hover:bg-[#151C67] transition-colors"
          >
            Load {trayNew.length} project{trayNew.length > 1 ? 's' : ''} from your
            compare tray
          </button>
        )}
      </div>

      {/* Not-found notice */}
      {notFound.length > 0 && (
        <div className="bg-[#141B52] border border-[#466BA4] rounded-2xl p-5 mb-8">
          <p className="text-[14px] text-[#FFFFFF] font-semibold mb-1">
            We couldn&apos;t find {notFound.length === 1 ? 'that project' : 'those projects'} —{' '}
            {notFound.length === 1 ? 'it' : 'they'} may have been removed.
          </p>
          <p className="type-spec text-[13px] text-[#D9D9D9]">
            {notFound.join(', ')} — pick another project above to compare
            instead.
          </p>
        </div>
      )}

      {/* Comparison table */}
      {loading ? (
        <div className="flex justify-center py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#42E5F7]/30 border-t-[#42E5F7]" />
        </div>
      ) : projects.length === 0 ? (
        <div className="bg-[#0E144E] border border-dashed border-[#263C6D] rounded-2xl p-12 sm:p-16 text-center">
          <div className="type-h3 text-[20px] text-[#FFFFFF] mb-2">
            Nothing to compare yet
          </div>
          <p className="type-body text-[14px] text-[#D9D9D9] mb-6 max-w-md mx-auto">
            Search for a project above, or load one of the starter pairs.
            No “winner” will be declared — the table shows the same facts for
            every project, and the trade-offs are yours to weigh.
          </p>
          <Link
            href="/directory"
            className="inline-block rounded-full bg-[#151C67] px-8 py-3.5 text-white font-bold text-[14px] hover:bg-[#151C67] transition-colors"
          >
            Browse listings
          </Link>
        </div>
      ) : (
        <>
          {/* Shared finance assumptions — one set for every project */}
          <section className="bg-[#151C67] rounded-3xl p-6 sm:p-7 mb-6">
            <h2 className="type-h3 text-[18px] text-white mb-1">Finance rows — shared buyer assumptions</h2>
            <p className="type-spec text-[13px] text-white/70 mb-5 leading-relaxed">
              The finance rows below use the <strong className="text-white">same assumptions for every
              project</strong> in this comparison — change a value and every column recalculates. There
              is no per-project override, so a difference in assumptions can never hide in one column.
              Seeded from your journey, or the {EXAMPLE_RATE_LABEL} with 20% down as an
              illustrative planning assumption — never a live offer; clear the rate and monthly
              rows stay “Unknown”. Unknowns render as “Not published”, never zero — and no project is ever
              labelled “cheapest” while material costs are missing.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="cmp-rate" className="block text-[12px] font-bold text-[#42E5F7] mb-1.5">Rate (%){sharedRateIsExample ? ' — example rate' : ' — your assumption'}</label>
                <input
                  id="cmp-rate"
                  type="text"
                  inputMode="decimal"
                  value={sharedRate}
                  onChange={(e) => { setSharedRate(e.target.value); setSharedRateIsExample(false); }}
                  placeholder="Enter your rate"
                  className="w-full bg-[#0E144E]/10 border border-white/20 rounded-2xl px-4 py-2.5 text-[14px] text-white outline-none focus:border-[#42E5F7] placeholder:text-white/40"
                />
              </div>
              <div>
                <label htmlFor="cmp-down" className="block text-[12px] font-bold text-[#42E5F7] mb-1.5">Down payment (%)</label>
                <input
                  id="cmp-down"
                  type="text"
                  inputMode="decimal"
                  value={sharedDownPct}
                  onChange={(e) => setSharedDownPct(e.target.value)}
                  className="w-full bg-[#0E144E]/10 border border-white/20 rounded-2xl px-4 py-2.5 text-[14px] text-white outline-none focus:border-[#42E5F7]"
                />
              </div>
              <div>
                <label htmlFor="cmp-amort" className="block text-[12px] font-bold text-[#42E5F7] mb-1.5">Amortization</label>
                <input id="cmp-amort" type="text" value={`${sharedAmortYears} years`} disabled className="w-full bg-[#0E144E]/5 border border-white/10 rounded-2xl px-4 py-2.5 text-[14px] text-white/60" />
              </div>
              <label className="flex items-center gap-2 text-[13px] text-white pt-6 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sharedFtb}
                  onChange={(e) => setSharedFtb(e.target.checked)}
                  className="w-4 h-4 accent-[#42E5F7]"
                />
                First-time buyer
              </label>
            </div>
            <p className="type-spec text-[12px] text-white/60 mt-4">
              Engine v{ENGINE_VERSION} · <Link href="/finance/test-my-purchase" className="text-[#42E5F7] font-bold underline underline-offset-2">Test My Purchase</Link> for a full plan on one project.
            </p>
          </section>

          <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 [touch-action:pan-x_pan-y] [-webkit-overflow-scrolling:touch] [overscroll-behavior-x:contain] select-none [&_img]:[-webkit-user-drag:none]">
            <table className="w-full min-w-[640px] border-collapse">
              <thead>
                <tr>
                  <th className="w-[150px] align-bottom pb-4" />
                  {projects.map((p) => (
                    <th key={p.id} className="align-top pb-4 px-3 min-w-[230px]">
                      <div className="relative bg-[#0E144E] border border-[#263C6D] rounded-2xl overflow-hidden text-left">
                        <button
                          type="button"
                          onClick={() => removeProject(toRouteId(p.id))}
                          className="absolute top-2 right-2 z-10 rounded-full bg-[#0E144E]/90 border border-[#263C6D] w-7 h-7 leading-none text-[15px] text-[#9A9CA8] hover:text-red-600"
                          aria-label={`Remove ${p.title || 'project'}`}
                        >
                          ×
                        </button>
                        <Link href={projectUrl(p)} className="block group">
                          <div className="relative aspect-[16/9] overflow-hidden bg-[#0E144E]">
                            <SafeImage
                              src={p.image_url || placeholderLocalPath(p.selling_status)}
                              alt={projectImageAlt({ title: p.title, city: p.city, developer: p.developer })}
                              className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-500"
                              fallbackSrc={placeholderLocalPath(p.selling_status)}
                            />
                          </div>
                          <div className="p-4">
                            <div className="type-caption text-[#FFFFFF] mb-1.5">
                              {p.developer || 'Builder not stated'}
                            </div>
                            <div className="type-h3 text-[17px] text-[#FFFFFF] line-clamp-2 leading-snug">
                              {p.title}
                            </div>
                            <div className="type-spec text-[13px] text-[#9A9CA8] mt-1">
                              {p.city || 'Ontario'}
                              {p.neighborhood ? ` · ${p.neighborhood}` : ''}
                              {p.selling_status ? ` · ${p.selling_status}` : ''}
                            </div>
                          </div>
                        </Link>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROWS.map((row, ri) => (
                  <tr
                    key={row.label}
                    className={ri % 2 === 0 ? 'bg-[#0E144E]' : 'bg-[#0E144E]/60'}
                  >
                    <td className="px-4 py-4 align-top">
                      <span className="type-caption text-[#9A9CA8] block">
                        {row.label}
                      </span>
                      {row.hint && (
                        <span className="type-spec text-[11px] text-[#9A9CA8] block mt-1 leading-snug">
                          {row.hint}
                        </span>
                      )}
                    </td>
                    {projects.map((p) => (
                      <td
                        key={p.id}
                        className="px-4 py-4 align-top border-l border-[#263C6D]"
                      >
                        {row.get(p)}
                      </td>
                    ))}
                  </tr>
                ))}
                {/* Finance rows (shared assumptions) */}
                <tr>
                  <td colSpan={projects.length + 1} className="px-4 pt-6 pb-2">
                    <span className="type-caption text-[#FFFFFF]">Finance — shared buyer assumptions</span>
                  </td>
                </tr>
                {financeRows.map((row, ri) => (
                  <tr
                    key={`fin-${row.label}`}
                    className={ri % 2 === 0 ? 'bg-[#0E144E]' : 'bg-[#0E144E]/60'}
                  >
                    <td className="px-4 py-4 align-top">
                      <span className="type-caption text-[#9A9CA8] block">{row.label}</span>
                      {row.hint && (
                        <span className="type-spec text-[11px] text-[#9A9CA8] block mt-1 leading-snug">{row.hint}</span>
                      )}
                    </td>
                    {projects.map((p) => (
                      <td key={p.id} className="px-4 py-4 align-top border-l border-[#263C6D]">
                        {row.get(p)}
                      </td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <td />
                  {projects.map((p) => (
                    <td key={p.id} className="px-3 py-5 border-l border-[#263C6D]">
                      <Link
                        href={projectUrl(p)}
                        className="block text-center rounded-full border border-[#466BA4] px-4 py-2.5 text-[13px] font-bold text-[#FFFFFF] hover:bg-[#151C67] hover:text-white transition-colors"
                      >
                        View details
                      </Link>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-3 mt-6">
            <button
              type="button"
              onClick={copyLink}
              className="rounded-full border border-[#466BA4] px-5 py-2.5 text-[13px] font-bold text-[#FFFFFF] hover:bg-[#151C67] hover:text-white transition-colors"
            >
              {copied ? 'Link copied ✓' : 'Copy link to this comparison'}
            </button>
            <Link
              href={compareUrl(selectedIds, {
                rate: Number(sharedRate) > 0 ? Number(sharedRate) : null,
                downPct: Number(sharedDownPct),
                amortYears: sharedAmortYears,
                ftb: sharedFtb,
              })}
              className="rounded-full border border-[#466BA4] px-5 py-2.5 text-[13px] font-bold text-[#FFFFFF] hover:bg-[#151C67] hover:text-white transition-colors"
            >
              See monthly cost estimates →
            </Link>
          </div>

          <p className="type-spec text-[12px] text-[#9A9CA8] mt-6 leading-relaxed max-w-3xl">
            Figures are builder-published and subject to change. “Not
            published” means the builder has not published that term — it is
            not zero, and it is not a guess. Confirm pricing, availability,
            deposits and incentives with the sales centre before making
            decisions, and have a lawyer review the agreement. This comparison
            is educational, not financial, tax or legal advice.
          </p>
        </>
      )}
    </div>
  );
}
