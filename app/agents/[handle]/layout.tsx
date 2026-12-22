import type { Metadata } from "next";
import type { ReactNode } from "react";

// Agent public profiles are client components; metadata lives here.
// Index,follow from the root layout (Dec 21, 2026) with a self
// canonical per handle. Title stays generic — the profile's display
// name is client-fetched and is never guessed from the handle.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>;
}): Promise<Metadata> {
  const { handle } = await params;
  const emptyProfile = ['janvi-sikarvar', 'sneha-jagad'].includes(handle.toLowerCase());
  return {
    ...(emptyProfile ? { robots: { index: false, follow: true } } : {}),
    title: "Agent Profile | Findle",
    description:
      "A Findle agent profile — posts, followers and help with pre-construction homes across Canada.",
    alternates: {
      canonical: `https://www.findle.global/agents/${encodeURIComponent(handle.toLowerCase())}`,
    },
  };
}

export default function Layout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
