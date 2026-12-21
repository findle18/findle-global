// Shortlist segment: own header/footer in the page; the compare tray
// and Ask pill mount here so this surface carries them like every
// other buyer surface (Phase 3). No cookies()/headers() — static
// rendering survives.
import type { ReactNode } from "react";
import FindleGPTWidget from "../components/FindleGPTWidget";
import { PersistentCompareTray } from "../components/CompareTray";
import GuestSavePrompt from "../components/GuestSavePrompt";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <PersistentCompareTray /><GuestSavePrompt />
      <FindleGPTWidget />
    </>
  );
}
