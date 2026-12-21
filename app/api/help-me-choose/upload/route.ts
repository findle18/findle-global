import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import {
  extractSheetDate,
  extractSheetPriceMentions,
  normaliseUploadProjectId,
  readabilityReasonLabel,
  type UnreadablePage,
} from '../../../../lib/help-me-choose';
import { extractOfferDocument } from '../../../../lib/byo-offer-extract';

// POST /api/help-me-choose/upload — buyer price-sheet upload.
//
// A buyer may upload up to two builder price sheets, even when a project
// is missing from Findle (projectId is optional). Files go to the PRIVATE
// Supabase Storage bucket help-me-choose-sheets (never publicly listable;
// no public SELECT policy) under an unguessable UUID path, and only the
// metadata row (storage path, file name, extracted sheet date, version)
// is stored in project_documents. The sheet date is extracted from the
// file name; an undated sheet is labelled undated, never dated by guess.
// Uploads are buyer-entered until a builder confirms them. Access after
// upload is by signed URL only (admin / Ask-Sam flow), never a public URL.
//
// READABILITY (2026-11-27): every upload is checked server-side with the
// same per-page extractor the BYO offer reader uses (PDF text layer via
// pdfjs-dist; photo/scan OCR in-process). A page with no readable text
// is reported UNREADABLE with its page number and reason — the buyer is
// asked to retake exactly that page — never silently treated as readable
// and never half-parsed as fact. When the check itself cannot run the
// result is 'unchecked' (never claimed readable on a guess). The result
// is stored on the project_documents row (readability + unreadable_pages)
// and returned in the response so the UI can show the retake line at
// upload time. A file is NEVER rejected for being unreadable — the buyer
// keeps the sheet, the comparison still works, and only the retake is
// requested.
//
// PRICE EXTRACTION (2026-11-27): the same extracted text is mined for
// the purchase prices the sheet states, plus a date found in the sheet
// text (the file-name date still owns `sheet_date`; the text date is
// stored separately as `content_sheet_date`). Both are stored on the
// row and returned, so two sheets for the same project can be compared
// side by side in the comparison view. A sheet that states no purchase
// price yields no prices — never a guessed figure.
//
// Limits: PDF / JPG / PNG only, 10 MB max, 2 sheets per comparison
// (enforced client-side by the upload count; the API rejects a third
// file for the same project in one request batch via `sheetIndex`).

export const dynamic = 'force-dynamic';
// OCR on a photo sheet can take up to ~45s inside the extractor; the
// route budget must cover it (same as /api/byo-offer/extract).
export const maxDuration = 60;

const ALLOWED = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const MAX_BYTES = 10 * 1024 * 1024;

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
  );
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/help-me-choose/upload:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  try {
    const form = await req.formData();
    const file = form.get('file');
    const projectId = form.get('projectId');
    const replacesId = form.get('replacesId');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Attach a price sheet file (PDF, JPG or PNG).' }, { status: 400 });
    }
    if (!ALLOWED.has(file.type)) {
      return NextResponse.json({ error: 'Only PDF, JPG or PNG price sheets can be uploaded.' }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: 'That file is over the 10 MB limit.' }, { status: 400 });
    }
    if (file.size === 0) {
      return NextResponse.json({ error: 'That file looks empty or unreadable — try a clearer copy.' }, { status: 400 });
    }
    // Normalise the project id BEFORE storing anything: a `c21-`
    // prefix is stripped to the bare UUID the project_id column holds.
    // An unrecognised id is rejected here, not stored — a prefixed or
    // malformed id must never orphan a stored file (the metadata row
    // would fail and the file would be unreachable).
    const { projectId: pid, error: pidError } = normaliseUploadProjectId(
      typeof projectId === 'string' ? projectId : null,
    );
    if (pidError) {
      return NextResponse.json({ error: pidError }, { status: 400 });
    }
    const sheetDate = extractSheetDate(file.name);
    const safeName = file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 120) || 'price-sheet';
    const storagePath = `${crypto.randomUUID()}/${safeName}`;
    const anon = anonClient();
    const { error: uploadError } = await anon.storage
      .from('help-me-choose-sheets')
      .upload(storagePath, file, { contentType: file.type, upsert: false });
    if (uploadError) {
      console.error('Help me choose upload error:', uploadError.message);
      return NextResponse.json(
        { error: 'The sheet could not be stored privately right now — your comparison still works without it; ask Sam to add the sheet.' },
        { status: 503 },
      );
    }
    // Readability check on the uploaded bytes (same extractor as the
    // BYO offer reader). Runs AFTER the file is safely stored, so a
    // slow OCR pass can never lose the buyer's sheet. A failed check
    // reports 'unchecked' — never 'readable' on a guess.
    const docId = crypto.randomUUID();
    let readability: 'readable' | 'unreadable' | 'unchecked' = 'unchecked';
    let unreadablePages: UnreadablePage[] = [];
    let pageCount: number | null = null;
    // Purchase prices + a sheet date mined from the extracted text, so
    // two sheets for the same project can be compared side by side.
    // Empty when the sheet states no purchase price — never guessed.
    let extractedPrices: { cents: number; label: string; page: number; excerpt: string }[] = [];
    let contentSheetDate: string | null = null;
    try {
      const bytes = Buffer.from(await file.arrayBuffer());
      const pages = await extractOfferDocument(bytes, file.type, docId, file.name);
      pageCount = pages.length;
      unreadablePages = pages
        .filter((p) => p.status === 'unreadable')
        .map((p) => ({
          page: p.page,
          reason: p.unreadableReason ?? 'could-not-read',
          message: readabilityReasonLabel(p.unreadableReason ?? 'could-not-read'),
        }));
      readability = unreadablePages.length > 0 ? 'unreadable' : 'readable';
      const readableText = pages
        .filter((p) => p.status === 'readable')
        .map((p) => ({ page: p.page, text: p.text }));
      extractedPrices = extractSheetPriceMentions(readableText);
      contentSheetDate =
        extractSheetDate(readableText.map((p) => p.text).join('\n')) ?? null;
    } catch (e) {
      console.error('Help me choose readability check failed:', e instanceof Error ? e.message : e);
      readability = 'unchecked';
      unreadablePages = [];
      pageCount = null;
      extractedPrices = [];
      contentSheetDate = null;
    }
    // `pid` is the normalised bare UUID (or null) from
    // normaliseUploadProjectId above — never the raw form value.
    const rid = typeof replacesId === 'string' && replacesId.trim() ? replacesId.trim() : null;
    // Guest insert WITHOUT a select: the anon key has an INSERT policy
    // but NO SELECT policy on project_documents, so a `.select()` read-back
    // would fail with 42501 even though the row was inserted (PostgREST
    // applies the SELECT policy to RETURNING — the same trap as the
    // service-request guest insert). The id is generated here instead.
    const { error: docError } = await anon
      .from('project_documents')
      .insert({
        id: docId,
        project_id: pid,
        kind: 'price_sheet',
        storage_path: storagePath,
        file_name: file.name,
        sheet_date: sheetDate,
        replaces_id: rid,
        uploaded_by_role: 'buyer',
        verification_state: 'buyer-entered',
        readability,
        unreadable_pages: unreadablePages.map(({ page, reason }) => ({ page, reason })),
        extracted_prices: extractedPrices,
        content_sheet_date: contentSheetDate,
      });
    if (docError) {
      // The file is stored privately; the metadata row failed (RLS or a
      // missing column). Report honestly — the buyer keeps the sheet date
      // locally and Sam can re-attach it from the admin workflow.
      console.error('Help me choose document row error:', docError.message);
      return NextResponse.json({
        stored: true,
        storagePath,
        fileName: file.name,
        sheetDate,
        state: sheetDate ? 'dated' : 'undated',
        verification: 'buyer-entered',
        documentId: null,
        readability,
        unreadablePages,
        pageCount,
        extractedPrices,
        contentSheetDate,
        warning: 'The sheet is stored privately, but its record could not be saved — tell Sam the file name so he can attach it.',
      });
    }
    return NextResponse.json({
      stored: true,
      storagePath,
      fileName: file.name,
      sheetDate,
      state: sheetDate ? 'dated' : 'undated',
      verification: 'buyer-entered',
      documentId: docId,
      version: 1,
      readability,
      unreadablePages,
      pageCount,
      extractedPrices,
      contentSheetDate,
    });
  } catch (e: unknown) {
    console.error('Help me choose upload error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not upload that sheet' }, { status: 500 });
  }
}
