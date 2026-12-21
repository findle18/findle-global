import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-public.css";

export const metadata: Metadata = {
  title: "Pre-Construction FAQ for Ontario Buyers | Findle",
  description: "Answers on deposits, HST rebates up to $130,000, Tarion warranty and assignments for Ontario pre-construction buyers. Read the guide and talk to Sales today.",
  alternates: {
    canonical: "https://www.findle.global/faq",
  },
  // D4: twitter block carried explicitly — a child twitter object replaces
  // the root's wholesale, so the dynamic OG image is the twitter:image too
  // (otherwise it stays og-share.jpg). Static image, so the bare path.
  twitter: {
    card: "summary_large_image",
    title: "Pre-Construction FAQ for Ontario Buyers | Findle",
    description: "Answers on deposits, HST rebates up to $130,000, Tarion warranty and assignments for Ontario pre-construction buyers. Read the guide and talk to Sales today.",
    images: ["/faq/opengraph-image"],
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fw-public">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
