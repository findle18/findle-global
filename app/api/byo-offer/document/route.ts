// GET /api/byo-offer/document?id=… — read one uploaded offer document
// with its extracted pages and detected facts (BYO offer reader).
//
// Server-side only, service-role client: project_documents has NO anon
// SELECT policy, so the route is the only read path. The caller must
// supply the exact unguessable document id — there is no list endpoint,
// so one buyer cannot enumerate another buyer's uploads. The storage
// path is never returned; the original file is reached only through
// /api/byo-offer/view (short-lived signed URL).

import { NextResponse } from 'next/server';
import { serviceRoleClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import { extractOfferFacts, type ByoPage } from '../../../../lib/byo-offer';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/byo-offer/document:get' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: 'A valid document id is required.' }, { status: 400 });
  }
  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Offer documents are temporarily unavailable.' }, { status: 503 });
  const { data: doc, error: docError } = await svc
    .from('project_documents')
    .select('id, project_id, storage_path, file_name, sheet_date, verification_state, created_at')
    .eq('id', id)
    .single();
  if (docError || !doc) {
    return NextResponse.json({ error: 'That offer document could not be found.' }, { status: 404 });
  }
  const { data: pageRows, error: pageError } = await svc
    .from('byo_offer_pages')
    .select('page_number, status, unreadable_reason, text_content')
    .eq('document_id', id)
    .order('page_number', { ascending: true });
  if (pageError) {
    return NextResponse.json({ error: 'The extracted pages could not be read.' }, { status: 500 });
  }
  const pages: ByoPage[] = (pageRows ?? []).map((r: { page_number: number; status: string; unreadable_reason: string | null; text_content: string }) => ({
    documentId: id,
    fileName: String((doc as { file_name: string }).file_name),
    page: r.page_number,
    status: r.status === 'unreadable' ? 'unreadable' : 'readable',
    unreadableReason: r.unreadable_reason,
    text: r.text_content || '',
  }));
  const facts = extractOfferFacts(pages);
  let projectTitle: string | null = null;
  const projectId = (doc as { project_id?: string | null }).project_id ?? null;
  if (projectId) {
    const { data: proj } = await svc.from('c21_portal_listings').select('title').eq('id', projectId).single();
    projectTitle = (proj as { title?: string } | null)?.title ?? null;
  }
  return NextResponse.json({
    document: {
      id,
      fileName: (doc as { file_name: string }).file_name,
      sheetDate: (doc as { sheet_date?: string | null }).sheet_date ?? facts.sheetDate,
      projectId,
      projectTitle,
      verification: (doc as { verification_state?: string }).verification_state ?? 'buyer-entered',
      createdAt: (doc as { created_at?: string }).created_at,
    },
    pages: pages.map((p) => ({ page: p.page, status: p.status, unreadableReason: p.unreadableReason ?? null, text: p.text })),
    facts: {
      unitLabels: facts.unitLabels,
      distinctPrices: facts.distinctPrices,
      sheetDate: facts.sheetDate,
      pageCount: facts.pageCount,
      readablePageCount: facts.readablePageCount,
      unreadablePages: facts.unreadablePages,
      parkingState: facts.parking.state,
    },
  });
}
