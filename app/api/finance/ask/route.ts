// app/api/finance/ask/route.ts — the Finance bot endpoint.
//
// Thin wrapper on the same model as /api/ask and /api/chat
// (openai/gpt-oss-120b via Groq, Gemini Flash-Lite fallback — lib/ai,
// Nov 29, 2026), finance-scoped. Deterministic first
// (lib/finance-bot.ts): a complete set of numbers is computed by the
// verified engine, a missing rate is asked for (never assumed), and a
// short routing question is answered with real links. The LLM only
// handles open questions, under a system prompt that forbids inventing
// rates, figures, approval, or URLs. Guest-first: no sign-in, no
// contact details collected here.

import { NextResponse } from 'next/server';
import { chatCompletion } from '../../../../lib/ai';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';
import {
  FINANCE_BOT_FALLBACK,
  FINANCE_BOT_SYSTEM_PROMPT,
  deterministicFinanceReply,
  toolLinksFor,
} from '../../../../lib/finance-bot';

export async function POST(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/finance-ask' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);
  try {
    const body = await req.json().catch(() => ({}));
    const messages = Array.isArray(body?.messages) ? body.messages : null;
    if (
      !messages ||
      messages.length === 0 ||
      messages.length > 10 ||
      messages.some(
        (m: unknown) =>
          typeof m !== 'object' ||
          m === null ||
          (m as { role?: unknown }).role === undefined ||
          typeof (m as { content?: unknown }).content !== 'string' ||
          ((m as { content: string }).content.length > 1000),
      )
    ) {
      return NextResponse.json({ error: 'messages (max 10, 1000 chars each) is required.' }, { status: 400 });
    }
    const lastUser = [...messages].reverse().find((m: { role: string }) => m.role === 'user');
    const lastText = typeof lastUser?.content === 'string' ? lastUser.content : '';

    // Deterministic first — engine math and routing never need the model.
    const deterministic = deterministicFinanceReply(lastText);
    if (deterministic) return NextResponse.json(deterministic);

    const links = toolLinksFor(lastText);
    try {
      // lib/ai (Nov 29, 2026): Groq 120b first, Gemini Flash-Lite fallback.
      const response = await chatCompletion(
        [
          { role: 'system', content: FINANCE_BOT_SYSTEM_PROMPT },
          ...messages.slice(-10).map((m: { role: string; content: string }) => ({
            role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
            content: m.content,
          })),
        ],
        { temperature: 0.2, max_tokens: 400 },
      );
      const answer = response.content?.trim();
      if (!answer) return NextResponse.json({ answer: FINANCE_BOT_FALLBACK, links });
      return NextResponse.json({ answer, links });
    } catch (err) {
      console.error('Finance bot AI error:', err);
      return NextResponse.json({ answer: FINANCE_BOT_FALLBACK, links });
    }
  } catch (err) {
    console.error('Finance bot error:', err);
    return NextResponse.json({ error: 'Could not answer that question.' }, { status: 500 });
  }
}
