import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-public.css";

// SEO-003: /ask is a client component, so its metadata lives here.
// B5 (Phase B, D5): /ask is noindexed and removed from the sitemap —
// it is a utility (AI answer surface), not an indexable content page.
// Its H1 + explainer copy are still fixed in Phase C.
export const metadata: Metadata = {
  robots: { index: false, follow: true },
  title: "FindleGPT — Ask About Canada Pre-Construction | Findle",
  description:
    "Ask FindleGPT anything about Canada-wide pre-construction — prices, floor plans, deposits and launch dates. Straight answers from builder data, then talk to Sales.",
  alternates: {
    canonical: "https://www.findle.global/ask",
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fw-public">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
