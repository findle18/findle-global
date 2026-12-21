// POST /api/byo-offer/extract — extract text from a stored offer
// document (BYO offer reader, 2026-11-26).
//
// Reads the file from the PRIVATE help-me-choose-sheets bucket with the
// service-role client (never through the Vercel request body), extracts
// per-page text (PDF text layer via pdfjs-dist, photo/scan OCR via
// tesseract.js), and stores one byo_offer_pages row per page with a
// readability status. Unreadable pages are stored as unreadable WITH
// the page number and reason — the UI names the page for retake.
// No figure is ever invented here; extraction only reports what is on
// the page. Re-running extraction for a document replaces its pages
// (old rows deleted first, same document id).
//
// Body: { documentId } — the unguessable project_documents id. There is
// no list endpoint: without the exact id nothing can be read.

import { NextResponse } from 'next/server';
import { serviceRoleClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import { extractOfferDocument } from '../../../../lib/byo-offer-extract';
import { extractOfferFacts } from '../../../../lib/byo-offer';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/byo-offer/extract:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  let body: { documentId?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const documentId = typeof body.documentId === 'string' ? body.documentId.trim() : '';
  if (!UUID_RE.test(documentId)) {
    return NextResponse.json({ error: 'A valid document id is required.' }, { status: 400 });
  }
  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Extraction is temporarily unavailable.' }, { status: 503 });
  const { data: doc, error: docError } = await svc
    .from('project_documents')
    .select('id, project_id, storage_path, file_name, sheet_date, verification_state')
    .eq('id', documentId)
    .single();
  if (docError || !doc) {
    return NextResponse.json({ error: 'That offer document could not be found.' }, { status: 404 });
  }
  const storagePath = String((doc as { storage_path: string }).storage_path);
  if (!storagePath.startsWith('byo/') && !storagePath.includes('/')) {
    return NextResponse.json({ error: 'That document is not a buyer offer upload.' }, { status: 400 });
  }
  const { data: file, error: dlError } = await svc.storage
    .from('help-me-choose-sheets')
    .download(storagePath);
  if (dlError || !file) {
    return NextResponse.json({ error: 'The stored offer file could not be read.' }, { status: 503 });
  }
  const buf = Buffer.from(await file.arrayBuffer());
  const mimeType = String((file as Blob).type || '');
  const fileName = String((doc as { file_name: string }).file_name);
  let pages;
  try {
    pages = await extractOfferDocument(buf, mimeType, documentId, fileName);
  } catch (e) {
    // Staged failure: the lib tags the stage (byo-extract:<stage>:...).
    // The buyer sees a generic message; the stage tells ops where it broke.
    const raw = e instanceof Error ? e.message : '';
    const stage = raw.startsWith('byo-extract:') ? raw.split(':')[1] : 'unknown';
    console.error('BYO offer extract failed:', stage, raw.slice(0, 200));
    return NextResponse.json({ error: 'The sheet could not be read.', stage }, { status: 500 });
  }
  // Replace any earlier extraction for this document.
  await svc.from('byo_offer_pages').delete().eq('document_id', documentId);
  const { error: insError } = await svc.from('byo_offer_pages').insert(
    pages.map((p) => ({
      document_id: documentId,
      page_number: p.page,
      status: p.status,
      unreadable_reason: p.unreadableReason ?? null,
      text_content: p.text,
    })),
  );
  if (insError) {
    console.error('BYO offer pages insert error:', insError.message);
    return NextResponse.json({ error: 'Extraction ran but the results could not be saved.' }, { status: 500 });
  }
  const facts = extractOfferFacts(pages);
  // Persist the extracted sheet date on the document row (it is null
  // at upload time — the documents route never sees the sheet's date).
  // Without this, return visits (?doc=…) show the sheet as undated in
  // the "Your uploaded sheets" card even though the review section
  // shows the extracted date. Never overwrites a date already stored.
  if (facts.sheetDate) {
    await svc.from('project_documents').update({ sheet_date: facts.sheetDate }).eq('id', documentId).is('sheet_date', null);
  }
  return NextResponse.json({
    documentId,
    fileName,
    sheetDate: (doc as { sheet_date?: string | null }).sheet_date ?? facts.sheetDate,
    projectId: (doc as { project_id?: string | null }).project_id ?? null,
    verification: (doc as { verification_state?: string }).verification_state ?? 'buyer-entered',
    pageCount: facts.pageCount,
    readablePageCount: facts.readablePageCount,
    unreadablePages: facts.unreadablePages,
    unitLabels: facts.unitLabels,
    distinctPrices: facts.distinctPrices,
    pages: pages.map((p) => ({ page: p.page, status: p.status, unreadableReason: p.unreadableReason ?? null })),
  });
}
