import type { Metadata } from "next";

// F04: /tools/deposit-schedule is a client component, so its metadata
// lives in this server layout instead of inheriting the homepage title.
export const metadata: Metadata = {
  title: "Pre-Construction Deposit Schedule Builder | Findle",
  description:
    "Build a dated, dollar-by-dollar deposit schedule from your price and the builder's milestones. Try the $1M worked example, then check it against your agreement.",
  alternates: {
    canonical: "https://www.findle.global/tools/deposit-schedule",
  },
  // D4: twitter block carried explicitly — a child twitter object replaces
  // the root's wholesale, so the dynamic OG image is the twitter:image too
  // (otherwise it stays og-share.jpg). Static image, so the bare path.
  twitter: {
    card: "summary_large_image",
    title: "Pre-Construction Deposit Schedule Builder | Findle",
    description:
      "Build a dated, dollar-by-dollar deposit schedule from your price and the builder's milestones. Try the $1M worked example, then check it against your agreement.",
    images: ["/tools/deposit-schedule/opengraph-image"],
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
