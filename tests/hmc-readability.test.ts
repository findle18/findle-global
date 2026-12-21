// tests/hmc-readability.test.ts — unreadable-upload detection (2026-11-27).
//
// Runs the same per-page extractor the HMC upload route uses
// (lib/byo-offer-extract) against labelled fixtures. PDF fixtures only
// here — the photo/OCR path is covered by the live preview probe
// (07-test-matrix.md), where the in-process OCR runs on the deployment.
// Fixtures are synthetic test documents, never real builder sheets.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractOfferDocument } from '../lib/byo-offer-extract';

const FIX = (...p: string[]) => join(process.cwd(), 'tests', 'fixtures', ...p);

describe('HMC readability — extractor on fixtures', () => {
  it('flags the blank second page and reads the first', async () => {
    const buf = readFileSync(FIX('hmc-unreadable-2page.pdf'));
    const pages = await extractOfferDocument(
      Buffer.from(buf), 'application/pdf', 'test-doc', 'hmc-unreadable-2page.pdf',
    );
    expect(pages).toHaveLength(2);
    expect(pages[0].status).toBe('readable');
    expect(pages[0].text).toContain('619,990');
    expect(pages[1].status).toBe('unreadable');
    expect(pages[1].page).toBe(2);
    expect(pages[1].unreadableReason).toBe('no-text-layer');
  });
  it('reads a clean one-page sheet', async () => {
    const buf = readFileSync(FIX('hmc-readable-1page.pdf'));
    const pages = await extractOfferDocument(
      Buffer.from(buf), 'application/pdf', 'test-doc', 'hmc-readable-1page.pdf',
    );
    expect(pages).toHaveLength(1);
    expect(pages[0].status).toBe('readable');
    expect(pages[0].text).toContain('619,990');
    expect(pages[0].text).toContain('Nov 20, 2026');
  });
});
