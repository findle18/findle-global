import type { Metadata } from "next";
import type { ReactNode } from "react";

// /agents/leaderboard is a client component; metadata lives here.
// Public page: index,follow from the root layout (Dec 21, 2026).
export const metadata: Metadata = {
  title: "Most Helpful Findle Agents | Findle",
  description:
    "Findle agents ranked by contribution — posts, likes received and followers. Nothing here is bought.",
  alternates: { canonical: "https://www.findle.global/agents/leaderboard" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
