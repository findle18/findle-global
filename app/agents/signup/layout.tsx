import type { Metadata } from "next";
import type { ReactNode } from "react";

// /agents/signup is a client component; metadata lives here. Public
// page: index,follow from the root layout (Dec 21, 2026).
export const metadata: Metadata = {
  title: "Agent Signup — Join Findle as an Agent | Findle",
  description:
    "Request a Findle agent profile and help pre-construction buyers across Canada with prices, deposits and launch access.",
  alternates: { canonical: "https://www.findle.global/agents/signup" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
