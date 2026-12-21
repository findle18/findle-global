// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// GET /api/my/agent — the signed-in client's linked agent ("Your
// agent: X"), resolved server-side from their own leads/deals. The
// card renders on the client's /my home; this route is the data
// behind it. Returns { agent: null } when no link exists — an honest
// empty state, never a guessed agent.
import { NextResponse } from 'next/server';
import { authedClient } from '../../../../lib/supabase';
import { resolveClientAgent } from '../../../../lib/agent-client-link';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const authHeader = req.headers.get('authorization');
  if (!authHeader) {
    return NextResponse.json({ error: 'Missing Authorization header.' }, { status: 401 });
  }
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }
  const link = await resolveClientAgent({ id: data.user.id, email: data.user.email });
  return NextResponse.json(link);
}
