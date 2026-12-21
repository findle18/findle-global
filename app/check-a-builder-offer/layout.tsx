import type { Metadata } from 'next';
import { Suspense } from 'react';

// /check-a-builder-offer parameterised views (?doc=…, ?project=…)
// canonicalise to the bare route, which is index,follow from the root
// layout (Sam, Dec 21, 2026 — index everything).
//
// Futuristic White: minimal pass-through layout — the page renders its
// own Futuristic nav and footer inline and must not inherit the shared
// SiteChrome dark navbar. The Suspense boundary stays: the client shell
// reads ?doc= / ?project= via useSearchParams.
export const metadata: Metadata = {
  title: 'Check a builder offer | Findle',
  description:
    'Upload your builder offer sheet and ask what is included, what you owe first, and what to get confirmed in writing — with the exact wording from your sheet.',
  alternates: {
    canonical: 'https://www.findle.global/check-a-builder-offer',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <Suspense>{children}</Suspense>;
}
