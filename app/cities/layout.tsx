import type { ReactNode } from "react";
import SiteChrome from "../components/SiteChrome";

// Chrome-only segment layout (2026-11-22): renders the shared site navbar
// + chat widget around the city landing pages, same as the projects and
// blogs segments. No metadata export — each city page sets its own
// metadata from live data in generateMetadata.
export default function Layout({ children }: { children: ReactNode }) {
  return <SiteChrome>{children}</SiteChrome>;
}
