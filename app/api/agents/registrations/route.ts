// Findle Experts — Agent side, Phase 2 (2026-11-25, design §4.3).
// /api/agents/registrations — an agent's builder/project
// registrations. agent_id is resolved server-side from the caller's
// JWT; the project must be a real Findle listing (slug + title are
// copied from the listing, never typed freehand). No registration
// row is ever invented for Sam or anyone else — only the agent
// creates their own, and RLS (agent_all_agent_registrations) keeps
// each agent's list private to them (plus admins).
import { NextResponse } from 'next/server';
import { authedClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

async function callerProfile(req: Request) {
  const authHeader = req.headers.get('authorization');
  if (!authHeader) return { error: 'Missing Authorization header.', status: 401 } as const;
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) return { error: 'Invalid or expired session.', status: 401 } as const;
  const { data: profile } = await sb
    .from('agent_profiles')
    .select('id, status')
    .eq('user_id', data.user.id)
    .maybeSingle();
  if (!profile || (profile as { status: string }).status !== 'active') {
    return { error: 'An active agent profile is required.', status: 403 } as const;
  }
  return { sb, profileId: (profile as { id: string }).id } as const;
}

export async function GET(req: Request) {
  const resolved = await callerProfile(req);
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  const { data, error } = await resolved.sb
    .from('agent_registrations')
    .select('id, agent_id, project_slug, project_title, status, registered_at, created_at')
    .eq('agent_id', resolved.profileId)
    .order('registered_at', { ascending: false })
    .limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ registrations: data || [] });
}

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/agents/registrations:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const resolved = await callerProfile(req);
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const slug = typeof body.projectSlug === 'string' ? body.projectSlug.trim() : '';
  if (!slug) return NextResponse.json({ error: 'projectSlug is required.' }, { status: 400 });

  // The project must exist in the live inventory; title is copied
  // from the listing so a registration can never invent a project.
  const { data: listing } = await resolved.sb
    .from('c21_portal_listings')
    .select('slug, title')
    .eq('slug', slug)
    .maybeSingle();
  if (!listing) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
  const status = body.status === 'waitlist' ? 'waitlist' : 'registered';

  const { data, error } = await resolved.sb
    .from('agent_registrations')
    .insert({
      agent_id: resolved.profileId,
      project_slug: (listing as { slug: string }).slug,
      project_title: (listing as { title: string }).title,
      status,
    })
    .select('id, project_slug, project_title, status, registered_at')
    .single();
  if (error || !data) {
    const msg = error?.message || 'Could not add the registration.';
    const code = /duplicate/i.test(msg) ? 409 : 500;
    return NextResponse.json({ error: msg }, { status: code });
  }
  return NextResponse.json({ registration: data });
}

export async function DELETE(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/agents/registrations:delete' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const resolved = await callerProfile(req);
  if ('error' in resolved) return NextResponse.json({ error: resolved.error }, { status: resolved.status });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const id = typeof body.id === 'string' ? body.id : '';
  if (!id) return NextResponse.json({ error: 'id is required.' }, { status: 400 });
  const { error } = await resolved.sb
    .from('agent_registrations')
    .delete()
    .eq('id', id)
    .eq('agent_id', resolved.profileId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
