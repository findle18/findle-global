import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-public.css";

export const metadata: Metadata = {
  title: "Contact Findle Global About Pre-Construction | Findle",
  description: "Questions on Ontario pre-construction? Email connect@findle.global or call 905-805-4955, Mon–Fri 9AM–6PM EST. We typically respond within 1 business day.",
  alternates: {
    canonical: "https://www.findle.global/contact",
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fw-public">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
