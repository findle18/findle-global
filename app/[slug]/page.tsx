import { notFound, permanentRedirect } from 'next/navigation';
import { supabase } from '../../lib/supabase';

// SEO Phase 1 (Dec 20, 2026): legacy root project URLs
// (e.g. /carbon-condos-toronto) 308 to /projects/<slug> when the slug
// exists; unknown slugs fall through to the branded 404.
// Batch 1: dynamic so unknown slugs render the branded 404 in the
// initial HTML instead of a streamed error shell.
export const dynamic = 'force-dynamic';

export default async function LegacyProjectSlug({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { data } = await supabase.from('c21_portal_listings').select('slug').eq('slug', slug).maybeSingle();
  if (data?.slug) permanentRedirect(`/projects/${data.slug}`);
  notFound();
}
