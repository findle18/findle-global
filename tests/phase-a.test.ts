// tests/phase-a.test.ts — Findle rectification Phase A (shared foundations).
//
// Covers the task's acceptance tests:
//   T01  same-record resolution across ID forms
//   T03  invalid + valid IDs (valid selections survive)
//   Engine fixtures: mortgage $639,992 @ 5%/6%/7%; cash fixtures A and B
//   T05  $799,990 + net basis + collection survives reopening
//   T06  late project fetch does not reset buyer values
//   T07  schema migration + guest/account conflict
//   Deposit parser: K/× notation, cumulative top-ups, NGT 30' schedule
//
// Baseline: the 7 known failures (6 db-integrity + 1 stale finance
// assertion) are untouched by this file.

import { describe, it, expect, beforeAll } from 'vitest';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });

// finance-ui.ts and finance-store.ts create Supabase clients at import
// time, so they are loaded dynamically AFTER dotenv has run (static
// imports hoist above config) — same pattern as finance-integration.
const financeUi = await import('../app/components/finance/finance-ui');
const {
  emptyDraft,
  writeDraft,
  readDraft,
  parseDraft,
  applyPrefillToDraft,
  draftFromApiPlan,
  buildPlanSnapshot,
  calculateDraft,
  DRAFT_VERSION,
  PLAN_SCHEMA_VERSION,
} = financeUi;
type ProjectPrefill = import('../app/components/finance/finance-ui').ProjectPrefill;
type ApiPlan = import('../app/components/finance/finance-ui').ApiPlan;
const { validatePlanPayload } = await import('../lib/finance-store');

import {
  parseProjectId,
  normalizeCompareIds,
  compareUrl,
  resolveProjectRow,
  resolveCompareSelection,
  asLookupClient,
  COMPARE_MAX,
  type ProjectLookupClient,
} from '../lib/project-resolver';
import {
  normalizeProjectRow,
  buyerAssumption,
  toFinanceBasis,
  fromFinanceBasis,
} from '../lib/normalized-project';
import { parseDepositLines, type DepositPlan } from '../lib/deposits';
import {
  buildDepositMilestones,
  calculatePurchase,
  ENGINE_VERSION,
  type PurchaseInput,
} from '../lib/finance-engine';
import { monthlyMortgagePaymentCents } from '../lib/finance';

const D = (dollars: number) => dollars * 100; // dollars -> cents

const UUID_A = '13e7a826-deb5-4886-aa8f-1291f6367b89'; // North Gate Trails (live id)
const UUID_B = 'cb979544-f156-4be2-ab72-07b14750ae4e'; // Five Oaks (live id)

/** Stub lookup client: two canned rows, by id and by slug. */
function stubDb(): ProjectLookupClient {
  const rows: Record<string, Record<string, unknown>> = {
    [UUID_A]: { id: UUID_A, slug: 'north-gate-trails-ajax', title: 'North Gate Trails', city: 'Ajax' },
    [UUID_B]: { id: UUID_B, slug: 'five-oaks-oakville', title: 'Five Oaks', city: 'Oakville' },
  };
  const bySlug: Record<string, Record<string, unknown>> = {
    'north-gate-trails-ajax': rows[UUID_A],
    'five-oaks-oakville': rows[UUID_B],
  };
  return {
    from: () => ({
      select: () => ({
        eq: (col: string, value: string) => ({
          maybeSingle: async () => ({
            data: (col === 'id' ? rows[value] : bySlug[value]) ?? null,
            error: null,
          }),
        }),
      }),
    }),
  };
}

const NGT_DEPOSIT_LINES = [
  'Back-to-Back Towns: $70,000 total — 7 × $10,000 (signing to 180 days)',
  'Dual Frontage & Street Towns: $80,000 total — 5 × $10,000 + 2 × $15,000 (to 180 days)',
  "30' Detached: $100,000 total — $10K + $15K + $15K + $20K × 3 (to 150 days)",
  "37' Detached: $120,000 total — $10K + $20K × 3 + $25K × 2 (to 150 days)",
  'Cheques payable to: ESTATES OF NORTHGATE INC.',
];

const FIVE_OAKS_DEPOSIT_LINES = [
  'Payable to: Caivan (Lions Valley) Inc. (confirm business name before issuing cheques)',
  'Towns: $80,000–$110,000 total, staged signing to 330 days (Oct 2026 price list)',
  'Singles: $145,000–$170,000 total, staged signing to 330 days (Oct 2026 price list)',
  'Additional $25,000 on lots 2–21, payable at 365 days',
];

function ngtPrefill(): ProjectPrefill {
  return {
    id: UUID_A,
    slug: 'north-gate-trails-ajax',
    title: 'North Gate Trails',
    city: 'Ajax',
    developer: 'Lakeview Homes',
    priceText: 'From $559,990',
    priceCents: D(559990),
    priceBasis: 'unknown',
    priceVerified: true, // Phase 3: exact published price ("From $559,990")
    depositPlans: parseDepositLines(NGT_DEPOSIT_LINES).plans,
    depositPayee: 'ESTATES OF NORTHGATE INC.',
    incentives: [],
    occupancyLines: [],
    closingLines: [],
    isPilot: false,
    noCondoFees: false,
    pilotNote: '',
  };
}

/** Minimal valid purchase input; override per test. */
function baseInput(overrides: Partial<PurchaseInput> = {}): PurchaseInput {
  return {
    priceCents: D(799990),
    priceBasis: 'net',
    intent: 'END_USER',
    depositMilestones: [],
    fundsCents: D(200000),
    fundsDate: '2026-11-06',
    paidDeposits: [],
    plannedDownPct: 20,
    monthlyContributionCents: null,
    reserveCents: null,
    ratePct: 4.79,
    amortYears: 25,
    monthlyCosts: {
      taxCents: D(500),
      condoFeesCents: D(0),
      utilitiesCents: D(250),
      insuranceCents: D(100),
      otherCents: D(0),
    },
    closingAdjustments: {},
    firstTimeBuyer: true,
    occupancyDate: '2027-11-01',
    finalClosingDate: '2027-12-01',
    startDate: '2026-11-06',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// T01 — same-record resolution across ID forms
// ---------------------------------------------------------------------------

describe('T01 — canonical project ID resolver', () => {
  it('c21-<uuid>, bare UUID and slug classify to the same identity', () => {
    const a = parseProjectId(`c21-${UUID_A}`);
    const b = parseProjectId(UUID_A);
    expect(a.kind).toBe('c21');
    expect(b.kind).toBe('bare-uuid');
    expect(a.bareUuid).toBe(UUID_A);
    expect(b.bareUuid).toBe(UUID_A);
    expect(a.canonicalRouteId).toBe(`c21-${UUID_A}`);
    expect(b.canonicalRouteId).toBe(`c21-${UUID_A}`);
    expect(parseProjectId('north-gate-trails-ajax').kind).toBe('slug');
    expect(parseProjectId('north-gate-trails-ajax').slug).toBe('north-gate-trails-ajax');
  });

  it('resolves c21-, bare-UUID and slug forms to the SAME record', async () => {
    const db = stubDb();
    const viaC21 = await resolveProjectRow(`c21-${UUID_A}`, db);
    const viaBare = await resolveProjectRow(UUID_A, db);
    const viaSlug = await resolveProjectRow('north-gate-trails-ajax', db);
    expect(viaC21.ok && viaC21.row.id).toBe(UUID_A);
    expect(viaBare.ok && viaBare.row.id).toBe(UUID_A);
    expect(viaSlug.ok && viaSlug.row.id).toBe(UUID_A);
    expect(viaC21.ok && viaC21.row.title).toBe('North Gate Trails');
  });

  it('demo ids are an explicit namespace, never a live project', async () => {
    expect(parseProjectId('demo-1').kind).toBe('demo');
    // PR1 (Dec 19, 2026): demo resale hidden behind flag OFF
    // (lib/flags.ts) — demo ids never resolve publicly.
    const r = await resolveProjectRow('demo-1', stubDb());
    expect(r.ok).toBe(false);
  });

  it('the legacy projects table is never consulted (no such lookup exists)', () => {
    // The resolver only ever queries CANONICAL_PROJECT_TABLE. A stub
    // that records table names proves it.
    const seen: string[] = [];
    const db: ProjectLookupClient = {
      from: (table: string) => {
        seen.push(table);
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: UUID_A }, error: null }),
            }),
          }),
        };
      },
    };
    return resolveProjectRow(UUID_A, db).then(() => {
      expect(seen).toEqual(['c21_portal_listings']);
    });
  });
});

// ---------------------------------------------------------------------------
// T03 — invalid + valid IDs
// ---------------------------------------------------------------------------

describe('T03 — invalid IDs keep the valid selections', () => {
  it('normalizeCompareIds dedupes by canonical identity, keeps order, caps at 3', () => {
    expect(COMPARE_MAX).toBe(3);
    const n = normalizeCompareIds([
      `c21-${UUID_A}`,
      UUID_A, // same project as the first — duplicate
      'north-gate-trails-ajax', // slug, kept for resolution
      `c21-${UUID_B}`,
      'not a real id!!',
      `c21-${UUID_A}`,
    ]);
    expect(n.ids).toEqual([`c21-${UUID_A}`, 'north-gate-trails-ajax', `c21-${UUID_B}`]);
    expect(n.invalid.map((i) => i.raw)).toContain('not a real id!!');
    expect(n.dropped.some((d) => d.reason.includes('already in the comparison'))).toBe(true);
  });

  it('more than 3 valid ids truncates with an explanation, keeping the first 3', () => {
    const n = normalizeCompareIds([
      `c21-${UUID_A}`,
      `c21-${UUID_B}`,
      'five-oaks-oakville',
      'north-gate-trails-ajax',
    ]);
    expect(n.ids).toHaveLength(3);
    expect(n.truncated).toBe(true);
    expect(n.dropped.some((d) => d.reason.includes('Only 3 projects'))).toBe(true);
  });

  it('compareUrl only emits normalized ids — never a placeholder', () => {
    expect(compareUrl([`c21-${UUID_A}`, UUID_A])).toBe(`/compare?ids=c21-${UUID_A}`);
    expect(compareUrl([])).toBe('/compare');
    expect(compareUrl([null, undefined, ''])).toBe('/compare');
  });

  it('resolveCompareSelection returns the valid rows plus one explanation per bad id', async () => {
    const { rows, problems } = await resolveCompareSelection(
      [`c21-${UUID_A}`, 'compare', UUID_B],
      stubDb(),
    );
    expect(rows.map((r) => r.id)).toEqual([UUID_A, UUID_B]);
    expect(problems).toHaveLength(1);
    expect(problems[0].raw).toBe('compare');
    expect(problems[0].reason).toMatch(/No project was found/);
  });
});

// ---------------------------------------------------------------------------
// Shared engine — mortgage fixture + cash fixtures A and B
// ---------------------------------------------------------------------------

describe('shared calculation engine — mortgage fixture', () => {
  it('$639,992 @ 5%/6%/7% over 25yr (Canadian semi-annual compounding)', () => {
    expect(monthlyMortgagePaymentCents(D(639992), 5, 25)).toBe(372223);
    expect(monthlyMortgagePaymentCents(D(639992), 6, 25)).toBe(409471);
    expect(monthlyMortgagePaymentCents(D(639992), 7, 25)).toBe(448260);
  });

  it('detail-page figure matches the engine: $720K @ 4.79%/25yr = $4,101.90/mo', () => {
    // The old detail-page monthly-compounding formula gave $4,121.43.
    expect(monthlyMortgagePaymentCents(D(720000), 4.79, 25)).toBe(410190);
  });

  it('engine version is 1.4.0 (CMHC premium financed into the monthly payment, 2026-11-27)', () => {
    expect(ENGINE_VERSION).toBe('1.4.0');
  });
});

describe('shared calculation engine — cash fixtures A and B', () => {
  // Fixture A (audit §08): $799,990 net · 20% down · $100,000 deposit ·
  // first-time buyer · $2,000 legal · $9,605 dev charges · $5,000 reserve.
  function fixtureAInput(): PurchaseInput {
    return baseInput({
      plannedDownPct: 20,
      paidDeposits: [{ amountCents: D(100000), date: '2026-11-01', deductedFromFunds: true, label: 'Deposit paid' }],
      reserveCents: D(5000),
      closingAdjustments: { legalCents: D(2000), devChargesCents: D(9605) },
    });
  }

  it('fixture A: total $180,077.80 excl. reserve / $185,077.80 with reserve / closing-day $80,077.80', () => {
    const r = calculatePurchase(fixtureAInput());
    expect(r.plannedDownCents).toBe(D(159998));
    expect(r.creditedDepositsCents).toBe(D(100000));
    expect(r.additionalDownCents).toBe(D(59998));
    // LTT $12,474.80 − FTB $4,000 = $8,474.80; + legal $2,000 + dev $9,605.
    expect(r.closingCosts.landTransferTaxCents).toBe(1247480);
    expect(r.closingCosts.lttRebateCents).toBe(400000);
    expect(r.closingCosts.estimatedClosingCents).toBe(D(20079.80));
    expect(r.totalPurchaseCashCents).toBe(D(180077.80));
    // The reserve is earmarked, never inside the purchase total.
    expect((r.totalPurchaseCashCents as number) + D(5000)).toBe(D(185077.80));
    expect(r.additionalClosingCashCents).toBe(D(80077.80));
  });

  it('fixture B: remaining cash $80,077.80 with the deposit counted ONCE', () => {
    const r = calculatePurchase(fixtureAInput());
    // Deposit inside the down payment, never added on top of it.
    expect(r.totalPurchaseCashCents).toBe(
      (r.plannedDownCents as number) + r.closingCosts.estimatedClosingCents,
    );
    expect(r.totalPurchaseCashCents).not.toBe(
      (r.plannedDownCents as number) + D(100000) + r.closingCosts.estimatedClosingCents,
    );
    expect(r.additionalClosingCashCents).toBe(D(80077.80));
  });
});

// ---------------------------------------------------------------------------
// Deposit parser — K/× notation, top-ups, NGT 30', Rolling Woods, Five Oaks
// ---------------------------------------------------------------------------

describe('deposit parser — K/× notation and the NGT 30\' schedule', () => {
  const plans = parseDepositLines(NGT_DEPOSIT_LINES).plans;
  const thirty = plans.find((p) => p.label === "30' Detached");
  const thirtySeven = plans.find((p) => p.label === "37' Detached");

  it('NGT 30\' parses as its real 6-instalment schedule', () => {
    expect(thirty).toBeDefined();
    const r = buildDepositMilestones([thirty as DepositPlan], D(559990), '2026-11-06');
    expect(r.milestones.map((m) => m.amountCents)).toEqual([
      D(10000), D(15000), D(15000), D(20000), D(20000), D(20000),
    ]);
    expect(r.totalCents).toBe(D(100000));
    expect(r.totalKnown).toBe(true);
    // No invented lump at the final date, no $99,990 residual plug.
    expect(r.milestones.every((m) => m.dueDate === null)).toBe(true);
    expect(r.warnings.join(' ')).not.toContain('99,990');
    expect(r.milestones[0].dueLabel).toMatch(/exact day per instalment not published/);
  });

  it('NGT 37\' parses as 6 instalments ($10K + $20K × 3 + $25K × 2)', () => {
    const r = buildDepositMilestones([thirtySeven as DepositPlan], D(559990), '2026-11-06');
    expect(r.milestones.map((m) => m.amountCents)).toEqual([
      D(10000), D(20000), D(20000), D(20000), D(25000), D(25000),
    ]);
    expect(r.totalCents).toBe(D(120000));
  });

  it('a lone "$10K at signing" is $10,000, not $10', () => {
    const r = buildDepositMilestones(
      [{ label: 'T', total: 10000, totalText: '$10,000', instalments: null, summary: '$10K at signing', note: null }],
      D(800000),
      '2026-11-06',
    );
    expect(r.milestones).toHaveLength(1);
    expect(r.milestones[0].amountCents).toBe(D(10000));
    expect(r.milestones[0].dueDate).toBe('2026-11-06');
  });

  it('cumulative top-ups sum per instalment (5% → 10% → 15% of $800,000)', () => {
    const r = buildDepositMilestones(
      [{
        label: 'T', total: 120000, totalText: '$120,000', instalments: null,
        summary: '5% at signing; balance to 10% at 60 days; balance to 15% at 120 days',
        note: null,
      }],
      D(800000),
      '2026-11-06',
    );
    expect(r.milestones.map((m) => m.amountCents)).toEqual([D(40000), D(40000), D(40000)]);
    expect(r.totalCents).toBe(D(120000));
  });

  it('a large residual gap is flagged, never plugged onto the final instalment', () => {
    const r = buildDepositMilestones(
      [{
        label: 'T', total: 100000, totalText: '$100,000',
        instalments: [
          { when: 'At signing', amount: 50000 },
          { when: '30 days', amount: 40000 },
        ],
        summary: null, note: null,
      }],
      D(800000),
      '2026-11-06',
    );
    expect(r.milestones.map((m) => m.amountCents)).toEqual([D(50000), D(40000)]);
    expect(r.totalCents).toBe(D(90000));
    expect(r.warnings.join(' ')).toMatch(/difference of \$10,000\.00/);
  });
});

describe('deposit parser — Rolling Woods and Five Oaks (live shapes)', () => {
  it('Rolling Woods: stated $80,000 total survives as one undated milestone', () => {
    const parsed = parseDepositLines(['$80,000 deposit program spread over 180 days']);
    expect(parsed.plans).toHaveLength(1);
    expect(parsed.plans[0].total).toBe(80000);
    const r = buildDepositMilestones(parsed.plans, D(600000), '2026-11-06');
    expect(r.milestones).toHaveLength(1);
    expect(r.milestones[0].amountCents).toBe(D(80000));
    expect(r.milestones[0].dueDate).toBeNull();
    expect(r.totalCents).toBe(D(80000));
    expect(r.totalKnown).toBe(true);
  });

  it('Five Oaks: ranges never become scalar totals; the $25K lot charge is a supplement', () => {
    const parsed = parseDepositLines(FIVE_OAKS_DEPOSIT_LINES);
    const towns = parsed.plans.find((p) => p.label === 'Towns');
    const singles = parsed.plans.find((p) => p.label === 'Singles');
    const supplement = parsed.plans.find((p) => p.kind === 'supplement');
    expect(towns?.total).toBeNull();
    expect(towns?.totalText).toBe('$80,000–$110,000');
    expect(singles?.total).toBeNull();
    expect(singles?.totalText).toBe('$145,000–$170,000');
    expect(supplement).toBeDefined();
    expect(supplement?.total).toBe(25000);
    expect(supplement?.appliesTo).toMatch(/lots 2–21/);

    const r = buildDepositMilestones(parsed.plans, D(799106), '2026-11-06');
    expect(r.alternativePlans).toBe(true);
    expect(r.perPlanTotals).toEqual([
      { label: 'Towns', totalCents: null },
      { label: 'Singles', totalCents: null },
    ]);
    expect(r.supplements).toHaveLength(1);
    expect(r.supplements[0].totalCents).toBe(D(25000));
    // The supplement is never a peer plan total and never summed in.
    expect(JSON.stringify(r.perPlanTotals)).not.toContain('25000');
  });
});

// ---------------------------------------------------------------------------
// Normalized facts (§5)
// ---------------------------------------------------------------------------

describe('normalized facts — field-state contract', () => {
  it('price basis maps between the normalized and finance enums', () => {
    expect(toFinanceBasis('net_of_rebate')).toBe('net');
    expect(toFinanceBasis('hst_included')).toBe('inclusive');
    expect(toFinanceBasis('hst_extra')).toBe('exclusive');
    expect(fromFinanceBasis('net')).toBe('net_of_rebate');
  });

  it('adapter: known price + basis from price text; unknown beds/geo stay unknown', () => {
    const n = normalizeProjectRow({
      id: UUID_A,
      slug: 'north-gate-trails-ajax',
      title: 'North Gate Trails',
      city: 'Ajax',
      developer: 'Lakeview Homes',
      price_text: 'From $799,990 (net of HST rebate)',
      price_basis: null,
      beds_text: 'See documents',
      sqft_text: 'See Documents',
      deposit_list: [],
      selling_status: 'Selling',
      latitude: null,
      longitude: null,
      property_type: 'Freehold',
    });
    expect(n.routeId).toBe(`c21-${UUID_A}`);
    expect(n.priceCents.state).toBe('known');
    expect(n.priceCents.value).toBe(D(799990));
    expect(n.priceBasis.state).toBe('known');
    expect(n.priceBasis.value).toBe('net_of_rebate');
    expect(n.beds.state).toBe('unknown');
    expect(n.beds.rawText).toBe('See documents');
    expect(n.sqft.state).toBe('unknown');
    expect(n.geo.state).toBe('unknown');
    expect(n.geo.value).toBeNull();
    expect(n.statusKind).toBe('selling');
  });

  it('a known $0 stays distinct from unpublished', () => {
    const zero = normalizeProjectRow({ id: UUID_A, price_text: '$0', beds_text: '', sqft_text: '' });
    expect(zero.priceCents.state).toBe('known');
    expect(zero.priceCents.value).toBe(0);
    const unpublished = normalizeProjectRow({ id: UUID_A, price_text: 'Pricing TBA', beds_text: '', sqft_text: '' });
    expect(unpublished.priceCents.state).toBe('unknown');
    expect(unpublished.priceCents.value).toBeNull();
  });

  it('bedroom and sqft ranges parse; coordinates pass through when present', () => {
    const n = normalizeProjectRow({
      id: UUID_A,
      price_text: 'From $599,990',
      beds_text: '2 Bedroom - 3 Bedroom',
      sqft_text: '1198 - 1709 Sq.Ft',
      latitude: 43.65,
      longitude: -79.38,
    });
    expect(n.beds.value).toEqual({ min: 2, max: 3 });
    expect(n.sqft.value).toEqual({ min: 1198, max: 1709 });
    expect(n.geo.value).toEqual({ latitude: 43.65, longitude: -79.38 });
  });

  it('buyer-entered values are labelled assumptions, never builder-verified', () => {
    const a = buyerAssumption(D(799990), 'buyer price');
    expect(a.state).toBe('known');
    expect(a.provenance?.method).toMatch(/never builder-verified/);
    expect(a.provenance?.sourceRef).toBe('buyer-entered');
  });
});

// ---------------------------------------------------------------------------
// Snapshots — T05 / T06 / T07
// ---------------------------------------------------------------------------

describe('finance-plan snapshots — T05/T06/T07', () => {
  beforeAll(() => {
    const store = new Map<string, string>();
    (globalThis as unknown as Record<string, unknown>).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    };
  });

  function buyerDraft() {
    const draft = emptyDraft();
    draft.projectId = UUID_A;
    draft.projectTitle = 'North Gate Trails';
    draft.city = 'Ajax';
    draft.priceCents = D(799990);
    draft.priceBasis = 'net';
    draft.priceSource = 'buyer-estimate';
    draft.priceText = 'From $559,990';
    draft.unitLabel = "30' Detached";
    draft.selectedDepositPlan = "30' Detached";
    draft.depositPlans = parseDepositLines(NGT_DEPOSIT_LINES).plans;
    draft.fundsCents = D(200000);
    draft.fundsDate = '2026-11-06';
    draft.plannedDownPct = 20;
    draft.ratePct = 4.79;
    draft.amortYears = 25;
    draft.finalClosingDate = '2027-12-01';
    draft.occupancyDate = '2027-11-01';
    draft.startDate = '2026-11-06';
    return draft;
  }

  it('T05: $799,990 + net basis + collection survives reopening (F05)', () => {
    const draft = buyerDraft();
    const before = calculateDraft(draft);
    writeDraft(draft);
    // Reopen: read the stored draft, then apply the server prefill for
    // the SAME project (the old code overwrote price/basis/collection
    // here and autosave persisted the damage).
    const reopened = readDraft();
    expect(reopened).not.toBeNull();
    const afterPrefill = applyPrefillToDraft(reopened as ReturnType<typeof emptyDraft>, ngtPrefill());
    expect(afterPrefill.priceCents).toBe(D(799990));
    expect(afterPrefill.priceBasis).toBe('net');
    expect(afterPrefill.priceSource).toBe('buyer-estimate');
    expect(afterPrefill.selectedDepositPlan).toBe("30' Detached");
    expect(afterPrefill.unitLabel).toBe("30' Detached");
    // Same engine + same inputs = same result.
    expect(calculateDraft(afterPrefill).hash).toBe(before.hash);
  });

  it('T06: a late project fetch does not reset buyer values; a genuine project change does', () => {
    const draft = buyerDraft();
    const late = applyPrefillToDraft(draft, ngtPrefill());
    expect(late.priceCents).toBe(D(799990));
    expect(late.selectedDepositPlan).toBe("30' Detached");

    const other = ngtPrefill();
    other.id = UUID_B;
    other.title = 'Five Oaks';
    other.priceCents = D(799106);
    other.priceBasis = 'net';
    const changed = applyPrefillToDraft(draft, other);
    expect(changed.projectId).toBe(UUID_B);
    expect(changed.priceCents).toBe(D(799106));
    expect(changed.priceBasis).toBe('net');
    expect(changed.selectedDepositPlan).toBeNull();
  });

  it('T06b: genuinely absent fields are still filled on the same project', () => {
    const draft = emptyDraft();
    draft.projectId = UUID_A;
    draft.projectTitle = 'North Gate Trails';
    const filled = applyPrefillToDraft(draft, ngtPrefill());
    expect(filled.priceCents).toBe(D(559990));
    expect(filled.priceBasis).toBe('unknown');
    expect(filled.depositPlans.length).toBeGreaterThan(0);
  });

  it('T07: a v1 guest draft migrates non-destructively', () => {
    const v1 = {
      ...buyerDraft(),
      version: 1,
      snapshotVersion: undefined,
      sourceSnapshot: undefined,
      planUpdatedAt: undefined,
    };
    delete (v1 as Record<string, unknown>).snapshotVersion;
    delete (v1 as Record<string, unknown>).sourceSnapshot;
    delete (v1 as Record<string, unknown>).planUpdatedAt;
    const parsed = parseDraft(JSON.stringify(v1));
    expect(parsed.draft).not.toBeNull();
    expect(parsed.migratedFrom).toBe(1);
    expect(parsed.warning).toMatch(/updated to the current format/);
    expect(parsed.draft?.version).toBe(DRAFT_VERSION);
    expect(parsed.draft?.snapshotVersion).toBe(PLAN_SCHEMA_VERSION);
    expect(parsed.draft?.priceCents).toBe(D(799990));
    expect(parsed.draft?.selectedDepositPlan).toBe("30' Detached");
    expect(parsed.draft?.sourceSnapshot?.projectId).toBe(UUID_A);
    expect(parsed.rawForExport).toBeNull();
  });

  it('T07: unsupported and corrupt drafts are kept for recovery, never silently cleared', () => {
    const future = parseDraft(JSON.stringify({ version: 99, priceCents: D(799990) }));
    expect(future.draft).toBeNull();
    expect(future.warning).toMatch(/newer format/);
    expect(future.rawForExport).toContain('"version":99');

    const corrupt = parseDraft('{not json');
    expect(corrupt.draft).toBeNull();
    expect(corrupt.warning).toMatch(/could not be read/);
    expect(corrupt.rawForExport).toBe('{not json');
  });

  it('T07: guest/account conflict — opening a saved account plan restores ITS values, not a merge', () => {
    const guest = buyerDraft(); // $799,990, 30' Detached
    writeDraft(guest);
    const apiPlan: ApiPlan = {
      id: '11111111-2222-3333-4444-555555555555',
      name: 'NGT saved plan',
      project_id: UUID_A,
      inputs: {
        ...emptyDraft(),
        version: 1,
        projectId: UUID_A,
        projectTitle: 'North Gate Trails',
        priceCents: D(559990),
        priceBasis: 'unknown',
        priceSource: 'starting-price',
        unitLabel: 'Back-to-Back Towns',
        selectedDepositPlan: 'Back-to-Back Towns',
      },
      snapshot: null,
      checklist: [],
      created_at: '2026-11-10T00:00:00Z',
      updated_at: '2026-11-10T00:00:00Z',
    };
    const restored = draftFromApiPlan(apiPlan);
    expect(restored.version).toBe(DRAFT_VERSION);
    expect(restored.priceCents).toBe(D(559990));
    expect(restored.selectedDepositPlan).toBe('Back-to-Back Towns');
    expect(restored.unitLabel).toBe('Back-to-Back Towns');
    expect(restored.savedPlanId).toBe(apiPlan.id);
    // The guest draft on the device is untouched until the user opens
    // the account plan (an explicit action writes it over).
    expect(readDraft()?.priceCents).toBe(D(799990));
    writeDraft(restored);
    expect(readDraft()?.priceCents).toBe(D(559990));
  });

  it('T07b: persisted snapshot metadata validates — v2 accepted, v99 rejected', () => {
    const ok = validatePlanPayload({
      name: 'Plan',
      project_id: UUID_A,
      inputs: { version: 2, snapshotMeta: { schemaVersion: 2, engineVersion: '1.1.0' } },
      snapshot: {},
      checklist: [],
    });
    expect(ok).toBeNull();
    const bad = validatePlanPayload({
      name: 'Plan',
      project_id: UUID_A,
      inputs: { version: 2, snapshotMeta: { schemaVersion: 99 } },
      snapshot: {},
      checklist: [],
    });
    expect(bad).toMatch(/schemaVersion is not supported/);
  });

  it('buildPlanSnapshot keeps raw inputs separate from recalculated results', () => {
    const draft = buyerDraft();
    const { result, hash } = calculateDraft(draft);
    const snap = buildPlanSnapshot(draft, result, hash);
    expect(snap.schemaVersion).toBe(PLAN_SCHEMA_VERSION);
    expect(snap.canonicalProjectId).toBe(`c21-${UUID_A}`);
    expect(snap.engineVersion).toBe(ENGINE_VERSION);
    expect(snap.snapshotHash).toBe(hash);
    expect(snap.inputs.priceCents).toBe(D(799990));
    expect(snap.inputs.selectedDepositPlan).toBe("30' Detached");
    expect(snap.results.totalPurchaseCashCents).toBe(result.totalPurchaseCashCents);
    // Re-running the snapshot's inputs under the same engine reproduces it.
    const rerun = calculatePurchase({
      ...baseInput({
        priceCents: snap.inputs.priceCents,
        priceBasis: snap.inputs.priceBasis,
        plannedDownPct: snap.inputs.plannedDownPct,
        paidDeposits: snap.inputs.paidDeposits,
      }),
    });
    expect(rerun.plannedDownCents).toBe(result.plannedDownCents);
  });

  it('asLookupClient adapts a stub client for the resolver', async () => {
    const db = asLookupClient({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { id: UUID_A }, error: null }),
          }),
        }),
      }),
    });
    const r = await resolveProjectRow(UUID_A, db);
    expect(r.ok).toBe(true);
  });
});
