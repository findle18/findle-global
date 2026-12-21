// Findle Experts — Provider side, Phase 3 (2026-11-25, design §4.4).
// POST /api/providers/complaints — a client logs a complaint against
// a listed provider.
//
// The complaint is stored with the complainant's name/email (from
// their own account) for admin follow-up. The provider NEVER sees
// those details: there is no provider SELECT policy on
// provider_complaints, and the provider dashboard reads complaints
// through an API route that returns status + dates only.
//
// An open complaint takes the listing down: the database trigger
// suspends the profile the moment the row lands, so the listing
// leaves the public directory immediately. Resolving a complaint
// never re-publishes — an admin must verify the profile again.
import { NextResponse } from 'next/server';
import { authedClient } from '../../../../lib/supabase';
import { validateComplaint } from '../../../../lib/providers';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/providers/complaints:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const authHeader = req.headers.get('authorization');
  if (!authHeader) {
    return NextResponse.json({ error: 'Sign in first, then report a problem.' }, { status: 401 });
  }
  const sb = authedClient(req);
  const { data, error: userError } = await sb.auth.getUser();
  if (userError || !data?.user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }
  const user = data.user;

  let body: { providerId?: unknown; clientName?: unknown; text?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const providerId = typeof body.providerId === 'string' ? body.providerId : '';
  const clientName = typeof body.clientName === 'string' ? body.clientName.trim() : '';
  const text = typeof body.text === 'string' ? body.text : '';
  if (!providerId) return NextResponse.json({ error: 'Choose a provider first.' }, { status: 400 });
  if (!clientName) return NextResponse.json({ error: 'Your name is required.' }, { status: 400 });
  if (clientName.length > 120) return NextResponse.json({ error: 'Name is too long.' }, { status: 400 });
  const validationError = validateComplaint(text);
  if (validationError) return NextResponse.json({ error: validationError }, { status: 400 });

  // The provider must be listed right now — pending, draft, and
  // suspended listings cannot receive complaints.
  const { data: provider } = await sb
    .from('provider_profiles')
    .select('id, business_name')
    .eq('id', providerId)
    .in('status', ['published', 'active'])
    .maybeSingle();
  if (!provider) {
    return NextResponse.json({ error: 'That provider is not listed.' }, { status: 404 });
  }

  // Insert as the caller so RLS enforces the open-only rule
  // (client_user_id must be the caller, status open). The takedown
  // trigger suspends the listing in the same transaction.
  const { data: inserted, error: insertError } = await sb
    .from('provider_complaints')
    .insert({
      provider_id: providerId,
      client_user_id: user.id,
      client_name: clientName,
      client_email: user.email || '',
      body: text.trim(),
      status: 'open',
    })
    .select('id, status, created_at')
    .single();
  if (insertError || !inserted) {
    return NextResponse.json(
      { error: insertError?.message || 'Could not record the complaint.' },
      { status: 500 },
    );
  }
  return NextResponse.json(
    {
      complaint: inserted,
      provider: (provider as { business_name: string }).business_name,
      message: 'Complaint recorded. The listing has been taken down while it is reviewed.',
    },
    { status: 201 },
  );
}
