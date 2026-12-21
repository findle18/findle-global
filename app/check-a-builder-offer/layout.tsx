import type { Metadata } from 'next';
import { Suspense } from 'react';

// /check-a-builder-offer is a parameterised tool view (?doc=…, ?project=…)
// — one of infinitely many offer checks — so it is kept out of search
// with noindex, and the canonical points at the bare route (same pattern
// as /compare). The bare route renders the upload-first tool.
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
  robots: { index: false, follow: true },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <Suspense>{children}</Suspense>;
}
