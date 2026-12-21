// tests/remediation-2026-11-13.test.ts — regression tests for the
// Nov 13, 2026 remediation program (issue register:
// ~/workspace/findle-qa/remediation-2026-11-13/ISSUE-REGISTER.md).
// Deterministic fixtures only — no live data, no production rows.

import { describe, it, expect } from 'vitest';
import { parseDepositLines } from '../lib/deposits';
import {
  normalizeProjectRow,
  parseBedsTextRange,
} from '../lib/normalized-project';
import { parsePriceBand, priceTextKind } from '../lib/finance';
import {
  canonicalDeveloperName,
  isAliasedDeveloper,
} from '../lib/developer-aliases';
import {
  parseFiltersDeterministic,
  evaluateCandidate,
  partitionCandidates,
  criteriaFromSearchFilters,
  emptySearchFilters,
  type MatchableRow,
} from '../lib/project-matching';
import { sanitizeFilters } from '../lib/parse-filters';
import {
  buildPrefillFromRow,
  applyPrefillToDraft,
  emptyDraft,
} from '../app/components/finance/finance-ui';
import { calculatePurchase, type PurchaseInput } from '../lib/finance-engine';

const QUEENSVILLE_DEPOSIT_LINE =
  'Towns: $25,000 with offer + $25,000 at 60/90/120 days ($100,000 total) — third-party listings, earlier phases; new-release terms unconfirmed';

describe('Q3 — deposit caveats survive the schedule branch', () => {
  it('Queensville line: $100K / 4 instalments AND the unconfirmed caveat in the note', () => {
    const { plans } = parseDepositLines([QUEENSVILLE_DEPOSIT_LINE]);
    expect(plans).toHaveLength(1);
    expect(plans[0].total).toBe(100000);
    expect(plans[0].instalments).toHaveLength(4);
    expect(plans[0].note ?? '').toMatch(/unconfirmed/i);
    expect(plans[0].note ?? '').toMatch(/third-party/i);
  });
});

describe('Q5 — unit-aware bedroom parsing', () => {
  it('bathroom counts never become bedroom figures', () => {
    expect(parseBedsTextRange('4 bedrooms, 3 bathrooms')).toEqual({ min: 4, max: 4 });
  });
  it('range forms still parse', () => {
    expect(parseBedsTextRange('2 Bedroom - 3 Bedroom')).toEqual({ min: 2, max: 3 });
    expect(parseBedsTextRange('3 - 5 bedrooms')).toEqual({ min: 3, max: 5 });
    expect(parseBedsTextRange('3 Bedrooms')).toEqual({ min: 3, max: 3 });
  });
  it('unpublished stays unknown', () => {
    expect(parseBedsTextRange('See documents')).toBeNull();
    expect(parseBedsTextRange('')).toBeNull();
  });
});

describe('Q1/Q2/R1/R2 — normalized adapter: Queensville-shaped row', () => {
  const row = {
    id: '29dbd6ed-0000-0000-0000-000000000000',
    slug: 'queensville-east-gwillimbury',
    title: 'Queensville',
    developer: 'Lakeview Homes',
    city: 'East Gwillimbury',
    price_text: 'From the high $700s',
    price_basis: 'net',
    beds_text: '4 bedrooms, 3 bathrooms',
    sqft_text: '1,800 - 2,400 Sq.Ft',
    selling_status: 'Selling Now',
    deposit_list: [QUEENSVILLE_DEPOSIT_LINE],
    highlights: ['Freehold towns from the low $800s (Lakeview Homes, Nov 5, 2026)'],
    created_at: '2026-11-05T00:00:00Z',
  };
  const n = normalizeProjectRow(row);
  it('price is a published BAND, not an exact price and not unpublished', () => {
    expect(n.priceCents.state).toBe('unknown');
    expect(n.priceBand.state).toBe('known');
    expect(n.priceBand.value).toEqual({ floor: 700000, ceiling: 799999 });
    expect(priceTextKind(row.price_text)).toBe('band');
  });
  it('typed basis column is carried', () => {
    expect(n.priceBasis.state).toBe('known');
    expect(n.priceBasis.value).toBe('net_of_rebate');
  });
  it('bedrooms resolve to 4 — hero and source panel now agree', () => {
    expect(n.beds.value).toEqual({ min: 4, max: 4 });
  });
  it('tenure derives from the listing text, labelled as derived', () => {
    expect(n.ownershipType.state).toBe('known');
    expect(n.ownershipType.value).toBe('Freehold');
    expect(n.ownershipType.provenance?.method).toMatch(/not a legal tenure record/i);
  });
});

describe('R2 — tenure derivation guardrails', () => {
  const base = {
    id: 'x', title: 'P', developer: 'D', city: 'Brampton',
    price_text: 'From $500,000', beds_text: '3 Bedrooms', sqft_text: '',
    selling_status: 'Selling', deposit_list: [] as string[], highlights: [] as string[],
  };
  it('"no condo fees" never resolves to Condominium', () => {
    const n = normalizeProjectRow({ ...base, highlights: ['Freehold towns, no condo fees'] });
    expect(n.ownershipType.value).toBe('Freehold');
  });
  it('unstated tenure stays unknown', () => {
    const n = normalizeProjectRow({ ...base, highlights: ['Near the park'] });
    expect(n.ownershipType.state).toBe('unknown');
  });
});

describe('R4 — builder alias table (reviewed pairs only)', () => {
  it('case/suffix variants canonicalize', () => {
    expect(canonicalDeveloperName('Branthaven')).toBe('Branthaven Homes');
    expect(canonicalDeveloperName('GREAT GULF')).toBe('Great Gulf');
    expect(canonicalDeveloperName('Digreen Homes')).toBe('DiGreen Homes');
  });
  it('evidenced misspellings canonicalize', () => {
    expect(canonicalDeveloperName('Tressure Hills')).toBe('Treasure Hill Homes');
    expect(canonicalDeveloperName('Roseheavn Homes')).toBe('Rosehaven Homes');
    expect(canonicalDeveloperName('Zancor Homes / Frenbrook')).toBe('Zancor Homes / Fernbrook');
  });
  it('medium-confidence pairs are NOT aliased', () => {
    expect(isAliasedDeveloper('Comcos Living')).toBe(false);
    expect(canonicalDeveloperName('Comcos Living')).toBe('Comcos Living');
    expect(canonicalDeveloperName('Some Unreviewed Builder')).toBe('Some Unreviewed Builder');
  });
});

describe('Q4 — finance prefill: typed basis column wins', () => {
  it('column basis beats silent text', () => {
    const prefill = buildPrefillFromRow({
      id: 'q1', slug: 'q', title: 'Q', city: 'East Gwillimbury',
      price_text: 'From the high $700s', price_basis: 'net',
      deposit_list: [], highlights: [],
    });
    expect(prefill.priceBasis).toBe('net');
  });
  it('text-derived basis still works with no column', () => {
    const prefill = buildPrefillFromRow({
      id: 'q2', slug: 'q2', title: 'Q2', city: 'Vaughan',
      price_text: 'From $799,990 (net of HST rebate)',
      deposit_list: [], highlights: [],
    });
    expect(prefill.priceBasis).toBe('net');
  });
});

describe('§4 — strict matching: parse of the exact audit query', () => {
  const q =
    'Show pre-construction only: 3-bedroom freehold townhomes in Brampton under $900,000. Exclude demo data. Only return homes matching all filters.';
  const f = parseFiltersDeterministic(q, emptySearchFilters());
  it('every constraint is structured, including strictness and legal tenure', () => {
    expect(f.city).toBe('Brampton');
    expect(f.maxPrice).toBe(900000);
    expect(f.minBeds).toBe(3);
    expect(f.propertyType).toBe('town');
    expect(f.tenure).toBe('pre-con');
    expect(f.excludeDemo).toBe(true);
    expect(f.strict).toBe(true);
    expect(f.legalTenure).toBe('freehold');
  });
  it('strictness persists across a follow-up and clears on relaxation', () => {
    const follow = parseFiltersDeterministic('Only the ones matching ALL of those — no possible matches', f);
    expect(follow.strict).toBe(true);
    expect(follow.city).toBe('Brampton');
    const relaxed = parseFiltersDeterministic('Ok relax that, show closest anyway', follow);
    expect(relaxed.strict).toBe(false);
  });
  it('sanitizeFilters round-trips the new fields and strips junk', () => {
    const s = sanitizeFilters({ strict: true, legalTenure: 'freehold', priceBasis: 'net', city: 'Brampton' });
    expect(s.strict).toBe(true);
    expect(s.legalTenure).toBe('freehold');
    expect(s.priceBasis).toBe('net');
    const junk = sanitizeFilters({ strict: 'yes', legalTenure: 'leasehold', priceBasis: 'gross' });
    expect(junk.strict).toBe(false);
    expect(junk.legalTenure).toBeNull();
    expect(junk.priceBasis).toBeNull();
  });
});

describe('§4 — strict evaluation of the audit-shaped candidate set', () => {
  const criteria = criteriaFromSearchFilters(
    parseFiltersDeterministic(
      'Show pre-construction only: 3-bedroom freehold townhomes in Brampton under $900,000. Exclude demo data. Only return homes matching all filters.',
      emptySearchFilters(),
    ),
  );
  const rollingWoods: MatchableRow = {
    id: 'rw', title: 'Rolling Woods', city: 'Brampton',
    price_text: 'Townhomes from the $600,000s', beds_text: '3 - 5 bedrooms',
    highlights: ['Freehold townhomes in Brampton'],
  };
  const mayaLike: MatchableRow = {
    id: 'maya', title: 'Maya Towns', city: 'Brampton',
    price_text: '$619,990', beds_text: '2 Bedroom - 3 Bedroom', highlights: [],
  };
  const westfieldLike: MatchableRow = {
    id: 'wf', title: 'Westfield – The Grand Semis', city: 'Brampton',
    price_text: 'Pricing TBA', beds_text: 'See floor plans',
    highlights: ['Grand semis backing onto greenspace'],
  };
  const countrysideLike: MatchableRow = {
    id: 'cs', title: 'Countryside Urban Towns', city: 'Brampton',
    price_text: 'Pricing TBA', beds_text: 'Stacked towns', highlights: [],
  };
  it('the one fully-evidenced freehold townhome is possible, not confirmed, until a unit record verifies beds + price together', () => {
    // Repair 3 (Dec 18): a band price ("$600,000s") is possible-only —
    // the budget criterion itself is unknown until an exact/unit price
    // publishes, so 'Budget' (not a duplicate 'Exact unit' joint-gating
    // label, which only fires when beds AND price each confirm) names
    // what is unverified. Still never confirmed on project data alone.
    const ev = evaluateCandidate(rollingWoods, criteria);
    expect(ev.verdict).toBe('possible-match');
    expect(ev.criteria.find((c) => c.key === 'price')?.status).toBe('unknown');
    expect(ev.missingLabels).toContain('Budget');
    expect(ev.missingLabels).not.toContain('Exact unit');
    const withUnit = { ...rollingWoods, unitBeds: 3, unitPrice: 650000 };
    expect(evaluateCandidate(withUnit, criteria).verdict).toBe('confirmed-match');
  });
  it('unpublished tenure can only be possible — never a strict match', () => {
    const ev = evaluateCandidate(mayaLike, criteria);
    expect(ev.verdict).toBe('possible-match');
    expect(ev.criteria.find((c) => c.key === 'legalTenure')?.status).toBe('unknown');
  });
  it('a semi project fails outright (form conflict + TBA price)', () => {
    expect(evaluateCandidate(westfieldLike, criteria).verdict).toBe('does-not-match');
  });
  it('stacked towns fail a freehold townhome brief', () => {
    expect(evaluateCandidate(countrysideLike, criteria).verdict).toBe('does-not-match');
  });
  it('partition under strict criteria leaves no confirmable card without a unit record', () => {
    // Rolling Woods is possible, not confirmed, until a unit record
    // verifies beds + price together (band price = Budget unknown);
    // Maya Towns stays
    // possible (unpublished tenure). Nothing confirms on project data.
    const p = partitionCandidates([rollingWoods, mayaLike, westfieldLike, countrysideLike], criteria);
    expect(p.confirmed.map((c) => c.row.id)).toEqual([]);
    expect(p.possible.map((c) => c.row.id)).toEqual(['rw', 'maya']);
  });
  it('parsePriceBand stays consistent from its new shared home', () => {
    expect(parsePriceBand('From the high $700s')).toEqual({ floor: 700000, ceiling: 799999 });
    expect(parsePriceBand('Detached from the $1.1Ms')).toEqual({ floor: 1100000, ceiling: 1199999 });
    expect(parsePriceBand('From $799,990')).toBeNull();
  });
});

describe('§5 REQUIRED FIXTURE + F2 — remaining-total vs closing-day balance', () => {
  const D = (dollars: number) => dollars * 100;
  // Brief fixture: $799,990 net · 20% down · $100,000 deposits SCHEDULED,
  // $0 paid · FTB · legal $2,000 · levy assumption $9,605 · reserve $5,000.
  const input: PurchaseInput = {
    priceCents: D(799990),
    priceBasis: 'net',
    intent: 'END_USER',
    depositMilestones: [
      {
        label: 'Deposit',
        dueKind: 'days',
        dueDays: 30,
        dueDate: null,
        dueLabel: 'in 30 days',
        amountCents: D(100000),
        kind: 'dollars',
        basisNote: 'scheduled',
        status: 'scheduled',
        paid: false,
      } as PurchaseInput['depositMilestones'][number],
    ],
    fundsCents: null,
    fundsDate: null,
    paidDeposits: [],
    plannedDownPct: 20,
    monthlyContributionCents: null,
    reserveCents: D(5000),
    ratePct: 5,
    amortYears: 25,
    monthlyCosts: {},
    closingAdjustments: { legalCents: D(2000), devChargesCents: D(9605) },
    firstTimeBuyer: true,
    incentives: [],
  };
  const r = calculatePurchase(input);
  it('every brief figure reproduces', () => {
    expect(r.plannedDownCents).toBe(D(159998));
    expect(r.closingCosts.landTransferTaxCents).toBe(1247480); // $12,474.80
    expect(r.closingCosts.lttRebateCents).toBe(D(4000));
    expect(r.closingCosts.estimatedClosingCents).toBe(D(20079.8));
    expect(r.totalPurchaseCashCents).toBe(D(180077.8));
    expect((r.totalPurchaseCashCents as number) + D(5000)).toBe(D(185077.8));
    expect(r.closingDayCashCents).toBe(D(80077.8));
    // No HST rebate is subtracted from a net price.
    expect(r.hst.rebateCents).toBe(0);
    expect(r.assumptions.join(' ')).toMatch(/net of the HST rebate/i);
  });
  it('F2: remaining TOTAL down ($159,998) and closing-day balance ($59,998) are separate fields', () => {
    expect(r.additionalDownCents).toBe(D(159998));
    expect(r.closingDayDownBalanceCents).toBe(D(59998));
  });
});

describe('F4 — published "no condo fees" reaches the plan as a confirmed $0', () => {
  it('NGT-shaped row: prefill flags it and the draft inherits 0, never overwriting a buyer value', () => {
    const prefill = buildPrefillFromRow({
      id: '13e7a826-0000-0000-0000-000000000000',
      slug: 'north-gate-trails-ajax',
      title: 'North Gate Trails',
      city: 'Ajax',
      developer: 'Lakeview Homes',
      price_text: 'From $599,990',
      deposit_list: [],
      highlights: ['All freehold — no condo fees'],
      incentives_list: [],
    });
    expect(prefill.noCondoFees).toBe(true);
    const applied = applyPrefillToDraft(emptyDraft(), prefill);
    expect(applied.monthlyCondoFeesCents).toBe(0);
    const buyerSet = { ...emptyDraft(), monthlyCondoFeesCents: 25000 };
    expect(applyPrefillToDraft(buyerSet, prefill).monthlyCondoFeesCents).toBe(0);
    const sameProjectBuyerSet = { ...applied, monthlyCondoFeesCents: 25000 };
    expect(applyPrefillToDraft(sameProjectBuyerSet, prefill).monthlyCondoFeesCents).toBe(25000);
  });
});
