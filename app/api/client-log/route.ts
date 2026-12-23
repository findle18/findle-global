import { NextRequest, NextResponse } from 'next/server';

// Client error beacon (Dec 23, 2026): capture the real error from
// Sam's phone instead of guessing. Stores one row per event in
// public.client_error_log (RLS on, service-role insert only).
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const text = (await req.text()).slice(0, 4000);
    console.log('CLIENT_LOG', text);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (url && key) {
      await fetch(`${url}/rest/v1/client_error_log`, {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({
          payload: text,
          ua: (req.headers.get('user-agent') || '').slice(0, 500),
        }),
      }).catch(() => {});
    }
  } catch {}
  return new NextResponse(null, { status: 204 });
}
