import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-public.css";

// F04: /privacy is a client component, so its metadata lives in this
// server layout instead of inheriting the homepage title.
export const metadata: Metadata = {
  title: "Privacy Policy | Findle",
  description:
    "How Findle Global collects, uses and protects your information under Canada's Personal Information Protection and Electronic Documents Act (PIPEDA).",
  alternates: {
    canonical: "https://www.findle.global/privacy",
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fw-public">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
