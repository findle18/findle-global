import type { ReactNode } from "react";
import SiteChrome from "../components/SiteChrome";
import Footer from "../components/Footer";
import "../fw-app.css";

// /agents segment layout (symmetry pass, 2026-11-27): the agent
// directory and profiles rendered bare — no header, no footer, no
// chat widget — because this segment had no layout.tsx. They now get
// the shared SiteChrome (navbar + chat) and the shared Footer, like
// every other segment. Footer is rendered here (not inside
// SiteChrome) because ~45 other pages already render <Footer />
// per-page — centralising it would duplicate the footer there.
export default function AgentsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="fw-app">
      <SiteChrome>
        {children}
        <Footer />
      </SiteChrome>
    </div>
  );
}
