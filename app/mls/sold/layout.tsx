import type { Metadata } from 'next';

// Batch 1 (Dec 21, 2026): /mls/sold is VOW registered-only. robots.txt
// already disallows it and the API sends X-Robots-Tag noindex, but the
// page itself inherited index,follow from the root layout. This segment
// layout (the page is a client component and cannot export metadata)
// makes the page-level signal noindex,follow too. Sold data stays
// behind sign-in + VOW terms — nothing here exposes it.
export const metadata: Metadata = {
  title: 'Sold homes (registered users) | Findle',
  robots: { index: false, follow: true },
  alternates: { canonical: 'https://www.findle.global/mls/sold' },
};

export default function SoldLayout({ children }: { children: React.ReactNode }) {
  return children;
}
