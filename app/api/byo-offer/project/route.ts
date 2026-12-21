// GET /api/byo-offer/project — resolve a Findle project for the BYO
// offer reader (BYO, 2026-11-26).
//
// ?id=<c21-uuid|bare uuid|slug> resolves one live listing (public read).
// ?q=<title words> searches titles (limit 8) for the "link your project"
// picker. Never matches on project name alone for anything else — the
// picker shows the buyer the matched project and they confirm it.

import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import { parseProjectId, routeIdForUuid } from '../../../../lib/project-resolver';

export const dynamic = 'force-dynamic';

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
  );
}

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/byo-offer/project:get' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const url = new URL(req.url);
  const idParam = url.searchParams.get('id') || '';
  const q = (url.searchParams.get('q') || '').trim();
  const anon = anonClient();
  if (idParam) {
    const parsed = parseProjectId(idParam);
    if (parsed.kind === 'demo' || parsed.kind === 'unknown') {
      return NextResponse.json({ error: 'That project could not be recognised.' }, { status: 400 });
    }
    type ProjectRow = { id: string; title: string; slug: string; city: string };
    let row: ProjectRow | null = null;
    if (parsed.bareUuid) {
      const { data } = await anon
        .from('c21_portal_listings')
        .select('id, title, slug, city')
        .eq('id', parsed.bareUuid)
        .single();
      row = (data as ProjectRow | null) ?? null;
    } else if (parsed.slug) {
      const { data } = await anon
        .from('c21_portal_listings')
        .select('id, title, slug, city')
        .eq('slug', parsed.slug)
        .single();
      row = (data as ProjectRow | null) ?? null;
    }
    if (!row) return NextResponse.json({ error: 'That project is not on Findle.' }, { status: 404 });
    return NextResponse.json({
      project: { id: row.id, routeId: routeIdForUuid(row.id), title: row.title, slug: row.slug, city: row.city },
    });
  }
  if (q.length < 2) {
    return NextResponse.json({ error: 'Type at least 2 characters to search.' }, { status: 400 });
  }
  const { data, error } = await anon
    .from('c21_portal_listings')
    .select('id, title, slug, city')
    .ilike('title', `%${q.replace(/[%_]/g, '')}%`)
    .order('title')
    .limit(8);
  if (error) return NextResponse.json({ error: 'Project search is unavailable right now.' }, { status: 500 });
  return NextResponse.json({
    projects: (data ?? []).map((r: { id: string; title: string; slug: string; city: string }) => ({
      id: r.id,
      routeId: routeIdForUuid(r.id),
      title: r.title,
      slug: r.slug,
      city: r.city,
    })),
  });
}
