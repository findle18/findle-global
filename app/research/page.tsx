import type { Metadata } from "next";
import Link from "next/link";
import Footer from "../components/Footer";

// Findle Research hub (Phase 6, Dec 25, 2026). Every report is
// computed from Findle's own verified records with stated sample
// sizes and methodology — no manufactured trends. Historical
// snapshots accumulate from each report's own dated editions.
export const metadata: Metadata = {
  title: "Findle Research — Canadian Pre-Construction Data | Findle",
  description:
    "Original Findle research computed from verified project records: Ontario deposit structures, price ranges and market snapshots, with methodology and limitations stated.",
  alternates: { canonical: "https://www.findle.global/research" },
};

const REPORTS = [
  {
    href: "/research/ontario-deposit-tracker",
    title: "Ontario Pre-Construction Deposit Tracker",
    blurb: "How often Ontario projects publish deposit terms, and what the published totals look like — from Findle's own records.",
  },
  {
    href: "/research/ontario-price-ranges",
    title: "Ontario Pre-Construction Price Ranges",
    blurb: "Published starting-price ranges by city and home type, computed live from the Findle catalogue.",
  },
];

export default function ResearchHub() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Findle Research",
    url: "https://www.findle.global/research",
    hasPart: REPORTS.map((r) => ({
      "@type": "Report",
      name: r.title,
      url: `https://www.findle.global${r.href}`,
    })),
  };
  return (
    <main style={{ maxWidth: 860, margin: "0 auto", padding: "48px 20px" }}>
      <h1>Findle Research</h1>
      <p>
        Original reports computed from Findle&apos;s verified project records.
        Every figure states its sample size, source date and limitations —
        a sample from Findle&apos;s records, never a claim about the entire
        market. How we verify data: <Link href="/methodology">methodology</Link>.
      </p>
      {REPORTS.map((r) => (
        <article key={r.href} style={{ marginTop: 28 }}>
          <h2><Link href={r.href}>{r.title}</Link></h2>
          <p>{r.blurb}</p>
        </article>
      ))}
      <p style={{ marginTop: 32 }}>
        Browse the live catalogue: <Link href="/directory">pre-construction projects</Link>{" "}
        · <Link href="/cities">cities</Link> · <Link href="/answers/brampton-townhomes-under-900k">buyer answers</Link>
      </p>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Footer />
    </main>
  );
}
