// POST /api/byo-offer/upload-url — mint a signed Storage upload URL for
// one buyer offer file (BYO offer reader, 2026-11-26).
//
// Same pattern as /api/my/deal-file/upload-url: validate the declared
// filename/size server-side, mint a signed URL, and the bytes travel
// browser -> Supabase Storage directly — the file NEVER passes through a
// Vercel serverless function (bodies cap at 4.5 MB; offer photos are
// routinely multi-MB). Files land in the PRIVATE help-me-choose-sheets
// bucket under byo/<uuid>/ (unguessable prefix; no public SELECT).
// POST /api/byo-offer/documents then records the metadata row and
// validates the storage_path prefix server-side.
//
// Guests upload anonymously (no account); the minted path is the only
// scope — a caller cannot mint a path outside byo/<uuid>/.

import { NextResponse } from 'next/server';
import { serviceRoleClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

const BUCKET = 'help-me-choose-sheets';
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png'] as const;

function safeFileName(raw: string): string | null {
  const base = raw.split(/[\\/]/).pop() || '';
  const clean = base.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '');
  if (!clean || clean.length > 120) return null;
  const ext = clean.split('.').pop()?.toLowerCase() || '';
  if (!(ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) return null;
  return clean;
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/byo-offer/upload-url:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  let body: { fileName?: unknown; fileSize?: unknown; fileType?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const fileName = safeFileName(typeof body.fileName === 'string' ? body.fileName : '');
  const fileSize = typeof body.fileSize === 'number' ? body.fileSize : NaN;
  if (!fileName) {
    return NextResponse.json({ error: 'A builder offer file is required (PDF, JPG or PNG).' }, { status: 400 });
  }
  if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > MAX_BYTES) {
    return NextResponse.json({ error: 'Offer file must be between 1 byte and 10 MB.' }, { status: 413 });
  }
  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Uploads are temporarily unavailable.' }, { status: 503 });
  const path = `byo/${crypto.randomUUID()}/${fileName}`;
  const { data: signed, error: signErr } = await svc.storage
    .from(BUCKET)
    .createSignedUploadUrl(path);
  if (signErr || !signed) {
    return NextResponse.json({ error: 'Could not prepare the upload.' }, { status: 500 });
  }
  return NextResponse.json({ uploadUrl: signed.signedUrl, token: signed.token, path, fileName });
}
