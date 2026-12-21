import type { Metadata } from "next";
import type { ReactNode } from "react";

// Private/personal surface: noindex override of the root
// index,follow default (Dec 21, 2026).
export const metadata: Metadata = {
  title: "Reservation Checklist | Findle",
  robots: { index: false, follow: false },
};
import "../fw-app.css";

// Futuristic White app batch (2026-12-03): styling-only wrapper.
export default function Layout({ children }: { children: ReactNode }) {
  return <div className="fw-app">{children}</div>;
}
