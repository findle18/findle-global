import Link from 'next/link';
import type { Metadata } from 'next';
import { fetchPublishedPosts, formatBlogDate, readingTime, TOPIC_LABELS } from '../../lib/blog';

// The Findle Journal index (Journal redesign, Phase 1, 2026-12-01):
// white page, "The Findle Journal" in sentence case, the latest post
// featured, then a responsive fw-card grid (3 / 2 / 1 columns).
// force-dynamic so a post published by the daily job appears without a
// redeploy (same pattern as the sitemap fix of 2026-11-22).
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'The Findle Journal | Findle',
  description: 'Market notes, strategy, and local insight for buyers, investors, and developers.',
  alternates: {
    canonical: 'https://www.findle.global/blogs',
  },
};

// Category filter chips (design-spec.md). These are the only four;
// a post whose category has no chip stays visible under All.
const FILTER_CHIPS = ['Buyer Guide', 'Market Note', 'Market Roundup', 'Project Spotlight'] as const;

interface IndexPost {
  title: string;
  description: string;
  category: string;
  readTime: string;
  date: string;
  /** ISO date used for the single merged newest-first sort. */
  dateISO: string;
  href: string;
}

// Legacy static posts (/blogs/is-pre-construction-worth-it-2026..3) — out of scope for the Phase 1
// redesign, but the index still links to them. NOTE: blog-3's category
// is 'Financing Guide', which has no filter chip; it stays visible
// under All. Its category is NOT remapped — that is a content decision
// for the team, flagged in the Phase 1 preview pack.
const LEGACY_POSTS: IndexPost[] = [
  {
    title: 'Is Buying Pre-Construction Worth It in 2026?',
    description:
      'A practical look at the old assumptions, the new rebate, and why the math is changing for buyers in Toronto and beyond.',
    category: 'Market Note',
    readTime: '6 min read',
    date: 'August 14, 2026',
    dateISO: '2026-08-14',
    href: '/blogs/is-pre-construction-worth-it-2026',
  },
  {
    title: 'Best Cities in Ontario for Real Estate Investment (2026)',
    description:
      'The 2026 data-backed ranking of the best Ontario cities to invest in real estate — Ottawa, Hamilton, London, KW & Windsor — analyzed by cash flow, appreciation & risk.',
    category: 'Market Note',
    readTime: '10 min read',
    date: 'August 18, 2026',
    dateISO: '2026-08-18',
    href: '/blogs/best-cities-in-ontario-for-real-estate-investment-2026',
  },
  {
    title: 'How to Qualify for a Pre Construction Property Loan in Canada (2026)',
    description:
      'A practical guide to qualifying for a pre construction property loan in Canada, including tips for first-time buyers, investors, and those with less-than-perfect credit.',
    category: 'Financing Guide',
    readTime: '8 min read',
    date: 'August 20, 2026',
    dateISO: '2026-08-20',
    href: '/blogs/how-to-qualify-for-a-preconstruction-property-loan-in-canada-2026',
  },
];

function PostCard({ post, featured }: { post: IndexPost; featured?: boolean }) {
  return (
    <Link
      href={post.href}
      className={`journal-card-link${featured ? ' journal-featured' : ''}`}
    >
      <article className="fw-card fw-glass journal-card">
        <div className="fw-mono">{post.category}</div>
        <h2>{post.title}</h2>
        <p className="journal-excerpt">{post.description}</p>
        <div className="journal-meta">
          <span>
            {post.date} · {post.readTime}
          </span>
        </div>
      </article>
    </Link>
  );
}

interface PageProps {
  searchParams: Promise<{ category?: string }>;
}

export default async function BlogIndexPage({ searchParams }: PageProps) {
  const { category } = await searchParams;
  const activeCategory = FILTER_CHIPS.includes(category as (typeof FILTER_CHIPS)[number])
    ? (category as string)
    : 'All';

  const dynamicPosts = await fetchPublishedPosts();
  // Sort-bug fix (2026-12-01): the index used to concatenate the
  // dynamic posts (newest first) with the legacy posts in array order
  // (Aug 14, 18, 20 — ascending). One merged date-descending sort now
  // orders everything: …Nov 24, Aug 20, Aug 18, Aug 14.
  const allPosts: IndexPost[] = [
    ...dynamicPosts.map((post) => ({
      title: post.title,
      description: post.description,
      category: TOPIC_LABELS[post.topic],
      readTime: readingTime(post.body_md),
      date: formatBlogDate(post.published_at),
      dateISO: (post.published_at ?? post.created_at).slice(0, 10),
      href: `/blogs/${post.slug}`,
    })),
    ...LEGACY_POSTS,
  ].sort((a, b) => (a.dateISO < b.dateISO ? 1 : a.dateISO > b.dateISO ? -1 : 0));

  const filtered =
    activeCategory === 'All' ? allPosts : allPosts.filter((p) => p.category === activeCategory);
  const [featured, ...rest] = filtered;

  return (
    <main className="journal-page">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
        '@context': 'https://schema.org', '@type': 'CollectionPage',
        name: 'The Findle Journal | Findle', url: 'https://www.findle.global/blogs',
        description: 'Market notes, strategy, and local insight for buyers, investors, and developers.',
      }) }} />
      <div className="fw-wrap">
        <div className="journal-title-block">
          <div className="fw-grid-bg" aria-hidden="true" />
          <div style={{ position: 'relative' }}>
            <span className="fw-mono">
              <span className="fw-dot" />
              Findle Global
            </span>
            <h1 className="journal-h1">The Findle Journal</h1>
            <p className="journal-intro">
              Market notes, strategy, and local insight for buyers, investors, and developers.
            </p>
          </div>
        </div>

        <nav className="journal-chips" aria-label="Filter posts by category">
          <Link
            href="/blogs"
            className={`journal-chip${activeCategory === 'All' ? ' on' : ''}`}
            aria-current={activeCategory === 'All' ? 'page' : undefined}
          >
            All
          </Link>
          {FILTER_CHIPS.map((chip) => (
            <Link
              key={chip}
              href={`/blogs?category=${encodeURIComponent(chip)}`}
              className={`journal-chip${activeCategory === chip ? ' on' : ''}`}
              aria-current={activeCategory === chip ? 'page' : undefined}
            >
              {chip}
            </Link>
          ))}
        </nav>

        {featured ? (
          <section className="journal-grid" aria-label="Journal posts">
            <PostCard post={featured} featured />
            {rest.map((post) => (
              <PostCard key={post.href} post={post} />
            ))}
          </section>
        ) : (
          <p className="journal-intro">No posts in this category yet.</p>
        )}
      </div>
    </main>
  );
}
