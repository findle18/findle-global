import type { ReactNode } from "react";
import "../fw-app.css";

// Futuristic White app batch (2026-12-03): styling-only wrapper.
export default function Layout({ children }: { children: ReactNode }) {
  return <div className="fw-app">{children}</div>;
}
