import type { ReactNode } from "react";
import FindleGPTWidget from "../components/FindleGPTWidget";
import { PersistentCompareTray } from "../components/CompareTray";
import GuestSavePrompt from "../components/GuestSavePrompt";
import ThirdVisitPrompt from "../components/ThirdVisitPrompt";

// Futuristic White — Prompt 3 (2026-11-29): the project detail page renders
// its own floating glass-pill nav + Futuristic footer inline, so the shared
// dark SiteNavbar is dropped for this segment. This layout covers only
// /projects/[slug] (the only route under /projects/), so nothing else is
// affected. The project-aware FindleGPTWidget stays mounted — it focuses on the
// project from the pathname — because the detail page keeps chat.
// No metadata export — this segment keeps the root layout's default
// metadata, exactly as before. No cookies()/headers() here, so static
// rendering survives (see the old SiteChrome note).
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <PersistentCompareTray /><GuestSavePrompt /><ThirdVisitPrompt />
      <FindleGPTWidget />
    </>
  );
}
