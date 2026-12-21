import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-public.css";

// C4 (Phase C): static metadata — the description no longer carries a
// live project count (a count in a meta description goes stale on every
// catalogue change), so generateMetadata + getListingCount are gone.
// D1: "Ontario's", not "Canada's".
export const metadata: Metadata = {
  title: "Partner With Findle Global in Ontario | Findle",
  description:
    "List your development or partner as an agent with Findle Global, Ontario's pre-construction marketplace. Email connect@findle.global to start the conversation.",
  alternates: {
    canonical: "https://www.findle.global/partner",
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fw-public">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
