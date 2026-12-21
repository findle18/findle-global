import type { Metadata } from "next";
import type { ReactNode } from "react";

// Private client portal: noindex override of the root index,follow
// default (Dec 21, 2026). The page itself is a client component.
export const metadata: Metadata = {
  title: "My Portal | Findle",
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
