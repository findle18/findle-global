// tests/help-me-choose.test.ts — "Help me choose" (2026-11-26).
//
// Fictional fixtures only — NEVER live listings. All money math is
// integer cents in lib/help-me-choose.ts; the AI never computes numbers.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  answerDisplayName,
  answerIsNew,
  buildComparedHome,
  buildHelpMeChooseSummary,
  depositWindow,
  documentBelongsToProject,
  distinctSheetPurchasePrices,
  extractSheetPriceMentions,
  isAnswerForSession,
  isSheetStale,
  normaliseUploadProjectId,
  offCatalogueProjectFor,
  priceConflictFor,
  readabilityReasonLabel,
  resolveInstalments,
  selectSessionAnswers,
  sessionCoversProject,
  sheetAgeDays,
  sheetComparisonNote,
  sheetPriceConflictFor,
  unitMatchToken,
  unitPriceMentions,
  unitScheduleToInputs,
  unreadableRetakeMessage,
  verifiedSheetInfoFor,
  dueLabel,
  extractSheetDate,
  sheetInfoForUpload,
  needsPlaceDetail,
  proximityCheck,
  cashGapCents,
  fmtCents,
  type BuilderAnswerRow,
  type ComparedHome,
  type SheetInfo,
  type VerifiedUnitOption,
} from '../lib/help-me-choose';

// --- Acceptance fixture (fictional, test-only) ---------------------------
// Buyer has $60,000; Home A $799,000 requires $75,000 within 90 days;
// Home B $819,000 requires $50,000 within 90 days. The result MUST read
// exactly:
// "Home A costs $20,000 less, but its first 90 days of deposits exceed
//  your available cash by $15,000. Home B leaves you $10,000 after those
//  deposits. Its next payment date still needs confirmation."
const ACCEPTANCE_EXPECTED =
  'Home A costs $20,000 less, but its first 90 days of deposits exceed your available cash by $15,000. ' +
  'Home B leaves you $10,000 after those deposits. ' +
  'Its next payment date still needs confirmation.';

function acceptanceHomes(): ComparedHome[] {
  return [
    {
      label: 'Home A', title: 'Fictional Home A', priceCents: 799_000_00,
      priceIsStartingFrom: false, dueWithin90Cents: 75_000_00,
      nextAfter90: null, nextNeedsConfirmation: true, verification: 'builder-confirmed',
    },
    {
      label: 'Home B', title: 'Fictional Home B', priceCents: 819_000_00,
      priceIsStartingFrom: false, dueWithin90Cents: 50_000_00,
      nextAfter90: null, nextNeedsConfirmation: true, verification: 'builder-confirmed',
    },
  ];
}

describe('acceptance fixture (verbatim)', () => {
  it('produces the exact required summary', () => {
    const out = buildHelpMeChooseSummary({ cashCents: 60_000_00, homes: acceptanceHomes() });
    expect(out).toBe(ACCEPTANCE_EXPECTED);
  });
  it('cash-gap math is integer cents', () => {
    expect(cashGapCents(60_000_00, 75_000_00)).toBe(15_000_00);
    expect(cashGapCents(60_000_00, 50_000_00)).toBe(-10_000_00);
    expect(fmtCents(15_000_00)).toBe('$15,000');
  });
});

describe('deposit windows (integer cents, cumulative, never double-counted)', () => {
  it('fixed instalments: signing + 30/60/90 within window, 120 after', () => {
    const { instalments } = resolveInstalments(
      [
        { dueDays: 0, amountCents: 20_000_00 },
        { dueDays: 30, amountCents: 10_000_00 },
        { dueDays: 60, amountCents: 10_000_00 },
        { dueDays: 90, amountCents: 10_000_00 },
        { dueDays: 120, amountCents: 25_000_00 },
      ],
      799_000_00,
    );
    const w = depositWindow(instalments, 75_000_00);
    expect(w.dueWithin90Cents).toBe(50_000_00);
    expect(w.nextAfter90?.amountCents).toBe(25_000_00);
    expect(w.nextAfter90?.dueDays).toBe(120);
    // Cumulative totals are labelled per instalment and never double-count.
    expect(w.cumulative.map((c) => c.cumulativeCents)).toEqual([
      20_000_00, 30_000_00, 40_000_00, 50_000_00, 75_000_00,
    ]);
    expect(w.sumMismatch).toBe(false);
  });

  it('percentage-based deposits resolve against the price', () => {
    const { instalments } = resolveInstalments(
      [
        { dueDays: 0, percentOfPrice: 5 },
        { dueDays: 90, percentOfPrice: 5 },
      ],
      800_000_00,
    );
    expect(instalments.map((i) => i.amountCents)).toEqual([40_000_00, 40_000_00]);
    const w = depositWindow(instalments, 80_000_00);
    expect(w.dueWithin90Cents).toBe(80_000_00);
    expect(w.sumMismatch).toBe(false);
  });

  it('percentage deposits with no price cannot be computed — Needs confirmation', () => {
    const { instalments, unresolvedPercent } = resolveInstalments(
      [{ dueDays: 0, percentOfPrice: 5 }],
      null,
    );
    expect(instalments).toEqual([]);
    expect(unresolvedPercent).toBe(true);
    const w = depositWindow(instalments, null);
    expect(w.dueWithin90Cents).toBeNull();
    expect(w.needsConfirmation).toBe(true);
    expect(w.incompleteTotal).toBe('deposit schedule');
  });

  it('instalments that do not sum to the stated total flag a mismatch (summary, not table)', () => {
    const { instalments } = resolveInstalments(
      [
        { dueDays: 0, amountCents: 20_000_00 },
        { dueDays: 30, amountCents: 10_000_00 },
      ],
      null,
    );
    const w = depositWindow(instalments, 50_000_00);
    expect(w.sumMismatch).toBe(true);
  });

  it('relative due dates never invent a calendar date', () => {
    expect(dueLabel(0)).toBe('At signing');
    expect(dueLabel(30)).toBe('30 days after signing');
    expect(dueLabel(null)).toBe('Due date not stated');
  });
});

describe('summary guards — no winner when a material fact is missing', () => {
  it('missing deposits say so instead of declaring a winner', () => {
    const homes = acceptanceHomes();
    homes[0] = { ...homes[0], dueWithin90Cents: null };
    const out = buildHelpMeChooseSummary({ cashCents: 60_000_00, homes });
    expect(out).toMatch(/Home A's deposits in the first 90 days still needs confirmation/);
    expect(out).not.toMatch(/costs \$20,000 less, but/);
  });
  it('both homes over cash: no affordable home, flexibility prompt', () => {
    const homes = acceptanceHomes().map((h) => ({ ...h, dueWithin90Cents: 90_000_00 }));
    const out = buildHelpMeChooseSummary({ cashCents: 60_000_00, homes });
    expect(out).toMatch(/Neither home fits your available cash/);
  });
  it('known next payment after day 90 is stated, not "needs confirmation"', () => {
    const homes = acceptanceHomes();
    homes[1] = {
      ...homes[1],
      nextAfter90: { label: '120 days', amountCents: 25_000_00, dueDays: 120 },
      nextNeedsConfirmation: false,
    };
    const out = buildHelpMeChooseSummary({ cashCents: 60_000_00, homes });
    expect(out).toMatch(/Its next payment is \$25,000 120 days after signing\./);
  });
});

describe('price sheets', () => {
  it('extracts a sheet date from a dated file name', () => {
    expect(extractSheetDate('Price-List-2026-11-20.pdf')).toBe('2026-11-20');
    expect(extractSheetDate('price list Nov 2026.pdf')).toBe('2026-11-01');
    expect(extractSheetDate('Price List 15 Nov 2026.pdf')).toBe('2026-11-15');
  });
  it('undated sheet stays undated — never dated by guess', () => {
    expect(extractSheetDate('Price-List.pdf')).toBeNull();
    const info = sheetInfoForUpload('Price-List.pdf');
    expect(info.state).toBe('undated');
    expect(info.sheetDate).toBeNull();
    expect(info.verification).toBe('buyer-entered');
  });
  it('unreadable upload is flagged, never parsed', () => {
    const info = sheetInfoForUpload('scan.pdf', { readable: false });
    expect(info.readability).toBe('unreadable');
  });
});

describe('conflicting terms', () => {
  it('a conflicting verification state is carried, not resolved silently', () => {
    const homes = acceptanceHomes();
    homes[0] = { ...homes[0], verification: 'conflicting' };
    expect(homes[0].verification).toBe('conflicting');
    // The summary still computes only from the figures shown; the
    // conflicting flag is a display concern, not hidden math.
    const out = buildHelpMeChooseSummary({ cashCents: 60_000_00, homes });
    expect(out).toBe(ACCEPTANCE_EXPECTED);
  });
});

describe('must-have proximity', () => {
  it('"close to my parents in Brampton" prompts for a neighbourhood or intersection', () => {
    expect(needsPlaceDetail('close to my parents in Brampton')).toBe(true);
    expect(needsPlaceDetail('near my family')).toBe(true);
    expect(needsPlaceDetail('big backyard')).toBe(false);
  });
  it('unverifiable distance stays open with a map check, never a guessed distance', () => {
    const check = proximityCheck(
      { text: 'close to my parents in Brampton', placeDetail: 'Main St & Queen St, Brampton', isProximity: true },
      { latitude: null, longitude: null, city: 'Brampton', neighborhood: 'Downtown' },
    );
    expect(check.verifiable).toBe(false);
    expect(check.checkUrl).toMatch(/google\.com\/maps\/dir/);
    expect(check.checkHint).toMatch(/cannot be checked here/);
  });
});

describe('repeated lead submission (duplicate guard key)', () => {
  it('same email + help_me_choose within 24h is one submission, not two', () => {
    // The server guard is has_recent_help_me_choose_lead(email) in the
    // migration + the /api/help-me-choose-lead route (409 on repeat).
    // This unit test pins the key the guard is built on: normalised
    // email + request type + 24h window.
    const key = (email: string) => `help_me_choose:${email.trim().toLowerCase()}`;
    expect(key('  Buyer@Example.Invalid ')).toBe('help_me_choose:buyer@example.invalid');
    expect(key('buyer@example.invalid')).toBe(key('BUYER@example.invalid'));
  });
});

// --- Verified unit wiring (fix 2026-11-27) ------------------------------
// Fictionalised pilot shapes: Heritage Archdale $619,990 / $30,000 with
// offer; Parkside Ancona $799,990 / $40,000 with offer (5% of price).
// Real pilot ids/prices live in 03-pilot-data.md; the math below uses
// the same figures so the browser probe can reproduce it exactly.

const ARCHDALE: VerifiedUnitOption = {
  id: '99cd3aff-daf6-4333-8ab7-1653e9aab8c6',
  unitLabel: 'The Archdale — 21 ft Urban Town',
  priceCents: 619_990_00,
  priceBasis: 'hst_included',
  verificationState: 'verified',
  deposits: [{ dueDays: 0, amountCents: 30_000_00, label: 'With offer — closing within 120 days' }],
};

const ANCONA: VerifiedUnitOption = {
  id: '34a51b6c-8ed9-4701-95b1-1f556c96cb51',
  unitLabel: 'The Ancona — 20 ft Traditional Town',
  priceCents: 799_990_00,
  priceBasis: 'hst_included',
  verificationState: 'verified',
  // Stored row carries BOTH: $40,000 fixed and 5.00% (the percent is
  // amount ÷ price, rounded to 2dp — 5% of $799,990 is $39,999.50, so
  // the fixed $40,000 is the figure the comparison uses).
  deposits: [{ dueDays: 0, amountCents: 40_000_00, percentOfPrice: 5, label: 'With offer — closing within 90 days' }],
};

describe('verified unit deposits wire into the comparison', () => {
  it('a picked verified unit replaces the headline price and the deposit_list', () => {
    const home = buildComparedHome({
      label: 'Home A', title: 'Heritage Heights',
      headlinePriceCents: 799_990_00,
      fallbackInputs: [], fallbackTotalCents: null,
      unit: ARCHDALE,
      verifiedUnitPrices: [619_990_00, 649_990_00, 836_990_00],
      sheetDate: '2026-10-20',
    });
    expect(home.priceCents).toBe(619_990_00);
    expect(home.priceIsStartingFrom).toBe(false);
    expect(home.dueWithin90Cents).toBe(30_000_00);
    expect(home.verification).toBe('builder-confirmed');
    expect(home.nextNeedsConfirmation).toBe(true);
    expect(home.priceBasis).toBe('hst_included');
  });
  it('a percent-only deposit row resolves against the picked unit price', () => {
    const home = buildComparedHome({
      label: 'Home B', title: 'Fictional $800,000 home',
      headlinePriceCents: 800_000_00,
      fallbackInputs: [], fallbackTotalCents: null,
      unit: {
        id: '00000000-0000-0000-0000-000000000001',
        unitLabel: 'Fictional unit', priceCents: 800_000_00,
        priceBasis: 'hst_included', verificationState: 'verified',
        deposits: [{ dueDays: 0, percentOfPrice: 5, label: 'With offer' }],
      },
      verifiedUnitPrices: [800_000_00],
    });
    expect(home.priceCents).toBe(800_000_00);
    expect(home.dueWithin90Cents).toBe(40_000_00);
  });
  it('Trio A with both units picked gives a real cash answer, not the guard', () => {
    const homes = [
      buildComparedHome({
        label: 'Home A', title: 'Heritage Heights', headlinePriceCents: 799_990_00,
        fallbackInputs: [], fallbackTotalCents: null, unit: ARCHDALE,
        verifiedUnitPrices: [619_990_00, 836_990_00], sheetDate: '2026-10-20',
      }),
      buildComparedHome({
        label: 'Home B', title: 'Parkside Heights', headlinePriceCents: 759_990_00,
        fallbackInputs: [], fallbackTotalCents: null, unit: ANCONA,
        verifiedUnitPrices: [799_990_00, 869_990_00], sheetDate: '2026-01-28',
      }),
    ];
    const out = buildHelpMeChooseSummary({ cashCents: 60_000_00, homes });
    expect(out).toBe(
      'Home A costs $180,000 less and its first 90 days of deposits leave you $30,000 of your available cash. ' +
      'Home B leaves you $20,000 after those deposits. ' +
      'Its next payment date still needs confirmation.',
    );
  });
  it('no unit picked and an empty deposit_list keeps the Needs confirmation guard', () => {
    const home = buildComparedHome({
      label: 'Home A', title: 'Heritage Heights',
      headlinePriceCents: 799_990_00,
      fallbackInputs: [], fallbackTotalCents: null,
      unit: null, verifiedUnitPrices: [619_990_00, 836_990_00],
      sheetDate: '2026-10-20',
    });
    expect(home.priceCents).toBe(799_990_00);
    expect(home.priceIsStartingFrom).toBe(true);
    expect(home.dueWithin90Cents).toBeNull();
    expect(home.verification).toBe('missing');
  });
  it('a picked unit with no deposits falls back to the deposit_list, guard when that is empty too', () => {
    const rollingClassic: VerifiedUnitOption = {
      id: '3437a3d5-1db5-432e-9634-9cc08482b3fe',
      unitLabel: 'Classic 3-storey townhome',
      priceCents: null, priceBasis: null,
      verificationState: 'project-level', deposits: [],
    };
    const home = buildComparedHome({
      label: 'Home A', title: 'Rolling Woods',
      headlinePriceCents: null,
      fallbackInputs: [], fallbackTotalCents: null,
      unit: rollingClassic, verifiedUnitPrices: [],
    });
    expect(home.priceCents).toBeNull();
    expect(home.dueWithin90Cents).toBeNull();
    expect(home.verification).toBe('missing');
  });
  it('stored schedule rows convert to inputs (fixed amount wins over percent)', () => {
    const inputs = unitScheduleToInputs([
      { due_days: 0, amount_cents: 30_000_00, percent_of_price: 4.84, label: 'With offer' },
      { due_days: 90, amount_cents: null, percent_of_price: 5, label: '90 days' },
    ]);
    expect(inputs[0].amountCents).toBe(30_000_00);
    expect(inputs[0].percentOfPrice).toBeUndefined();
    expect(inputs[1].percentOfPrice).toBe(5);
    expect(inputs[1].dueDays).toBe(90);
  });
  it('already-converted DepositInputs pass through unchanged (MyFindleClient loader shape)', () => {
    // Regression 2026-11-28: MyFindleClient feeds unitToVerified the
    // loader's camelCase DepositInputs, not raw DB rows. The old
    // snake_case-only reader dropped every amount, so no unit-backed
    // finance plan ever showed a deposit timeline.
    const inputs = unitScheduleToInputs([
      { dueDays: 0, amountCents: 30_000_00, label: 'With offer — closing within 120 days' },
      { dueDays: 90, percentOfPrice: 5, label: '90 days' },
    ]);
    expect(inputs[0].amountCents).toBe(30_000_00);
    expect(inputs[0].dueDays).toBe(0);
    expect(inputs[0].label).toBe('With offer — closing within 120 days');
    expect(inputs[1].percentOfPrice).toBe(5);
    expect(inputs[1].dueDays).toBe(90);
  });
});

describe('price conflicts (headline vs verified unit prices)', () => {
  it('Heritage: $799,990 matches no verified unit ($619,990–$836,990)', () => {
    const c = priceConflictFor(799_990_00, [619_990_00, 649_990_00, 836_990_00]);
    expect(c).not.toBeNull();
    expect(c?.message).toContain('$799,990');
    expect(c?.message).toContain('$619,990');
    expect(c?.message).toContain('$836,990');
  });
  it('Parkside: $759,990 is below the cheapest verified unit ($799,990)', () => {
    const c = priceConflictFor(759_990_00, [799_990_00, 869_990_00]);
    expect(c).not.toBeNull();
    expect(c?.message).toContain('$759,990');
    expect(c?.minCents).toBe(799_990_00);
  });
  it('no conflict when the headline equals a verified unit price', () => {
    expect(priceConflictFor(619_990_00, [619_990_00, 836_990_00])).toBeNull();
  });
  it('no conflict when there is no headline or no verified unit price', () => {
    expect(priceConflictFor(null, [619_990_00])).toBeNull();
    expect(priceConflictFor(799_990_00, [])).toBeNull();
    expect(priceConflictFor(799_990_00, [null])).toBeNull();
  });
});

describe('sheet staleness (verified builder sheets)', () => {
  it('Parkside sheet 2026-01-28 is stale at pilot time; Heritage 2026-10-20 is not', () => {
    const now = new Date('2026-11-26T12:00:00Z');
    expect(isSheetStale('2026-01-28', now)).toBe(true);
    expect(sheetAgeDays('2026-01-28', now)).toBeGreaterThan(180);
    expect(isSheetStale('2026-10-20', now)).toBe(false);
    expect(isSheetStale(null, now)).toBe(false);
  });
  it('verified sheet dates are carried for the two pilot projects only', () => {
    expect(verifiedSheetInfoFor('60586363-57f7-4527-87b7-82217f744ea8')?.sheetDate).toBe('2026-10-20');
    expect(verifiedSheetInfoFor('c21-2316ed7b-c058-431b-8866-902c5c0c0471')?.sheetDate).toBe('2026-01-28');
    expect(verifiedSheetInfoFor('68c785cc-008a-4ad6-bca7-0e109b8fed4a')).toBeNull();
  });
});

describe('upload project-id normalisation', () => {
  it('c21-prefixed ids normalise to the bare UUID; anything else is rejected before storage', () => {
    expect(normaliseUploadProjectId('c21-60586363-57f7-4527-87b7-82217f744ea8').projectId)
      .toBe('60586363-57f7-4527-87b7-82217f744ea8');
    expect(normaliseUploadProjectId('60586363-57f7-4527-87b7-82217f744ea8').projectId)
      .toBe('60586363-57f7-4527-87b7-82217f744ea8');
    expect(normaliseUploadProjectId(null)).toEqual({ projectId: null, error: null });
    expect(normaliseUploadProjectId('').projectId).toBeNull();
    const bad = normaliseUploadProjectId('c21-not-a-uuid');
    expect(bad.projectId).toBeNull();
    expect(bad.error).toMatch(/not a recognised project id/);
  });
});

describe('admin ownership checks', () => {
  it('a document belongs to a project only when the bare UUIDs match', () => {
    expect(documentBelongsToProject('60586363-57f7-4527-87b7-82217f744ea8', 'c21-60586363-57f7-4527-87b7-82217f744ea8')).toBe(true);
    expect(documentBelongsToProject('2316ed7b-c058-431b-8866-902c5c0c0471', '60586363-57f7-4527-87b7-82217f744ea8')).toBe(false);
    expect(documentBelongsToProject(null, '60586363-57f7-4527-87b7-82217f744ea8')).toBe(false);
  });
  it('a session covers a project only when its listing ids include it', () => {
    expect(sessionCoversProject(
      ['60586363-57f7-4527-87b7-82217f744ea8', '2316ed7b-c058-431b-8866-902c5c0c0471'],
      'c21-2316ed7b-c058-431b-8866-902c5c0c0471',
    )).toBe(true);
    expect(sessionCoversProject(['60586363-57f7-4527-87b7-82217f744ea8'], '2316ed7b-c058-431b-8866-902c5c0c0471')).toBe(false);
    expect(sessionCoversProject([], '60586363-57f7-4527-87b7-82217f744ea8')).toBe(false);
  });
});

describe('off-catalogue Ask-Sam title (0 listingIds path)', () => {
  // Fictional project name, test-only. The title must be carried in the
  // snapshot AND named in the buyer's question; either half missing
  // closes the 0-ids path, so a linked request can never be mistaken
  // for an off-catalogue one and an empty request cannot slip through.
  const TITLE = 'Willowbend Estates';
  it('returns the title when it is in the snapshot and named in the question', () => {
    expect(
      offCatalogueProjectFor(
        'Is parking included at Willowbend Estates, Unit 207?',
        { offCatalogueProject: TITLE },
      ),
    ).toBe(TITLE);
  });
  it('matches case-insensitively and trims the snapshot title', () => {
    expect(
      offCatalogueProjectFor('is parking included at WILLOWBEND ESTATES?', {
        offCatalogueProject: `  ${TITLE}  `,
      }),
    ).toBe(TITLE);
  });
  it('returns null when the question never names the title', () => {
    expect(offCatalogueProjectFor('Is parking included, Unit 207?', { offCatalogueProject: TITLE })).toBeNull();
  });
  it('returns null when the snapshot carries no title', () => {
    expect(offCatalogueProjectFor(`Is parking included at ${TITLE}?`, {})).toBeNull();
    expect(offCatalogueProjectFor(`Is parking included at ${TITLE}?`, null)).toBeNull();
  });
  it('returns null for a blank title or a missing question', () => {
    expect(offCatalogueProjectFor(`Is parking included at ${TITLE}?`, { offCatalogueProject: '   ' })).toBeNull();
    expect(offCatalogueProjectFor(null, { offCatalogueProject: TITLE })).toBeNull();
  });
});

describe('HMC upload route — guest document id regression', () => {
  // Regression for the anon-insert + `.select()` RLS bug fixed in the
  // BYO documents route: the anon key has an INSERT policy but NO
  // SELECT policy on project_documents, so a `.select()` read-back
  // fails with 42501 even though the row was inserted — and the route
  // would return documentId: null for every guest upload. The id must
  // be generated in-route and returned as-is, with no read-back.
  const src = readFileSync(join(process.cwd(), 'app/api/help-me-choose/upload/route.ts'), 'utf8');
  it('generates the document id in-route and returns it (no read-back)', () => {
    expect(src).toContain('const docId = crypto.randomUUID();');
    expect(src).toContain('documentId: docId,');
  });
  it('never calls .select() on the project_documents insert', () => {
    const at = src.indexOf(".from('project_documents')");
    expect(at).toBeGreaterThan(-1);
    const insertBlock = src.slice(at, at + 800);
    expect(insertBlock).not.toContain('.select(');
  });
});

describe('Unreadable-upload detection — retake wording (2026-11-27)', () => {
  // The buyer must be told EXACTLY which page to retake — never a
  // generic "unreadable" and never a half-parsed sheet shown as fact.
  it('names every unreadable page and the file', () => {
    const msg = unreadableRetakeMessage('Price-List-2026-11-20.pdf', [
      { page: 2, reason: 'no-text-layer', message: 'this page is a scanned image with no readable text' },
    ]);
    expect(msg).toContain('page 2');
    expect(msg).toContain('Price-List-2026-11-20.pdf');
    expect(msg).toContain('scanned image with no readable text');
    expect(msg).toContain('retake');
  });
  it('lists multiple unreadable pages', () => {
    const msg = unreadableRetakeMessage('sheet.pdf', [
      { page: 1, reason: 'low-resolution', message: 'this page is too blurry or low-resolution to read' },
      { page: 3, reason: 'no-text-layer', message: 'this page is a scanned image with no readable text' },
    ]);
    expect(msg).toContain('page 1');
    expect(msg).toContain('page 3');
  });
  it('returns null when nothing is unreadable', () => {
    expect(unreadableRetakeMessage('sheet.pdf', [])).toBeNull();
    expect(unreadableRetakeMessage('sheet.pdf', null)).toBeNull();
    expect(unreadableRetakeMessage('sheet.pdf', undefined)).toBeNull();
  });
  it('labels every extractor reason in plain English', () => {
    for (const reason of ['no-text-layer', 'low-resolution', 'could-not-read', 'ocr-timeout', 'ocr-unavailable', 'empty-file', 'file-too-large', 'unsupported-type', 'only-first-10-pages-read']) {
      const label = readabilityReasonLabel(reason);
      expect(label.length).toBeGreaterThan(5);
      expect(label).not.toContain('undefined');
    }
    expect(readabilityReasonLabel('only-first-10-pages-read')).toContain('10');
    expect(readabilityReasonLabel('no-text-layer')).toContain('scanned image');
  });
  it('sheetInfoForUpload carries the server readability result', () => {
    const info = sheetInfoForUpload('Price-List-2026-11-20.pdf', {
      readability: 'unreadable',
      unreadablePages: [{ page: 2, reason: 'no-text-layer', message: 'this page is a scanned image with no readable text' }],
      pageCount: 2,
      storagePath: 'uuid/Price-List-2026-11-20.pdf',
    });
    expect(info.readability).toBe('unreadable');
    expect(info.unreadablePages).toHaveLength(1);
    expect(info.unreadablePages?.[0].page).toBe(2);
    expect(info.pageCount).toBe(2);
    expect(info.sheetDate).toBe('2026-11-20');
  });
  it('an unchecked sheet never claims readable', () => {
    const info = sheetInfoForUpload('Price-List.pdf', { readability: 'unchecked' });
    expect(info.readability).toBe('unchecked');
    expect(info.state).toBe('undated');
  });
  it('the upload route runs the readability check and persists it', () => {
    const src = readFileSync(join(process.cwd(), 'app/api/help-me-choose/upload/route.ts'), 'utf8');
    expect(src).toContain('extractOfferDocument');
    expect(src).toContain('readability,');
    expect(src).toContain('unreadable_pages');
    expect(src).toContain('maxDuration = 60');
    // A failed check must report 'unchecked', never 'readable' on a guess.
    expect(src).toContain("readability = 'unchecked'");
  });
});

describe('Builder answers — buyer-facing surface (2026-11-27)', () => {
  const HERITAGE = '60586363-57f7-4527-87b7-82217f744ea8';
  const PARKSIDE = '2316ed7b-c058-431b-8866-902c5c0c0471';
  const MAYA = '68c785cc-008a-4ad6-bca7-0e109b8fed4a';
  const SESSION_ID = 'aaaaaaaa-0000-4000-8000-000000000001';
  const session = {
    id: SESSION_ID,
    listingIds: [HERITAGE, PARKSIDE],
    createdAt: '2026-11-27T10:00:00.000Z',
  };
  const row = (over: Partial<BuilderAnswerRow>): BuilderAnswerRow => ({
    id: 'bbbbbbbb-0000-4000-8000-000000000001',
    session_id: null,
    project_id: HERITAGE,
    unit_id: null,
    question: 'When is the next deposit due?',
    answer: 'The next $10,000 is due 30 days after signing.',
    supplied_by: 'admin@findle.global',
    supplied_by_role: 'admin',
    category: 'deposit_flexibility',
    answered_at: '2026-11-27T11:00:00.000Z',
    created_at: '2026-11-27T11:00:00.000Z',
    ...over,
  });

  it('shows an admin answer as "Sales team", never the admin email', () => {
    // Dec 17, 2026 public-copy rule: "Sales", not Sam, on buyer surfaces.
    expect(answerDisplayName('admin@findle.global', 'admin')).toBe('Sales team');
    expect(answerDisplayName('Priya — Paradise Developments', 'builder')).toBe('Priya — Paradise Developments');
    expect(answerDisplayName(null, 'builder')).toBe('The builder');
  });
  it('flags answers that arrived after the share as new', () => {
    expect(answerIsNew('2026-11-27T11:00:00.000Z', '2026-11-27T10:00:00.000Z')).toBe(true);
    expect(answerIsNew('2026-11-27T09:00:00.000Z', '2026-11-27T10:00:00.000Z')).toBe(false);
    expect(answerIsNew(null, '2026-11-27T10:00:00.000Z')).toBe(false);
  });
  it('scopes answers to the session: session-linked or same project only', () => {
    expect(isAnswerForSession(row({ session_id: SESSION_ID, project_id: MAYA }), session)).toBe(true);
    expect(isAnswerForSession(row({ session_id: null, project_id: HERITAGE }), session)).toBe(true);
    expect(isAnswerForSession(row({ session_id: null, project_id: PARKSIDE }), session)).toBe(true);
    expect(isAnswerForSession(row({ session_id: null, project_id: MAYA }), session)).toBe(false);
    expect(isAnswerForSession(row({ session_id: 'cccccccc-0000-4000-8000-000000000001', project_id: MAYA }), session)).toBe(false);
  });
  it('selectSessionAnswers: answered only, deduped, newest first, earlier preserved', () => {
    const titles = new Map([[HERITAGE, 'Heritage Heights'], [PARKSIDE, 'Parkside Heights']]);
    const out = selectSessionAnswers(
      [
        row({ id: 'a1', answered_at: '2026-11-27T09:00:00.000Z', answer: 'Older answer.' }),
        row({ id: 'a2', answered_at: '2026-11-27T12:00:00.000Z', answer: 'Newer answer.', supplied_by_role: 'builder', supplied_by: 'Priya — Paradise' }),
        row({ id: 'a1', answered_at: '2026-11-27T09:00:00.000Z', answer: 'Older answer.' }),
        row({ id: 'a3', project_id: MAYA, answer: 'Another project — must not appear.' }),
        row({ id: 'a4', answer: null }),
      ],
      session,
      titles,
      new Map(),
    );
    expect(out.map((a) => a.id)).toEqual(['a2', 'a1']);
    expect(out[0].isNew).toBe(true);
    expect(out[0].suppliedBy).toBe('Priya — Paradise');
    expect(out[0].projectTitle).toBe('Heritage Heights');
    expect(out[1].isNew).toBe(false);
    expect(out[1].suppliedBy).toBe('Sales team');
  });
  it('the answers endpoint is token-gated (no token, no answers)', () => {
    const src = readFileSync(join(process.cwd(), 'app/api/help-me-choose/session/answers/route.ts'), 'utf8');
    expect(src).toContain('get_comparison_session_by_token');
    expect(src).toContain('serviceRoleClient');
    expect(src).toContain('selectSessionAnswers');
    // builder_answers has no anon SELECT policy — the read must go
    // through the service-role client, never the anon client.
    expect(src).not.toContain("anon.from('builder_answers')");
  });
});

describe('sheet price extraction from uploaded contents (2026-11-27)', () => {
  const pages = [
    { page: 1, text: 'Heritage Heights - Price List - Effective Nov 20, 2026\nThe Archdale - 21 ft Urban Town - $619,990\nPurchase price: $799,000\nDeposit: $30,000 at signing\nParking: $25,000' },
    { page: 2, text: 'The Rowan - 21 ft Urban Town - $794,990' },
  ];
  it('extracts the stated purchase price with page + exact line', () => {
    const mentions = extractSheetPriceMentions(pages);
    const purchase = mentions.filter((m) => m.label === 'Purchase price');
    expect(purchase).toHaveLength(1);
    expect(purchase[0].cents).toBe(799_000_00);
    expect(purchase[0].page).toBe(1);
    expect(purchase[0].excerpt).toBe('Purchase price: $799,000');
  });
  it('a parking fee and a deposit are Price mentioned, never a purchase price', () => {
    const mentions = extractSheetPriceMentions(pages);
    expect(mentions.filter((m) => m.label === 'Purchase price').map((m) => m.cents)).toEqual([799_000_00]);
    const mentioned = mentions.filter((m) => m.label === 'Price mentioned').map((m) => m.cents);
    expect(mentioned).toContain(30_000_00);
    expect(mentioned).toContain(25_000_00);
    expect(mentioned).toContain(619_990_00);
  });
  it('a "Parking price:" line is a fee, not a purchase price', () => {
    const mentions = extractSheetPriceMentions([{ page: 1, text: 'Parking price: $25,000\nPurchase price: $799,000' }]);
    expect(mentions.filter((m) => m.label === 'Purchase price').map((m) => m.cents)).toEqual([799_000_00]);
  });
  it('fictional-test banner lines are skipped', () => {
    const mentions = extractSheetPriceMentions([
      { page: 1, text: 'Fictional test data only - $1,000,000\nPurchase price: $799,000' },
    ]);
    expect(mentions.map((m) => m.cents)).toEqual([799_000_00]);
  });
  it('distinct purchase prices dedupe and sort', () => {
    expect(distinctSheetPurchasePrices(extractSheetPriceMentions(pages))).toEqual([799_000_00]);
    expect(
      distinctSheetPurchasePrices([
        { cents: 819_000_00, label: 'Purchase price', page: 1, excerpt: 'Purchase price: $819,000' },
        { cents: 799_000_00, label: 'Purchase price', page: 2, excerpt: 'Purchase price: $799,000' },
        { cents: 799_000_00, label: 'Purchase price', page: 2, excerpt: 'Purchase price: $799,000' },
        { cents: 25_000_00, label: 'Price mentioned', page: 1, excerpt: 'Parking: $25,000' },
      ]),
    ).toEqual([799_000_00, 819_000_00]);
  });
  it('sheet date is read from the sheet text, not the file name', () => {
    expect(extractSheetDate(pages.map((p) => p.text).join('\n'))).toBe('2026-11-20');
    expect(extractSheetDate('No date anywhere here')).toBeNull();
  });
});

describe('unit match tokens (picked unit price rows)', () => {
  it('"The Archdale — 21 ft Urban Town" matches "archdale"', () => {
    expect(unitMatchToken('The Archdale — 21 ft Urban Town')).toBe('archdale');
    expect(unitMatchToken('Unit 412')).toBe('412');
    expect(unitMatchToken('The Ancona')).toBe('ancona');
    expect(unitMatchToken(null)).toBeNull();
    expect(unitMatchToken('Unit')).toBeNull();
  });
  it('unit price mentions are the lines naming that unit only', () => {
    const mentions = extractSheetPriceMentions([
      { page: 1, text: 'The Archdale - 21 ft Urban Town - $619,990\nThe Rowan - 21 ft Urban Town - $794,990\nPurchase price: $799,000' },
    ]);
    expect(unitPriceMentions(mentions, 'The Archdale — 21 ft Urban Town').map((m) => m.cents)).toEqual([619_990_00]);
    expect(unitPriceMentions(mentions, 'The Rowan').map((m) => m.cents)).toEqual([794_990_00]);
    expect(unitPriceMentions(mentions, null)).toEqual([]);
  });
});

describe('sheet price conflicts — two sheets, same project (2026-11-27)', () => {
  const sheetA = (over: Partial<SheetInfo> = {}): SheetInfo => ({
    fileName: 'hmc-conflict-a.pdf',
    sheetDate: null,
    state: 'undated',
    readability: 'readable',
    storagePath: null,
    verification: 'buyer-entered',
    contentSheetDate: '2026-11-20',
    extractedPrices: [
      { cents: 619_990_00, label: 'Price mentioned', page: 1, excerpt: 'The Archdale - 21 ft Urban Town - $619,990' },
      { cents: 799_000_00, label: 'Purchase price', page: 1, excerpt: 'Purchase price: $799,000' },
    ],
    ...over,
  });
  const sheetB = (over: Partial<SheetInfo> = {}): SheetInfo => ({
    fileName: 'hmc-conflict-b.pdf',
    sheetDate: null,
    state: 'undated',
    readability: 'readable',
    storagePath: null,
    verification: 'buyer-entered',
    contentSheetDate: '2026-11-04',
    extractedPrices: [
      { cents: 619_990_00, label: 'Price mentioned', page: 1, excerpt: 'The Archdale - 21 ft Urban Town - $619,990' },
      { cents: 819_000_00, label: 'Purchase price', page: 1, excerpt: 'Purchase price: $819,000' },
    ],
    ...over,
  });

  it('different purchase prices conflict — both values, both sheets, both dates, no winner picked', () => {
    const c = sheetPriceConflictFor(sheetA(), sheetB(), { projectTitle: 'Heritage Heights' });
    expect(c).not.toBeNull();
    expect(c?.kind).toBe('purchase-price');
    expect(c?.a.prices.map((m) => m.cents)).toEqual([799_000_00]);
    expect(c?.b.prices.map((m) => m.cents)).toEqual([819_000_00]);
    expect(c?.a.fileName).toBe('hmc-conflict-a.pdf');
    expect(c?.b.fileName).toBe('hmc-conflict-b.pdf');
    expect(c?.a.date).toBe('2026-11-20');
    expect(c?.b.date).toBe('2026-11-04');
    expect(c?.message).toContain('$799,000');
    expect(c?.message).toContain('$819,000');
    expect(c?.message).toContain('hmc-conflict-a.pdf');
    expect(c?.message).toContain('hmc-conflict-b.pdf');
    expect(c?.message).toContain('Neither price can be treated as current');
    expect(c?.askSamDraft).toContain('$799,000');
    expect(c?.askSamDraft).toContain('$819,000');
    expect(c?.askSamDraft).toContain('Heritage Heights');
  });
  it('same purchase price on both sheets is not a conflict, even on different dates', () => {
    const same = sheetB({
      fileName: 'hmc-conflict-same.pdf',
      contentSheetDate: '2026-11-04',
      extractedPrices: [
        { cents: 619_990_00, label: 'Price mentioned', page: 1, excerpt: 'The Archdale - 21 ft Urban Town - $619,990' },
        { cents: 799_000_00, label: 'Purchase price', page: 1, excerpt: 'Purchase price: $799,000' },
      ],
    });
    expect(sheetPriceConflictFor(sheetA(), same)).toBeNull();
    expect(sheetComparisonNote(sheetA(), same)).toBeNull();
  });
  it('one sheet with no readable purchase price is "cannot compare", not a conflict', () => {
    const noPrice = sheetB({ extractedPrices: [] });
    expect(sheetPriceConflictFor(sheetA(), noPrice)).toBeNull();
    expect(sheetComparisonNote(sheetA(), noPrice)).toContain('can’t be compared');
    expect(sheetComparisonNote(sheetA(), noPrice)).toContain('no purchase price');
  });
  it('a single sheet, or a missing sheet, is never a conflict', () => {
    expect(sheetPriceConflictFor(sheetA(), null)).toBeNull();
    expect(sheetPriceConflictFor(null, sheetB())).toBeNull();
    expect(sheetComparisonNote(sheetA(), null)).toBeNull();
  });
  it('unit key: the picked unit’s price row differs between sheets', () => {
    const unitSheet = sheetB({
      fileName: 'hmc-conflict-unit.pdf',
      extractedPrices: [
        { cents: 629_990_00, label: 'Price mentioned', page: 1, excerpt: 'The Archdale - 21 ft Urban Town - $629,990' },
      ],
    });
    const c = sheetPriceConflictFor(sheetA(), unitSheet, { unitLabel: 'The Archdale — 21 ft Urban Town' });
    expect(c).not.toBeNull();
    expect(c?.kind).toBe('unit-price');
    expect(c?.a.prices.map((m) => m.cents)).toEqual([619_990_00]);
    expect(c?.b.prices.map((m) => m.cents)).toEqual([629_990_00]);
    expect(c?.message).toContain('The Archdale');
    expect(c?.message).toContain('$619,990');
    expect(c?.message).toContain('$629,990');
  });
  it('unit key: no conflict when the unit price agrees, or when no unit is picked', () => {
    const unitSheet = sheetB({
      fileName: 'hmc-conflict-unit.pdf',
      extractedPrices: [
        { cents: 629_990_00, label: 'Price mentioned', page: 1, excerpt: 'The Archdale - 21 ft Urban Town - $629,990' },
      ],
    });
    // No unit picked: the model rows alone never count as a purchase price.
    expect(sheetPriceConflictFor(sheetA(), unitSheet)).toBeNull();
    // A different unit's rows do not count for this unit.
    expect(
      sheetPriceConflictFor(sheetA(), unitSheet, { unitLabel: 'The Rowan — 21 ft Urban Town' }),
    ).toBeNull();
  });
  it('sheetInfoForUpload carries extracted prices, content date and document id', () => {
    const info = sheetInfoForUpload('hmc-conflict-a.pdf', {
      documentId: 'doc-1',
      extractedPrices: [{ cents: 799_000_00, label: 'Purchase price', page: 1, excerpt: 'Purchase price: $799,000' }],
      contentSheetDate: '2026-11-20',
    });
    expect(info.documentId).toBe('doc-1');
    expect(info.contentSheetDate).toBe('2026-11-20');
    expect(info.extractedPrices?.map((m) => m.cents)).toEqual([799_000_00]);
    // File-name date still owns sheetDate; the text date is separate.
    expect(info.sheetDate).toBeNull();
    expect(info.state).toBe('undated');
  });
});
