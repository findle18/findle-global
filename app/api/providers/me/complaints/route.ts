// Findle Experts — Provider side, Phase 3 (2026-11-25, design §4.4).
// GET /api/providers/me/complaints — the signed-in provider's
// complaint statuses.
//
// The provider sees the complaint STATUS but never complainant
// details: this route returns id, provider, status, and dates only
// — no body, no name, no email. There is deliberately no provider
// SELECT policy on provider_complaints, so this route is the only
// way a provider can see complaints at all.
import { NextResponse } from 'next/server';
import { authedClient, serviceRoleClient } from '../../../../../lib/supabase';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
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

  const { data: profiles } = await sb
    .from('provider_profiles')
    .select('id')
    .eq('owner_user_id', user.id);
  const providerIds = (profiles || []).map((p: { id: string }) => p.id);
  if (providerIds.length === 0) return NextResponse.json({ complaints: [] });

  const service = serviceRoleClient();
  if (!service) {
    return NextResponse.json({ error: 'Complaints are not configured.' }, { status: 503 });
  }
  const { data: complaints, error } = await service
    .from('provider_complaints')
    .select('id, provider_id, status, created_at, resolved_at')
    .in('provider_id', providerIds)
    .order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ complaints: complaints || [] });
}
