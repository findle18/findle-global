// B2 (Phase B, 2026-11-30) — /pre-construction/condos.
//
// Crawlable category page replacing the footer link to the robots-disallowed
// /directory?q=condo search view. Real filtered inventory (rows whose own
// text names them condos — lib/category-page.ts), a unique H1, and original
// intro copy. Deposit figures come from Findle's own Ontario
// Pre-Construction Deposit Tracker (snapshot November 6, 2026, 755
// listings); the cooling-off fact is the Condominium Act, 1998, s. 73
// (verified November 30, 2026 — see the Phase B facts log). Nothing here
// is invented: where Findle's records do not publish a figure, the page
// says so instead of estimating one.
import type { Metadata } from 'next';
import Link from 'next/link';
import Footer from '../../components/Footer';
import ListingCard from '../../components/ListingCard';
import { fetchCategoryPageData } from '../../../lib/category-page';

export const revalidate = 3600; // hourly ISR, same as the homepage.

const money = (n: number) => `$${n.toLocaleString('en-CA')}`;

export async function generateMetadata(): Promise<Metadata> {
  const data = await fetchCategoryPageData('condo');
  const title = 'Pre-Construction Condos in Ontario | Findle';
  const pricePart = data.lowestPrice !== null ? `, from ${money(data.lowestPrice)}` : '';
  const description =
    `Browse ${data.total} pre-construction condos in Ontario — ${data.selling} selling now${pricePart}. ` +
    `New condo towers and mid-rise buildings with deposits, floor plans and builder incentives on Findle.`;
  return {
    title,
    description: description.slice(0, 155),
    alternates: { canonical: 'https://www.findle.global/pre-construction/condos' },
    openGraph: {
      title,
      description: description.slice(0, 155),
      url: 'https://www.findle.global/pre-construction/condos',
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
      images: ['/pre-construction/condos/opengraph-image'],
    },
  };
}

const GRID_LIMIT = 24;

export default async function PreConCondosPage() {
  const data = await fetchCategoryPageData('condo');
  const grid = data.listings.slice(0, GRID_LIMIT);
  return (
    <main className="min-h-screen bg-[#FFFFFF] text-[#101828] font-sans">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <p className="text-[11px] tracking-[0.22em] text-[#0E7490] uppercase font-bold mb-3">
          Findle Global, Ontario&apos;s pre-construction marketplace
        </p>
        <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight mb-4">
          Pre-Construction Condos in Ontario
        </h1>
        <p className="text-[15px] text-[#667085] leading-relaxed max-w-3xl mb-8">
          {data.total} condo projects listed{data.selling ? `, ${data.selling} selling now` : ''}
          {data.lowestPrice !== null ? `, from ${money(data.lowestPrice)}` : ''}.
          {data.topCities.length > 0 &&
            ` Most listings are in ${data.topCities.map((c) => `${c.city} (${c.count})`).join(', ')}.`}
        </p>

        {/* B2 intro copy — original, written for this page. */}
        <section aria-label="About pre-construction condos" className="max-w-3xl space-y-5 text-[15px] leading-relaxed text-[#344054] mb-10">
          <p>
            A pre-construction condo is a unit you buy from the builder before the building is
            finished — sometimes before construction has even started. You own your unit, and
            together with the other owners you share the building&apos;s common elements: the
            lobby, hallways, elevators, amenities and grounds. Each month you pay common-expense
            fees on top of your mortgage, and the building is run under a declaration, by-laws
            and rules set out in the builder&apos;s disclosure statement.
          </p>
          <p>
            Buyers choose condos for the lower entry price compared with a detached home, for
            the low-maintenance life — no lawn, no snow, no roof to replace — and for location:
            most new condo towers and mid-rise buildings sit near transit, downtown cores and
            employment hubs. The trade-offs are real too. Monthly fees rise over time, the
            corporation&apos;s rules limit what you can change in your unit, and many condos go
            through interim occupancy: you move in and pay an occupancy fee before the building
            is registered and final closing happens.
          </p>
          <p>
            Deposits on pre-construction condos are usually paid in stages — an amount on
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
            too few projects publish deposits for that to mean anything. So treat any deposit
            number here as the builder&apos;s published figure for that project, and ask for the
            full schedule in writing before you sign.
          </p>
          <p>
            Before you commit, check five things. First, the disclosure statement and the
            first-year budget for common expenses — that is where the real monthly cost lives.
            Second, the deposit: who holds it, and in trust. Third, the cooling-off period:
            under section 73 of Ontario&apos;s{' '}
            <a href="https://www.ontario.ca/laws/statute/98c19" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#101828] underline underline-offset-2">
              Condominium Act, 1998
            </a>, a buyer of a new condo unit from a builder has 10 days to cancel the agreement
            and get the deposit back. Fourth, what is included — parking and a locker are
            often extra, and sometimes not available at all. And fifth, the closing costs
            beyond the price: development-charge adjustments, levies and legal fees, which the
            builder&apos;s agreement caps or leaves open. Our{' '}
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
            The condos below are the live inventory behind this page — every one is a real
            Findle listing, selling now or coming soon, with its published price where the
            builder has released one. When a price or a deposit is not published, the listing
            says so plainly instead of guessing.
          </p>
          <p className="text-[13px] text-[#667085]">
            Last reviewed: November 30, 2026. Deposit figures: Findle Ontario Deposit Tracker,
            November 6, 2026 snapshot. Cooling-off period: Condominium Act, 1998, s. 73.
          </p>
        </section>

        <div className="flex flex-wrap gap-3 mb-10">
          <Link href="/directory?type=condo" className="inline-flex items-center min-h-[44px] px-5 rounded-full bg-[#101828] text-white text-[13px] font-bold">
            Browse all {data.total} condos in the directory →
          </Link>
          <Link href="/talk-to-sam" className="inline-flex items-center min-h-[44px] px-5 rounded-full border border-[#E5E7EB] text-[#101828] text-[13px] font-bold">
            Talk to Sales about a condo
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
            No condo projects are listed right now. Check the{' '}
            <Link href="/directory" className="font-semibold text-[#101828] underline underline-offset-2">directory</Link>{' '}
            for the latest launches.
          </p>
        )}
        {data.total > GRID_LIMIT && (
          <p className="mt-8 text-[14px] text-[#667085]">
            Showing {GRID_LIMIT} of {data.total} condos —{' '}
            <Link href="/directory?type=condo" className="font-semibold text-[#101828] underline underline-offset-2">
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
