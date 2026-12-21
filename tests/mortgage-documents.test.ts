// tests/mortgage-documents.test.ts — Mortgage CRM document vault
// (Phase 1). Run with:
//   npx vitest run tests/mortgage-documents.test.ts
//
// Covers the pure checklist helpers and the PDF text-layer extraction
// (pdfjs-dist, same pattern as lib/byo-offer-extract.ts). Scanned-photo
// OCR is Phase 2: an image returns readable: false and is never guessed.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  applicableChecklist,
  checklistProgress,
  documentChecklist,
  extractDocumentText,
  isValidChecklistKey,
  lastTwoTaxYears,
} from '../lib/mortgage-documents';
import type { MortgageDocumentRow } from '../lib/mortgage-crm';

function docRow(partial: Partial<MortgageDocumentRow>): MortgageDocumentRow {
  return {
    id: 'doc-1',
    clientId: 'client-1',
    category: 'employment',
    checklistKey: 'pay_stubs',
    fileName: 'pay.pdf',
    storagePath: 'broker/client/pay.pdf',
    extractedText: 'some text',
    status: 'uploaded',
    createdAt: '2026-11-27T00:00:00Z',
    ...partial,
  };
}

describe('lastTwoTaxYears — dynamic, never literal template years', () => {
  it('returns the two years before the reference year', () => {
    expect(lastTwoTaxYears(new Date('2026-11-27'))).toEqual([2025, 2024]);
    expect(lastTwoTaxYears(new Date('2030-01-15'))).toEqual([2029, 2028]);
  });
});

describe('documentChecklist — Nidhi’s 3 categories', () => {
  it('has employment, financial and property categories with the expected keys', () => {
    const checklist = documentChecklist();
    expect(checklist.map((c) => c.key)).toEqual(['employment', 'financial', 'property']);
    const keys = new Set(checklist.flatMap((c) => c.items.map((i) => i.key)));
    for (const key of [
      'pay_stubs',
      't1_tax_forms',
      'id',
      't4_noa',
      'employment_letter',
      'personal_tax_returns',
      'articles_of_incorporation',
      'bank_statements',
      'preapproval_letter',
      'credit_report',
      'additional_income',
      'owned_property_docs',
      'property_taxes',
      'mortgage_statement',
      'mls',
      'purchase_agreement',
      'deposit_receipt',
      'hst_number',
      'lawyer_details',
      'void_cheque',
    ]) {
      expect(keys.has(key)).toBe(true);
    }
  });

  it('labels the T4/NOA item with the dynamic last-2 tax years', () => {
    const [y1, y2] = lastTwoTaxYears();
    const employment = documentChecklist().find((c) => c.key === 'employment');
    const t4 = employment?.items.find((i) => i.key === 't4_noa');
    expect(t4?.label).toContain(String(y1));
    expect(t4?.label).toContain(String(y2));
    expect(t4?.label).not.toContain('2021');
    expect(t4?.label).not.toContain('2022');
  });

  it('marks "if applicable" items optional and self-employed items self-employed-only', () => {
    const checklist = documentChecklist();
    const financial = checklist.find((c) => c.key === 'financial');
    expect(financial?.items.find((i) => i.key === 'preapproval_letter')?.optional).toBe(true);
    const employment = checklist.find((c) => c.key === 'employment');
    expect(employment?.items.find((i) => i.key === 'personal_tax_returns')?.selfEmployedOnly).toBe(true);
    expect(employment?.items.find((i) => i.key === 'articles_of_incorporation')?.selfEmployedOnly).toBe(true);
  });
});

describe('applicableChecklist', () => {
  it('hides self-employed items for non-self-employed clients', () => {
    const items = applicableChecklist(false).flatMap((c) => c.items.map((i) => i.key));
    expect(items).not.toContain('personal_tax_returns');
    expect(items).not.toContain('articles_of_incorporation');
    expect(items).toContain('pay_stubs');
  });

  it('shows every item for self-employed clients', () => {
    const items = applicableChecklist(true).flatMap((c) => c.items.map((i) => i.key));
    expect(items).toContain('personal_tax_returns');
    expect(items).toContain('articles_of_incorporation');
  });
});

describe('isValidChecklistKey', () => {
  it('accepts real pairs and rejects invented ones', () => {
    expect(isValidChecklistKey('employment', 'pay_stubs')).toBe(true);
    expect(isValidChecklistKey('property', 'mls')).toBe(true);
    expect(isValidChecklistKey('employment', 'mls')).toBe(false);
    expect(isValidChecklistKey('financial', 'nope')).toBe(false);
  });
});

describe('checklistProgress', () => {
  it('counts an item uploaded when a file exists, verified only when verified', () => {
    const docs = [
      docRow({ checklistKey: 'pay_stubs', status: 'uploaded' }),
      docRow({ id: 'doc-2', checklistKey: 'id', status: 'verified' }),
    ];
    const progress = checklistProgress(docs, false);
    expect(progress.uploaded).toBe(2);
    expect(progress.verified).toBe(1);
    expect(progress.total).toBe(18);
  });

  it('counts an unreadable upload as uploaded (never hidden)', () => {
    const docs = [docRow({ checklistKey: 'pay_stubs', status: 'uploaded', extractedText: null })];
    const progress = checklistProgress(docs, false);
    expect(progress.uploaded).toBe(1);
  });

  it('excludes self-employed items from the total for non-self-employed clients', () => {
    const progress = checklistProgress([], false);
    expect(progress.total).toBe(18);
    expect(checklistProgress([], true).total).toBe(20);
  });
});

describe('extractDocumentText', () => {
  it('reads a real PDF text layer', async () => {
    const buf = readFileSync(join(__dirname, 'fixtures', 'byo-offer', '01-basic-worksheet.pdf'));
    const result = await extractDocumentText(buf, 'application/pdf', '01-basic-worksheet.pdf');
    expect(result.readable).toBe(true);
    expect(result.text).not.toBeNull();
    expect((result.text ?? '').length).toBeGreaterThan(8);
  });

  it('keeps the readable pages of a partly-scanned PDF and drops the unreadable page', async () => {
    const buf = readFileSync(join(__dirname, 'fixtures', 'byo-offer', '07-multi-page-unreadable.pdf'));
    const result = await extractDocumentText(buf, 'application/pdf', '07-multi-page-unreadable.pdf');
    expect(result.readable).toBe(true);
    expect(result.text).not.toBeNull();
    expect((result.text ?? '').length).toBeGreaterThan(8);
  });

  it('reports a fully blank PDF as unreadable with no guessed text', async () => {
    // A one-page PDF with no content stream at all — built here so the
    // test never depends on a fixture file.
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
    ];
    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [0];
    objects.forEach((body, i) => {
      offsets.push(Buffer.byteLength(pdf));
      pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xrefPos = Buffer.byteLength(pdf);
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i++) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
    const result = await extractDocumentText(Buffer.from(pdf, 'latin1'), 'application/pdf', 'blank.pdf');
    expect(result.readable).toBe(false);
    expect(result.text).toBeNull();
    expect(result.reason).toBe('no-text-layer');
  });

  it('never OCRs an image in Phase 1 — returns unreadable, no guessed text', async () => {
    const buf = readFileSync(join(__dirname, 'fixtures', 'byo-offer', '06-scanned-photo.png'));
    const result = await extractDocumentText(buf, 'image/png', '06-scanned-photo.png');
    expect(result.readable).toBe(false);
    expect(result.text).toBeNull();
    expect(result.reason).toBe('ocr-phase-2');
  });

  it('rejects an empty file', async () => {
    const result = await extractDocumentText(Buffer.alloc(0), 'application/pdf', 'empty.pdf');
    expect(result.readable).toBe(false);
    expect(result.reason).toBe('empty-file');
  });
});
