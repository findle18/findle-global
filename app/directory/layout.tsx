// Futuristic White — Prompt 2 (New Projects listing).
// Minimal pass-through layout: own nav/footer inline, no SiteChrome.
// Guided FindleGPT floating bot still runs here (Sam, Dec 3: all screens).
import FindleGPTWidget from "../components/FindleGPTWidget";
import { PersistentCompareTray } from "../components/CompareTray";
import GuestSavePrompt from "../components/GuestSavePrompt";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}<PersistentCompareTray /><GuestSavePrompt /><FindleGPTWidget /></>;
}
