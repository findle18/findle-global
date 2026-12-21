// Server-only helpers for Phase 1 APIs. Service-role access only; the new
// tables have RLS on with NO policies, so anon/authenticated clients can
// never read shared lists, votes or alert emails directly.
import { createClient } from '@supabase/supabase-js';
import { timedServerFetch } from './supabase';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { checkRateLimit, rateLimitedResponse } from './rate-limit';

export function svc() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (!url || !key) return null;
  return createClient<any>(url, key, { auth: { persistSession: false }, global: { fetch: timedServerFetch } });
}
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');
export const isToken = (t: string) => /^[A-Za-z0-9_-]{32,64}$/.test(t);

/** Unsubscribe token derived from the service key (checker recomputes it). */
export function unsubscribeToken(alertId: string): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  return createHmac('sha256', key).update(`mls-alert-unsub:${alertId}`).digest('base64url').slice(0, 43);
}

export async function readJsonBody(req: Request, maxBytes = 32768): Promise<{ body: any; error: NextResponse | null }> {
  const text = await req.text();
  if (text.length > maxBytes) {
    return { body: null, error: NextResponse.json({ error: 'Request too large.' }, { status: 413 }) };
  }
  try { return { body: JSON.parse(text || '{}'), error: null }; }
  catch { return { body: null, error: NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 }) }; }
}

export function limited(req: Request, label: string, limit: number): NextResponse | null {
  const r = checkRateLimit(req, { limit, windowMs: 3600e3, keyPrefix: label });
  return r.allowed ? null : (rateLimitedResponse(r.retryAfterSec) as unknown as NextResponse);
}
export const noStore = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };
// Legacy per-row cutoff; MLS freshness now via lib/mls-freshness.ts.
export const freshCutoff = () => new Date(Date.now() - 48 * 3600e3).toISOString();
