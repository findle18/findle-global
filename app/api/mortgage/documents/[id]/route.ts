// /api/mortgage/documents/[id] — verify or delete one vault document.
// PATCH { status: 'verified' } marks a document verified. DELETE removes
// the row AND its storage object. Broker-only; the document must belong
// to the caller's broker id, otherwise 404 (existence is not leaked).
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { getBrokerForUser } from '../../../../../lib/mortgage-crm';
import { MORTGAGE_DOCUMENTS_BUCKET } from '../../../../../lib/mortgage-documents';
import { serviceRoleClient } from '../../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../../lib/rate-limit';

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

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rl = checkRateLimit(req, { limit: 60, windowMs: 60_000, keyPrefix: 'api/mortgage/documents:patch' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  const { id } = await params;
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  if (body.status !== 'verified') {
    return NextResponse.json({ error: 'Only status "verified" can be set here.' }, { status: 400 });
  }
  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Mortgage storage is temporarily unavailable.' }, { status: 503 });
  const { data, error } = await svc
    .from('mortgage_documents')
    .update({ status: 'verified' })
    .eq('broker_id', auth.broker.brokerId)
    .eq('id', id)
    .select('id, status')
    .maybeSingle();
  if (error) return NextResponse.json({ error: 'Could not verify the document.' }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Document not found.' }, { status: 404 });
  return NextResponse.json({ document: data });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/mortgage/documents:delete' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = await brokerFromCookies();
  if (!auth) {
    return NextResponse.json({ error: 'Sign in as a mortgage broker.' }, { status: 401 });
  }
  const { id } = await params;
  const svc = serviceRoleClient();
  if (!svc) return NextResponse.json({ error: 'Mortgage storage is temporarily unavailable.' }, { status: 503 });
  const { data: row, error: readError } = await svc
    .from('mortgage_documents')
    .select('id, storage_path')
    .eq('broker_id', auth.broker.brokerId)
    .eq('id', id)
    .maybeSingle();
  if (readError) return NextResponse.json({ error: 'Could not load the document.' }, { status: 500 });
  if (!row) return NextResponse.json({ error: 'Document not found.' }, { status: 404 });
  const { error: deleteError } = await svc
    .from('mortgage_documents')
    .delete()
    .eq('broker_id', auth.broker.brokerId)
    .eq('id', id);
  if (deleteError) return NextResponse.json({ error: 'Could not delete the document.' }, { status: 500 });
  const storagePath = row.storage_path as string | null;
  if (storagePath) {
    await svc.storage.from(MORTGAGE_DOCUMENTS_BUCKET).remove([storagePath]);
  }
  return NextResponse.json({ removed: true });
}
