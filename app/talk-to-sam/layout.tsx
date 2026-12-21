import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-public.css";

// SEO-003: /talk-to-sam is a client component, so its metadata lives here.
export const metadata: Metadata = {
  title: "Talk to Sales About Pre-Construction | Findle",
  description:
    "Ask Sales for a showing, consultation, valuation or VIP access to Ontario pre-construction. Sending a request costs nothing — start with the form below.",
  alternates: {
    canonical: "https://www.findle.global/talk-to-sam",
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fw-public">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
