// Findle Experts — Provider side, Phase 3 (2026-11-25, design §4.4, Flow D).
// POST /api/providers/apply — a provider application.
//
// The application creates a PENDING provider_profiles row (status
// 'pending', never publicly listed) owned by the applicant. The
// licence gate is enforced here AND by the database CHECK: regulated
// categories (Mortgage, Legal, Insurance) without a licence number
// are refused. The RLS owner_insert policy enforces the pending-only
// rule even if this route is bypassed. One profile per account.
// No payment is taken; listing tiers are [PRICE — TO DECIDE].
import { NextResponse } from 'next/server';
import { authedClient } from '../../../../lib/supabase';
import { validateProviderApplication } from '../../../../lib/providers';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 5, windowMs: 60_000, keyPrefix: 'api/providers/apply:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const authHeader = req.headers.get('authorization');
  if (!authHeader) {
    return NextResponse.json({ error: 'Sign in first, then apply as a provider.' }, { status: 401 });
  }
  const sb = authedClient(req);
  const { data, error: userError } = await sb.auth.getUser();
  if (userError || !data?.user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }
  const user = data.user;

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const input = {
    businessName: str(body.businessName),
    category: str(body.category),
    serviceArea: str(body.serviceArea),
    contactName: str(body.contactName),
    phone: str(body.phone),
    email: str(body.email),
    website: str(body.website),
    licenceNumber: str(body.licenceNumber),
    licenceRegulator: str(body.licenceRegulator),
    photoUrl: str(body.photoUrl),
    logoUrl: str(body.logoUrl),
  };
  const validationError = validateProviderApplication(input);
  if (validationError) return NextResponse.json({ error: validationError }, { status: 400 });

  // One profile per account.
  const { data: existing } = await sb
    .from('provider_profiles')
    .select('id, status')
    .eq('owner_user_id', user.id)
    .maybeSingle();
  if (existing) {
    return NextResponse.json(
      {
        error: 'This account already has a provider profile.',
        status: (existing as { status: string }).status,
      },
      { status: 409 },
    );
  }

  // Insert as the caller so RLS enforces the pending-only rule
  // (owner_insert: owner_user_id must be the caller, status pending).
  const { data: inserted, error: insertError } = await sb
    .from('provider_profiles')
    .insert({
      owner_user_id: user.id,
      business_name: input.businessName,
      category: input.category,
      service_area: input.serviceArea || null,
      contact_name: input.contactName || null,
      phone: input.phone || null,
      email: input.email || null,
      website: input.website || null,
      licence_number: input.licenceNumber || null,
      licence_regulator: input.licenceRegulator || null,
      photo_url: input.photoUrl || null,
      logo_url: input.logoUrl || null,
      featured: false,
      status: 'pending',
    })
    .select('id, business_name, status')
    .single();
  if (insertError || !inserted) {
    return NextResponse.json(
      { error: insertError?.message || 'Could not submit the application.' },
      { status: 500 },
    );
  }
  return NextResponse.json(
    {
      profileId: (inserted as { id: string }).id,
      status: 'pending',
      message:
        'Application received. An admin will verify your licence (regulated categories) before your listing appears.',
    },
    { status: 201 },
  );
}
