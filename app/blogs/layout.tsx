import type { ReactNode } from "react";
import FuturisticHeader from "../components/FuturisticHeader";
import FuturisticFooter from "../components/FuturisticFooter";
import FindleGPTWidget from "../components/FindleGPTWidget";
import { PersistentCompareTray } from "../components/CompareTray";
import "../futuristic-home/futuristic-home.css";
import "./journal.css";

// Blog segment layout (Journal redesign, Phase 1, 2026-12-01): every
// /blogs page renders the homepage's own pill header + footer (shared
// components extracted from FuturisticHome), replacing the old
// SiteChrome/SiteNavbar + shared Footer. The old dark-navy blog chrome
// is gone entirely. FindleGPTWidget is preserved (same behaviour as before).
//
// futuristic-home.css is imported here, not globally: its selectors are
// all scoped under .fw-home, and the wrapper below carries .fw-home, so
// the homepage classes apply to this segment only. No metadata export —
// this segment keeps the root layout's default metadata, exactly as before.
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="fw-home fw-journal">
      <FuturisticHeader activeHref="/blogs" />
      {children}
      <FuturisticFooter />
      <PersistentCompareTray />
      <FindleGPTWidget />
    </div>
  );
}
