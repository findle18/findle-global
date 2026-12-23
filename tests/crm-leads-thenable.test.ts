// Regression: CRM Leads "s.range is not a function" (live Dec 20 +
// Dec 22, 2026). PostgREST query builders are thenable: an async
// function returning the bare builder makes `await` execute the query
// and resolve to { data, error, count }, so q.range() throws and the
// Leads page renders 0 contacts. buildQuery must return { q }.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');

// Minimal PostgREST-builder stand-in: chainable + thenable.
function fakeBuilder() {
  const b: any = {
    range: (from: number, to: number) => { b.ranged = [from, to]; return b; },
    then: (resolve: any) => resolve({ data: [], error: null, count: 0 }),
  };
  return b;
}

describe('thenable builder trap', () => {
  it('awaiting an async fn returning a bare builder executes it (the bug)', async () => {
    const buildQuery = async () => fakeBuilder();
    const q: any = await buildQuery();
    expect(q.range).toBeUndefined();
    expect(q).toEqual({ data: [], error: null, count: 0 });
  });

  it('returning { q } preserves the builder for .range() (the fix)', async () => {
    const buildQuery = async () => ({ q: fakeBuilder() });
    const { q } = await buildQuery();
    const { data, count } = await q.range(0, 19);
    expect(q.ranged).toEqual([0, 19]);
    expect(data).toEqual([]);
    expect(count).toBe(0);
  });
});

describe('leads route wiring', () => {
  const api = read('app/api/crm/leads/route.ts');
  it('buildQuery returns { q } and every caller destructures it', () => {
    expect(api).toContain('return { q:');
    expect(api).not.toContain('const q = await buildQuery');
    expect(api.match(/const \{ q \} = await buildQuery/g)).toHaveLength(3);
  });

  it('no CRM API route assigns an awaited builder directly to q', () => {
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
    });
    for (const file of walk(join(root, 'app/api/crm'))) {
      const src = readFileSync(file, 'utf8');
      expect(src, file).not.toMatch(/const q = await \w+\(/);
    }
  });
});
