// Privacy-safe open/click tracking (Dec 11, 2026). Signed tokens only;
// no IP/user-agent stored, no fingerprinting. Opens are directional
// (Apple MPP pre-fetches). Clicks redirect only to findle.global URLs.
import { NextResponse } from 'next/server';
import { serviceRoleClient } from '../../../../../lib/supabase';
import { verifyToken } from '../../../../../lib/crm-marketing-server';

const PIXEL = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get('token') || '';
  const p = verifyToken(process.env, token);
  const svc = serviceRoleClient();
  if (p && svc && (p.kind === 'open' || p.kind === 'click')) {
    await svc.from('crm_mkt_delivery_events').insert({
      name: p.kind === 'open' ? 'opened' : 'clicked',
      status: p.kind === 'open' ? 'opened' : 'clicked',
      payload: { kind: p.kind === 'open' ? 'opened' : 'clicked', email: p.email || null, queueId: p.q || null, source: 'tracking', at: new Date().toISOString() },
    }).then(() => {}, () => {});
  }
  if (p?.kind === 'click' && typeof p.dest === 'string') {
    try {
      const dest = new URL(p.dest);
      if (dest.hostname === 'findle.global' || dest.hostname === 'www.findle.global') {
        return NextResponse.redirect(dest.toString(), 302);
      }
    } catch { /* fall through */ }
    return NextResponse.redirect('https://www.findle.global/', 302);
  }
  return new NextResponse(PIXEL, {
    headers: { 'Content-Type': 'image/gif', 'Cache-Control': 'no-store, private' },
  });
}
