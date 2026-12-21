import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

// Dec 16, 2026 4:17 PM EST: after the 3:09 PM MLS sync, the map
// health check flagged features=0 while /mls showed 19,586 live.
// Root cause: Supabase Disk-IO throttle made the listing query fail;
// fetchListings/computePins swallow that as empty, and both map
// routes returned the empty body as a cacheable 200 (s-maxage), so
// the CDN kept serving 0 pins/features minutes after DB recovery.
// The earlier unstable_cache fix only covered server-side caching.
// Empty must be no-store, errors 503, body shape unchanged.
const root = join(__dirname, '..');
const pins = readFileSync(join(root, 'app/api/mls/pins/route.ts'), 'utf8');
const map = readFileSync(join(root, 'app/api/mls/map/route.ts'), 'utf8');

describe('map pins/features empty-result caching', () => {
  it('pins route never HTTP-caches an empty or failed result', () => {
    expect(pins).toContain('failed || body.pins.length === 0');
    expect(pins).toContain("status: failed ? 503 : 200");
    expect(pins).toContain("'Cache-Control': 'no-store'");
    // Non-empty results keep the speed cache (600s since the Dec 19,
    // 2026 slim-tuple/viewport map fix; was s-maxage=300).
    expect(pins).toContain('s-maxage=600');
  });

  it('map route surfaces fetchListings error instead of cacheable empty 200', () => {
    expect(map).toContain('const failed=Boolean(res.error)');
    expect(map).toContain('failed||features.length===0');
    expect(map).toContain('status:failed?503:200');
    expect(map).toContain("'Cache-Control':'no-store'");
    // Non-empty results keep the existing CDN cache.
    expect(map).toContain('s-maxage=120');
  });
});
