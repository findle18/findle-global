// SEO round 4 Phase 6 (Dec 21, 2026): builder link program.
// "View on Findle" badge SVG + copy-paste snippet. The snippet link is
// a normal follow link — deliberately no rel="nofollow" (or sponsored/
// ugc) anywhere in it.
export const SITE_ORIGIN = 'https://www.findle.global';

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const isValidBadgeSlug = (slug: string): boolean =>
  slug.length > 0 && slug.length <= 160 && SLUG_RE.test(slug);

export const escapeXml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const badgeUrl = (slug: string): string => `${SITE_ORIGIN}/badge/${slug}.svg`;
export const projectUrl = (slug: string): string => `${SITE_ORIGIN}/projects/${slug}`;

/** Copy-paste HTML for a builder's own site. Follow link, no nofollow. */
export function badgeSnippet(slug: string, title: string): string {
  const alt = escapeXml(`View ${title || 'this project'} on Findle`);
  return `<a href="${projectUrl(slug)}"><img src="${badgeUrl(slug)}" alt="${alt}" width="220" height="48" loading="lazy"></a>`;
}

/** Self-contained badge SVG (no external fonts/images). */
export function badgeSvg(title: string): string {
  const name = escapeXml((title || 'This project').slice(0, 42));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="48" viewBox="0 0 220 48" role="img" aria-label="View ${name} on Findle">
  <rect width="220" height="48" rx="10" fill="#0B1533"/>
  <circle cx="24" cy="24" r="11" fill="none" stroke="#37C8D9" stroke-width="2"/>
  <circle cx="24" cy="24" r="3.5" fill="#37C8D9"/>
  <text x="44" y="21" font-family="Arial, Helvetica, sans-serif" font-size="13" font-weight="700" fill="#FFFFFF">View on Findle</text>
  <text x="44" y="37" font-family="Arial, Helvetica, sans-serif" font-size="10" fill="#B9C6DD">${name}</text>
</svg>`;
}
