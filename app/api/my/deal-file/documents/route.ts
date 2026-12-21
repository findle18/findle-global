// Findle Experts — Client app, Phase 1 (2026-11-25).
// POST /api/my/deal-file/documents — record a client-uploaded document
// in deal_documents after the bytes landed via the signed URL from
// /api/my/deal-file/upload-url. The deal must belong to the caller; the
// storage path must be under that deal's client-uploads/ folder.
import { NextResponse } from 'next/server';
import { authedClient, serviceRoleClient } from '../../../../../lib/supabase';
import { clientOwnsDeal } from '../../../../../lib/client-deal-link';
import { checkRateLimit, rateLimitedResponse } from '../../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/my/deal-file/documents:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = req.headers.get('authorization');
  if (!auth) return NextResponse.json({ error: 'Missing Authorization header.' }, { status: 401 });
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }
  let body: { dealId?: unknown; name?: unknown; storagePath?: unknown; mimeType?: unknown; sizeBytes?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const dealId = typeof body.dealId === 'string' ? body.dealId : '';
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 200) : '';
  const storagePath = typeof body.storagePath === 'string' ? body.storagePath : '';
  if (!dealId || !name || !storagePath.startsWith(`client-uploads/${dealId}/`)) {
    return NextResponse.json({ error: 'dealId, name and a matching upload path are required.' }, { status: 400 });
  }
  if (!(await clientOwnsDeal(data.user, dealId))) {
    return NextResponse.json({ error: 'No deal file linked to this account matches that deal.' }, { status: 403 });
  }
  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Uploads are temporarily unavailable.' }, { status: 503 });
  const { data: row, error: insErr } = await svc
    .from('deal_documents')
    .insert({
      deal_id: dealId,
      name,
      storage_path: storagePath,
      mime_type: typeof body.mimeType === 'string' ? body.mimeType : null,
      size_bytes: typeof body.sizeBytes === 'number' ? Math.round(body.sizeBytes) : null,
    })
    .select('id, name, uploaded_at')
    .single();
  if (insErr || !row) {
    return NextResponse.json({ error: 'Could not record the document.' }, { status: 500 });
  }
  return NextResponse.json({ document: row }, { status: 201 });
}
