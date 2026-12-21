import type { ReactNode } from 'react';
import Link from 'next/link';
import ShareButton from '../../components/ShareButton';
import {
  parseMarkdownBlocks,
  detectBodyH1,
  extractNextStep,
  blockText,
  formatBlogDate,
  readingTime,
  TOPIC_LABELS,
  type BlogBlock,
  type BlogPost,
  type InlineSegment,
} from '../../../lib/blog';

// Shared article rendering for the Findle Journal (Phase 2, 2026-12-01).
// The live post page (app/blogs/[slug]/page.tsx) and the private preview
// (app/blogs/preview/[slug]/page.tsx) render through this component, so
// the preview is pixel-for-pixel the post a reader will see.
//
// JSON-LD: Phase 2 (Drive) posts carry ready-made blocks (BlogPosting,
// FAQPage, ...) in post.jsonLd and those render VERBATIM, unchanged.
// Every other post gets the generated Article block, byte-identical to
// the Phase 1 template (verified against the A1 baseline).

function renderSegments(segments: InlineSegment[]): ReactNode {
  return segments.map((seg, i) => {
    if (seg.href) {
      const cls = 'text-[#0E7490] underline decoration-[#0E7490]/40 underline-offset-4 hover:decoration-[#0E7490]';
      // A bold/italic link keeps its weight inside the anchor.
      const inner = seg.bold ? (
        <strong className="text-[#0B1533]">{seg.text}</strong>
      ) : seg.italic ? (
        <em>{seg.text}</em>
      ) : (
        seg.text
      );
      return seg.href.startsWith('/') ? (
        <Link key={i} href={seg.href} className={cls}>
          {inner}
        </Link>
      ) : (
        <a key={i} href={seg.href} className={cls} rel="noopener" target="_blank">
          {inner}
        </a>
      );
    }
    if (seg.bold) {
      return (
        <strong key={i} className="text-[#0B1533]">
          {seg.text}
        </strong>
      );
    }
    if (seg.italic) {
      return <em key={i}>{seg.text}</em>;
    }
    return <span key={i}>{seg.text}</span>;
  });
}

function renderBlock(block: BlogBlock, key: number): ReactNode {
  if (block.type === 'h2') {
    return <h2 key={key}>{renderSegments(block.segments)}</h2>;
  }
  if (block.type === 'h3') {
    return <h3 key={key}>{renderSegments(block.segments)}</h3>;
  }
  if (block.type === 'ul') {
    return (
      <ul key={key}>
        {block.items.map((item, j) => (
          <li key={j}>{renderSegments(item)}</li>
        ))}
      </ul>
    );
  }
  if (block.type === 'ol') {
    return (
      <ol key={key}>
        {block.items.map((item, j) => (
          <li key={j}>{renderSegments(item)}</li>
        ))}
      </ol>
    );
  }
  if (block.type === 'blockquote') {
    return (
      <blockquote key={key}>
        {block.lines.map((line, j) => (
          <p key={j}>{renderSegments(line)}</p>
        ))}
      </blockquote>
    );
  }
  if (block.type === 'table') {
    return (
      <div key={key} className="journal-table-wrap">
        <table>
          <thead>
            <tr>
              {block.headers.map((cell, j) => (
                <th key={j}>{renderSegments(cell)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, r) => (
              <tr key={r}>
                {row.map((cell, j) => (
                  <td key={j}>{renderSegments(cell)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (block.type === 'hr') {
    return <hr key={key} />;
  }
  return (
    <p key={key} className="mb-5 leading-relaxed">
      {renderSegments(block.segments)}
    </p>
  );
}

export default function BlogArticle({ post, related }: { post: BlogPost; related: BlogPost[] }) {
  const url = `https://www.findle.global/blogs/${post.slug}`;
  const blocks = parseMarkdownBlocks(post.body_md);

  // A "# " H1 in body content is a content error (see lib/blog.ts): it
  // is never demoted to a heading. Flag it server-side; the line renders
  // as plain paragraph text. Existing daily posts have none.
  const h1Lines = detectBodyH1(post.body_md);
  if (h1Lines.length > 0) {
    console.warn(
      `[blogs/${post.slug}] body_md contains H1 line(s) at line(s) ${h1Lines.join(', ')} — content error, rendered as plain text.`,
    );
  }

  // The article's own "Next step" call to action, when it has one
  // (existing daily posts have none — nothing is invented here).
  const { main, nextStep } = extractNextStep(blocks);
  const nextStepHeading =
    nextStep && nextStep[0]?.type === 'h2' ? blockText(nextStep[0]) : null;
  const nextStepBody = nextStepHeading ? nextStep!.slice(1) : nextStep;

  // Short answer callout: the first paragraph, as before.
  const first = main[0];
  const lede = first?.type === 'p' ? first : null;
  const rest = lede ? main.slice(1) : main;

  const publishedLabel = formatBlogDate(post.published_at);
  const verifiedLabel = formatBlogDate(post.verified_on);
  const category = TOPIC_LABELS[post.topic];

  return (
    <main className="journal-page">
      {post.jsonLd && post.jsonLd.length > 0 ? (
        // Phase 2 ready-made JSON-LD, verbatim (one <script> per block).
        post.jsonLd.map((raw, i) => (
          <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: raw }} />
        ))
      ) : (
        // Article JSON-LD — UNCHANGED from the pre-redesign template
        // (byte-identical output verified against the baseline preview).
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'Article',
              headline: post.title,
              description: post.description,
              author: { '@type': 'Organization', name: 'Findle', url: 'https://www.findle.global/' },
              publisher: {
                '@type': 'Organization',
                name: 'Findle',
                url: 'https://www.findle.global/',
                logo: { '@type': 'ImageObject', url: 'https://www.findle.global/findle.png' },
              },
              datePublished: post.published_at,
              dateModified: post.published_at,
              mainEntityOfPage: url,
            }),
          }}
        />
      )}

      <div className="fw-wrap">
        <div className="journal-article">
          <nav className="journal-crumb" aria-label="Breadcrumb">
            <Link href="/blogs">Journal</Link>
            {' › '}
            <Link href={`/blogs?category=${encodeURIComponent(category)}`}>{category}</Link>
          </nav>

          <div className="fw-mono">
            {category}
            {publishedLabel && ` · ${publishedLabel}`}
          </div>
          <h1 className="journal-h1">{post.title}</h1>
          <p className="journal-byline">
            By Findle
            {publishedLabel && ` · Published ${publishedLabel}`} · {readingTime(post.body_md)}
          </p>
          <div className="mt-6">
            <ShareButton
              title={`${post.title} — The Findle Journal`}
              text={`Read “${post.title}” on the Findle Journal.`}
              label="↗ Share this article"
            />
          </div>

          {lede && (
            <section className="fw-card fw-glass short-answer" aria-label="Short answer">
              <p className="fw-mono" style={{ marginBottom: 12 }}>
                Short answer
              </p>
              <p>{renderSegments(lede.segments)}</p>
            </section>
          )}

          <div>{rest.map((block, i) => renderBlock(block, i))}</div>

          {nextStep && nextStepBody && (
            <aside className="fw-card fw-glass journal-next-step" aria-label="Next step">
              {nextStepHeading && <h3>{nextStepHeading}</h3>}
              {nextStepBody.map((block, i) => renderBlock(block, i))}
            </aside>
          )}

          <section className="journal-sources" aria-label="Sources and verification">
            <h2>Sources &amp; verification</h2>
            {verifiedLabel && (
              <p>
                <strong>Facts checked:</strong> {verifiedLabel}. Project facts come from builder
                sources as recorded on Findle; prices and availability change and should be confirmed
                with the builder before an offer.
              </p>
            )}
            {post.sources.map((src, i) => (
              <p key={i}>
                <strong>{src.label}:</strong> {src.detail}
              </p>
            ))}
            <p>
              This post is educational. It is not personalized financial, tax, or legal advice. —
              Findle
            </p>
          </section>
        </div>

        {related.length > 0 && (
          <section className="journal-related" aria-label="Related posts">
            <h2>Related posts</h2>
            <div className="journal-grid">
              {related.map((rel) => (
                <Link key={rel.slug} href={`/blogs/${rel.slug}`} className="journal-card-link">
                  <article className="fw-card fw-glass journal-card">
                    <div className="fw-mono">{TOPIC_LABELS[rel.topic]}</div>
                    <h3>{rel.title}</h3>
                    <p className="journal-excerpt">{rel.description}</p>
                    <div className="journal-meta">
                      <span>
                        {formatBlogDate(rel.published_at)} · {readingTime(rel.body_md)}
                      </span>
                    </div>
                  </article>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
