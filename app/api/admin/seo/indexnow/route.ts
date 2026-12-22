import { NextResponse } from 'next/server';
import { requireAdminUser } from '../../../../../lib/supabase';
import { noStore } from '../../../../../lib/phase1-server';
import { submitIndexNow, indexNowEnabled } from '../../../../../lib/indexnow';
export const dynamic = 'force-dynamic'; export const maxDuration = 60;
// POST {action:'submit-sitemap'|'notify', urls?:string[], dryRun?:boolean}
// Throttle: at most one real submission per 10 minutes (log table check).
export async function POST(req: Request) {
  const check = await requireAdminUser(req);
  if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status, headers: noStore });
  const body = await req.json().catch(() => ({}));
  const dryRun = body.dryRun !== false || !indexNowEnabled(); // preview-safe default
  let urls: string[] = Array.isArray(body.urls) ? body.urls : [];
  if (body.action === 'submit-sitemap') {
    const idx = await (await fetch('https://www.findle.global/sitemap.xml')).text();
    const children = [...idx.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
    for (const child of children) {
      const xml = await (await fetch(child)).text();
      urls.push(...[...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]));
    }
  }
  if (!dryRun) {
    const { data } = await check.sb.from('seo_indexnow_log').select('created_at').eq('dry_run', false)
      .order('created_at', { ascending: false }).limit(1);
    const last = data?.[0]?.created_at ? Date.parse(data[0].created_at) : 0;
    if (Date.now() - last < 10 * 60 * 1000)
      return NextResponse.json({ error: 'throttled: one submission per 10 minutes' }, { status: 429, headers: noStore });
  }
  const results = await submitIndexNow(urls, { dryRun, log: async (r) => {
    await check.sb.from('seo_indexnow_log').insert({ url_count: r.count, http_status: r.status, dry_run: r.dryRun, sent: r.sent, note: r.reason ?? body.action ?? 'notify' });
  }});
  return NextResponse.json({ dryRun, total: urls.length, results }, { headers: noStore });
}
