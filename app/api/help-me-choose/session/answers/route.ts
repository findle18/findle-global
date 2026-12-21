import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { serviceRoleClient } from '../../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../../lib/rate-limit';
import { selectSessionAnswers, type BuilderAnswerRow } from '../../../../../lib/help-me-choose';

// GET /api/help-me-choose/session/answers?token=… — the buyer-facing
// surface for builder/admin answers to a shared comparison.
//
// The share token is the ONLY authorisation (the same gate as the
// session read): without a valid, unexpired token nothing is returned.
// builder_answers has NO anon SELECT policy, so the read runs through
// the service-role client after the token is resolved — the token, not
// a login, proves the caller holds the comparison link.
//
// What is returned: answers linked to this session, plus answers for
// the session's projects (newest first). Each answer carries who
// supplied it, when, which project/unit it applies to — and a flag when
// it arrived AFTER the buyer shared the comparison ("newer
// information"). Earlier answers are preserved in the list with their
// dates; a newer answer never overwrites an earlier one. Answers for
// other projects are never returned (builder scoping: an answer is
// project-scoped). No buyer contact details are in builder_answers, so
// none can leak here; an admin's email address is never shown —
// admin-recorded answers display as "Sam's team".

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
  );
}

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/help-me-choose/session/answers:get' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  const token = new URL(req.url).searchParams.get('token') || '';
  if (!token) return NextResponse.json({ error: 'A share token is required.' }, { status: 400 });
  try {
    const anon = anonClient();
    const { data, error } = await anon.rpc('get_comparison_session_by_token', { p_token: token });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return NextResponse.json({ error: 'This comparison link has expired or does not exist.' }, { status: 404 });
    const session = row as {
      id: string;
      listing_ids: string[];
      listing_titles: string[];
      created_at: string;
      status: string;
    };
    const listingIds = (session.listing_ids ?? []).filter((id): id is string => typeof id === 'string' && id.length > 0);
    const svc = serviceRoleClient();
    if (!svc) return NextResponse.json({ error: 'Answers are temporarily unavailable.' }, { status: 503 });
    // Two reads, merged in code (selectSessionAnswers): answers linked
    // to this session, and answers for the session's projects. The
    // merge dedupes by id and applies the scoping rule — an answer for
    // another project can never slip in through either read.
    const [bySession, byProject] = await Promise.all([
      svc.from('builder_answers')
        .select('id, session_id, project_id, unit_id, question, answer, supplied_by, supplied_by_role, category, answered_at, created_at')
        .eq('session_id', session.id),
      listingIds.length
        ? svc.from('builder_answers')
            .select('id, session_id, project_id, unit_id, question, answer, supplied_by, supplied_by_role, category, answered_at, created_at')
            .in('project_id', listingIds)
        : Promise.resolve({ data: [] as BuilderAnswerRow[], error: null }),
    ]);
    if (bySession.error) throw bySession.error;
    if (byProject.error) throw byProject.error;
    const rows = [...((bySession.data ?? []) as BuilderAnswerRow[]), ...((byProject.data ?? []) as BuilderAnswerRow[])];
    // Project titles (public read) + unit labels (public read) for display.
    const titles = new Map<string, string>();
    (session.listing_titles ?? []).forEach((t, i) => {
      const id = listingIds[i];
      if (id && typeof t === 'string') titles.set(id, t);
    });
    if (listingIds.length) {
      const { data: projects } = await anon
        .from('c21_portal_listings')
        .select('id, title')
        .in('id', listingIds);
      for (const p of (projects ?? []) as { id: string; title: string }[]) {
        if (!titles.has(String(p.id))) titles.set(String(p.id), String(p.title));
      }
    }
    const unitIds = [...new Set(rows.map((r) => r.unit_id).filter((u): u is string => typeof u === 'string' && u.length > 0))];
    const unitLabels = new Map<string, string>();
    if (unitIds.length) {
      const { data: units } = await anon.from('project_units').select('id, unit_label').in('id', unitIds);
      for (const u of (units ?? []) as { id: string; unit_label: string }[]) {
        unitLabels.set(String(u.id), String(u.unit_label));
      }
    }
    const answers = selectSessionAnswers(
      rows,
      { id: session.id, listingIds, createdAt: session.created_at },
      titles,
      unitLabels,
    ).slice(0, 20);
    return NextResponse.json({
      sessionId: session.id,
      sessionCreatedAt: session.created_at,
      sessionStatus: session.status,
      answers,
    });
  } catch (e: unknown) {
    console.error('Help me choose session answers error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not open the answers for this comparison' }, { status: 500 });
  }
}
