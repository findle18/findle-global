import type { Metadata } from "next";

// Phase D (§19): /compare is a client component, so its metadata lives
// here (same pattern as app/ask/layout.tsx; per the Next.js metadata
// guide, a static metadata export from a layout file applies to the
// route even when the page itself is a client component).
//
// /compare is usually a parameterised view (?ids=...); those variants
// canonicalise to the bare route, which is index,follow from the root
// layout (Sam, Dec 21, 2026 — index everything).
//
// Futuristic White: minimal pass-through layout — the page renders its
// own Futuristic nav and footer inline and must not inherit the shared
// SiteChrome dark navbar (same pattern as app/directory/layout.tsx).
export const metadata: Metadata = {
  title: "Compare pre-construction projects | Findle",
  description:
    "Compare 2–3 pre-construction projects side by side — price basis, deposits, occupancy, assignment and development charges, with unknowns shown, never guessed.",
  alternates: {
    canonical: "https://www.findle.global/compare",
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
