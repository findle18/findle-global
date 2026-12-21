// lib/ai.ts — ONE shared chat-completion entry point for the site's AI
// routes (Nov 29, 2026, free batch A3 + A4).
//
// Primary: Groq, model openai/gpt-oss-120b (A4 — same free-tier limits
// as 20b: 30 RPM / 1,000 RPD / 8,000 TPM / 200,000 TPD per org).
//
// Fallback (A3): Google Gemini Flash-Lite — fires ONLY when Groq fails
// with a provider-side error (429 rate limit, 401/403 auth, 5xx, or a
// network/timeout failure). A 400 (bad request — our bug) is rethrown so
// it is never masked. Gemini is never the primary: its free tier is
// small and it is the safety net, not the engine. Model order is the
// current stable Flash-Lite first (gemini-3.5-flash-lite — Google's own
// docs, Nov 29, 2026: gemini-2.5-flash is deprecated and routes to
// 3.5-flash-lite after Dec 1, 2026), gemini-2.5-flash-lite second.
// Confirm the exact model IDs in AI Studio if a call ever 404s —
// Google rotates the free-tier list.
//
// Callers keep their existing deterministic fallbacks: this function
// THROWS when both providers fail, exactly like the old direct Groq
// call did, so every route's catch path is unchanged. Nothing here
// invents prices, listings, or valuations — it only interprets text
// the caller already grounds in verified data.
//
// Env: GROQ_API_KEY + GEMINI_API_KEY (both already in Vercel,
// production + preview). No new env vars. No key value is ever logged.

import Groq from "groq-sdk";
import { GoogleGenAI } from "@google/genai";

export const GROQ_MODEL = "openai/gpt-oss-120b";

// Current stable Flash-Lite first, previous generation second.
const GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-2.5-flash-lite"];

export type AiChatRole = "system" | "user" | "assistant";
export interface AiChatMessage {
  role: AiChatRole;
  content: string;
}

export interface ChatCompletionOptions {
  max_tokens?: number;
  temperature?: number;
  response_format?: { type: "json_object" };
  /** Per-provider timeout; default 20s. Callers with their own
      timeout (e.g. /api/chat's 15s withTimeout) still win. */
  timeoutMs?: number;
}

export interface ChatCompletionResult {
  content: string;
  provider: "groq" | "gemini";
  model: string;
}

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY || "" });

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label}-timeout`)), ms),
    ),
  ]);
}

/** Groq errors that mean "the provider failed, try the fallback":
    429 (daily cap), 401/403 (key rejected), 5xx, or no HTTP status
    at all (network/DNS/timeout). A 400 is a malformed request — ours —
    and is rethrown, never masked. */
function isFallbackEligible(err: unknown): boolean {
  const status = (err as { status?: unknown })?.status;
  if (typeof status === "number") {
    return status === 401 || status === 403 || status === 429 || status >= 500;
  }
  // No status: network failure, abort, or timeout — all provider-side.
  const msg = err instanceof Error ? err.message : String(err);
  return /timeout|abort|fetch failed|network|ECONN|ENOTFOUND|socket hang up/i.test(msg);
}

async function geminiChat(
  messages: AiChatMessage[],
  opts: ChatCompletionOptions,
): Promise<{ content: string; model: string }> {
  const key = process.env.GEMINI_API_KEY || "";
  if (!key) throw new Error("GEMINI_API_KEY not configured");
  const ai = new GoogleGenAI({ apiKey: key });
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n");
  const contents = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: m.content }],
    }));
  let lastErr: unknown = new Error("no Gemini model attempted");
  for (const model of GEMINI_MODELS) {
    try {
      const res = await withTimeout(
        ai.models.generateContent({
          model,
          contents,
          config: {
            ...(system ? { systemInstruction: system } : {}),
            ...(opts.max_tokens ? { maxOutputTokens: opts.max_tokens } : {}),
            ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
            ...(opts.response_format?.type === "json_object"
              ? { responseMimeType: "application/json" }
              : {}),
          },
        }),
        opts.timeoutMs ?? 20_000,
        "gemini",
      );
      const text = res.text;
      if (!text) throw new Error("empty Gemini response");
      return { content: text, model };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

/**
 * Chat completion with a Gemini fallback. Tries Groq first; on a
 * provider-side Groq failure, tries Gemini Flash-Lite; throws only
 * when both fail, so callers' existing deterministic fallbacks run.
 */
export async function chatCompletion(
  messages: AiChatMessage[],
  opts: ChatCompletionOptions = {},
): Promise<ChatCompletionResult> {
  const timeoutMs = opts.timeoutMs ?? 20_000;
  try {
    const res = await withTimeout(
      groq.chat.completions.create({
        model: GROQ_MODEL,
        messages: messages as Parameters<
          typeof groq.chat.completions.create
        >[0]["messages"],
        ...(opts.max_tokens ? { max_tokens: opts.max_tokens } : {}),
        ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
        ...(opts.response_format ? { response_format: opts.response_format } : {}),
      }),
      timeoutMs,
      "groq",
    );
    const content = res.choices[0]?.message?.content ?? "";
    return { content, provider: "groq", model: GROQ_MODEL };
  } catch (groqErr) {
    if (!isFallbackEligible(groqErr)) throw groqErr;
    console.error(
      "ai: Groq failed, falling back to Gemini:",
      groqErr instanceof Error ? groqErr.message : groqErr,
    );
    const gemini = await geminiChat(messages, opts);
    console.error(`ai: Gemini fallback answered (model ${gemini.model})`);
    return { content: gemini.content, provider: "gemini", model: gemini.model };
  }
}
