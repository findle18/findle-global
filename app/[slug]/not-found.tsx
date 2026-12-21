import type { Metadata } from "next";
import Link from "next/link";

// Batch 1 (Dec 21, 2026): unknown legacy root slugs throw notFound()
// in page.tsx; this segment boundary renders the branded 404 in the
// initial HTML (the root not-found streamed as an error shell with
// duplicate robots and no H1). Metadata export (Dec 21, 2026): the
// root layout now defaults to explicit index,follow, so this segment
// 404 overrides it with noindex,follow — Next replaces the robots
// field on merge, keeping a single robots tag (same pattern as
// app/not-found.tsx).
export const metadata: Metadata = { robots: { index: false, follow: true } };

export default function LegacySlugNotFound() {
  return (
    <main style={{ minHeight: "70vh", background: "#060D36", color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ maxWidth: 640, textAlign: "center" }}>
        <p style={{ fontSize: 11, letterSpacing: "0.3em", textTransform: "uppercase", marginBottom: 16 }}>Findle Global</p>
        <h1 style={{ fontSize: 40, lineHeight: 1.1, margin: "0 0 16px" }}>This page isn&apos;t on the map yet.</h1>
        <p style={{ fontSize: 16, color: "#D9D9D9", lineHeight: 1.6, marginBottom: 32 }}>
          The address you followed doesn&apos;t match a project or page on Findle. The listing may have moved, or the link may be out of date.
        </p>
        <p>
          <Link href="/" style={{ color: "#FFFFFF", fontWeight: 700, marginRight: 16 }}>Back to home</Link>
          <Link href="/directory" style={{ color: "#FFFFFF", fontWeight: 700 }}>Browse all projects</Link>
        </p>
      </div>
    </main>
  );
}
