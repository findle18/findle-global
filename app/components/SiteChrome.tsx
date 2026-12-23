// Site chrome — the shared SiteNavbar + ChatWidget rendered around every
// route EXCEPT the homepage. Rendered by the per-segment layouts
// (app/<segment>/layout.tsx) and by app/not-found.tsx.
//
// Why not the root layout: until 2026-11-12 the root layout gated this
// chrome through a client component (RootChrome) keyed on usePathname().
// That gate held in the build-time prerender but NOT in runtime ISR
// regeneration, where the hook does not resolve to "/" — so the
// regenerated homepage HTML carried the site navbar + chat widget ON TOP
// of the redesign's own header (the "double header" Sam reported,
// 2026-11-12). Segment layouts make the chrome part of each segment's
// server render: deterministic at build time and at ISR regeneration,
// with no client hook involved. The homepage (app/page.tsx) has no
// segment layout, so it renders its own header/footer and no ChatWidget
// (Demo 2 brief §2), exactly as designed.
//
// Navigation plan (2026-11-28, D3): the navbar's account entry is
// dynamic — guests see "Sign in", signed-in users see their
// role-filtered account menu. The items are resolved server-side in
// GET /api/nav/menu and fetched by SiteNavbar itself after mount.
//
// Why NOT resolved here: SiteChrome is rendered by 39 segment layouts
// AND by app/not-found.tsx (the not-found boundary is part of every
// route's tree), so a cookies() call here opted the WHOLE app into
// dynamic rendering — measured Nov 28: 128 routes flipped ○→ƒ in
// Vercel's build, including / (which has no segment layout at all),
// and the prerender manifest fell from ~132 routes to 3. This file
// must stay free of Request-time APIs so static rendering survives.
import type { ReactNode } from "react";
import SharedNav from "./SharedNav";
import LazyFindleGPTWidget from "./LazyFindleGPTWidget";
import { PersistentCompareTray } from "./CompareTray";
import GuestSavePrompt from "./GuestSavePrompt";

export default function SiteChrome({ children }: { children: ReactNode }) {
  return (
    <>
      <SharedNav />
      {children}
      <PersistentCompareTray />
      <GuestSavePrompt />
      <LazyFindleGPTWidget />
    </>
  );
}
