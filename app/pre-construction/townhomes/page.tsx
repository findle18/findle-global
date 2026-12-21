// B2 (Phase B, 2026-11-30) — /pre-construction/townhomes.
//
// Crawlable category page replacing the footer link to the robots-disallowed
// /directory?q=town search view. Real filtered inventory (rows whose own
// text names them townhomes — lib/category-page.ts), a unique H1, and
// original intro copy. Deposit figures come from Findle's own Ontario
// Pre-Construction Deposit Tracker (snapshot November 6, 2026, 755
// listings); the freehold cooling-off fact is the current position under
// Ontario law as of November 2026 (verified November 30, 2026 — see the
// Phase B facts log). Nothing here is invented: where Findle's records do
// not publish a figure, the page says so instead of estimating one.
import type { Metadata } from 'next';
import Link from 'next/link';
import Footer from '../../components/Footer';
import ListingCard from '../../components/ListingCard';
import { fetchCategoryPageData } from '../../../lib/category-page';

export const revalidate = 3600; // hourly ISR, same as the homepage.

const money = (n: number) => `$${n.toLocaleString('en-CA')}`;

export async function generateMetadata(): Promise<Metadata> {
  const data = await fetchCategoryPageData('town');
  const title = 'Pre-Construction Townhomes in Ontario | Findle';
  const pricePart = data.lowestPrice !== null ? `, from ${money(data.lowestPrice)}` : '';
  const description =
    `Browse ${data.total} pre-construction townhomes in Ontario — ${data.selling} selling now${pricePart}. ` +
    `Freehold and condo towns with deposits, floor plans and builder incentives on Findle.`;
  return {
    title,
    description: description.slice(0, 155),
    alternates: { canonical: 'https://www.findle.global/pre-construction/townhomes' },
    openGraph: {
      title,
      description: description.slice(0, 155),
      url: 'https://www.findle.global/pre-construction/townhomes',
      type: 'website',
      // D4 (2026-12-01): no images here — the colocated
      // opengraph-image.tsx route supplies og:image. Next 16 ignores a
      // file-based image when this segment's metadata sets openGraph.images.
    },
    // D4: twitter block carried explicitly — a child twitter object
    // replaces the root's wholesale, so title/description ride along
    // with the dynamic image pointer.
    twitter: {
      card: 'summary_large_image',
      title,
      description: description.slice(0, 155),
      images: ['/pre-construction/townhomes/opengraph-image'],
    },
  };
}

const GRID_LIMIT = 24;

export default async function PreConTownhomesPage() {
  const data = await fetchCategoryPageData('town');
  const grid = data.listings.slice(0, GRID_LIMIT);
  return (
    <main className="min-h-screen bg-[#FFFFFF] text-[#101828] font-sans">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <p className="text-[11px] tracking-[0.22em] text-[#0E7490] uppercase font-bold mb-3">
          Findle Global, Ontario&apos;s pre-construction marketplace
        </p>
        <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight mb-4">
          Pre-Construction Townhomes in Ontario
        </h1>
        <p className="text-[15px] text-[#667085] leading-relaxed max-w-3xl mb-8">
          {data.total} townhome projects listed{data.selling ? `, ${data.selling} selling now` : ''}
          {data.lowestPrice !== null ? `, from ${money(data.lowestPrice)}` : ''}.
          {data.topCities.length > 0 &&
            ` Most listings are in ${data.topCities.map((c) => `${c.city} (${c.count})`).join(', ')}.`}
        </p>

        {/* B2 intro copy — original, written for this page. */}
        <section aria-label="About pre-construction townhomes" className="max-w-3xl space-y-5 text-[15px] leading-relaxed text-[#344054] mb-10">
          <p>
            A pre-construction townhome is a multi-storey attached home you buy from the builder
            before it is built — a row of homes sharing side walls, usually with two or three
            bedrooms, a garage or parking pad, and a small yard. Townhomes sit
            between condos and detached houses: more space and privacy than a condo unit, a
            lower price than a detached home on its own lot, and a front door that opens onto
            the street rather than a hallway.
          </p>
          <p>
            The first thing to check on any townhome is its tenure, because two townhomes that
            look identical can be owned very differently. A freehold townhome means you own
            the home and the land it sits on, with no monthly condo fees — though some
            freehold communities still charge a small fee for shared roads or common areas.
            A condo townhome means you own the unit and share the common elements with the
            other owners, paying monthly common-expense fees, and the corporation&apos;s
            declaration and rules apply. Stacked townhomes — units piled two high, usually
            condo tenure — are a third form. Each Findle listing states the tenure where the
            builder has published it; where it is not published, the listing says so.
          </p>
          <p>
            Deposits on pre-construction townhomes are usually paid in stages — an amount on
            signing, then further instalments over the construction period — but the exact
            schedule is set by each builder&apos;s agreement, and it is rarely published. Findle&apos;s
            own{' '}
            <Link href="/research/ontario-deposit-tracker" className="font-semibold text-[#101828] underline underline-offset-2">
              Ontario Deposit Tracker
            </Link>{' '}
            (November 6, 2026 snapshot, 755 listings) found only 19 projects — 2.5% — publish
            any deposit information at all. Of the 11 that state a total, the median is
            $100,000, ranging from $70,000 to $180,000, and 13 of the 19 show a staged,
            multi-payment structure. The tracker cannot split those figures by home type:
            too few projects publish deposits for a per-type comparison to mean anything. So
            treat any deposit number on this page as the builder&apos;s published figure for that
            project, and ask for the full schedule in writing before you sign.
          </p>
          <p>
            Before you commit, check five things. First, the tenure — freehold, condo or
            stacked — and what monthly fees, if any, come with it. Second, the deposit: who
            holds it, and in trust. Third, the cooling-off rules: unlike a new condo, a new
            freehold home in Ontario has no statutory cooling-off period, so your lawyer
            should review the agreement before you sign, not after. Fourth, what the lot
            actually includes — driveway, yard, fencing and grading vary by builder. And
            fifth, the closing costs beyond the price: development-charge adjustments, levies
            and legal fees, which the builder&apos;s agreement caps or leaves open. Our{' '}
            <Link href="/guide" className="font-semibold text-[#101828] underline underline-offset-2">
              Ontario pre-construction buyer guide
            </Link>{' '}
            walks through each of these in detail, and the{' '}
            <Link href="/faq" className="font-semibold text-[#101828] underline underline-offset-2">
              FAQ
            </Link>{' '}
            answers the questions buyers ask most.
          </p>
          <p>
            The townhomes below are the live inventory behind this page — real Findle
            listings, selling now or coming soon, with published prices where the builder has
            released one. When a price or deposit is not published, the listing says so
            instead of guessing.
          </p>
          <p className="text-[13px] text-[#667085]">
            Last reviewed: November 30, 2026. Deposit figures: Findle Ontario Deposit Tracker,
            November 6, 2026 snapshot. Freehold cooling-off position: Ontario law as of
            November 2026 — no statutory cooling-off period for a new freehold home.
          </p>
        </section>

        <div className="flex flex-wrap gap-3 mb-10">
          <Link href="/directory?type=town" className="inline-flex items-center min-h-[44px] px-5 rounded-full bg-[#101828] text-white text-[13px] font-bold">
            Browse all {data.total} townhomes in the directory →
          </Link>
          <Link href="/talk-to-sam" className="inline-flex items-center min-h-[44px] px-5 rounded-full border border-[#E5E7EB] text-[#101828] text-[13px] font-bold">
            Talk to Sales about a townhome
          </Link>
        </div>

        {grid.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {grid.map((listing) => (
              <ListingCard key={listing.id} listing={listing} />
            ))}
          </div>
        ) : (
          <p className="text-[15px] text-[#667085]">
            No townhome projects are listed right now. Check the{' '}
            <Link href="/directory" className="font-semibold text-[#101828] underline underline-offset-2">directory</Link>{' '}
            for the latest launches.
          </p>
        )}
        {data.total > GRID_LIMIT && (
          <p className="mt-8 text-[14px] text-[#667085]">
            Showing {GRID_LIMIT} of {data.total} townhomes —{' '}
            <Link href="/directory?type=town" className="font-semibold text-[#101828] underline underline-offset-2">
              see them all in the directory
            </Link>
            .
          </p>
        )}
      </div>
      <Footer />
    </main>
  );
}
