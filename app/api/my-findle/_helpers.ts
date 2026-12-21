// Shared helpers for /api/my-findle/* (2026-11-26).
//
// Pattern copied from /api/save-home: reads/writes go through the anon
// client carrying the caller's JWT, so Supabase RLS (own-rows) decides
// what a user can see. There is deliberately no service-role client here.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function anonClient(): SupabaseClient<any> {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
  );
}

export function authedClient(req: Request): SupabaseClient<any> {
  const auth = req.headers.get('authorization') || '';
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
    { global: { headers: { Authorization: auth } } },
  );
}

export async function authedUser(req: Request) {
  const auth = req.headers.get('authorization') || '';
  if (!auth) return { client: null as SupabaseClient<any> | null, user: null };
  const sb = authedClient(req);
  const { data } = await sb.auth.getUser();
  return { client: sb, user: data?.user ?? null };
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

export function err(message: string, status = 400): Response {
  return Response.json({ error: message }, { status });
}
