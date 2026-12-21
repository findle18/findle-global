import type { Metadata } from "next";
import Link from "next/link";

// SEO Phase 1: 404s are noindex,follow (no conflicting robots).
export const metadata: Metadata = { robots: { index: false, follow: true } };
import SiteChrome from "./components/SiteChrome";
import "./fw-app.css";

// SEO Phase 1a (2026-11-07): branded 404. Renders inside the root layout,
// so it wraps itself in SiteChrome (navbar + chat) to carry the same
// identity as the rest of the site, and points visitors back to the two
// places that matter.
export default function NotFound() {
  return (
    <div className="fw-app">
    <SiteChrome>
    <main className="min-h-[70vh] bg-[#060D36] text-[#FFFFFF] flex items-center">
      <div className="max-w-2xl mx-auto px-6 py-16 text-center">
        <p className="text-[11px] tracking-[0.3em] uppercase text-[#FFFFFF] mb-4">
          Findle Global
        </p>
        <h1 className="font-serif text-4xl sm:text-5xl font-bold leading-tight mb-4">
          This page isn&apos;t on the map yet.
        </h1>
        <p className="text-[16px] text-[#D9D9D9] leading-relaxed mb-8">
          The address you followed doesn&apos;t match a project or page on
          Findle. The listing may have moved, or the link may be out of date.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link
            href="/"
            className="rounded-full bg-[#151C67] px-6 py-3 text-[14px] font-bold text-white hover:bg-[#060D36] transition-colors"
          >
            Back to home
          </Link>
          <Link
            href="/directory"
            className="rounded-full border border-[#466BA4] px-6 py-3 text-[14px] font-bold text-[#FFFFFF] hover:bg-[#151C67] hover:text-white transition-colors"
          >
            Browse all projects
          </Link>
        </div>
      </div>
    </main>
    </SiteChrome>
    </div>
  );
}
