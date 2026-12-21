import type { Metadata } from "next";
import type { ReactNode } from "react";

// Private agent surface: noindex override of the root index,follow
// default and the /agents hub canonical (Dec 21, 2026).
export const metadata: Metadata = {
  title: "Mentions | Findle",
  robots: { index: false, follow: false },
  alternates: { canonical: "https://www.findle.global/agents/mentions" },
};

export default function Layout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
