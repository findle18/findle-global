import type { Metadata } from "next";
import type { ReactNode } from "react";
import { createClient } from "@supabase/supabase-js";
import { evaluateAgentProfileIndexing } from "../../../lib/indexing-eligibility";

// Agent public profiles are client components; metadata lives here.
// Indexing is decided by the centralized evaluateAgentProfileIndexing
// (lib/indexing-eligibility.ts) — the SAME function the sitemap uses,
// so metadata and sitemap can never disagree (Dec 24, 2026 GSC
// "Excluded by 'noindex' tag" warning: two empty profiles were
// hardcoded noindex here yet still sitemap-listed). Complete active
// profiles are index,follow with a self canonical and a real-name
// title; empty shells are noindex,follow until completed in Studio.
// A database read failure never noindexes a legitimate profile —
// it falls back to the root index,follow default.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>;
}): Promise<Metadata> {
  const { handle } = await params;
  const clean = handle.toLowerCase();
  let profile: Record<string, string | null> | null = null;
  let readFailed = false;
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-anon-key",
    );
    const { data, error } = await supabase
      .from("agent_profiles")
      .select("handle, display_name, brokerage, bio, tagline, avatar_url, status")
      .eq("handle", clean)
      .maybeSingle();
    if (error) readFailed = true;
    else profile = data;
  } catch {
    readFailed = true;
  }
  const decision = readFailed
    ? { indexable: true, inSitemap: true, reason: "profile read failed; root default" }
    : evaluateAgentProfileIndexing(profile);
  const name = (profile?.display_name || "").trim();
  const brokerage = (profile?.brokerage || "").trim();
  return {
    ...(decision.indexable ? {} : { robots: { index: false, follow: true } }),
    title: name ? `${name} — Findle Agent Profile | Findle` : "Agent Profile | Findle",
    description: name
      ? `${name}${brokerage ? `, ${brokerage}` : ""} on Findle — posts, followers and help with pre-construction homes across Canada.`
      : "A Findle agent profile — posts, followers and help with pre-construction homes across Canada.",
    alternates: {
      canonical: `https://www.findle.global/agents/${encodeURIComponent(clean)}`,
    },
  };
}

export default function Layout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
