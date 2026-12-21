import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import BlogArticle from '../components/BlogArticle';
import {
  fetchPostBySlug,
  fetchPublishedPosts,
  postMetadata,
} from '../../../lib/blog';

// Data-driven Findle Journal post (Journal redesign, Phase 1,
// 2026-12-01). Rows live in public.blog_posts and are written by
// daily_blog.py from verified Findle data only; RLS returns published
// rows only, so a draft slug 404s here exactly like a missing one.
// force-dynamic: a post published by the daily job appears without a
// redeploy (same pattern as the sitemap fix of 2026-11-22).
// Article rendering lives in ../components/BlogArticle so the private
// preview (app/blogs/preview/[slug]) renders the identical post.
export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await fetchPostBySlug(slug);
  // Missing/draft post 404s: override the root index,follow default.
  if (!post) return { title: 'Page not found | Findle', robots: { index: false, follow: true } };
  return postMetadata(post);
}

export default async function BlogPostPage({ params }: PageProps) {
  const { slug } = await params;
  const post = await fetchPostBySlug(slug);
  if (!post) notFound();

  // Related posts: same topic first, then newest, excluding the current
  // post, published only.
  const allPosts = await fetchPublishedPosts();
  const others = allPosts.filter((p) => p.slug !== post.slug);
  const related = [
    ...others.filter((p) => p.topic === post.topic),
    ...others.filter((p) => p.topic !== post.topic),
  ].slice(0, 3);

  return <BlogArticle post={post} related={related} />;
}
