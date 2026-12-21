// Findle Experts — Client app, Phase 1 (2026-11-25).
// POST /api/my/deal-file/upload-url — mint a signed Storage upload URL
// for one client document on their own deal file.
//
// Same pattern as /api/agents/upload: the route authenticates, verifies
// the deal belongs to the caller, validates the declared filename/size,
// and mints a signed URL — the bytes travel browser -> Supabase Storage
// directly (Vercel serverless bodies cap at 4.5 MB). Files land in the
// private `deal-documents` bucket under client-uploads/<dealId>/.
// POST /api/my/deal-file/documents then records the metadata row.
import { NextResponse } from 'next/server';
import { authedClient, serviceRoleClient } from '../../../../../lib/supabase';
import { clientOwnsDeal } from '../../../../../lib/client-deal-link';
import { checkRateLimit, rateLimitedResponse } from '../../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

const BUCKET = 'deal-documents';
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB per document
const ALLOWED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png', 'heic', 'doc', 'docx'] as const;

function safeFileName(raw: string): string | null {
  const base = raw.split(/[\\/]/).pop() || '';
  const clean = base.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '');
  if (!clean || clean.length > 120) return null;
  const ext = clean.split('.').pop()?.toLowerCase() || '';
  if (!(ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) return null;
  return clean;
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/my/deal-file/upload-url:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = req.headers.get('authorization');
  if (!auth) return NextResponse.json({ error: 'Missing Authorization header.' }, { status: 401 });
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }
  let body: { dealId?: unknown; fileName?: unknown; fileSize?: unknown; fileType?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const dealId = typeof body.dealId === 'string' ? body.dealId : '';
  const fileName = safeFileName(typeof body.fileName === 'string' ? body.fileName : '');
  const fileSize = typeof body.fileSize === 'number' ? body.fileSize : NaN;
  if (!dealId) return NextResponse.json({ error: 'dealId is required.' }, { status: 400 });
  if (!fileName) {
    return NextResponse.json({ error: 'A document file is required (PDF, JPG, PNG, HEIC, DOC, DOCX).' }, { status: 400 });
  }
  if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > MAX_BYTES) {
    return NextResponse.json({ error: 'Document must be between 1 byte and 10 MB.' }, { status: 413 });
  }
  if (!(await clientOwnsDeal(data.user, dealId))) {
    return NextResponse.json({ error: 'No deal file linked to this account matches that deal.' }, { status: 403 });
  }
  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Uploads are temporarily unavailable.' }, { status: 503 });
  const path = `client-uploads/${dealId}/${Date.now()}-${fileName}`;
  const { data: signed, error: signErr } = await svc.storage
    .from(BUCKET)
    .createSignedUploadUrl(path);
  if (signErr || !signed) {
    return NextResponse.json({ error: 'Could not prepare the upload.' }, { status: 500 });
  }
  return NextResponse.json({ uploadUrl: signed.signedUrl, token: signed.token, path, fileName });
}
