// Findle Experts — Social layer, Phase 2 (2026-11-25).
// GET /api/agents/gifs?q=... — GIF search for the Studio composer,
// proxied through Giphy so the API key never ships to the browser.
//
// The key lives in the server env var GIPHY_API_KEY. When it is not
// configured the route answers honestly ({ configured: false }) and the
// Studio shows "GIF search needs an API key" instead of faking results.
// No key is ever hardcoded here and no GIF URL is ever invented —
// every result comes from Giphy's live search response.
import { NextResponse } from 'next/server';
import { checkRateLimit, rateLimitedResponse } from '../../../../lib/rate-limit';

export const dynamic = 'force-dynamic';

type GifResult = { id: string; title: string; url: string; preview: string };

export async function GET(req: Request) {
  const rl = checkRateLimit(req, { limit: 30, windowMs: 60_000, keyPrefix: 'api/agents/gifs' });
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSec);

  const apiKey = process.env.GIPHY_API_KEY || '';
  if (!apiKey) {
    return NextResponse.json({
      configured: false,
      results: [] as GifResult[],
      message: 'GIF search needs a Giphy API key — add GIPHY_API_KEY to the server env.',
    });
  }

  const url = new URL(req.url);
  const q = (url.searchParams.get('q') || '').trim();
  if (q.length < 2) {
    return NextResponse.json({ configured: true, results: [] as GifResult[] });
  }

  try {
    const giphy = new URL('https://api.giphy.com/v1/gifs/search');
    giphy.searchParams.set('api_key', apiKey);
    giphy.searchParams.set('q', q);
    giphy.searchParams.set('limit', '12');
    giphy.searchParams.set('rating', 'g');
    giphy.searchParams.set('bundle', 'messaging_non_clips');
    const res = await fetch(giphy.toString(), { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      return NextResponse.json(
        { configured: true, results: [] as GifResult[], message: 'GIF search is unavailable right now.' },
        { status: 502 },
      );
    }
    const data = (await res.json()) as {
      data?: { id?: string; title?: string; images?: Record<string, { url?: string }> }[];
    };
    const results: GifResult[] = ((data.data || []) as { id?: string; title?: string; images?: Record<string, { url?: string }> }[])
      .map((g) => {
        const original = g.images?.original?.url || '';
        const preview = g.images?.fixed_height_small?.url || g.images?.downsized?.url || original;
        return { id: String(g.id || ''), title: String(g.title || ''), url: original, preview };
      })
      .filter((g) => g.id && g.url);
    return NextResponse.json({ configured: true, results });
  } catch {
    return NextResponse.json(
      { configured: true, results: [] as GifResult[], message: 'GIF search is unavailable right now.' },
      { status: 502 },
    );
  }
}
