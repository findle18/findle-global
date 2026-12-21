// tests/byo-offer.test.ts — "Bring Your Own Builder Offer" offer reader.
//
// Fictional fixtures only (tests/fixtures/byo-offer/) — invented builders,
// projects, prices and units. NEVER live listings. The ten worksheets are:
//   01 basic worksheet (Unit 412) · 02 conflicting prices · 03 percentage
//   deposit · 04 incentive on selected suites only · 05 "parking
//   available" only · 06 scanned photo (PNG, OCR) · 07 multi-page with an
//   unreadable page 2 · 08 undated sheet · 09 inclusions + paid parking ·
//   10 occupancy / assignment / levies.
// Money math is integer cents; the reader never invents a figure.

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  answerOfferQuestion,
  confirmationChecklist,
  draftAskSamQuestion,
  extractOfferFacts,
  parseMoneyToCents,
  type ByoPage,
} from '../lib/byo-offer';
import { resolveInstalments, depositWindow, fmtCents } from '../lib/help-me-choose';
import { extractOfferDocument } from '../lib/byo-offer-extract';

const FIX = path.join(__dirname, 'fixtures', 'byo-offer');

function loadTxt(name: string): ByoPage[] {
  const raw = fs.readFileSync(path.join(FIX, `${name}.txt`), 'utf8');
  const chunks = raw.split(/--- PAGE (\d+) ---\n/).slice(1);
  const pages: ByoPage[] = [];
  for (let i = 0; i < chunks.length; i += 2) {
    pages.push({
      documentId: `test-${name}`,
      fileName: `${name}.pdf`,
      page: Number(chunks[i]),
      status: 'readable',
      text: chunks[i + 1].trim(),
    });
  }
  return pages;
}

function facts(name: string) {
  return extractOfferFacts(loadTxt(name));
}

describe('fixture 01 — basic worksheet (Unit 412)', () => {
  it('detects the unit, price and sheet date', () => {
    const f = facts('01-basic-worksheet');
    expect(f.unitLabels).toEqual(['Unit 412']);
    expect(f.distinctPrices).toEqual([799_000_00]);
    expect(f.sheetDate).toBe('2026-11-01');
    expect(f.pageCount).toBe(1);
    expect(f.parking.state).toBe('included');
  });
  it('calculates percentage deposits in integer cents from the unit price', () => {
    const f = facts('01-basic-worksheet');
    const { instalments, unresolvedPercent } = resolveInstalments(f.depositInputs, 799_000_00);
    expect(unresolvedPercent).toBe(false);
    expect(instalments).toHaveLength(4);
    expect(instalments.map((x) => x.amountCents)).toEqual([39_950_00, 39_950_00, 39_950_00, 39_950_00]);
    expect(instalments.map((x) => x.dueDays)).toEqual([0, 30, 60, 120]);
    const w = depositWindow(instalments, null);
    expect(w.dueWithin90Cents).toBe(119_850_00);
  });
  it('answers "What do I owe first, and when?" with the first instalment', () => {
    const pages = loadTxt('01-basic-worksheet');
    const a = answerOfferQuestion('What do I owe first, and when?', pages);
    expect(a.direct).toContain('First, you owe $39,950 at signing');
    expect(a.topic).toBe('deposit');
  });
  it('answers "Is parking included?" yes, with the exact wording', () => {
    const pages = loadTxt('01-basic-worksheet');
    const a = answerOfferQuestion('Is parking included?', pages);
    expect(a.direct).toMatch(/Yes — your sheet says one parking space is included/);
    expect(a.excerpts[0].text).toMatch(/One parking space included/);
    expect(a.excerpts[0].page).toBe(1);
  });
});

describe('fixture 02 — conflicting prices', () => {
  it('shows BOTH passages and declares a conflict, never a winner', () => {
    const f = facts('02-conflicting-prices');
    expect(f.distinctPrices).toEqual([749_000_00, 769_000_00]);
    const a = answerOfferQuestion('What is the price?', loadTxt('02-conflicting-prices'));
    expect(a.conflict).toBe(true);
    expect(a.direct).toContain('$749,000 and $769,000');
    expect(a.excerpts.map((e) => e.page).sort()).toEqual([1, 2]);
    expect(a.direct).not.toMatch(/the price is \$769,000/);
  });
});

describe('fixture 03 — percentage deposit', () => {
  it('resolves 10% / 5% / 5% of $850,000 in cents', () => {
    const f = facts('03-percentage-deposit');
    expect(f.distinctPrices).toEqual([850_000_00]);
    const { instalments } = resolveInstalments(f.depositInputs, 850_000_00);
    expect(instalments.map((x) => x.amountCents)).toEqual([85_000_00, 42_500_00, 42_500_00]);
    expect(fmtCents(instalments[0].amountCents)).toBe('$85,000');
  });
  it('parking priced separately is extra-cost, not included', () => {
    const f = facts('03-percentage-deposit');
    expect(f.parking.state).toBe('extra-cost');
    expect(f.parking.extraCents).toBe(50_000_00);
  });
});

describe('fixture 04 — incentive on selected suites only', () => {
  it('does NOT establish the incentive applies to this unit', () => {
    const f = facts('04-selected-suites-incentive');
    expect(f.incentive.selectedSuitesOnly).toBe(true);
    const a = answerOfferQuestion('Does the $15,000 credit apply to my unit?', loadTxt('04-selected-suites-incentive'));
    expect(a.direct).toMatch(/does not establish that it applies to Unit 118/);
    expect(a.followUpDraft).toMatch(/For Unit 118, does the advertised incentive apply to this unit/);
  });
});

describe('fixture 05 — "parking available" only', () => {
  it('"parking available" does NOT establish parking is included', () => {
    const f = facts('05-parking-available-only');
    expect(f.parking.state).toBe('available-only');
    const a = answerOfferQuestion('Is parking included?', loadTxt('05-parking-available-only'));
    expect(a.direct).toMatch(/does not say parking is included in the price/);
    expect(a.notEstablished).toContain('Whether parking is included in the purchase price.');
    expect(a.followUpDraft).toBe(
      'For Unit 520, is one parking space included in the quoted purchase price? If it costs extra, what is the price?',
    );
  });

  it('deposit schedule keeps the comma in "$5,000 at signing" (regression)', () => {
    // Deposit: $5,000 at signing, 15% in 120 days on a $689,000 price.
    // The clause split must not cut "$5,000" into "$5" + "000 at
    // signing" (showed $5 / $103,355 before the fix).
    const f = facts('05-parking-available-only');
    expect(f.depositInputs).toEqual([
      { dueDays: 0, amountCents: 500000, label: 'At signing' },
      { dueDays: 120, percentOfPrice: 15, label: '120 days after signing' },
    ]);
    const { instalments } = resolveInstalments(f.depositInputs, f.distinctPrices[0]);
    expect(instalments.map((i) => i.amountCents)).toEqual([500000, 10335000]);
    expect(instalments.reduce((s, x) => s + x.amountCents, 0)).toBe(10835000);
  });
});

describe('fixture 07 — multi-page with an unreadable page', () => {
  it('PDF extraction reports page 2 unreadable and keeps pages 1 and 3', async () => {
    const buf = fs.readFileSync(path.join(FIX, '07-multi-page-unreadable.pdf'));
    const pages = await extractOfferDocument(buf, 'application/pdf', 'test-07', '07-multi-page-unreadable.pdf');
    expect(pages).toHaveLength(3);
    expect(pages[0].status).toBe('readable');
    expect(pages[1].status).toBe('unreadable');
    expect(pages[1].unreadableReason).toBe('no-text-layer');
    expect(pages[2].status).toBe('readable');
    const f = extractOfferFacts(pages);
    expect(f.unreadablePages).toEqual([
      { documentId: 'test-07', fileName: '07-multi-page-unreadable.pdf', page: 2, reason: 'no-text-layer' },
    ]);
    expect(f.distinctPrices).toEqual([925_000_00]);
  }, 60_000);
  it('the confirmation checklist names the page for retake', () => {
    const pages = loadTxt('07-multi-page-unreadable');
    // Simulate the unreadable middle page as the extractor reports it.
    pages[1] = { ...pages[1], status: 'unreadable', unreadableReason: 'no-text-layer', text: '' };
    const list = confirmationChecklist(pages);
    expect(list.some((x) => x.includes('page 2 of 07-multi-page-unreadable.pdf'))).toBe(true);
  });
});

describe('fixture 08 — undated sheet', () => {
  it('stays undated, never dated by guess', () => {
    const f = facts('08-undated-sheet');
    expect(f.sheetDate).toBeNull();
  });
});

describe('fixture 09 — inclusions + paid parking', () => {
  it('lists inclusions and prices parking separately', () => {
    const f = facts('09-inclusions-paid-parking');
    expect(f.parking.state).toBe('extra-cost');
    expect(f.parking.extraCents).toBe(45_000_00);
    expect(f.inclusionLines.length).toBeGreaterThan(0);
    const a = answerOfferQuestion("What's included in this price?", loadTxt('09-inclusions-paid-parking'));
    expect(a.excerpts.some((e) => /stainless steel appliances/.test(e.text))).toBe(true);
  });
});

describe('fixture 10 — occupancy / assignment / levies', () => {
  it('finds occupancy, assignment and levy lines', () => {
    const f = facts('10-occupancy-assignment-levies');
    expect(f.occupancyLines.some((e) => /March 2028/.test(e.text))).toBe(true);
    expect(f.assignmentLines.some((e) => /\$5,000/.test(e.text))).toBe(true);
    expect(f.levyLines.some((e) => /\$7,500/.test(e.text))).toBe(true);
    const a = answerOfferQuestion('Is assignment allowed?', loadTxt('10-occupancy-assignment-levies'));
    expect(a.topic).toBe('assignment');
    expect(a.excerpts[0].text).toMatch(/Assignment fee: \$5,000/);
  });
});

describe('fixture 06 — scanned photo (image OCR)', () => {
  it('reads the photographed worksheet: Unit 305, $625,000, parking included', async () => {
    const buf = fs.readFileSync(path.join(FIX, '06-scanned-photo.png'));
    const pages = await extractOfferDocument(buf, 'image/png', 'test-06', '06-scanned-photo.png');
    expect(pages).toHaveLength(1);
    expect(pages[0].status).toBe('readable');
    const f = extractOfferFacts(pages);
    expect(f.unitLabels).toEqual(['Unit 305']);
    expect(f.distinctPrices).toEqual([625_000_00]);
    expect(f.parking.state).toBe('included');
  }, 180_000);
});

describe('PDF text-layer extraction (all PDF fixtures)', () => {
  it.each([
    ['01-basic-worksheet', 1, ['Unit 412']],
    ['02-conflicting-prices', 2, ['Unit 207']],
    ['03-percentage-deposit', 1, ['Suite 908']],
    ['04-selected-suites-incentive', 1, ['Unit 118']],
    ['05-parking-available-only', 1, ['Unit 520']],
    ['08-undated-sheet', 1, ['Unit 150']],
    ['09-inclusions-paid-parking', 1, ['Suite 412']],
    ['10-occupancy-assignment-levies', 1, ['Unit 733']],
  ])('%s extracts %s page(s) and unit %s', async (name, pageCount, units) => {
    const buf = fs.readFileSync(path.join(FIX, `${name}.pdf`));
    const pages = await extractOfferDocument(buf, 'application/pdf', `test-${name}`, `${name}.pdf`);
    expect(pages.filter((p) => p.status === 'readable')).toHaveLength(pageCount);
    expect(extractOfferFacts(pages).unitLabels).toEqual(units.map((u) => u.replace('Suite', 'Unit')));
  }, 60_000);
});

describe('no-invention rules', () => {
  it('an absent fact is "not stated", never guessed', () => {
    const a = answerOfferQuestion('What is the maintenance fee?', loadTxt('01-basic-worksheet'));
    expect(a.direct).toMatch(/not stated on the pages that could be read/);
    expect(a.excerpts).toEqual([]);
  });
  it('a percentage deposit without a readable price cannot be calculated', () => {
    const pages = loadTxt('03-percentage-deposit');
    const f = extractOfferFacts(pages);
    const { instalments, unresolvedPercent } = resolveInstalments(f.depositInputs, null);
    expect(instalments).toEqual([]);
    expect(unresolvedPercent).toBe(true);
  });
  it('draftAskSamQuestion is unit-specific without retyping project details', () => {
    expect(
      draftAskSamQuestion({ unitLabel: 'Unit 412', topic: 'parking', missingDetail: 'parking inclusion and cost' }),
    ).toBe(
      'For Unit 412, is one parking space included in the quoted purchase price? If it costs extra, what is the price?',
    );
  });
  it('parseMoneyToCents handles commas and cents', () => {
    expect(parseMoneyToCents('$799,000')).toBe(799_000_00);
    expect(parseMoneyToCents('Price: $1,234,567.89')).toBe(123_456_789);
    expect(parseMoneyToCents('no money here')).toBeNull();
  });
});

describe('off-catalogue Ask-Sam client wiring (BYO, 2026-11-27)', () => {
  const src = fs.readFileSync(
    path.join(__dirname, '..', 'app', 'futuristic-offer-check', 'FuturisticOfferCheck.tsx'),
    'utf8',
  );
  it('unlinked offers send 0 listingIds with snapshot.offCatalogueProject from the typed project name', () => {
    expect(src).toContain('...(offCatalogueTitle ? { offCatalogueProject: offCatalogueTitle } : {})');
    expect(src).toContain('listingIds: project ? [project.id] : []');
    expect(src).toContain("const offCatalogueTitle = project ? null : manualProject.trim() || null;");
  });
  it('the question names the off-catalogue title when the buyer did not type it in the question', () => {
    expect(src).toContain('(project: ${offCatalogueTitle})');
  });
  it('an unlinked offer without any project name is still blocked client-side with a clear prompt', () => {
    expect(src).toContain('Type your project name in step 2 first');
    expect(src).not.toContain('Link your project above first');
  });
  it('the linked path still sends the project id and no off-catalogue title', () => {
    // offCatalogueTitle is null whenever a project is linked (see the
    // const above), so the snapshot spread can only fire off-catalogue.
    expect(src).toContain('...(offCatalogueTitle ? { offCatalogueProject: offCatalogueTitle } : {})');
  });
});

describe('no broker commission / co-op wording in the new BYO surfaces', () => {
  it('new BYO lib, routes and page contain no commission/co-op wording', () => {
    const roots = [
      path.join(__dirname, '..', 'lib', 'byo-offer.ts'),
      path.join(__dirname, '..', 'lib', 'byo-offer-extract.ts'),
      path.join(__dirname, '..', 'app', 'futuristic-offer-check', 'FuturisticOfferCheck.tsx'),
      path.join(__dirname, '..', 'app', 'check-a-builder-offer', 'page.tsx'),
      path.join(__dirname, '..', 'app', 'check-a-builder-offer', 'layout.tsx'),
    ];
    const banned = /commission|co-op|co-op commission/i;
    for (const file of roots) {
      const src = fs.readFileSync(file, 'utf8');
      expect(src, file).not.toMatch(banned);
    }
    const apiDir = path.join(__dirname, '..', 'app', 'api', 'byo-offer');
    for (const route of fs.readdirSync(apiDir)) {
      const src = fs.readFileSync(path.join(apiDir, route, 'route.ts'), 'utf8');
      expect(src, route).not.toMatch(banned);
    }
  });
});
