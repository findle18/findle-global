import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-app.css";

// SEO-003: /my-move is a client component, so its metadata lives here.
// B5 (Phase B, 2026-11-30): /my-move 301s to /my (next.config.ts) and is
// not in the sitemap — no canonical may point to it, and the page itself
// is noindexed so no crawler indexes it if the redirect is ever removed.
export const metadata: Metadata = {
  robots: { index: false, follow: true },
  title: "My Move — Your Pre-Construction Journey | Findle",
  description:
    "Track your pre-construction journey — saved homes, shortlists, comparisons, showings and next steps, all in one place.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fw-app">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
