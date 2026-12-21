import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-app.css";

// SEO-003: /sign-in is a client component, so its metadata lives here.
export const metadata: Metadata = {
  title: "Sign In | Findle",
  description:
    "Sign in to Findle Global to save homes, track your move and get VIP access to pre-construction floor plans and pricing.",
  // Private surface: noindex override of the root index,follow
  // default; also Disallowed in robots.txt (Dec 21, 2026).
  robots: { index: false, follow: false },
  alternates: {
    canonical: "https://www.findle.global/sign-in",
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fw-app">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
