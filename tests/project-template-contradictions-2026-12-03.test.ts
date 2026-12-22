// Project-template contradictions (Dec 3, 2026 audit — Arbor Grove).
// Every module must read ONE source record: deposit schedule vs
// finance/cash, with-offer wording, monthly treatment, storeys/home
// types, documents/sources, dates, and conflicting claims. Pure logic
// + static source checks. No network, no DB.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDepositLines, depositWhenDueDays } from '../lib/deposits';
import { buildDepositMilestones } from '../lib/finance-engine';
import { reconciledPilotNote } from '../lib/finance-pilot';
import {
  normalizeProjectRow,
  parseStoreys,
  parseHomeTypes,
  extractRecordSourceDate,
} from '../lib/normalized-project';
import { detectLocationConflict, detectPriceConflict } from '../lib/project-conflicts';
import { documentLabel } from '../lib/format';

const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

// The Arbor Grove record shape (fixture snapshot, tests/fixtures).
const ARBOR = {
  id: '3cf4646d-1f8a-4470-be4d-6ac4785abd4b',
  slug: 'arbor-grove-brampton',
  title: 'Arbor Grove',
  city: 'Brampton',
  developer: 'Royal Pine Homes',
  price_text: 'From $711,000',
  beds_text: '3–4 Bedrooms',
  sqft_text: '1,600 - 2,150 Sq.Ft',
  selling_status: 'Selling Now',
  neighborhood: 'Castlemore - north of Castlemore Rd, west of Gore Rd',
  highlights: [
    'Freehold townhomes from $711,000 net (Royal Pine Homes)',
    '1,600–2,150 sq ft, 3-storey towns, 3–4 bedrooms',
    'Castlemore neighbourhood, Brampton — Countryside Dr & McVean Dr',
    'Near Gore Meadows Community Centre; no condo fees',
    'Deposit $80,000 total over 320 days',
    'Estimated completion 2028',
    'Launched November 2026 — now selling (Royal Pine price list, Nov 24, 2026; broker launch event Nov 25, 2026)',
  ],
  deposit_list: [
    '$80,000 total — $10,000 with offer; $10,000 in 60 days; $10,000 in 90 days; $10,000 in 120 days; $10,000 in 180 days; $10,000 in 220 days; $10,000 in 280 days; $10,000 in 320 days (per Royal Pine price list, Nov 24, 2026)',
  ],
  created_at: '2026-11-04T00:00:00Z',
  updated_at: '2026-11-04T00:00:00Z',
};

describe('deposit schedule present → finance must not deny it', () => {
  it('stale pilot note claiming no deposit is dropped when a schedule is on file', () => {
    expect(reconciledPilotNote(ARBOR.id, true)).toBe('');
    // …and kept when the record really has no schedule.
    expect(reconciledPilotNote(ARBOR.id, false)).toContain(
      'No deposit structure published',
    );
  });

  it('a note claiming a published deposit is dropped when none is on file', () => {
    const fiveOaks = 'cb979544-f156-4be2-ab72-07b14750ae4e';
    expect(reconciledPilotNote(fiveOaks, false)).toBe('');
    expect(reconciledPilotNote(fiveOaks, true)).toContain('Deposit structure published');
  });

  it('FinancePreview + Test My Purchase read the reconciled note', () => {
    expect(read('app/components/finance/FinancePreview.tsx')).toContain(
      'reconciledPilotNote(',
    );
    expect(read('app/components/finance/finance-ui.ts')).toContain(
      'reconciledPilotNote(bare, parsed.plans.length > 0)',
    );
  });
});

describe('with-offer vs at-signing: one wording, from the same field', () => {
  it('Arbor schedule parses to a table keeping "With offer"', () => {
    const { plans } = parseDepositLines(ARBOR.deposit_list);
    expect(plans).toHaveLength(1);
    expect(plans[0].total).toBe(80000);
    expect(plans[0].instalments).toHaveLength(8);
    expect(plans[0].instalments![0]).toEqual({ when: 'With offer', amount: 10000 });
    expect(plans[0].instalments![1].when).toBe('60 days');
  });

  it('finance first milestone reads the same "With offer"', () => {
    const { plans } = parseDepositLines(ARBOR.deposit_list);
    const built = buildDepositMilestones(plans, 71100000, null);
    expect(built.totalCents).toBe(8000000);
    expect(built.milestones[0].dueLabel).toBe('With offer');
    expect(built.milestones[0].dueDays).toBe(0);
  });

  it('summary-path segments keep the published wording too', () => {
    const { plans } = parseDepositLines([
      'Towns: $25,000 with offer + $25,000 at 60/90/120 days ($100,000 total)',
    ]);
    const built = buildDepositMilestones(plans, 70000000, null);
    expect(built.milestones[0].dueLabel).toBe('With offer');
  });

  it('"with offer/signing" still reads At signing everywhere', () => {
    const { plans } = parseDepositLines([
      'Towns: $80,000 total - $20,000 with offer/signing; $15,000 at 30/60/120/180 days (5 instalments)',
    ]);
    expect(plans[0].instalments![0].when).toBe('At signing');
    const built = buildDepositMilestones(plans, 70000000, null);
    expect(built.milestones[0].dueLabel).toBe('At signing');
  });

  it('day-0 derivation is shared', () => {
    expect(depositWhenDueDays('With offer')).toBe(0);
    expect(depositWhenDueDays('At signing')).toBe(0);
    expect(depositWhenDueDays('60 days')).toBe(60);
  });
});

describe('monthly: one assumption-based treatment', () => {
  it('FinancePreview no longer says "not calculable"', () => {
    const src = read('app/components/finance/FinancePreview.tsx');
    expect(src).not.toContain('not calculable from published');
    expect(src).toContain('assumption-based');
  });

  it('mortgage widget labels its figure assumption-based with the assumptions', () => {
    const src = read('app/projects/[slug]/DetailClient.tsx');
    expect(src).toContain('Estimated monthly (assumption-based)');
    expect(src).toContain('Assumption-based estimate');
    expect(src).toContain('Not a builder-published figure');
  });
});

describe('storeys / home types: overview and fact grid, same source', () => {
  it('Arbor derives 3 storeys + Townhomes from its overview text', () => {
    const n = normalizeProjectRow(ARBOR as unknown as Record<string, unknown>);
    expect(n.storeys.value).toBe('3 storeys');
    expect(n.homeTypes.value).toBe('Townhomes');
  });

  it('nothing stated → unknown (grid says Not published, overview asserts nothing)', () => {
    const n = normalizeProjectRow({
      id: 'x',
      title: 'Quiet Project',
      highlights: ['Near the park'],
    });
    expect(n.storeys.state).toBe('unknown');
    expect(n.homeTypes.state).toBe('unknown');
  });

  it('property_type column wins over derived text', () => {
    const n = normalizeProjectRow({
      id: 'x',
      property_type: 'Condominium',
      highlights: ['Freehold townhomes'],
    });
    expect(n.homeTypes.value).toBe('Condominium');
  });

  it('"no condo fees" never derives Condominiums; semi is not detached', () => {
    expect(parseHomeTypes('Freehold towns, no condo fees')).toEqual(['Townhomes']);
    expect(parseHomeTypes('Semi-detached homes')).toEqual(['Semi-detached']);
    expect(parseHomeTypes('Detached and semi-detached')).toEqual([
      'Semi-detached',
      'Detached',
    ]);
  });

  it('word-number and multi-tower storeys', () => {
    expect(parseStoreys('three-storey towns')).toEqual([3]);
    expect(parseStoreys('Two towers (32 and 39 storeys)')).toEqual([39]);
    expect(parseStoreys('32-storey and 39-storey towers')).toEqual([32, 39]);
  });

  it('fact grid reads the normalized facts, no hardcoded Not published storeys', () => {
    // Signup Phase 3 supersedes the old grid: missing facts are listed
    // once in the "Not released yet" box, never as scattered
    // "Not published" cells.
    const src = read('app/futuristic-project-detail/FuturisticProjectDetail.tsx');
    expect(src).toContain('buyerSummary.rows');
    expect(src).toContain('Not released yet');
    expect(src).not.toContain('Storeys / Units');
  });
});

describe('documents vs sources: single source', () => {
  it('Sources builder-document row reads the same documents list as the header', () => {
    const src = read('app/projects/[slug]/page.tsx');
    expect(src).toContain('Builder documents on file (${documents.length})');
    expect(src).toContain('builder document${documents.length === 1');
  });

  it('Drive links get numbered honest labels, never bare "Google Drive file"', () => {
    expect(
      documentLabel('https://drive.google.com/file/d/abc123/view?usp=sharing', 0),
    ).toBe('Builder document 1 (Google Drive)');
    expect(
      documentLabel('https://drive.google.com/file/d/def456/view?usp=sharing', 4),
    ).toBe('Builder document 5 (Google Drive)');
    expect(
      documentLabel('https://drive.google.com/drive/folders/UNKNOWNID?usp=sharing', 1),
    ).toBe('Builder documents folder 2 (Google Drive)');
  });
});

describe('dates: posted vs source/updated', () => {
  it('Arbor record cites its Nov 24, 2026 price list', () => {
    const n = normalizeProjectRow(ARBOR as unknown as Record<string, unknown>);
    expect(n.recordSource?.dateLabel).toBe('Nov 24, 2026');
    expect(n.recordSource?.sourceLabel).toBe('builder price list');
  });

  it('launch/occupancy dates are not relabelled as source dates', () => {
    expect(
      extractRecordSourceDate([
        'Launched Nov 25, 2026 — now selling',
        'Estimated completion Nov 30, 2028',
      ]),
    ).toBeNull();
  });

  it('hero shows updated + source dates when the record has them', () => {
    // Signup Phase 3: hero shows "Last checked" (record updated date,
    // built in page.tsx) plus the source label when cited.
    const detail = read('app/futuristic-project-detail/FuturisticProjectDetail.tsx');
    expect(detail).toContain('Source: ${sourceDateLabel}');
    const pageSrc = read('app/projects/[slug]/page.tsx');
    expect(pageSrc).toContain('lastChecked: provenanceDate(project.updated_at || project.created_at)');
    const page = read('app/projects/[slug]/page.tsx');
    expect(page).toContain('Record added ${added} · last updated ${updated}');
  });
});

describe('conflicting evidence is labelled, never silently picked', () => {
  it('Arbor two-intersection conflict is detected from the record', () => {
    const c = detectLocationConflict(ARBOR.neighborhood, ARBOR.highlights);
    expect(c).not.toBeNull();
    expect(c!.neighbourhoodClaim).toContain('Castlemore Rd');
    expect(c!.highlightClaim).toContain('Countryside Dr & McVean Dr');
  });

  it('agreeing or unstated locations do not trip the detector', () => {
    expect(
      detectLocationConflict('Castlemore - Countryside Dr & McVean Dr', ARBOR.highlights),
    ).toBeNull();
    expect(detectLocationConflict('Castlemore', ['Near Gore Meadows'])).toBeNull();
    expect(detectLocationConflict(null, [])).toBeNull();
  });

  it('a differing "from $X" claim conflicts with the headline price', () => {
    const c = detectPriceConflict('From $711,000', [
      'Freehold townhomes from $700,000 (builder website)',
    ]);
    expect(c?.claimDollars).toBe(700000);
    expect(c?.headlineDollars).toBe(711000);
    // Arbor's own record agrees with itself — the $700K figure lives
    // only in city content, so the project template cannot detect it.
    expect(detectPriceConflict(ARBOR.price_text, ARBOR.highlights)).toBeNull();
    // Deposit totals are not price claims.
    expect(
      detectPriceConflict('From $711,000', ['Deposit from $80,000 total']),
    ).toBeNull();
  });

  it('page labels conflicts in Sources and the hero', () => {
    const page = read('app/projects/[slug]/page.tsx');
    expect(page).toContain('Location — conflicting claims on file');
    expect(page).toContain('Starting price — conflict on file');
    expect(page).toContain('Neither is presented as settled');
    const detail = read('app/futuristic-project-detail/FuturisticProjectDetail.tsx');
    expect(detail).toContain('exact location to confirm (see Sources)');
  });
});

describe('same-principle leftovers', () => {
  it('compare footer carries no SAMPLE sentence, disclosure intact', () => {
    const src = read('app/futuristic-compare/FuturisticCompare.tsx');
    expect(src).not.toContain('marked SAMPLE are sample listings');
    expect(src).toContain('Century 21 Property Zone Realty');
  });

  it('null verification label hidden in ListingCard + MyFindle, real date shows', () => {
    for (const p of [
      'app/components/ListingCard.tsx',
      'app/my-findle/MyFindleClient.tsx',
    ]) {
      const src = read(p);
      expect(src).not.toContain('Price verification date not available');
    }
    expect(read('app/components/ListingCard.tsx')).toContain(
      'listing.priceVerifiedDate ? (',
    );
    expect(read('app/my-findle/MyFindleClient.tsx')).toContain(
      'Verified builder sheet effective ${project.sheetDate}',
    );
  });
});
