import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-public.css";

// F04 follow-up (Phase 1 item 1.6): /terms is a client component, so its
// metadata lives in this server layout, mirroring /privacy.
export const metadata: Metadata = {
  title: "Terms of Use | Findle",
  description:
    "The terms for using Findle Global — project information, VIP access, AI answers and finance introductions in Ontario.",
  alternates: {
    canonical: "https://www.findle.global/terms",
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fw-public">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
