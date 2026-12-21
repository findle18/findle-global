import type { ReactNode } from "react";
import "../fw-app.css";

// Futuristic White app batch (2026-12-03): .fw-app override layer
// recolours the navy inputs/text. No chrome is added: these pages
// render bare today and stay bare.
export default function ProvidersLayout({ children }: { children: ReactNode }) {
  return <div className="fw-app min-h-screen">{children}</div>;
}
