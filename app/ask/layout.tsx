import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-public.css";

// SEO-003: /ask is a client component, so its metadata lives here.
// Index,follow from the root layout (Sam, Dec 21, 2026 — index
// everything; supersedes the B5 noindex).
export const metadata: Metadata = {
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
