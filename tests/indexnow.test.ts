import { describe, it, expect, vi } from 'vitest';
import { chunkUrls, submitIndexNow } from '../lib/indexnow';
describe('indexnow', () => {
  it('chunks at 10000, dedupes, host-filters', () => {
    const urls = Array.from({length: 10001}, (_, i) => `https://www.findle.global/projects/p${i}`);
    urls.push(urls[0], 'https://evil.example/x');
    expect(chunkUrls(urls).map(c => c.length)).toEqual([10000, 1]);
  });
  it('dry-run never fetches', async () => {
    const fetchFn = vi.fn();
    const r = await submitIndexNow(['https://www.findle.global/projects/a'], { dryRun: true, fetchFn: fetchFn as never });
    expect(fetchFn).not.toHaveBeenCalled(); expect(r[0]).toMatchObject({ dryRun: true, sent: false, count: 1 });
  });
});
