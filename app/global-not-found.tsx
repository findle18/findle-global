import type { Metadata } from "next";

// Batch 1 (Dec 21, 2026): unmatched URLs previously got Next's default
// error shell (duplicate robots tags, no H1, no lang). This global 404
// is self-contained (bypasses root layout): one robots tag, one H1,
// lang="en". Branded copy mirrors app/not-found.tsx.
export const metadata: Metadata = {
  title: "Page not found | Findle",
  description: "The address you followed doesn't match a project or page on Findle.",
  // No robots export: Next injects a single noindex on 404s; exporting
  // one here produced duplicate robots tags in the served HTML.
};

export default function GlobalNotFound() {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#060D36", color: "#FFFFFF" }}>
        <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, boxSizing: "border-box" }}>
          <div style={{ maxWidth: 640, textAlign: "center" }}>
            <p style={{ fontSize: 11, letterSpacing: "0.3em", textTransform: "uppercase", marginBottom: 16 }}>Findle Global</p>
            <h1 style={{ fontSize: 40, lineHeight: 1.1, margin: "0 0 16px" }}>This page isn&apos;t on the map yet.</h1>
            <p style={{ fontSize: 16, color: "#D9D9D9", lineHeight: 1.6, marginBottom: 32 }}>
              The address you followed doesn&apos;t match a project or page on Findle. The listing may have moved, or the link may be out of date.
            </p>
            <p>
              <a href="/" style={{ color: "#FFFFFF", fontWeight: 700, marginRight: 16 }}>Back to home</a>
              <a href="/directory" style={{ color: "#FFFFFF", fontWeight: 700 }}>Browse all projects</a>
            </p>
          </div>
        </main>
      </body>
    </html>
  );
}
