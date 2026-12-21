import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-app.css";

// /briefs is a private, parameterised surface (a brief link carries a
// token, never contact details in the URL) — kept out of search with
// noindex, canonical to the bare route (same pattern as /compare).
export const metadata: Metadata = {
  title: "Let builders find me | Findle",
  description:
    "Tell Findle what would make a home worth visiting, and let builders bring you a specific unit, price and deposit schedule.",
  alternates: {
    canonical: "https://www.findle.global/briefs/new",
  },
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fw-app">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
