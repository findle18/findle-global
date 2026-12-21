import type { Metadata } from "next";
import type { ReactNode } from "react";
import SiteChrome from "../components/SiteChrome";
import "../fw-app.css";

// Chrome-only segment layout (2026-11-12): renders the shared site navbar
// + chat widget around this segment's pages. Batch 2 (Dec 21, 2026):
// the whole admin segment is explicitly noindex,nofollow — it
// previously inherited the root layout's indexable default and relied
// only on robots disallow + the proxy auth gate.
export const metadata: Metadata = {
  title: "Findle Admin",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="fw-app">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
