// Findle Experts — Client app, Phase 1 (2026-11-25).
// GET /api/my/deal-file — the signed-in client's deal file(s).
//
// Auth: Bearer JWT, verified server-side. The link is resolved in
// lib/client-deal-link.ts (lead user_id OR verified auth email -> deals).
// The response is the sanitized client view: no internal notes, no other
// clients' data, no agent-side data. Unauthenticated -> 401; a signed-in
// client with no linked deal gets { linked: false } (200, honest empty
// state), never another client's file.
import { NextResponse } from 'next/server';
import { authedClient } from '../../../../lib/supabase';
import { resolveClientDealFile } from '../../../../lib/client-deal-link';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = req.headers.get('authorization');
  if (!auth) return NextResponse.json({ error: 'Missing Authorization header.' }, { status: 401 });
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }
  const file = await resolveClientDealFile(data.user);
  return NextResponse.json(file);
}
