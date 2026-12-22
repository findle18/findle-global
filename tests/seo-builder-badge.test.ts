import { describe, expect, it } from 'vitest';
import { badgeSnippet, badgeSvg, badgeUrl, isValidBadgeSlug, projectUrl } from '../lib/builder-badge';

describe('SEO round 4 Phase 6 builder badge', () => {
  it('snippet is a normal follow link with no nofollow/sponsored/ugc', () => {
    const s = badgeSnippet('carbon-condos', 'Carbon Condos');
    expect(s).toContain('href="https://www.findle.global/projects/carbon-condos"');
    expect(s).toContain('src="https://www.findle.global/badge/carbon-condos.svg"');
    expect(s.toLowerCase()).not.toContain('nofollow');
    expect(s.toLowerCase()).not.toContain('sponsored');
    expect(s.toLowerCase()).not.toContain('ugc');
    expect(s).not.toContain('rel=');
  });

  it('escapes project titles in snippet alt and SVG', () => {
    const s = badgeSnippet('x-towers', 'A "B" <C> & D');
    expect(s).not.toContain('<C>');
    expect(s).toContain('&lt;C&gt;');
    const svg = badgeSvg('A <script> B');
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('View on Findle');
    expect(svg.startsWith('<svg')).toBe(true);
  });

  it('validates slugs strictly', () => {
    expect(isValidBadgeSlug('carbon-condos')).toBe(true);
    expect(isValidBadgeSlug('Carbon')).toBe(false);
    expect(isValidBadgeSlug('../etc')).toBe(false);
    expect(isValidBadgeSlug('a--b')).toBe(false);
    expect(isValidBadgeSlug('')).toBe(false);
  });

  it('builds canonical badge/project URLs', () => {
    expect(badgeUrl('nido-burnaby')).toBe('https://www.findle.global/badge/nido-burnaby.svg');
    expect(projectUrl('nido-burnaby')).toBe('https://www.findle.global/projects/nido-burnaby');
  });
});
