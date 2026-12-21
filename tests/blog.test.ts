// The Findle Journal — data-driven posts (2026-11-24).
// Covers the pure rules in lib/blog.ts that the daily generator and the
// render side share: the SEO caps Sam set as a standing rule (title ≤60,
// description ≤155, self-canonical, one H1 — the H1/canonical live in the
// page components), the markdown subset parser daily_blog.py emits, and
// the date/reading-time formatting. DB access itself is exercised by the
// db-integrity suite against the live project.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BLOG_TITLE_SUFFIX,
  HEADLINE_MAX,
  SEO_DESCRIPTION_MAX,
  SEO_TITLE_MAX,
  TOPIC_LABELS,
  blockText,
  clampDescription,
  detectBodyH1,
  fitHeadline,
  extractNextStep,
  formatBlogDate,
  ledeBlock,
  parseInline,
  parseMarkdownBlocks,
  postMetadata,
  readingTime,
  seoTitle,
  slugify,
  toBlogPost,
  type BlogPost,
} from '../lib/blog';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

describe('SEO caps', () => {
  it('the suffix math keeps a max-length headline inside the title cap', () => {
    const headline = 'x'.repeat(HEADLINE_MAX);
    expect(seoTitle(headline).length).toBe(SEO_TITLE_MAX);
    expect(seoTitle(headline).endsWith(BLOG_TITLE_SUFFIX)).toBe(true);
  });

  it('clampDescription trims on a word boundary with an ellipsis', () => {
    const long = 'word '.repeat(60).trim();
    const out = clampDescription(long);
    expect(out.length).toBeLessThanOrEqual(SEO_DESCRIPTION_MAX);
    expect(out.endsWith('…')).toBe(true);
    expect(out).not.toMatch(/\s…$/);
  });

  it('clampDescription leaves short text untouched', () => {
    expect(clampDescription('Short and plain.')).toBe('Short and plain.');
  });

  it('fitHeadline drops a trailing date suffix before shortening', () => {
    // The Dec 21 cut-off title: "(December 2026)" must go whole, never "(De".
    expect(fitHeadline('Toronto Pre-Con: 8 More New Projects (December 2026)', 40)).toBe(
      'Toronto Pre-Con: 8 More New Projects',
    );
  });

  it('fitHeadline never cuts mid-word and leaves no dangling parenthesis', () => {
    const out = fitHeadline('A Very Long Headline About Pre-Construction (December 2026) Launches', 40);
    expect(out.length).toBeLessThanOrEqual(40);
    expect(out).not.toContain('(');
    expect('A Very Long Headline About Pre-Construction (December 2026) Launches').toContain(out);
  });

  it('a year slug tail is not an edition — Toronto Dec 2026 title drops date, never mid-word', () => {
    const post = {
      slug: 'toronto-pre-con-8-more-new-projects-december-2026',
      title: 'Toronto Pre-Con: 8 More New Projects (December 2026)',
      description: 'Eight more Toronto projects.',
      published_at: '2026-12-15T09:00:00-05:00',
    } as BlogPost;
    // Headline is 53 chars vs the 51 cap: the "(December 2026)" date
    // suffix drops first (whole), instead of the old "(De · Dec 2026" cut.
    expect(postMetadata(post).title).toBe('Toronto Pre-Con: 8 More New Projects | Findle');
  });

  it('a genuine -2 edition gets the month suffix, date dropped first, no mid-word cut', () => {
    const post = {
      slug: 'toronto-pre-con-8-new-projects-to-know-2',
      title: 'Toronto Pre-Con: 8 More New Projects (December 2026)',
      description: 'Eight more Toronto projects.',
      published_at: '2026-12-15T09:00:00-05:00',
    } as BlogPost;
    const title = postMetadata(post).title as string;
    expect(title).toBe('Toronto Pre-Con: 8 More New Projects · Dec 2026 | Findle');
    expect(title.length).toBeLessThanOrEqual(SEO_TITLE_MAX);
  });
});

describe('slugify', () => {
  it('hyphenates and strips punctuation', () => {
    expect(slugify('Seaton South, Pickering: Now Selling!')).toBe('seaton-south-pickering-now-selling');
    expect(slugify('  HST Rebate — What Buyers Get Back  ')).toBe('hst-rebate-what-buyers-get-back');
  });
});

describe('markdown subset parser', () => {
  const md = [
    'The lede answers the question first, in plain words.',
    '',
    '## What we know',
    '',
    '- **Price:** From $699,990',
    '- Homes of 1,610 to 2,246 sq ft',
    '',
    'See [Seaton South](/projects/seaton-south-pickering) for the full record.',
  ].join('\n');

  it('parses headings, lists and paragraphs in order', () => {
    const blocks = parseMarkdownBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual(['p', 'h2', 'ul', 'p']);
    const list = blocks[2];
    if (list.type !== 'ul') throw new Error('expected a list block');
    expect(list.items).toHaveLength(2);
  });

  it('the lede is the first paragraph (answer-first)', () => {
    const lede = ledeBlock(parseMarkdownBlocks(md));
    expect(lede?.type).toBe('p');
    if (lede?.type === 'p') {
      expect(lede.segments[0].text).toContain('answers the question first');
    }
  });

  it('parses bold and links as inline segments, never raw HTML', () => {
    const segs = parseInline('A **bold** claim and [a link](/projects/x).');
    expect(segs).toEqual([
      { text: 'A ' },
      { text: 'bold', bold: true },
      { text: ' claim and ' },
      { text: 'a link', href: '/projects/x' },
      { text: '.' },
    ]);
  });

  it('parses single-star italics without touching bold spans', () => {
    const segs = parseInline('A *soft* word and **bold** one.');
    expect(segs).toEqual([
      { text: 'A ' },
      { text: 'soft', italic: true },
      { text: ' word and ' },
      { text: 'bold', bold: true },
      { text: ' one.' },
    ]);
  });

  it('parses a bold-wrapped link as one bold link segment (daily project lists)', () => {
    // Dec 1 Toronto roundup lists projects as **[Name](/projects/slug)**.
    const segs = parseInline('**[400 Front Street Condos](/projects/400-front-street-condos-toronto)** — From $500,000');
    expect(segs[0]).toEqual({
      text: '400 Front Street Condos',
      href: '/projects/400-front-street-condos-toronto',
      bold: true,
    });
    expect(segs[1].text).toContain('From $500,000');
    expect(JSON.stringify(segs)).not.toContain('](/projects/');
  });

  it('parses an italic-wrapped link as one italic link segment', () => {
    const segs = parseInline('See *[the guide](/blogs/x)* for more.');
    expect(segs).toEqual([
      { text: 'See ' },
      { text: 'the guide', href: '/blogs/x', italic: true },
      { text: ' for more.' },
    ]);
  });

  it('parses a bold span holding a link plus surrounding words', () => {
    const segs = parseInline('See **[the project](/projects/x) now** — From $500,000.');
    expect(segs[0]).toEqual({ text: 'See ' });
    expect(segs[1]).toEqual({ text: 'the project', href: '/projects/x', bold: true });
    expect(segs[2]).toEqual({ text: ' now', bold: true });
    expect(segs[3].text).toContain('From $500,000');
  });
});

describe('markdown subset parser — Phase 1 extensions', () => {
  it('parses H3, ordered lists, blockquotes and rules in order', () => {
    const md = [
      '### Will the Bank raise rates?',
      '',
      '1. **Stress-test your closing now.**',
      '2. Check your full purchase.',
      '',
      '> Scenarios are illustrative, not a forecast.',
      '',
      '---',
      '',
      'After the rule.',
    ].join('\n');
    const blocks = parseMarkdownBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual(['h3', 'ol', 'blockquote', 'hr', 'p']);
    const ol = blocks[1];
    if (ol.type !== 'ol') throw new Error('expected an ordered list block');
    expect(ol.items).toHaveLength(2);
    expect(ol.items[0][0]).toEqual({ text: 'Stress-test your closing now.', bold: true });
    const quote = blocks[2];
    if (quote.type !== 'blockquote') throw new Error('expected a blockquote block');
    expect(quote.lines).toHaveLength(1);
    expect(blockText(quote)).toContain('illustrative');
  });

  it('parses tables with a header row, separator and empty first header cell', () => {
    const md = [
      '| | Detail |',
      '|---|---|',
      '| Current policy rate | **2.5%** |',
      '| Next decision | December 9, 2026 |',
    ].join('\n');
    const blocks = parseMarkdownBlocks(md);
    expect(blocks).toHaveLength(1);
    const table = blocks[0];
    if (table.type !== 'table') throw new Error('expected a table block');
    expect(table.headers.map((c) => c.map((s) => s.text).join(''))).toEqual(['', 'Detail']);
    expect(table.rows).toHaveLength(2);
    expect(table.rows[0][1][0]).toEqual({ text: '2.5%', bold: true });
    expect(table.rows[1][1].map((s) => s.text).join('')).toBe('December 9, 2026');
  });

  it('a lone pipe line without a separator row stays a paragraph', () => {
    const blocks = parseMarkdownBlocks('| not a table\n\nNext.');
    expect(blocks.map((b) => b.type)).toEqual(['p', 'p']);
  });

  it('detects a "# " H1 in body content but not "## " or "### "', () => {
    expect(detectBodyH1('# Title\n\n## Section\n\n### Sub\n')).toEqual([1]);
    expect(detectBodyH1('## Fine\n\nBody text.\n')).toEqual([]);
  });

  it('renders a "# " line as paragraph text, never as a heading block', () => {
    const blocks = parseMarkdownBlocks('# Oops\n\nBody.');
    expect(blocks.map((b) => b.type)).toEqual(['p', 'p']);
    expect(blockText(blocks[0])).toBe('Oops');
  });

  it('extractNextStep splits out an H2 "Next step" section', () => {
    const blocks = parseMarkdownBlocks('Intro.\n\n## Next step\n\nDo this.\n\n## FAQ\n\nLater.');
    const { main, nextStep } = extractNextStep(blocks);
    expect(nextStep).not.toBeNull();
    expect(blockText(nextStep![0])).toBe('Next step');
    expect(main.map((b) => b.type)).toEqual(['p', 'h2', 'p']);
    expect(blockText(main[1])).toBe('FAQ');
  });

  it('extractNextStep splits out a trailing bold "Next step:" paragraph', () => {
    const blocks = parseMarkdownBlocks('Intro.\n\n**Next step:** Use the [calculator](/tools/x).');
    const { main, nextStep } = extractNextStep(blocks);
    expect(nextStep).toHaveLength(1);
    expect(main).toHaveLength(1);
  });

  it('extractNextStep splits out a mid-article bold "Next step:" paragraph', () => {
    // Post 03 has Sources and a disclaimer AFTER its Next step paragraph.
    const blocks = parseMarkdownBlocks(
      'Intro.\n\n**Next step:** Use the [calculator](/tools/x).\n\n---\n\n**Sources:** [Bank of Canada](https://www.bankofcanada.ca/).',
    );
    const { main, nextStep } = extractNextStep(blocks);
    expect(nextStep).toHaveLength(1);
    expect(blockText(nextStep![0])).toContain('Next step:');
    expect(main.map((b) => b.type)).toEqual(['p', 'hr', 'p']);
  });

  it('extractNextStep returns null when the article has no Next step', () => {
    const blocks = parseMarkdownBlocks('Intro.\n\n## What we know\n\nFacts.');
    expect(extractNextStep(blocks).nextStep).toBeNull();
  });

  it("labels the 'market-note' topic as Market Note (Phase 2 posts)", () => {
    expect(TOPIC_LABELS['market-note']).toBe('Market Note');
  });
});

describe('Phase 2 post metadata', () => {
  const phase2 = {
    id: '00000000-0000-0000-0000-000000000003',
    slug: 'bank-of-canada-rate-decision-pre-construction-closing',
    title: "Bank of Canada's December 9 Rate Decision: What It Means for Your Pre-Construction Closing",
    description: 'The Bank of Canada decides rates on Dec. 9, 2026.',
    body_md: 'Short answer.',
    topic: 'market-note',
    source_project_ids: [],
    sources: [],
    verified_on: '2026-12-01',
    status: 'draft',
    published_at: '2026-12-02T09:00:00-05:00',
    created_at: '2026-12-02T09:00:00-05:00',
    metaTitle: 'Bank of Canada Rate Decision: Impact on Pre-Con Closings',
    ogTitle: 'Bank of Canada Rate Decision: Impact on Pre-Con Closings',
    ogImage: '/images/blog/bank-of-canada-rate-decision-2026.webp',
    ogImageAlt: 'Line chart of the Bank of Canada policy rate in 2026',
  } as BlogPost;

  it('uses meta.json fields verbatim (meta title as-is, no suffix; per-post OG image)', () => {
    const md = postMetadata(phase2);
    expect(md.title).toBe('Bank of Canada Rate Decision: Impact on Pre-Con Closings');
    expect(md.alternates?.canonical).toBe(
      'https://www.findle.global/blogs/bank-of-canada-rate-decision-pre-construction-closing',
    );
    const og = md.openGraph;
    expect(og && typeof og === 'object' && 'title' in og ? og.title : undefined).toBe(
      'Bank of Canada Rate Decision: Impact on Pre-Con Closings',
    );
    const images = og && typeof og === 'object' && 'images' in og ? (og.images as unknown[]) : [];
    expect(images).toHaveLength(1);
    expect(images[0]).toMatchObject({
      url: '/images/blog/bank-of-canada-rate-decision-2026.webp',
      width: 1200,
      height: 630,
    });
  });

  it('falls back to Phase 1 behaviour for daily posts without Phase 2 fields', () => {
    const daily = { ...phase2, metaTitle: undefined, ogTitle: undefined, ogImage: undefined } as BlogPost;
    const md = postMetadata(daily);
    expect(md.title).toBe(seoTitle(daily.title));
    const og = md.openGraph;
    const images = og && typeof og === 'object' && 'images' in og ? (og.images as unknown[]) : [];
    expect(images[0]).toMatchObject({ url: '/og-share.jpg' });
  });
});

describe('Phase 2 DB row mapping', () => {
  it('maps snake_case Phase 2 columns to the camelCase BlogPost fields', () => {
    // Supabase returns the DB column names; the interface reads camelCase.
    // Without this mapping the live page would silently fall back to the
    // Phase 1 title / default OG image / generated Article JSON-LD.
    const row = {
      id: '00000000-0000-0000-0000-000000000003',
      slug: 'bank-of-canada-rate-decision-pre-construction-closing',
      title: "Bank of Canada's December 9 Rate Decision",
      description: 'The Bank of Canada decides rates on Dec. 9, 2026.',
      body_md: 'Short answer.',
      topic: 'market-note',
      source_project_ids: [],
      sources: [],
      verified_on: '2026-12-01',
      status: 'published',
      published_at: '2026-12-02T09:00:00-05:00',
      created_at: '2026-12-02T09:00:00-05:00',
      meta_title: 'Bank of Canada Rate Decision: Impact on Pre-Con Closings',
      og_title: 'Bank of Canada Rate Decision: Impact on Pre-Con Closings',
      og_image: '/images/blog/bank-of-canada-rate-decision-2026.webp',
      og_image_alt: 'Line chart of the Bank of Canada policy rate in 2026',
      json_ld: ['{"@type":"BlogPosting"}', '{"@type":"FAQPage"}'],
    };
    const post = toBlogPost(row);
    expect(post.metaTitle).toBe('Bank of Canada Rate Decision: Impact on Pre-Con Closings');
    expect(post.ogTitle).toBe('Bank of Canada Rate Decision: Impact on Pre-Con Closings');
    expect(post.ogImage).toBe('/images/blog/bank-of-canada-rate-decision-2026.webp');
    expect(post.ogImageAlt).toBe('Line chart of the Bank of Canada policy rate in 2026');
    expect(post.jsonLd).toEqual(['{"@type":"BlogPosting"}', '{"@type":"FAQPage"}']);
    expect(post.slug).toBe('bank-of-canada-rate-decision-pre-construction-closing');
  });

  it('maps a daily row without Phase 2 columns to null Phase 2 fields', () => {
    const row = {
      id: '00000000-0000-0000-0000-000000000001',
      slug: 'uc-tower-2-in-oshawa-now-selling',
      title: 'UC Tower 2 in Oshawa: Now Selling',
      description: 'Now selling.',
      body_md: 'Short answer.',
      topic: 'project-spotlight',
      source_project_ids: [],
      sources: [],
      verified_on: '2026-11-30',
      status: 'published',
      published_at: '2026-11-30T12:59:43Z',
      created_at: '2026-11-30T12:59:43Z',
    };
    const post = toBlogPost(row);
    expect(post.metaTitle).toBeNull();
    expect(post.ogTitle).toBeNull();
    expect(post.ogImage).toBeNull();
    expect(post.ogImageAlt).toBeNull();
    expect(post.jsonLd).toBeNull();
  });
});

describe('formatting helpers', () => {
  it('formats dates in UTC without timezone drift', () => {
    expect(formatBlogDate('2026-11-24T14:16:45Z')).toBe('November 24, 2026');
    expect(formatBlogDate('2026-11-23')).toBe('November 23, 2026');
    expect(formatBlogDate(null)).toBe('');
  });

  it('reading time rounds to at least one minute', () => {
    expect(readingTime('one two three')).toBe('1 min read');
    expect(readingTime('word '.repeat(450))).toBe('2 min read');
  });
});

describe('grounding guards on the shipped surfaces', () => {
  it('the post page renders exactly one H1 element', () => {
    // The H1 lives in the shared BlogArticle component (used by the live
    // post page and the private preview); the page itself adds none.
    const component = read('app/blogs/components/BlogArticle.tsx');
    expect((component.match(/<h1[\s>]/g) || []).length).toBe(1);
    const page = read('app/blogs/[slug]/page.tsx');
    expect((page.match(/<h1[\s>]/g) || []).length).toBe(0);
  });

  it('no commission language in the blog library, pages or sitemap wiring', () => {
    for (const p of [
      'lib/blog.ts',
      'app/blogs/page.tsx',
      'app/blogs/[slug]/page.tsx',
      'app/blogs/components/BlogArticle.tsx',
    ]) {
      expect(read(p).toLowerCase()).not.toContain('commission');
      expect(read(p).toLowerCase()).not.toContain('co-op');
    }
  });
});
