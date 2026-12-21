import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-app.css";

export const metadata: Metadata = {
  title: "Agent Portal | Findle",
  description: "Agent login for the Findle Global portal.",
  robots: { index: false, follow: true },
  alternates: {
    canonical: "https://www.findle.global/portal",
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fw-app">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
