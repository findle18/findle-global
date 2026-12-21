import { projectUrl } from '../../../lib/project-url';
import BuilderProfileSeo from '../../components/BuilderProfileSeo';
import { fetchDeveloperListings } from '../../../lib/developer-listings';
import { placeholderLocalPath } from '../../../lib/placeholder';
import { projectImageAlt } from '../../../lib/project-image';
import Link from 'next/link';
import Footer from '../../components/Footer';
import BuilderDeliveryHistory from '../../components/BuilderDeliveryHistory';
import type { Metadata } from 'next';
import SafeImage from '../../components/SafeImage';

export const metadata: Metadata = {
  title: 'Empire Homes (Empire Communities) | Ontario Developer Profile | Findle',
  description: 'Explore Empire Homes communities across Ontario—master-planned detached homes, townhomes, and condos in Brantford, Hamilton, Kitchener-Waterloo, Niagara, and Toronto.',
  alternates: {
    canonical: 'https://www.findle.global/developers/empire-communities',
  },
};

export default async function EmpireCommunitiesPage() {
  // Phase A (§4): developer pages read c21_portal_listings only — the
  // legacy `projects` table has 0 rows and was only a wasted query.
  const allListings = await fetchDeveloperListings();

  const developerProperties = allListings.filter((item) => {
    const developer = (item.developer || '').toLowerCase();
    return developer.includes('empire');
  });

  const totalProjects = developerProperties.length;
  const activeCities = Array.from(new Set(developerProperties.map((p) => p.city))).filter(Boolean);

  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] selection:bg-[#151C67] selection:text-[#FFFFFF] antialiased relative overflow-x-hidden font-sans">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-[400px] bg-gradient-to-b from-[#263C6D]/60 via-transparent to-transparent pointer-events-none z-0" />


      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 relative z-10">
        <section className="mb-16 overflow-hidden rounded-2xl border border-[#263C6D] bg-[#0E144E]/70 p-5 sm:p-7 lg:p-8">
          <div className="grid items-center gap-6 lg:grid-cols-[1.2fr_0.8fr]">
            <div>
              <div className="mb-3 text-[9px] uppercase tracking-[0.22em] text-[#FFFFFF]">
                Verified Developer Profile // Founded 1993 in Ontario
              </div>

              <h1 className="text-3xl font-black uppercase tracking-[-0.05em] text-[#FFFFFF] sm:text-4xl">
                Empire Homes
              </h1>

              <p className="mt-4 max-w-2xl text-sm leading-6 text-[#D9D9D9] font-sans">
                Empire Homes (rebranded from Empire Communities on July 14, 2025) is a family-owned homebuilder founded in 1993 and headquartered in Vaughan, Ontario. It builds detached homes, townhomes, semi-detached properties, and high-rise condominiums across Ontario's key markets: Brantford, Hamilton Region, Kitchener-Waterloo, Niagara Region, and Toronto & the GTA.
              </p>
            </div>

            <div className="relative min-w-0">
              <div className="overflow-hidden rounded-xl border border-[#263C6D] bg-[#0E144E] flex items-center justify-center p-6">
                <div className="w-full rounded-lg border border-[#263C6D] bg-gradient-to-br from-[#060D36] via-[#151C67] to-[#0E144E] p-6 text-center">
                  <div className="text-[10px] uppercase tracking-[0.38em] text-[#FFFFFF]">Empire Homes</div>
                  <div className="mt-4 text-3xl font-black uppercase tracking-[-0.08em] text-[#FFFFFF]">Ontario</div>
                  <div className="mt-2 text-[10px] uppercase tracking-[0.35em] text-[#D9D9D9]">Homebuilder & Developer</div>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-[#263C6D] bg-[#0E144E]/80 p-3">
                  <span className="block text-[8px] uppercase tracking-[0.2em] text-[#9A9CA8]">Featured Developments</span>
                  <span className="mt-1 block text-xl font-bold text-[#FFFFFF]">{totalProjects > 0 ? totalProjects : 10}</span>
                </div>
                <div className="rounded-lg border border-[#263C6D] bg-[#0E144E]/80 p-3">
                  <span className="block text-[8px] uppercase tracking-[0.2em] text-[#9A9CA8]">Active Markets</span>
                  <span className="mt-1 block text-xl font-bold text-[#FFFFFF]">{activeCities.length > 0 ? activeCities.length : 5}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mb-16 grid grid-cols-1 md:grid-cols-2 gap-8 border border-[#263C6D] bg-[#0E144E]/50 p-6 sm:p-8 rounded-2xl">
          <div>
            <h2 className="text-xl font-bold text-[#FFFFFF] uppercase tracking-tight mb-4 border-b border-[#263C6D] pb-2">
              Developer Snapshot
            </h2>
            <ul className="space-y-3 text-sm text-[#D9D9D9] font-sans">
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Developer:</strong> Empire Homes (Empire Communities)</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Founded:</strong> 1993</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Headquarters:</strong> Vaughan, Ontario</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Co-CEOs:</strong> Daniel Guizzetti, Andrew Guizzetti</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Property Types:</strong> Detached, Semi-Detached, Townhomes, Condominiums</li>
            </ul>
          </div>

          <div>
            <h2 className="text-xl font-bold text-[#FFFFFF] uppercase tracking-tight mb-4 border-b border-[#263C6D] pb-2">
              Key Development Regions
            </h2>
            <div className="space-y-4 text-sm text-[#D9D9D9] font-sans">
              <div>
                <strong className="text-[#FFFFFF] font-sans text-xs uppercase block text-[#FFFFFF]">Southern Ontario</strong>
                <p className="text-xs mt-1">Brantford, Hamilton Region (Caledonia, Stoney Creek), Kitchener-Waterloo (Breslau), and Niagara Region (Thorold, Welland, Niagara Falls).</p>
              </div>
              <div>
                <strong className="text-[#FFFFFF] font-sans text-xs uppercase block text-[#FFFFFF]">Greater Toronto Area</strong>
                <p className="text-xs mt-1">Toronto Harbourfront and Entertainment District high-rise condominiums, plus suburban development across the GTA.</p>
              </div>
            </div>
          </div>
        </section>

        <section>
          <div className="text-xs tracking-[0.2em] text-[#D9D9D9] uppercase mb-6 flex items-center justify-between border-b border-[#263C6D] pb-4">
            <span>ACTIVE & FEATURED DEVELOPMENTS ({totalProjects > 0 ? totalProjects : 10})</span>
            <span className="text-[#9A9CA8]">ONTARIO REGIONAL PORTFOLIO</span>
          </div>

          {developerProperties.length > 0 ? (
            <div className="grid grid-cols-1 gap-y-12 gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
              {developerProperties.slice(0, 9).map((property) => (
                <Link
                  key={property.id}
                  href={projectUrl(property)}
                  className="group relative flex flex-col overflow-hidden rounded-xl border border-[#263C6D]/60 bg-[#0E144E]/70 hover:border-[#42E5F7]/50 hover:bg-[#0E144E]/80 hover:shadow-[0_0_40px_rgba(99,102,241,0.15)] transition-all duration-500 cursor-pointer"
                >
                  <div className="aspect-[16/10] w-full bg-[#0E144E] relative overflow-hidden border-b border-[#263C6D]/40">
                    <SafeImage
                      src={property.image_url || placeholderLocalPath(property.selling_status)}
                      fallbackSrc={placeholderLocalPath(property.selling_status)}
                      alt={projectImageAlt({ title: property.title, city: property.city })}
                      className="h-full w-full object-cover object-center transition-all duration-700 opacity-85 group-hover:scale-110 group-hover:opacity-100"
                    />
                    <div className="absolute top-4 left-4">
                      <span className="inline-flex items-center rounded-lg px-3 py-1 text-[9px] font-sans tracking-widest uppercase font-bold bg-black/80 border backdrop-blur-sm border-emerald-500/50 text-[#FFFFFF]">
                        ● {property.selling_status || 'Active Community'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col p-6">
                    <div className="flex-1">
                      <h3 className="text-lg font-bold tracking-tight text-[#FFFFFF] group-hover:text-[#FFFFFF] transition-colors uppercase line-clamp-1">
                        {property.title || 'Empire Homes Community'}
                      </h3>
                      <div className="mt-6 grid grid-cols-2 gap-4 border-t border-[#263C6D]/40 pt-4 text-xs">
                        <div>
                          <span className="block text-[8px] text-[#9A9CA8] uppercase tracking-widest">REGION</span>
                          <span className="font-medium text-[#D9D9D9] uppercase mt-1 block tracking-wider truncate">{property.city || 'Ontario'}</span>
                        </div>
                        <div>
                          <span className="block text-[8px] text-[#9A9CA8] uppercase tracking-widest">TYPE</span>
                          <span className="font-medium text-[#D9D9D9] mt-1 block tracking-wider truncate">{property.property_type || 'Residential'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-8 pt-4 border-t border-[#263C6D]/40 flex items-center justify-between">
                      <div>
                        <span className="block text-[8px] text-[#9A9CA8] uppercase tracking-widest">STARTING PRICE</span>
                        <span className="text-xl font-black text-[#FFFFFF] tracking-tight">
                          {property.price_text || 'Contact for Pricing'}
                        </span>
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-[#263C6D] bg-[#0E144E]/50 p-8 text-center text-[#D9D9D9]">
              <p className="text-sm uppercase tracking-[0.2em] text-[#D9D9D9]">No Empire Homes listings found</p>
              <p className="mt-3 text-base text-[#D9D9D9]">The database is not currently returning any Empire Homes records for this page.</p>
            </div>
          )}
        </section>

        <section className="mt-20 border-t border-[#263C6D] pt-12">
          <h2 className="text-2xl font-bold uppercase tracking-tight text-[#FFFFFF] mb-8">
            Frequently Asked Questions
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm font-sans">
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">Who is Empire Homes?</h3>
              <p className="text-[#D9D9D9]">Empire Homes (rebranded from Empire Communities on July 14, 2025) is a family-owned homebuilder founded in 1993 and headquartered in Vaughan, Ontario. It builds over 39,000 homes and condos across North America.</p>
            </div>
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">Where does Empire Homes build in Ontario?</h3>
              <p className="text-[#D9D9D9]">Empire Homes operates across five key Ontario regions: Brantford, Hamilton Region, Kitchener-Waterloo, Niagara Region, and Toronto & the GTA.</p>
            </div>
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">What property types does Empire Homes build?</h3>
              <p className="text-[#D9D9D9]">Empire Homes builds detached homes, semi-detached properties, freehold townhomes (including rear-lane and village towns), and high-rise condominium suites across master-planned communities.</p>
            </div>
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">What are Empire Homes' active communities?</h3>
              <p className="text-[#D9D9D9]">Active low-rise communities include Avalon (Caledonia), Wyndfield (Brantford), Canals (Welland), Legacy (Thorold), Calderwood (Thorold), and Riverland (Breslau). Toronto condos: Quay House and Maverick.</p>
            </div>
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">What upcoming projects does Empire Homes have?</h3>
              <p className="text-[#D9D9D9]">Wellwood (Niagara Falls) and St. Davids Collection (Niagara Region) are upcoming registrations currently accepting VIP registrations.</p>
            </div>
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">How many homes has Empire Homes completed?</h3>
              <p className="text-[#D9D9D9]">Empire has completed over 30 Ontario communities spanning low-rise neighborhoods and high-rise condominiums, including iconic Toronto towers like Eau Du Soleil (66 storeys, 1,285 condos).</p>
            </div>
          </div>
        </section>
      </div>

      <BuilderDeliveryHistory builderName="Empire Homes (Empire Communities)" />

            <BuilderProfileSeo name="Empire Homes" slug="empire-communities" projects={developerProperties.slice(0, 9)} cities={activeCities.filter((c): c is string => Boolean(c))} />
      <Footer />
    </main>
  );
}
