// /api/agents/generate — SensAI Tier 1 generators (Dec 12, 2026).
// Social caption / listing description / email draft for a real
// Findle project. The project row is copied server-side by slug
// (verified fields only, GENERATOR_SELECT allowlist) — the agent
// never free-types facts. Drafts only: nothing is sent or posted.
//
// AI phrasing is gated OFF by default (aiGate): it needs
// FINDLE_AGENT_AI_ENABLED=true AND a provider key. Gate off or no
// key → deterministic template draft, labelled as such. AI failure
// also falls back to the template — never an error, never invented.
import { NextResponse } from 'next/server';
import { authedClient } from '../../../../lib/supabase';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import {
  GENERATOR_KINDS,
  GENERATOR_SELECT,
  GENERATOR_TONES,
  aiGate,
  buildPrompt,
  composeDraft,
  type GeneratorKind,
  type GeneratorProject,
  type GeneratorTone,
} from '../../../../lib/agent-generators';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/agents/generate:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const authHeader = req.headers.get('authorization');
  if (!authHeader) return NextResponse.json({ error: 'Missing Authorization header.' }, { status: 401 });
  const sb = authedClient(req);
  const { data, error } = await sb.auth.getUser();
  if (error || !data?.user) return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  const { data: profile } = await sb
    .from('agent_profiles')
    .select('id, status, display_name')
    .eq('user_id', data.user.id)
    .maybeSingle();
  if (!profile || (profile as { status: string }).status !== 'active') {
    return NextResponse.json({ error: 'An active agent profile is required.' }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be JSON.' }, { status: 400 });
  }
  const slug = typeof body.projectSlug === 'string' ? body.projectSlug.trim() : '';
  const kind = GENERATOR_KINDS.includes(body.kind as GeneratorKind) ? (body.kind as GeneratorKind) : null;
  const tone = GENERATOR_TONES.includes(body.tone as GeneratorTone) ? (body.tone as GeneratorTone) : 'professional';
  if (!slug) return NextResponse.json({ error: 'projectSlug is required.' }, { status: 400 });
  if (!kind) return NextResponse.json({ error: 'kind must be social, listing or email.' }, { status: 400 });

  const { data: listing } = await sb
    .from('c21_portal_listings')
    .select(GENERATOR_SELECT)
    .eq('slug', slug)
    .maybeSingle();
  if (!listing) return NextResponse.json({ error: 'Project not found.' }, { status: 404 });
  const project = listing as unknown as GeneratorProject;
  const agentName = (profile as { display_name?: string }).display_name || null;
  const draft = composeDraft(kind, project, tone, agentName);
  const gate = aiGate(process.env);

  if (!gate.enabled) {
    return NextResponse.json({ draft, ai: gate });
  }
  try {
    const { chatCompletion } = await import('../../../../lib/ai');
    const prompt = buildPrompt(kind, project, tone, agentName);
    const res = await chatCompletion(
      [
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ],
      { max_tokens: 700, temperature: 0.6 },
    );
    const text = res.content.trim();
    if (!text) throw new Error('empty AI response');
    return NextResponse.json({
      draft: { ...draft, body: text, mode: 'ai' as const },
      ai: gate,
    });
  } catch {
    // Provider failure → template draft stands, labelled honestly.
    return NextResponse.json({
      draft,
      ai: { enabled: false, reason: 'AI phrasing unavailable right now — template draft.' },
    });
  }
}
