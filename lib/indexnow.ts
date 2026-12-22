// IndexNow (SEO round 4 Phase 2). Key ONLY from INDEXNOW_KEY env.
// Real submission only when INDEXNOW_ENABLED=true (production, after
// Sam merge approval); preview/dry-run never posts to IndexNow.
export const INDEXNOW_HOST = 'www.findle.global';
export const indexNowKey = () => (process.env.INDEXNOW_KEY || '').trim();
export const INDEXNOW_KEY_URL = () => indexNowKey() ? `https://${INDEXNOW_HOST}/${indexNowKey()}.txt` : null;
export const indexNowEnabled = () => process.env.INDEXNOW_ENABLED === 'true' && Boolean(indexNowKey());
export const INDEXNOW_PING_ENABLED = false; // legacy flag, superseded
export type IndexNowResult = { sent: boolean; dryRun: boolean; count: number; status: number | null; reason?: string };
export function chunkUrls(urls: string[], size = 10000): string[][] {
  const clean = [...new Set(urls.filter(u => u.startsWith(`https://${INDEXNOW_HOST}/`)))];
  const out: string[][] = [];
  for (let i = 0; i < clean.length; i += size) out.push(clean.slice(i, i + size));
  return out;
}
export async function submitIndexNow(urls: string[], opts: { dryRun?: boolean; fetchFn?: typeof fetch; log?: (r: IndexNowResult & {urls:string[]}) => Promise<void> } = {}): Promise<IndexNowResult[]> {
  const dryRun = opts.dryRun ?? !indexNowEnabled();
  const results: IndexNowResult[] = [];
  for (const batch of chunkUrls(urls)) {
    if (dryRun) {
      const r = { sent: false, dryRun: true, count: batch.length, status: null, reason: 'dry-run: INDEXNOW_ENABLED not true' };
      results.push(r); await opts.log?.({ ...r, urls: batch }); continue;
    }
    const res = await (opts.fetchFn ?? fetch)('https://api.indexnow.org/indexnow', {
      method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: INDEXNOW_HOST, key: indexNowKey(), keyLocation: INDEXNOW_KEY_URL(), urlList: batch }),
    });
    const r = { sent: res.ok, dryRun: false, count: batch.length, status: res.status };
    results.push(r); await opts.log?.({ ...r, urls: batch });
  }
  return results;
}
/** Content-change hook: project/city/blog/guide create/update/delete. */
export async function notifyContentChange(paths: string[], opts: Parameters<typeof submitIndexNow>[1] = {}) {
  return submitIndexNow(paths.map(p => p.startsWith('http') ? p : `https://${INDEXNOW_HOST}${p.startsWith('/') ? p : '/' + p}`), opts);
}
