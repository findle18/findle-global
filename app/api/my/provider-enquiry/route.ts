// Findle Experts — Client app, Phase 1 (2026-11-25).
// POST /api/my/provider-enquiry — a consented introduction to a
// provider (design §4.2 / §4.4): contact details + provider reference
// only, never financial details.
//
// Consent is server-enforced: service-contact consent is mandatory
// (the provider_enquiries CHECK constraint rejects rows without it),
// marketing consent is separate and optional, and both choices plus a
// timestamp are stored on the row. The provider must exist and be
// published. This creates NO lead row and no scheduled job reads this
// table — nothing is emailed automatically.
import { NextResponse } from 'next/server';
import { authedClient } from '../../../../lib/supabase';
import {
  PROVIDER_ENQUIRY_CONSENT_VERSION,
  validateProviderEnquiry,
} from '../../../../lib/client-app';
import { isProviderEnquirySource } from '../../../../lib/providers';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/my/provider-enquiry:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const auth = req.headers.get('authorization');
  if (!auth) return NextResponse.json({ error: 'Missing Authorization header.' }, { status: 401 });
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }
  let body: {
    providerId?: unknown;
    clientName?: unknown;
    clientEmail?: unknown;
    clientPhone?: unknown;
    serviceConsent?: unknown;
    marketingConsent?: unknown;
    source?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const input = {
    providerId: typeof body.providerId === 'string' ? body.providerId : '',
    clientName: typeof body.clientName === 'string' ? body.clientName.trim() : '',
    clientEmail: typeof body.clientEmail === 'string' ? body.clientEmail.trim() : '',
    clientPhone: typeof body.clientPhone === 'string' ? body.clientPhone.trim() : '',
    serviceConsent: body.serviceConsent === true,
    marketingConsent: body.marketingConsent === true,
    source: isProviderEnquirySource(body.source) ? body.source : 'directory',
  };
  const validationError = validateProviderEnquiry(input);
  if (validationError) return NextResponse.json({ error: validationError }, { status: 400 });
  // The email on the enquiry must be the signed-in user's own email —
  // a caller cannot file an introduction in someone else's name.
  if (input.clientEmail.toLowerCase() !== (data.user.email || '').toLowerCase()) {
    return NextResponse.json({ error: 'The enquiry email must match your signed-in account.' }, { status: 400 });
  }
  const { data: provider, error: provErr } = await sb
    .from('provider_profiles')
    .select('id, business_name, status')
    .eq('id', input.providerId)
    .in('status', ['published', 'active'])
    .maybeSingle();
  if (provErr || !provider) {
    return NextResponse.json({ error: 'That provider is not listed.' }, { status: 404 });
  }
  const { data: row, error: insErr } = await sb
    .from('provider_enquiries')
    .insert({
      provider_id: input.providerId,
      client_user_id: data.user.id,
      client_name: input.clientName,
      client_email: input.clientEmail,
      client_phone: input.clientPhone || null,
      service_consent: true,
      marketing_consent: input.marketingConsent,
      source: input.source,
      consent_at: new Date().toISOString(),
      consent_version: PROVIDER_ENQUIRY_CONSENT_VERSION,
      status: 'new',
    })
    .select('id, created_at')
    .single();
  if (insErr || !row) {
    return NextResponse.json({ error: 'Could not send the introduction.' }, { status: 500 });
  }
  return NextResponse.json({ enquiry: row, provider: provider.business_name }, { status: 201 });
}
