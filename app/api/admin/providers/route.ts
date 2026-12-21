// Findle Experts — Provider side, Phase 3 (2026-11-25, design §4.4, Flow D).
// /api/admin/providers — admin verification of provider applications.
//
// GET: pending + suspended profiles and open complaints (admin only).
// POST { providerId, action }:
//   verify — sets status 'active' with the ADMIN's own JWT (the
//     status-guard trigger requires public.is_admin() to be true, so
//     a service-role write would be refused by design). Works from
//     'pending' (new application) or 'suspended' (re-publish after
//     complaints are resolved). Regulated categories MUST carry a
//     licence number — an unverified regulated provider can never
//     appear as published.
//   reject — deletes a pending application (service role; the auth
//     account stays, so the person can apply again).
// POST { complaintId, action: 'resolve-complaint' } — marks a
//     complaint resolved. The listing stays suspended until an admin
//     verifies it again; resolving never re-publishes on its own.
import { NextResponse } from 'next/server';
import { requireAdminUser, serviceRoleClient } from '../../../../lib/supabase';
import { providerCategoryNeedsLicence } from '../../../../lib/providers';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const service = serviceRoleClient();
  if (!service) return NextResponse.json({ error: 'Admin service is not configured.' }, { status: 503 });
  const { data: profiles, error: profErr } = await service
    .from('provider_profiles')
    .select(
      'id, owner_user_id, business_name, category, service_area, contact_name, phone, email, website, licence_number, licence_regulator, photo_url, logo_url, featured, status, created_at',
    )
    .in('status', ['pending', 'suspended'])
    .order('created_at', { ascending: true });
  if (profErr) return NextResponse.json({ error: profErr.message }, { status: 500 });
  const { data: complaints, error: compErr } = await service
    .from('provider_complaints')
    .select('id, provider_id, client_name, client_email, body, status, created_at, resolved_at')
    .eq('status', 'open')
    .order('created_at', { ascending: true });
  if (compErr) return NextResponse.json({ error: compErr.message }, { status: 500 });
  return NextResponse.json({ profiles: profiles || [], complaints: complaints || [] });
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 20, windowMs: 60_000, keyPrefix: 'api/admin/providers:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const auth = await requireAdminUser(req);
  if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body: { providerId?: unknown; complaintId?: unknown; action?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const action = body.action === 'verify' || body.action === 'reject' || body.action === 'resolve-complaint' ? body.action : '';
  if (!action) {
    return NextResponse.json({ error: 'action (verify|reject|resolve-complaint) is required.' }, { status: 400 });
  }

  if (action === 'resolve-complaint') {
    const complaintId = typeof body.complaintId === 'string' ? body.complaintId : '';
    if (!complaintId) return NextResponse.json({ error: 'complaintId is required.' }, { status: 400 });
    const service = serviceRoleClient();
    if (!service) return NextResponse.json({ error: 'Admin service is not configured.' }, { status: 503 });
    const { data, error } = await service
      .from('provider_complaints')
      .update({ status: 'resolved', resolved_at: new Date().toISOString() })
      .eq('id', complaintId)
      .eq('status', 'open')
      .select('id, provider_id, status')
      .maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data) return NextResponse.json({ error: 'Open complaint not found.' }, { status: 404 });
    return NextResponse.json({
      complaint: data,
      note: 'Complaint resolved. The listing stays suspended until an admin verifies the profile again.',
    });
  }

  const providerId = typeof body.providerId === 'string' ? body.providerId : '';
  if (!providerId) return NextResponse.json({ error: 'providerId is required.' }, { status: 400 });
  const service = serviceRoleClient();
  if (!service) return NextResponse.json({ error: 'Admin service is not configured.' }, { status: 503 });

  if (action === 'reject') {
    const { error } = await service
      .from('provider_profiles')
      .delete()
      .eq('id', providerId)
      .eq('status', 'pending');
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ profileId: providerId, status: 'rejected' });
  }

  // verify: licence check first — a regulated category without a
  // licence number can never be published, by any path.
  const { data: row } = await service
    .from('provider_profiles')
    .select('id, category, licence_number, status')
    .eq('id', providerId)
    .in('status', ['pending', 'suspended'])
    .maybeSingle();
  if (!row) return NextResponse.json({ error: 'Pending or suspended profile not found.' }, { status: 404 });
  const typed = row as { category: string; licence_number: string | null };
  if (providerCategoryNeedsLicence(typed.category) && !typed.licence_number?.trim()) {
    return NextResponse.json(
      { error: 'Licence / registration number is required before this listing can be published.' },
      { status: 400 },
    );
  }
  // Admin-JWT update: the status-guard trigger sees is_admin() true.
  const { data, error } = await auth.sb
    .from('provider_profiles')
    .update({ status: 'active' })
    .eq('id', providerId)
    .in('status', ['pending', 'suspended'])
    .select('id, business_name, status')
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Pending or suspended profile not found.' }, { status: 404 });
  return NextResponse.json({ profileId: (data as { id: string }).id, status: 'active' });
}
