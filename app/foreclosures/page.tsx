// Power of Sale & Foreclosures tracker page (Sam, Dec 18, 2026): Ontario
// MLS® resale homes whose remarks state power of sale / foreclosure /
// bank-owned / court-ordered / estate sale. Auto-removes when a home is
// sold, expired or leaves the feed (Active + freshness filters in
// lib/foreclosures.ts). Listing brokerage + MLS® on every card; data
// refreshed at least every 24 hours. Resale stays separate from pre-con.
import type { Metadata } from "next";
import FuturisticHeader from "../components/FuturisticHeader";
import FuturisticFooter from "../components/FuturisticFooter";
import { DistressCard } from "../components/DistressCard";
import { loadDistressListings, DISTRESS_KEYWORDS } from "../../lib/foreclosures";
import { MLS_DISCLAIMER } from "../../lib/proptx";
import { breadcrumbNode, graph, jsonLdScript } from "../../lib/seo-schema";

export const revalidate = 600; // aligns with 10-min in-memory cache; empty results are not held for an hour

export const metadata: Metadata = {
  title: "Power of Sale & Foreclosures in Ontario | Findle",
  description:
    "Ontario MLS® homes listed as power of sale, foreclosure, bank owned, court ordered or estate sale — listing brokerage and MLS® number on every home, refreshed daily.",
  alternates: { canonical: "https://www.findle.global/foreclosures" },
  // Batch 1: MLS-derived (IDX) content — noindex,follow like /mls and
  // /rentals; deliberately NOT in the sitemap.
  robots: { index: false, follow: true },
};

export default async function ForeclosuresPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const { type } = await searchParams;
  const { listings: all } = await loadDistressListings(60);
  const labels = DISTRESS_KEYWORDS.map((k) => k.label as string);
  const active = type && labels.includes(type) ? type : null;
  // Default view is All (Sam Dec 18): no ?type= shows every group.
  const listings = active ? all.filter((l) => l.keyword === active) : all;

  // Schema describes the page only — MLS listing data never enters
  // structured data, and this page stays noindex (Batch 1 decision).
  const jsonLd = graph(
    {
      "@type": "WebPage",
      name: "Power of Sale & Foreclosures in Ontario | Findle",
      url: "https://www.findle.global/foreclosures",
      description: "Ontario MLS homes listed as power of sale, foreclosure, bank owned, court ordered or estate sale, refreshed daily.",
    },
    breadcrumbNode([{ name: "Findle", path: "/" }, { name: "Power of Sale & Foreclosures", path: "/foreclosures" }]),
  );
  return (
    <div className="fw-home">
      <FuturisticHeader />
      <main className="fs-page">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(jsonLd) }} />
        <h1>Power of Sale &amp; Foreclosures ⚖️</h1>
        <p>
          Ontario MLS® homes currently listed as power of sale,
          foreclosure, bank owned, court ordered or estate sale. Homes remove
          themselves when sold or expired. Ask Sales before you offer — these
          sales often have as-is terms and firm timelines.
        </p>
        <nav className="fs-filters" aria-label="Filter by sale type">
          <a href="/foreclosures" aria-current={!active}>All</a>
          {labels.map((label) => (
            <a
              key={label}
              href={`/foreclosures?type=${encodeURIComponent(label)}`}
              aria-current={active === label}
            >
              {label}
            </a>
          ))}
        </nav>
        {listings.length > 0 ? (
          <div className="fs-grid">
            {listings.map((l) => (
              <DistressCard key={l.key} l={l} />
            ))}
          </div>
        ) : active ? (
          <p>No homes in this group right now — <a href="/foreclosures">check All</a>.</p>
        ) : (
          <p>No power-of-sale or foreclosure homes in the feed right now — check back after the next daily refresh.</p>
        )}
        <p>{MLS_DISCLAIMER}</p>
      </main>
      <FuturisticFooter />
    </div>
  );
}
