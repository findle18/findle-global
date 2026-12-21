import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Sam, Dec 17 2026: "Buttons don't work" — Visual Doors only switched
// the journey below instead of navigating. Whole door (incl. count
// pill) must be a link to its destination.
const src = readFileSync(join(process.cwd(), 'app/cinematic/VisualDoorsHero.tsx'), 'utf8');

describe('Visual Doors navigate', () => {
  it('each door is an anchor to its href, not a button', () => {
    expect(src).toContain('<a key={d.k} href={d.href}');
    expect(src).not.toMatch(/<button[^>]*vd-door/);
  });
  it('destinations are directory/mls/rentals/finance', () => {
    for (const href of ["href: '/directory'", "href: '/mls'", "href: '/rentals'", "href: '/finance'"]) {
      expect(src).toContain(href);
    }
  });
});
