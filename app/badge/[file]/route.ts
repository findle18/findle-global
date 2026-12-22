// GET /badge/{slug}.svg — "View on Findle" badge for builders to embed
// (SEO round 4 Phase 6). 404 for unknown/invalid slugs so badges never
// point at projects that do not exist.
import { supabase } from '../../../lib/supabase';
import { badgeSvg, isValidBadgeSlug } from '../../../lib/builder-badge';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!file.endsWith('.svg')) return new Response('Not found', { status: 404 });
  const slug = file.slice(0, -4);
  if (!isValidBadgeSlug(slug)) return new Response('Not found', { status: 404 });
  const { data, error } = await supabase
    .from('c21_portal_listings')
    .select('title')
    .eq('slug', slug)
    .single();
  if (error || !data) return new Response('Not found', { status: 404 });
  return new Response(badgeSvg(String((data as { title?: string }).title || '')), {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400, s-maxage=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
