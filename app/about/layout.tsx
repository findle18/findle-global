import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-public.css";
import { getListingCount } from "../../lib/counts";

// Live count (lib/counts.ts — the one canonical count query); no
// hardcoded total. Falls back to no count phrase if the query fails.
export async function generateMetadata(): Promise<Metadata> {
  const count = await getListingCount();
  const countText = count !== null ? `${count}+ ` : '';
  return {
    title: "About Findle Global | Pre-Construction Marketplace",
    description: `Findle Global is Ontario's pre-construction marketplace — ${countText}new developments, live data, and expert guidance for buyers and investors.`,
    alternates: {
      canonical: "https://www.findle.global/about",
    },
  };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fw-public">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
