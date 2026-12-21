// GET /api/byo-offer/view?id=… — short-lived signed URL for the original
// uploaded offer file (BYO offer reader, 2026-11-26).
//
// Same pattern as the admin deals page: createSignedUrl(path, 120) — a
// 2-minute signed URL, never a public URL, never stored anywhere. The
// "Show me where" viewer fetches a fresh URL each time it opens a page.
// The caller must supply the exact unguessable document id.

import { NextResponse } from 'next/server';
import { serviceRoleClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/byo-offer/view:get' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const id = new URL(req.url).searchParams.get('id') || '';
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: 'A valid document id is required.' }, { status: 400 });
  }
  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Offer documents are temporarily unavailable.' }, { status: 503 });
  const { data: doc, error } = await svc
    .from('project_documents')
    .select('storage_path, file_name')
    .eq('id', id)
    .single();
  if (error || !doc) {
    return NextResponse.json({ error: 'That offer document could not be found.' }, { status: 404 });
  }
  const { data: signed, error: signError } = await svc.storage
    .from('help-me-choose-sheets')
    .createSignedUrl(String((doc as { storage_path: string }).storage_path), 120);
  if (signError || !signed) {
    return NextResponse.json({ error: 'The original file could not be opened right now.' }, { status: 503 });
  }
  return NextResponse.json({
    url: signed.signedUrl,
    fileName: (doc as { file_name: string }).file_name,
    expiresInSeconds: 120,
  });
}
