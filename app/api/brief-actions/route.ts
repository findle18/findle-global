import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { checkRateLimit, rateLimitedResponse } from '../../../lib/rate-limit';

// POST /api/brief-actions — buyer actions on their own brief, by access
// token. Every action runs through a SECURITY DEFINER function that
// validates the token + the brief's status server-side (a withdrawn
// brief rejects questions, showings and updated-terms requests).
//
// Actions:
//   question        { replyId, question } — anonymous to the rep; Sam forwards it.
//   showing         { replyId, idempotencyKey, preferredDate?, preferredTime? }
//                   — the buyer approved the introduction (naming the rep)
//                   in the UI before this call. Idempotent on the key:
//                   a double-tap returns the existing request.
//   pass            { replyId, reason? }
//   withdraw        {} — stops new replies server-side.
//   updated-terms   { replyId } — expired offer: ask the rep for fresh terms.

function anonClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 10, windowMs: 60_000, keyPrefix: 'api/brief-actions:post' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  try {
    const body = await req.json();
    const token = typeof body?.token === 'string' ? body.token.trim() : '';
    const action = typeof body?.action === 'string' ? body.action : '';
    const replyId = typeof body?.replyId === 'string' ? body.replyId.trim() : '';
    if (!token) return NextResponse.json({ error: 'A brief link is required.' }, { status: 400 });
    const anon = anonClient();

    if (action === 'withdraw') {
      const { error } = await anon.rpc('withdraw_brief', { p_token: token });
      if (error) return NextResponse.json({ error: String(error.message || 'Could not withdraw this brief.') }, { status: 400 });
      return NextResponse.json({ withdrawn: true });
    }
    if (!UUID_RE.test(replyId)) {
      return NextResponse.json({ error: 'An offer is required for this action.' }, { status: 400 });
    }
    if (action === 'question') {
      const question = typeof body?.question === 'string' ? body.question.trim() : '';
      if (!question) return NextResponse.json({ error: 'Write your question first.' }, { status: 400 });
      const { data, error } = await anon.rpc('ask_brief_question', {
        p_token: token, p_reply_id: replyId, p_question: question.slice(0, 1000),
      });
      if (error) return NextResponse.json({ error: String(error.message || 'Could not send this question.') }, { status: 400 });
      return NextResponse.json({ questionId: data });
    }
    if (action === 'showing') {
      const key = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
      if (!key) return NextResponse.json({ error: 'A request key is required.' }, { status: 400 });
      const preferredDate =
        typeof body?.preferredDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.preferredDate)
          ? body.preferredDate
          : null;
      const preferredTime =
        typeof body?.preferredTime === 'string' ? body.preferredTime.trim().slice(0, 40) : null;
      const { data, error } = await anon.rpc('request_brief_showing', {
        p_token: token,
        p_reply_id: replyId,
        p_idempotency_key: key,
        p_preferred_date: preferredDate,
        p_preferred_time: preferredTime,
      });
      if (error) return NextResponse.json({ error: String(error.message || 'Could not request this showing.') }, { status: 400 });
      return NextResponse.json({ showingId: data });
    }
    if (action === 'pass') {
      const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 500) : null;
      const { error } = await anon.rpc('pass_on_reply', {
        p_token: token, p_reply_id: replyId, p_reason: reason,
      });
      if (error) return NextResponse.json({ error: String(error.message || 'Could not record this pass.') }, { status: 400 });
      return NextResponse.json({ passed: true });
    }
    if (action === 'updated-terms') {
      const { data, error } = await anon.rpc('request_updated_terms', {
        p_token: token, p_reply_id: replyId,
      });
      if (error) return NextResponse.json({ error: String(error.message || 'Could not request updated terms.') }, { status: 400 });
      return NextResponse.json({ questionId: data });
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (e: unknown) {
    console.error('Brief action error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not complete this action' }, { status: 500 });
  }
}
