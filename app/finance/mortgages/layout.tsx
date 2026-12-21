import type { Metadata } from "next";

// The parent /finance layout provides site chrome; this layout is a
// passthrough carrying only the page metadata. Copy is introduction-only
// (Dec 7, 2026 REMIC audit): no rate quote, no commitment, no lender
// shopping claim by Findle.
const TITLE = "Pre-Construction Mortgages in Ontario | Findle";
const DESCRIPTION =
  "Mortgage introductions for Ontario buyers with Nidhi Sharma, Mortgage Agent Level 2, Mortgage Alliance (FSRA Brokerage Licence #10530). Request an introduction — no rate quote, no commitment.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: {
    canonical: "https://www.findle.global/finance/mortgages",
  },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: "https://www.findle.global/finance/mortgages",
    type: "website",
    siteName: "Findle Global",
  },
  twitter: {
    card: "summary",
    title: TITLE,
    description: DESCRIPTION,
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
