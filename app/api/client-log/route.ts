import { NextRequest, NextResponse } from 'next/server';

// Client error beacon (Dec 23, 2026): capture the real error from
// Sam's phone instead of guessing. Logs one line per event to the
// Vercel runtime log; stores nothing, returns 204 always.
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const text = (await req.text()).slice(0, 4000);
    console.log('CLIENT_LOG', text, 'ua=', req.headers.get('user-agent') || '');
  } catch {}
  return new NextResponse(null, { status: 204 });
}
