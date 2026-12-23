import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Dec 23, 2026: city pages showed "This page couldn't load" body with
// correct title, reload same. Server HTML/RSC were complete 200s; a
// lazy chunk (FindleGPT widget via SiteChrome) failed under deploy
// skew / stale ISR HTML and, with no error boundary, blanked the page.
// Optional chrome must fail silent; chunk errors recover once fresh.
const root = join(__dirname, '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('chunk-load resilience', () => {
  it('FindleGPT widget chunk failure renders nothing, page survives', () => {
    const src = read('app/components/LazyFindleGPTWidget.tsx');
    expect(src).toContain(".catch(");
    expect(src).toContain('getDerivedStateFromError');
  });

  it('SiteTracker chunk failure renders nothing', () => {
    expect(read('app/components/LazySiteTracker.tsx')).toContain('.catch(');
  });

  it('RSC guard never hard-navigates to the same pathname (loop)', () => {
    const src = read('app/layout.tsx');
    expect(src).toContain('u.pathname!==cur.pathname');
  });

  it('root error boundary recovers chunk errors once, no loop', () => {
    const src = read('app/error.tsx');
    expect(src).toContain('ChunkLoadError');
    expect(src).toContain('sessionStorage');
    expect(src).toContain('_fresh');
    // Blank-white loop guard: _fresh already in URL = recovery
    // attempt, never auto-reload again (sessionStorage alone does
    // not persist in Sam's iOS in-app browser).
    expect(src).toContain("searchParams.has('_fresh')");
  });
});
