import type { Metadata } from "next";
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
//
// Metadata (Dec 21, 2026, index-everything): this is the /agents hub's
// metadata — the hub page is a client component and cannot export its
// own. EVERY child segment overrides it: public children (signup,
// leaderboard, [handle], sam-sharma) set their own title + canonical,
// private children (login, mentions, messages, studio, workspace) set
// noindex in their own layouts. Do not add a child segment without
// one of those overrides, or it would inherit the hub canonical.
export const metadata: Metadata = {
  title: "Findle Agents — Pre-Construction Agents in Canada | Findle",
  description:
    "Discover Findle agents helping buyers with pre-construction homes across Canada — profiles, posts and the agents buyers follow.",
  alternates: { canonical: "https://www.findle.global/agents" },
};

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
