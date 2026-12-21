// lib/mortgage-documents.ts — Mortgage CRM document vault (Phase 1,
// preview only). Server-only helpers: the document-checklist
// definition, per-client checklist progress, and PDF text extraction.
//
// Extraction follows the proven pattern in lib/byo-offer-extract.ts:
// pdfjs-dist text layer first. Scanned-photo OCR is PHASE 2 — the OCR
// machinery exists in lib/byo-offer-extract.ts but is deliberately NOT
// wired in here. A file with no readable text (scanned photo, image,
// unsupported type) is stored as status 'uploaded' with
// extracted_text null; the UI derives a "couldn't read — ask for a
// clearer copy" flag from that (file present + extracted_text null),
// never guessed content.
//
// Checklist source: Nidhi's list (Nov 27, 2026 — see MEMORY.md). The
// T4 / Notice of Assessment years are DYNAMIC — the last 2 tax years
// computed from the current year, never literal years from the old
// template.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { MortgageDocumentRow } from './mortgage-crm';

export const MORTGAGE_DOCUMENTS_BUCKET = 'mortgage-documents';
export const MORTGAGE_DOC_MAX_BYTES = 10 * 1024 * 1024;
export const MORTGAGE_DOC_MAX_PAGES = 10;

export type ChecklistCategory = 'employment' | 'financial' | 'property';

export interface ChecklistItemDef {
  key: string;
  label: string;
  /** "If applicable" — shown as optional, never blocks completion. */
  optional?: boolean;
  /** Shown only when the client is self-employed. */
  selfEmployedOnly?: boolean;
}

export interface ChecklistCategoryDef {
  key: ChecklistCategory;
  title: string;
  items: ChecklistItemDef[];
}

/**
 * The last 2 completed tax years, most recent first. E.g. in 2026 this
 * is [2025, 2024]. Never literal years from the old template.
 */
export function lastTwoTaxYears(reference: Date = new Date()): number[] {
  const year = reference.getFullYear();
  return [year - 1, year - 2];
}

/** The full 3-category checklist, with the dynamic tax-year labels. */
export function documentChecklist(): ChecklistCategoryDef[] {
  const [y1, y2] = lastTwoTaxYears();
  return [
    {
      key: 'employment',
      title: 'Employment / Income',
      items: [
        { key: 'pay_stubs', label: 'Pay stubs' },
        { key: 't1_tax_forms', label: `T1 tax forms — last 2 years (${y1}, ${y2})` },
        { key: 'id', label: '1 ID' },
        { key: 't4_noa', label: `T4 / Notice of Assessment — last 2 tax years (${y1}, ${y2})` },
        { key: 'employment_letter', label: 'Letter of employment' },
        {
          key: 'personal_tax_returns',
          label: '2 years personal tax returns (if self-employed)',
          selfEmployedOnly: true,
        },
        {
          key: 'articles_of_incorporation',
          label: 'Business articles of incorporation (if self-employed)',
          selfEmployedOnly: true,
        },
      ],
    },
    {
      key: 'financial',
      title: 'Personal Financial',
      items: [
        { key: 'bank_statements', label: '3 months bank statements' },
        { key: 'preapproval_letter', label: 'Pre-approval letter (if applicable)', optional: true },
        { key: 'credit_report', label: 'Credit report' },
        { key: 'additional_income', label: 'Any additional income sources' },
      ],
    },
    {
      key: 'property',
      title: 'Property',
      items: [
        { key: 'owned_property_docs', label: 'Documents for properties owned' },
        { key: 'property_taxes', label: 'Property taxes' },
        { key: 'mortgage_statement', label: 'Mortgage statement' },
        { key: 'mls', label: 'MLS — for the property to purchase' },
        { key: 'purchase_agreement', label: 'Purchase agreement' },
        { key: 'deposit_receipt', label: 'Initial deposit receipt' },
        { key: 'hst_number', label: 'HST number (if applicable)', optional: true },
        { key: 'lawyer_details', label: 'Lawyer details' },
        { key: 'void_cheque', label: 'Void cheque / direct deposit details' },
      ],
    },
  ];
}

/** Checklist with self-employed-only items removed when not applicable. */
export function applicableChecklist(isSelfEmployed: boolean): ChecklistCategoryDef[] {
  return documentChecklist().map((cat) => ({
    ...cat,
    items: cat.items.filter((item) => isSelfEmployed || !item.selfEmployedOnly),
  }));
}

export function isValidChecklistKey(
  category: string,
  key: string,
): boolean {
  return documentChecklist().some(
    (cat) => cat.key === category && cat.items.some((item) => item.key === key),
  );
}

export interface ChecklistProgress {
  /** Required + optional items applicable to this client. */
  total: number;
  /** Items with at least one uploaded file. */
  uploaded: number;
  /** Items with at least one verified file. */
  verified: number;
  perCategory: {
    key: ChecklistCategory;
    title: string;
    total: number;
    uploaded: number;
    verified: number;
  }[];
}

/**
 * Checklist progress for one client. An item counts as uploaded when
 * at least one document row exists for its key with status 'uploaded'
 * or 'verified'; verified when at least one such row is 'verified'.
 * A stored file with no readable text still counts as uploaded — the
 * "couldn't read" flag is surfaced per document, not by hiding the file.
 */
export function checklistProgress(
  documents: MortgageDocumentRow[],
  isSelfEmployed: boolean,
): ChecklistProgress {
  const perCategory = applicableChecklist(isSelfEmployed).map((cat) => {
    let uploaded = 0;
    let verified = 0;
    for (const item of cat.items) {
      const rows = documents.filter(
        (d) => d.category === cat.key && d.checklistKey === item.key,
      );
      if (rows.some((d) => d.status === 'uploaded' || d.status === 'verified')) uploaded += 1;
      if (rows.some((d) => d.status === 'verified')) verified += 1;
    }
    return { key: cat.key, title: cat.title, total: cat.items.length, uploaded, verified };
  });
  return {
    total: perCategory.reduce((s, c) => s + c.total, 0),
    uploaded: perCategory.reduce((s, c) => s + c.uploaded, 0),
    verified: perCategory.reduce((s, c) => s + c.verified, 0),
    perCategory,
  };
}

// ---------------------------------------------------------------------------
// Text extraction (PDF text layer only — no OCR in Phase 1)
// ---------------------------------------------------------------------------

export interface ExtractResult {
  /** Joined page text, or null when nothing readable was found. */
  text: string | null;
  readable: boolean;
  /** Machine reason for the UI flag; never shown as guessed content. */
  reason: string | null;
}

function linesFromPdfText(
  items: { str: string; hasEOL?: boolean; transform?: number[] }[],
): string[] {
  const lines: string[] = [];
  let current = '';
  let lastY: number | null = null;
  for (const item of items) {
    const y = item.transform ? item.transform[5] : null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && current.trim()) {
      lines.push(current.trim());
      current = '';
    }
    current += item.str;
    if (item.hasEOL) {
      lines.push(current.trim());
      current = '';
    }
    if (y !== null) lastY = y;
  }
  if (current.trim()) lines.push(current.trim());
  return lines.filter(Boolean);
}

async function extractPdf(buf: Buffer): Promise<ExtractResult> {
  let doc;
  try {
    doc = await pdfjs
      // pdfjs-dist v6 dropped `disableWorker` from the types; the legacy
      // Node build runs on the main thread without a workerSrc (same
      // cast as lib/byo-offer-extract.ts).
      .getDocument({
        data: new Uint8Array(buf),
        disableWorker: true,
      } as Parameters<typeof pdfjs.getDocument>[0])
      .promise;
  } catch {
    return { text: null, readable: false, reason: 'could-not-open-pdf' };
  }
  const total = Math.min(doc.numPages, MORTGAGE_DOC_MAX_PAGES);
  const parts: string[] = [];
  for (let n = 1; n <= total; n++) {
    try {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const lines = linesFromPdfText(
        content.items as { str: string; hasEOL?: boolean; transform?: number[] }[],
      );
      const text = lines.join('\n');
      if (text.replace(/\s+/g, '').length >= 8) parts.push(text);
    } catch {
      // That page could not be read; other pages may still be fine.
    }
  }
  const text = parts.join('\n').trim();
  if (!text) return { text: null, readable: false, reason: 'no-text-layer' };
  // Cap stored text so one huge PDF cannot bloat the row.
  return { text: text.slice(0, 50000), readable: true, reason: null };
}

/**
 * Extract text from uploaded bytes. PDFs use the text layer; anything
 * else (photos, scans, other types) returns readable: false — scanned-
 * photo OCR is Phase 2 and is NOT attempted here.
 */
export async function extractDocumentText(
  buf: Buffer,
  mimeType: string,
  fileName: string,
): Promise<ExtractResult> {
  if (buf.length === 0) return { text: null, readable: false, reason: 'empty-file' };
  if (buf.length > MORTGAGE_DOC_MAX_BYTES) {
    return { text: null, readable: false, reason: 'file-too-large' };
  }
  if (mimeType === 'application/pdf' || fileName.toLowerCase().endsWith('.pdf')) {
    return extractPdf(buf);
  }
  // Image / scanned photo: OCR is Phase 2 — store as uploaded with no
  // extracted text and let the UI ask for a clearer copy.
  return { text: null, readable: false, reason: 'ocr-phase-2' };
}
