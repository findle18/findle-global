import type { MetadataRoute } from "next";

// SEO Phase 1a (2026-11-07): robots hardening.
// - /api and /admin are never crawlable.
// - ?q= search views are not indexable collections on ANY path (the
//   directory canonical already omits q); the wildcard disallows keep
//   crawlers out of them whether q is the first or a later parameter.
//   City views live at /cities/<slug> since B1 (Phase B) — the old
//   /directory?city= URLs 301 there and are never linked or listed.
// - AI search bots are explicitly allowed on public content (same disallows
//   as everyone else — a bot-specific Allow does NOT override the * rule's
//   disallows unless restated, so each bot repeats them).
// SEO/AI Phase 1 (Dec 14, 2026, preview): private/account/VOW surfaces are
// explicitly disallowed for every bot. Sold (VOW) data stays behind sign-in
// at /mls/sold and is never crawlable. Public /mls + /rentals stay crawlable
// (they carry their own noindex meta under the IDX agreement; robots does
// not block them so crawlers can read that directive).
const DISALLOW = [
  "/api/",
  "/admin/",
  "/crm/",
  "/my/",
  "/my-findle/",
  "/my-portal/",
  "/my-move/",
  "/messages/",
  "/agents/workspace/",
  "/futuristic-admin-crm/",
  "/intake/",
  "/auth/",
  "/shared/",
  "/mls/sold",
  // Dec 21, 2026 (index-everything): /portal + /sign-in were the two
  // private surfaces missing from this list. Public noindex pages
  // (/mls, /rentals, /my-listings, ...) stay crawlable so crawlers can
  // read their noindex meta — do not disallow them here.
  "/portal",
  "/sign-in",
  "/*?q=*",
  "/*?*&q=*",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: DISALLOW,
      },
      {
        userAgent: [
          "Googlebot",
          "Bingbot",
          "GPTBot",
          "OAI-SearchBot",
          "ChatGPT-User",
          "Google-Extended",
          "PerplexityBot",
          "Perplexity-User",
          "ClaudeBot",
          "Claude-SearchBot",
        ],
        allow: "/",
        disallow: DISALLOW,
      },
    ],
    sitemap: "https://www.findle.global/sitemap.xml",
  };
}
