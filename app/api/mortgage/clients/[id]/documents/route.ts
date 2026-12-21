// POST /api/mortgage/clients/[id]/documents — upload one vault document.
// Multipart form: file + category + checklistKey. Bytes go to the
// private `mortgage-documents` bucket at
// <broker_id>/<client_id>/<file>; text is extracted from the PDF text
// layer (lib/mortgage-documents.ts — no OCR in Phase 1); a row is
// inserted in mortgage_documents. Broker-only; ownership verified first.
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser, getMortgageClient } from '../../../../../../lib/mortgage-crm';
import {
  MORTGAGE_DOCUMENTS_BUCKET,
  MORTGAGE_DOC_MAX_BYTES,
  extractDocumentText,
  isValidChecklistKey,
} from '../../../../../../lib/mortgage-documents';
import { serviceRoleClient } from '../../../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

async function brokerFromCookies() {
  const cookieStore = await cookies();
  const sb = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Swallow when cookies cannot be set from this handler.
          }
        },
      },
    },
  );
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return null;
  const broker = await getBrokerForUser(user.id);
  if (!broker) return null;
  return { user, broker };
}

function safeFileName(raw: string): string | null {
  const base = raw.split(/[\\/]/).pop() || '';
  const clean = base.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '');
  if (!clean || clean.length > 120) return null;
  return clean;
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rl = checkRateLimit(req, { limit: 20, windowMs: 60_000, keyPrefix: 'api/mortgage/clients:documents' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  const { id } = await params;
  const existing = await getMortgageClient(auth.broker.brokerId, id);
  if (!existing) return NextResponse.json({ error: 'Client file not found.' }, { status: 404 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Upload must be multipart form data.' }, { status: 400 });
  }
  const category = typeof form.get('category') === 'string' ? String(form.get('category')) : '';
  const checklistKey = typeof form.get('checklistKey') === 'string' ? String(form.get('checklistKey')) : '';
  if (!category || !checklistKey || !isValidChecklistKey(category, checklistKey)) {
    return NextResponse.json({ error: 'A valid checklist item is required.' }, { status: 400 });
  }
  const file = form.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'A file is required.' }, { status: 400 });
  }
  if (file.size === 0) return NextResponse.json({ error: 'The file is empty.' }, { status: 400 });
  if (file.size > MORTGAGE_DOC_MAX_BYTES) {
    return NextResponse.json({ error: 'File is larger than the 10 MB limit.' }, { status: 413 });
  }
  const safeName = safeFileName(file.name);
  if (!safeName) return NextResponse.json({ error: 'File name is not usable.' }, { status: 400 });

  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Mortgage storage is temporarily unavailable.' }, { status: 503 });
  const storagePath = `${auth.broker.brokerId}/${id}/${Date.now()}-${safeName}`;
  const buf = Buffer.from(await file.arrayBuffer());
  const { error: uploadError } = await svc.storage
    .from(MORTGAGE_DOCUMENTS_BUCKET)
    .upload(storagePath, buf, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });
  if (uploadError) {
    return NextResponse.json({ error: 'Could not store the file.' }, { status: 500 });
  }

  // Text extraction now (PDF text layer only — no OCR in Phase 1).
  // An unreadable file still stores fine, with extracted_text null.
  const extracted = await extractDocumentText(buf, file.type || '', safeName);
  const { data, error } = await svc
    .from('mortgage_documents')
    .insert({
      client_id: id,
      broker_id: auth.broker.brokerId,
      category,
      checklist_key: checklistKey,
      file_name: safeName,
      storage_path: storagePath,
      extracted_text: extracted.text,
      status: 'uploaded',
    })
    .select('id, category, checklist_key, file_name, storage_path, extracted_text, status, created_at')
    .single();
  if (error || !data) {
    // Roll the stored object back up so a failed row never orphans a file.
    await svc.storage.from(MORTGAGE_DOCUMENTS_BUCKET).remove([storagePath]);
    return NextResponse.json({ error: 'Could not record the document.' }, { status: 500 });
  }
  return NextResponse.json(
    {
      document: data,
      readable: extracted.readable,
      // The UI shows this as "couldn't read — ask for a clearer copy".
      needsClearerCopy: !extracted.readable,
    },
    { status: 201 },
  );
}
