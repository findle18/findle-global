import { NextResponse } from 'next/server';
import { requireAdminUser, serviceRoleClient } from '../../../../lib/supabase';

/**
 * Admin-only service-request list for the CRM (Release 1).
 *
 * Auth: `Authorization: Bearer <supabase access token>` for a user whose
 * app_metadata.role === 'admin' (P0-1; user_metadata is user-editable and
 * is never trusted). Gate is server-side in lib/supabase.ts
 * requireAdminUser().
 *
 * Why server-side: service_requests RLS has only own_service_requests
 * (auth.uid() = user_id), so the admin browser client cannot read rows
 * created by guests or other users. This route reads with the service-role
 * key when one is set in the server env. No service-role key is present
 * in .env.local or in the Vercel env for findle-global (verified
 * 2026-11-05) — until Sam adds one, this route answers 503 and the CRM
 * falls back to the mirrored lead notes, which carry the same request
 * context and consent lines. That 503 is honest, not a silent empty list.
 *
 * GET /api/admin/service-requests — all service_requests, newest first
 * (id, name, email, request_type, status, created_at, preferred_date,
 * preferred_time, listing_titles, contact_consent, marketing_consent).
 * Read-only; no writes, no deletes.
 */

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireAdminUser(req);
  if ('error' in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const sb = serviceRoleClient();
  if (!sb) {
    return NextResponse.json(
      {
        error:
          'Service-role key not configured (SUPABASE_SERVICE_ROLE_KEY missing from the server env) — request details live in the mirrored CRM lead notes instead. Sam needs to add the key in Vercel env.',
      },
      { status: 503 },
    );
  }
  const { data, error } = await sb
    .from('service_requests')
    .select(
      'id, name, email, request_type, status, created_at, preferred_date, preferred_time, listing_titles, contact_consent, marketing_consent',
    )
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ requests: data ?? [] });
}
