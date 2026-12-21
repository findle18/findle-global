import type { Metadata } from "next";
import SiteChrome from "../components/SiteChrome";
import "../fw-app.css";

// /reps is a private invite-only surface — noindex, canonical to the
// bare route (same pattern as /compare).
export const metadata: Metadata = {
  title: "Builder rep inbox | Findle",
  description:
    "Invited builder reps reply to buyer briefs assigned to them with a specific unit, price and deposit schedule.",
  alternates: {
    canonical: "https://www.findle.global/reps",
  },
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="fw-app">
      <SiteChrome>
        {/* Futuristic White app batch (2026-12-03): .fw-app override
            layer recolours the navy cards/text. */}
        <div className="min-h-screen">{children}</div>
      </SiteChrome>
    </div>
  );
}
