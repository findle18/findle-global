import type { Metadata } from "next";

// Phase D (§19): /compare is a client component, so its metadata lives
// here (same pattern as app/ask/layout.tsx; per the Next.js metadata
// guide, a static metadata export from a layout file applies to the
// route even when the page itself is a client component).
//
// /compare is always a parameterised view (?ids=...) — one of infinitely
// many combinations, like the detailed comparison tool — so it is kept
// out of search with noindex, and the canonical points at the bare
// route. The bare /compare URL renders an empty state and is not a
// content page; it is not in the sitemap.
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
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
