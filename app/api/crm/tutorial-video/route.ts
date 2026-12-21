// Gated CRM tutorial video (Sam Dec 15: playable INSIDE the site).
// File lives in assets/ (NOT public/, so no direct public URL) and is
// force-included in this route's lambda via outputFileTracingIncludes.
// Auth: Supabase session cookie (the <video> tag sends it same-origin)
// or Authorization header; caller must be an active CRM team member —
// same gate as /api/crm/unified. Range supported so seeking works.
import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { authedClient, serviceRoleClient } from '../../../../lib/supabase';
import { isActiveTeamRole } from '../../../../lib/crm-workspace';
import { parseRange } from '../../../../lib/crm-tutorial';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const VIDEO = path.join(process.cwd(), 'assets/crm-tutorial/findle-crm-tutorial.mp4');
const POSTER = path.join(process.cwd(), 'assets/crm-tutorial/poster.jpg');

async function requireTeam(req: Request): Promise<boolean> {
  let userId: string | null = null;
  if (req.headers.get('authorization')) {
    const { data } = await authedClient(req).auth.getUser();
    userId = data?.user?.id ?? null;
  } else {
    const cookieStore = await cookies();
    const sb = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key',
      { cookies: { getAll: () => cookieStore.getAll(), setAll: () => {} } },
    );
    const { data } = await sb.auth.getUser();
    userId = data?.user?.id ?? null;
  }
  if (!userId) return false;
  const svc = serviceRoleClient();
  if (!svc) return false;
  const { data: member } = await svc.from('crm_team_members')
    .select('id,role').eq('user_id', userId).maybeSingle();
  return !!member && isActiveTeamRole(member.role);
}

export async function GET(req: Request) {
  if (!(await requireTeam(req)))
    return new Response(JSON.stringify({ error: 'Team sign-in required.' }),
      { status: 401, headers: { 'Content-Type': 'application/json' } });
  const poster = new URL(req.url).searchParams.get('poster') === '1';
  const file = poster ? POSTER : VIDEO;
  let size: number;
  try { size = statSync(file).size; } catch {
    return new Response('Tutorial video unavailable.', { status: 404 });
  }
  const type = poster ? 'image/jpeg' : 'video/mp4';
  const base = { 'Content-Type': type, 'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=3600' };
  const range = poster ? null : parseRange(req.headers.get('range'), size);
  if (range === 'invalid')
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  if (!range) {
    const body = Readable.toWeb(createReadStream(file)) as ReadableStream;
    return new Response(body, { status: 200, headers: { ...base, 'Content-Length': String(size) } });
  }
  const body = Readable.toWeb(
    createReadStream(file, { start: range.start, end: range.end })) as ReadableStream;
  return new Response(body, { status: 206, headers: { ...base,
    'Content-Range': `bytes ${range.start}-${range.end}/${size}`,
    'Content-Length': String(range.end - range.start + 1) } });
}
