import type { ReactNode } from "react";
import SiteChrome from "../components/SiteChrome";
import "../fw-public.css";

// Chrome-only segment layout (2026-11-12): renders the shared site navbar
// + chat widget around this segment's pages. No metadata export — this
// segment keeps the root layout's default metadata, exactly as before.
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="fw-public">
      <SiteChrome>{children}</SiteChrome>
    </div>
  );
}
