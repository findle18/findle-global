import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { supabase } from '../../../lib/supabase';
import { buildTruthSheet, type TruthRow } from '../../../lib/truth-sheet';
import { formatPrice } from '../../../lib/format';
import TruthSheetCard from '../../components/TruthSheetCard';
import { Header, Disclaimer } from '../../mls/ui';
import styles from '../../decision/decision.module.css';

// /truth/[slug] — the Precon Truth Sheet for one project (Phase 2).
// Deterministic: fields quoted from the project record or labelled
// Unknown. Linked from every project page.
export const revalidate = 3600;

async function fetchProject(slug: string) {
  const { data, error } = await supabase
    .from('c21_portal_listings')
    .select('*')
    .eq('slug', slug)
    .single();
  if (error || !data) return null;
  return data as Record<string, unknown> & {
    title: string;
    city?: string;
    price_text?: string;
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const project = await fetchProject(slug);
  if (!project) return { title: 'Truth Sheet not found', robots: { index: false, follow: true } };
  const sheet = buildTruthSheet(project as TruthRow);
  return {
    title: `${project.title} Truth Sheet — deposits, levy cap, assignment, HST | Findle`,
    description: `Precon Truth Sheet for ${project.title}${project.city ? ` in ${project.city}` : ''}: ${sheet.knownCount} of ${sheet.fields.length} key facts on file (builder, deposit structure, levy cap, assignment, HST treatment, occupancy, source + date). Unknowns labelled, never guessed.`,
    alternates: { canonical: `https://www.findle.global/projects/${slug}` } // SEO Phase 1: truth canonicalizes to project (no cannibalization),
  };
}

export default async function TruthPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const project = await fetchProject(slug);
  if (!project) notFound();
  const sheet = buildTruthSheet(project as TruthRow);
  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: sheet.fields.map((f) => ({
      '@type': 'Question',
      name: `${project.title}: ${f.label}?`,
      acceptedAnswer: {
        '@type': 'Answer',
        text:
          f.state === 'on_file'
            ? `${f.value}. ${f.note}`
            : `Unknown — not on file in Findle's record for ${project.title}. ${f.note}`,
      },
    })),
  };
  return (
    <main className={styles.page}>
      <Header />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq) }} />
      <div className={styles.eyebrow}>Findle · Pre-construction · Truth Sheet</div>
      <h1 className={styles.h1}>{project.title} — the truth sheet</h1>
      <p className={styles.lede}>
        {project.city ? `${project.city} · ` : ''}
        {project.price_text ? `${formatPrice(project.price_text)} · ` : ''}
        {sheet.knownCount} of {sheet.fields.length} key facts are on file. The rest are labelled
        Unknown — because a guessed levy cap or assignment rule is how buyers get hurt. Nothing
        here is estimated.
      </p>
      <TruthSheetCard title={project.title} slug={slug} sheet={sheet} full />
      <section className={styles.panel}>
        <h2>Before you sign</h2>
        <p>
          Ask the builder for every Unknown above in writing, then have your lawyer review the
          purchase agreement during the cooling-off period. Compare this project against resale
          and renting on one decision sheet — cash needed, monthly cost, timeline and risks side
          by side.
        </p>
        <div className={styles.ctaRow}>
          <Link className={styles.btn} href={`/decision?precon=${encodeURIComponent(slug)}`}>
            Compare vs resale / rent
          </Link>
          <Link className={styles.btnAlt} href={`/projects/${slug}`}>
            Project page
          </Link>
          <a className={styles.btnAlt} href="tel:+19058054955">
            Talk to Sales: 905-805-4955
          </a>
        </div>
        <p className={styles.small}>
          Findle is operated by Sam Sharma, REALTOR®, Century 21 Property Zone Realty Inc.,
          Brokerage. This sheet quotes Findle&apos;s project record; it is not legal advice and
          does not replace the builder&apos;s purchase agreement.
        </p>
      </section>
      <Disclaimer />
    </main>
  );
}
