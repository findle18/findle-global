import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-public.css";
import type { ReactNode } from "react";

// Chrome-only segment layout (Phase B, 2026-11-30): renders the shared
// site navbar + chat widget around the category pages, same as the city
// and projects segments. No metadata export — each category page sets
// its own metadata from live data in generateMetadata.
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="fw-public">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
