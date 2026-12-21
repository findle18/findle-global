// POST /api/byo-offer/documents — record a buyer-uploaded offer file
// in project_documents after the bytes landed via the signed URL from
// /api/byo-offer/upload-url (BYO offer reader, 2026-11-26).
//
// The storage path MUST start with the server-minted `byo/` prefix — a
// crafted client cannot point a metadata row at any other path (the HMC
// upload route's anon insert has no such check; this route adds it).
// projectId is optional: an offer for a project outside Findle's
// catalogue uploads without a project and is matched later by title /
// builder — NEVER auto-matched on project name alone. kind is
// 'price_sheet' (a builder offer sheet); replacesId versions a retake
// of one page via project_documents.replaces_id (old source preserved).

// The insert runs with the service-role client (server-side only):
// the anon key has an INSERT policy on project_documents but NO SELECT
// policy, so an anon insert chained with .select() fails the whole
// statement at the RETURNING step ("new row violates row-level security
// policy"). The deal-file documents route uses the same service-role
// pattern. The storage_path prefix is validated above, before this
// client is ever used, so no caller can point a row at another path.

import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { serviceRoleClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import { extractSheetDate } from '../../../../lib/help-me-choose';
import { parseProjectId } from '../../../../lib/project-resolver';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
  );
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/byo-offer/documents:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  let body: { fileName?: unknown; storagePath?: unknown; projectId?: unknown; replacesId?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const fileName = typeof body.fileName === 'string' ? body.fileName.trim().slice(0, 200) : '';
  const storagePath = typeof body.storagePath === 'string' ? body.storagePath : '';
  if (!fileName || !storagePath.startsWith('byo/')) {
    return NextResponse.json({ error: 'fileName and a matching upload path are required.' }, { status: 400 });
  }
  // Optional project: must resolve to a live listing; anything else is
  // rejected rather than auto-matched on a name.
  let projectId: string | null = null;
  if (typeof body.projectId === 'string' && body.projectId.trim()) {
    const parsed = parseProjectId(body.projectId.trim());
    if (parsed.kind === 'demo' || parsed.kind === 'unknown' || !parsed.bareUuid) {
      return NextResponse.json({ error: 'That project could not be recognised — upload without a project instead.' }, { status: 400 });
    }
    projectId = parsed.bareUuid;
    const anon = anonClient();
    const { data: row } = await anon.from('c21_portal_listings').select('id').eq('id', projectId).single();
    if (!row) {
      return NextResponse.json({ error: 'That project is not on Findle — upload without a project instead.' }, { status: 400 });
    }
  }
  const replacesId =
    typeof body.replacesId === 'string' && UUID_RE.test(body.replacesId.trim())
      ? body.replacesId.trim()
      : null;
  const sheetDate = extractSheetDate(fileName);
  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Offer documents are temporarily unavailable.' }, { status: 503 });
  const { data, error } = await svc
    .from('project_documents')
    .insert({
      project_id: projectId,
      kind: 'price_sheet',
      storage_path: storagePath,
      file_name: fileName,
      sheet_date: sheetDate,
      replaces_id: replacesId,
      uploaded_by_role: 'buyer',
      verification_state: 'buyer-entered',
    })
    .select('id, version')
    .single();
  if (error || !data) {
    console.error('BYO offer document row error:', error?.message);
    return NextResponse.json(
      { error: 'The sheet is stored privately, but its record could not be saved — tell Sam the file name so he can attach it.' },
      { status: 500 },
    );
  }
  return NextResponse.json({
    stored: true,
    storagePath,
    fileName,
    sheetDate,
    state: sheetDate ? 'dated' : 'undated',
    verification: 'buyer-entered',
    documentId: (data as { id?: string }).id ?? null,
    version: (data as { version?: number }).version ?? 1,
  });
}
