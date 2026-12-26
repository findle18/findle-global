// Centralized indexing eligibility (SEO master Phase 1, Dec 25, 2026).
// ONE decision shared by page metadata, sitemap generation and SEO
// monitoring, so a URL can never be sitemap-listed while carrying
// noindex (the Dec 24, 2026 Search Console warning: empty agent
// profiles were hardcoded noindex in their layout yet still listed
// in the pages sitemap).
//
// Rules (Sam, Dec 21, 2026 index-everything, with the master-prompt
// guardrails): every complete public page is indexable; private,
// auth, CRM, admin, MLS-licensed, duplicate, incomplete and
// confidential surfaces stay excluded. Never blindly remove noindex.

export type IndexingDecision = {
  indexable: boolean;
  inSitemap: boolean;
  reason: string;
};

const yes = (reason: string): IndexingDecision => ({ indexable: true, inSitemap: true, reason });
const no = (reason: string): IndexingDecision => ({ indexable: false, inSitemap: false, reason });

// Route prefixes that are never indexable, whatever else matches.
// MLS-derived surfaces stay out under the PropTx IDX agreement
// (indexing permission unclear); /preview/* is mock-only by design.
export const NEVER_INDEXABLE_PREFIXES = [
  "/api", "/admin", "/crm", "/my", "/my-findle", "/my-portal",
  "/my-move", "/messages", "/agents/workspace", "/agents/studio",
  "/agents/login", "/agents/mentions", "/agents/messages",
  "/futuristic-admin-crm", "/intake", "/auth", "/shared",
  "/mls", "/rentals", "/foreclosures", "/open-houses",
  "/my-listings", "/portal", "/sign-in", "/preview", "/truth",
] as const;

export function evaluateRouteIndexing(pathname: string): IndexingDecision {
  const path = (pathname || "/").split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  for (const prefix of NEVER_INDEXABLE_PREFIXES) {
    if (path === prefix || path.startsWith(`${prefix}/`)) {
      return no(`excluded surface: ${prefix}`);
    }
  }
  return yes("public page (index-everything, Dec 21, 2026)");
}

export interface AgentProfileIndexingInput {
  handle?: string | null;
  display_name?: string | null;
  brokerage?: string | null;
  bio?: string | null;
  tagline?: string | null;
  avatar_url?: string | null;
  status?: string | null;
}

// An agent profile is indexable only when it is public (active) AND
// carries real identity content. An empty shell (name only — no
// brokerage, bio, tagline or photo) is an incomplete page: noindex
// and out of the sitemap until the agent completes it in Studio,
// at which point both flip automatically. No hardcoded handles.
export function evaluateAgentProfileIndexing(
  profile: AgentProfileIndexingInput | null | undefined,
): IndexingDecision {
  if (!profile || !(profile.handle || "").trim()) return no("profile not found");
  if ((profile.status || "active") !== "active") return no("profile not public");
  if (!(profile.display_name || "").trim()) return no("profile incomplete: no display name");
  const hasIdentity = [profile.brokerage, profile.bio, profile.tagline, profile.avatar_url]
    .some((v) => (v || "").trim().length > 0);
  if (!hasIdentity) return no("profile incomplete: no brokerage, bio, tagline or photo");
  return yes("active agent profile with identity content");
}

// Sitemap shrink guard levels (master Phase 9): 5% warning,
// 10% investigation, 20% block pending review. The last-known-good
// snapshot in lib/sitemap-snapshot.ts already serves instead of a
// >=20% shrink; this is the shared classifier for monitoring/CI.
export type SitemapShrinkLevel = "ok" | "warning" | "investigation" | "block";
export function sitemapShrinkLevel(previousCount: number, nextCount: number): SitemapShrinkLevel {
  if (previousCount <= 0) return "ok";
  const drop = (previousCount - nextCount) / previousCount;
  if (drop >= 0.2) return "block";
  if (drop >= 0.1) return "investigation";
  if (drop >= 0.05) return "warning";
  return "ok";
}

// Keyword position groups (master Phase 2/3 reporting).
export function keywordPositionGroup(position: number): string {
  if (position <= 3) return "1-3";
  if (position <= 10) return "4-10";
  if (position <= 20) return "11-20";
  if (position <= 50) return "21-50";
  return "51-100";
}
export const isPriorityKeyword = (position: number) => position >= 4 && position <= 20;
