// Sitemap canonicalisation (Dec 22, 2026 broken-link audit).
//
// The sitemap must list only canonical, non-redirecting URLs. Two
// redirecting URLs were listed: /projects/northgate-trails-ajax
// (308 -> /projects/north-gate-trails-ajax; a duplicate catalogue row
// still carries the retired slug) and /agents/samsharma
// (301 -> /agents/sam-sharma; the agent_profiles handle). The maps
// below mirror the project/agent redirects in next.config.ts so any
// retired slug/handle is emitted under its canonical form and deduped
// against the surviving entry — fresh generation and the committed
// last-known-good snapshot alike. Keep in sync with next.config.ts
// when a duplicate project is merged.

/** Retired project slug -> canonical project slug (next.config.ts). */
export const PROJECT_SLUG_CANONICAL: Record<string, string> = {
  'homestead-meadows-georgina': 'homestead-meadows-keswick',
  'classic-drive-brampton-branthaven-homes':
    'classic-drive-brampton-branthaven',
  'vallybrooke-townhomes-barrie': 'valley-brooke-townhomes-vaughan',
  'northgate-trails-ajax': 'north-gate-trails-ajax',
  '1515-parkway-pickering': '1515-pickering-parkway-pickering',
  'carding-house-oakville': 'carding-house-towns-oakville',
  'greenwich-condos-oakville': 'the-greenwich-condos-oakville',
  'maya-towns-brampton': 'maya-urban-towns-brampton',
  'sora-at-the-glade-guelph': 'sora-at-the-glade-towns-guelph',
};

/** Retired agent handle -> canonical agent handle (next.config.ts). */
export const AGENT_HANDLE_CANONICAL: Record<string, string> = {
  samsharma: 'sam-sharma',
};

export function canonicalProjectSlug(slug: string): string {
  return PROJECT_SLUG_CANONICAL[slug] ?? slug;
}

export function canonicalAgentHandle(handle: string): string {
  return AGENT_HANDLE_CANONICAL[handle] ?? handle;
}

/**
 * Canonical form of a sitemap URL: retired project slugs and agent
 * handles are rewritten to the URL their redirect lands on. Every
 * other URL is returned unchanged.
 */
export function canonicalSitemapUrl(url: string): string {
  const project = url.match(/^(https:\/\/www\.findle\.global\/projects\/)([^/]+)$/);
  if (project) {
    const slug = decodeURIComponent(project[2]);
    return `${project[1]}${canonicalProjectSlug(slug)}`;
  }
  const agent = url.match(/^(https:\/\/www\.findle\.global\/agents\/)([^/]+)$/);
  if (agent) {
    const handle = decodeURIComponent(agent[2]);
    return `${agent[1]}${canonicalAgentHandle(handle)}`;
  }
  return url;
}
