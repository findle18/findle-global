import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-public.css";

export const metadata: Metadata = {
  title: "Ontario Pre-Construction Buyer Guide (2026) | Findle",
  description: "Buying a new home in Ontario? Deposits, Tarion warranty, HST rebates, cooling-off rules and closing costs — explained plainly so you can sign with confidence.",
  alternates: {
    canonical: "https://www.findle.global/guide",
  },
  // D4: twitter block carried explicitly — a child twitter object replaces
  // the root's wholesale, so the dynamic OG image is the twitter:image too
  // (otherwise it stays og-share.jpg). Static image, so the bare path.
  twitter: {
    card: "summary_large_image",
    title: "Ontario Pre-Construction Buyer Guide (2026) | Findle",
    description: "Buying a new home in Ontario? Deposits, Tarion warranty, HST rebates, cooling-off rules and closing costs — explained plainly so you can sign with confidence.",
    images: ["/guide/opengraph-image"],
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fw-public">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
