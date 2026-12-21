// tests/hmc-sheet-conflicts.test.ts — conflicting-terms extraction (2026-11-27).
//
// Runs the same per-page extractor the HMC upload route uses
// (lib/byo-offer-extract) against the labelled conflict fixtures, then
// the HMC conflict comparison itself. Fixtures are synthetic test
// documents, never real builder sheets.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractOfferDocument } from '../lib/byo-offer-extract';
import {
  distinctSheetPurchasePrices,
  extractSheetDate,
  extractSheetPriceMentions,
  sheetInfoForUpload,
  sheetPriceConflictFor,
  type SheetInfo,
} from '../lib/help-me-choose';

const FIX = (...p: string[]) => join(process.cwd(), 'tests', 'fixtures', ...p);

async function sheetFromFixture(fileName: string): Promise<SheetInfo> {
  const buf = readFileSync(FIX(fileName));
  const pages = await extractOfferDocument(
    Buffer.from(buf), 'application/pdf', 'test-doc', fileName,
  );
  const readable = pages.filter((p) => p.status === 'readable');
  expect(readable.length).toBeGreaterThan(0);
  return sheetInfoForUpload(fileName, {
    readability: pages.some((p) => p.status === 'unreadable') ? 'unreadable' : 'readable',
    extractedPrices: extractSheetPriceMentions(
      readable.map((p) => ({ page: p.page, text: p.text })),
    ),
    contentSheetDate: extractSheetDate(readable.map((p) => p.text).join('\n')),
  });
}

describe('HMC conflicting terms — extractor on fixtures', () => {
  it('sheet A states $799,000 on Nov 20, 2026', async () => {
    const a = await sheetFromFixture('hmc-conflict-a.pdf');
    expect(distinctSheetPurchasePrices(a.extractedPrices)).toEqual([799_000_00]);
    expect(a.contentSheetDate).toBe('2026-11-20');
    expect(a.sheetDate).toBeNull(); // file name carries no date
  });
  it('sheet B states $819,000 on Nov 4, 2026', async () => {
    const b = await sheetFromFixture('hmc-conflict-b.pdf');
    expect(distinctSheetPurchasePrices(b.extractedPrices)).toEqual([819_000_00]);
    expect(b.contentSheetDate).toBe('2026-11-04');
  });
  it('A vs B conflict — both values, both dates, no winner picked', async () => {
    const a = await sheetFromFixture('hmc-conflict-a.pdf');
    const b = await sheetFromFixture('hmc-conflict-b.pdf');
    const c = sheetPriceConflictFor(a, b, { projectTitle: 'Heritage Heights' });
    expect(c).not.toBeNull();
    expect(c?.kind).toBe('purchase-price');
    expect(c?.message).toContain('$799,000');
    expect(c?.message).toContain('$819,000');
    expect(c?.message).toContain('2026-11-20');
    expect(c?.message).toContain('2026-11-04');
  });
  it('same-price control sheet does not conflict with A', async () => {
    const a = await sheetFromFixture('hmc-conflict-a.pdf');
    const same = await sheetFromFixture('hmc-conflict-same.pdf');
    expect(distinctSheetPurchasePrices(same.extractedPrices)).toEqual([799_000_00]);
    expect(sheetPriceConflictFor(a, same)).toBeNull();
  });
  it('unit sheet states no purchase price — only the Archdale model row', async () => {
    const d = await sheetFromFixture('hmc-conflict-unit.pdf');
    expect(distinctSheetPurchasePrices(d.extractedPrices)).toEqual([]);
    expect(d.extractedPrices?.map((m) => m.cents)).toContain(629_990_00);
    const a = await sheetFromFixture('hmc-conflict-a.pdf');
    // With the Archdale unit picked, the model rows disagree.
    const c = sheetPriceConflictFor(a, d, { unitLabel: 'The Archdale — 21 ft Urban Town' });
    expect(c).not.toBeNull();
    expect(c?.kind).toBe('unit-price');
    expect(c?.message).toContain('$619,990');
    expect(c?.message).toContain('$629,990');
    // Without a picked unit, model rows alone never count.
    expect(sheetPriceConflictFor(a, d)).toBeNull();
  });
});
