import type { Metadata } from "next";

// /list-rental is a real content page (the footer "List a rental" link
// lands here), so it stays indexable with a canonical. Futuristic
// White: minimal pass-through layout — the page renders its own
// Futuristic nav and footer inline and must not inherit the shared
// SiteChrome dark navbar (same pattern as app/compare/layout.tsx).
export const metadata: Metadata = {
  title: "List a rental | Findle",
  description:
    "Rental listings are not live on Findle yet. Talk to Sales about a rental, or ask to be notified when rental listings open.",
  alternates: {
    canonical: "https://www.findle.global/list-rental",
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
