// Findle Experts — Provider side, Phase 3 (2026-11-25, design §4.4).
// PATCH /api/providers/me/enquiries — the provider marks one of their
// own enquiries contacted or closed.
//
// Providers never update enquiry rows directly (there is no provider
// UPDATE policy on provider_enquiries): this route checks ownership
// through the provider profile and then writes with the service role.
// Client contact details on the enquiry are read-only everywhere.
import { NextResponse } from 'next/server';
import { authedClient, serviceRoleClient } from '../../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function PATCH(req: Request) {
  const rl = checkRateLimit(req, { limit: 20, windowMs: 60_000, keyPrefix: 'api/providers/me/enquiries:patch' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const authHeader = req.headers.get('authorization');
  if (!authHeader) {
    return NextResponse.json({ error: 'Sign in first.' }, { status: 401 });
  }
  const sb = authedClient(req);
  const { data, error: userError } = await sb.auth.getUser();
  if (userError || !data?.user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }
  const user = data.user;

  let body: { enquiryId?: unknown; status?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const enquiryId = typeof body.enquiryId === 'string' ? body.enquiryId : '';
  const status = body.status === 'contacted' || body.status === 'closed' ? body.status : '';
  if (!enquiryId || !status) {
    return NextResponse.json({ error: 'enquiryId and status (contacted|closed) are required.' }, { status: 400 });
  }

  const service = serviceRoleClient();
  if (!service) {
    return NextResponse.json({ error: 'Enquiry updates are not configured.' }, { status: 503 });
  }
  const { data: enquiry } = await service
    .from('provider_enquiries')
    .select('id, provider_id')
    .eq('id', enquiryId)
    .maybeSingle();
  if (!enquiry) return NextResponse.json({ error: 'Enquiry not found.' }, { status: 404 });
  const { data: profile } = await service
    .from('provider_profiles')
    .select('id, owner_user_id')
    .eq('id', (enquiry as { provider_id: string }).provider_id)
    .maybeSingle();
  if (!profile || (profile as { owner_user_id: string }).owner_user_id !== user.id) {
    return NextResponse.json({ error: 'Enquiry not found.' }, { status: 404 });
  }
  const { data: updated, error } = await service
    .from('provider_enquiries')
    .update({ status })
    .eq('id', enquiryId)
    .select('id, status')
    .single();
  if (error || !updated) {
    return NextResponse.json({ error: error?.message || 'Could not update the enquiry.' }, { status: 500 });
  }
  return NextResponse.json({ enquiry: updated });
}
