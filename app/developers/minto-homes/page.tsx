import { projectUrl } from '../../../lib/project-url';
import BuilderProfileSeo from '../../components/BuilderProfileSeo';
import { fetchDeveloperListings } from '../../../lib/developer-listings';
import { placeholderLocalPath } from '../../../lib/placeholder';
import { projectImageAlt } from '../../../lib/project-image';
import Link from 'next/link';
import Footer from '../../components/Footer';
import BuilderDeliveryHistory from '../../components/BuilderDeliveryHistory';
import type { Metadata } from 'next';
import Image from 'next/image';
import SafeImage from '../../components/SafeImage';

export const metadata: Metadata = {
  title: 'Minto Homes | Pre-Construction & New Communities in Ontario | Findle',
  description: 'Explore Minto Homes\' pre-construction condominiums, townhomes, detached houses, and master-planned communities across Ottawa, Oakville, Markham, and the GTA on Findle.',
  alternates: {
    canonical: 'https://www.findle.global/developers/minto-homes',
  },
};

export default async function MintoHomesPage() {
  // Phase A (§4): developer pages read c21_portal_listings only — the
  // legacy `projects` table has 0 rows and was only a wasted query.
  const allListings = await fetchDeveloperListings();

  // 2. Filter properties specifically for Minto Homes using clean normalization
  const cleanString = (str: string) => 
    str.toLowerCase().replace(/-(homes|communities|group|developments|inc|ltd|corporation)|(homes|communities|group|developments|inc|ltd|corporation)/g, '').replace(/[^a-z0-9]/g, '');

  const targetSlug = cleanString('minto homes');

  const developerProperties = allListings.filter((item) => {
    if (!item.developer) return false;
    const itemDev = cleanString(item.developer);
    return itemDev.includes('minto') || targetSlug.includes(itemDev);
  });

  const totalProjects = developerProperties.length;
  const activeCities = Array.from(new Set(developerProperties.map((p) => p.city))).filter(Boolean);

  return (
    <main className="min-h-screen bg-[#060D36] text-[#FFFFFF] selection:bg-[#151C67] selection:text-[#FFFFFF] antialiased relative overflow-x-hidden font-sans">
      
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-[400px] bg-gradient-to-b from-[#263C6D]/60 via-transparent to-transparent pointer-events-none z-0" />
      

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 relative z-10">
        
        {/* Developer Profile Header Card */}
        <section className="mb-16 overflow-hidden rounded-2xl border border-[#263C6D] bg-[#0E144E]/70 p-5 sm:p-7 lg:p-8">
          <div className="grid items-center gap-6 lg:grid-cols-[1.2fr_0.8fr]">
            <div>
              <div className="mb-3 text-[9px] uppercase tracking-[0.22em] text-[#FFFFFF]">
                Verified Developer Profile // Established 1955 in Ottawa, Ontario
              </div>

              <h1 className="text-3xl font-black uppercase tracking-[-0.05em] text-[#FFFFFF] sm:text-4xl">
                Minto Homes
              </h1>

              <p className="mt-4 max-w-2xl text-sm leading-6 text-[#D9D9D9] font-sans">
                Minto Homes is one of Canada's most established homebuilders, with a history spanning more than seven decades of residential development. As part of the Minto Group, the company has played a significant role in shaping communities across Ontario through the development of detached homes, townhomes, condominiums, and large master-planned neighbourhoods.
              </p>
            </div>

            <div className="relative min-w-0">
              <div className="overflow-hidden rounded-xl border border-[#263C6D] bg-[#0E144E] flex items-center justify-center p-6">
                <Image
                  src="https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcS3XUNLTi7fMqltRAV97hE0P4QZM8uRfRk4S6kRgWau0w&s=10"
                  alt="Minto Homes logo"
                  width={480} height={120}
                  className="h-[120px] w-full min-w-0 object-contain object-center rounded-lg bg-[#0E144E] p-2"
                />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-[#263C6D] bg-[#0E144E]/80 p-3">
                  <span className="block text-[8px] uppercase tracking-[0.2em] text-[#9A9CA8]">Featured Developments</span>
                  <span className="mt-1 block text-xl font-bold text-[#FFFFFF]">{totalProjects > 0 ? totalProjects : 6}</span>
                </div>
                <div className="rounded-lg border border-[#263C6D] bg-[#0E144E]/80 p-3">
                  <span className="block text-[8px] uppercase tracking-[0.2em] text-[#9A9CA8]">Active Markets</span>
                  <span className="mt-1 block text-xl font-bold text-[#FFFFFF]">{activeCities.length > 0 ? activeCities.length : 6}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Detailed Overview Content Section */}
        <section className="mb-16 grid grid-cols-1 md:grid-cols-2 gap-8 border border-[#263C6D] bg-[#0E144E]/50 p-6 sm:p-8 rounded-2xl">
          <div>
            <h2 className="text-xl font-bold text-[#FFFFFF] uppercase tracking-tight mb-4 border-b border-[#263C6D] pb-2">
              Developer Snapshot
            </h2>
            <ul className="space-y-3 text-sm text-[#D9D9D9] font-sans">
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Developer:</strong> Minto Homes</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Parent Company:</strong> Minto Group</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Founded:</strong> 1955</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Headquarters:</strong> Ottawa, Ontario</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Property Types:</strong> Condos, Townhomes, Detached Homes</li>
            </ul>
          </div>

          <div>
            <h2 className="text-xl font-bold text-[#FFFFFF] uppercase tracking-tight mb-4 border-b border-[#263C6D] pb-2">
              Key Development Regions
            </h2>
            <div className="space-y-4 text-sm text-[#D9D9D9] font-sans">
              <div>
                <strong className="text-[#FFFFFF] font-sans text-xs uppercase block text-[#FFFFFF]">Greater Toronto Area</strong>
                <p className="text-xs mt-1">Key urban and suburban residential nodes including Toronto, Oakville (Oakvillage, North Oak), Markham (Union Village), and Mississauga.</p>
              </div>
              <div>
                <strong className="text-[#FFFFFF] font-sans text-xs uppercase block text-[#FFFFFF]">Ottawa Region</strong>
                <p className="text-xs mt-1">Foundational home market featuring extensive master-planned communities across Ottawa, Kanata (Brookline, Arcadia), Stittsville (Abbott's Run), and Manotick (Mahogany).</p>
              </div>
            </div>
          </div>
        </section>

        {/* Property Grid Section */}
        <section>
          <div className="text-xs tracking-[0.2em] text-[#D9D9D9] uppercase mb-6 flex items-center justify-between border-b border-[#263C6D] pb-4">
            <span>ACTIVE & FEATURED DEVELOPMENTS ({totalProjects > 0 ? totalProjects : 6})</span>
            <span className="text-[#9A9CA8]">ONTARIO REGIONAL PORTFOLIO</span>
          </div>

          {developerProperties.length > 0 ? (
            <div className="grid grid-cols-1 gap-y-12 gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
              {developerProperties.map((property) => (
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
                        {property.title}
                      </h3>
                      <div className="mt-6 grid grid-cols-2 gap-4 border-t border-[#263C6D]/40 pt-4 text-xs">
                        <div>
                          <span className="block text-[8px] text-[#9A9CA8] uppercase tracking-widest">REGION</span>
                          <span className="font-medium text-[#D9D9D9] uppercase mt-1 block tracking-wider truncate">{property.city || 'Ontario'}</span>
                        </div>
                        <div>
                          <span className="block text-[8px] text-[#9A9CA8] uppercase tracking-widest">FOOTPRINT</span>
                          <span className="font-medium text-[#D9D9D9] mt-1 block tracking-wider truncate">{property.sqft_text || 'See Specs'}</span>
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
            <div className="grid grid-cols-1 gap-y-12 gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
              {/* Static Fallback Card Showcase if database query is empty during initial setup */}
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">● Active Community</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Oakvillage</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Oakville, Ontario</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">Condominiums & Townhomes</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">● Active Community</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Union Village</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Markham, Ontario</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">Townhomes & Detached Homes</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">● Active Community</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Mahogany</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Manotick (Ottawa), Ontario</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">Detached Homes & Townhomes</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">● Active Community</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Brookline</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Kanata, Ontario</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">Detached Homes & Townhomes</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">● Active Community</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Arcadia</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Kanata, Ontario</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">Single Family Homes & Townhomes</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">● Active Community</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Abbott's Run</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Stittsville, Ontario</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">Detached Homes & Townhomes</div>
              </div>
            </div>
          )}
        </section>

        {/* FAQ Section */}
        <section className="mt-20 border-t border-[#263C6D] pt-12">
          <h2 className="text-2xl font-bold uppercase tracking-tight text-[#FFFFFF] mb-8">
            Frequently Asked Questions
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm font-sans">
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">Who is Minto Homes?</h3>
              <p className="text-[#D9D9D9]">Minto Homes is a Canadian homebuilder founded in 1955 and operating as part of the Minto Group. The company develops condominiums, townhomes, detached homes, and master-planned communities across Ontario.</p>
            </div>
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">Where does Minto Homes build?</h3>
              <p className="text-[#D9D9D9]">Minto Homes builds in major growth markets across Ontario including Ottawa, Oakville, Markham, Toronto, Kanata, Stittsville, and Manotick.</p>
            </div>
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">What types of homes does Minto Homes build?</h3>
              <p className="text-[#D9D9D9]">The company develops condominiums, flexible townhomes, spacious detached single-family homes, and comprehensive master-planned communities.</p>
            </div>
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">What are Minto Homes' current communities?</h3>
              <p className="text-[#D9D9D9]">Current active communities include Oakvillage, Union Village, Mahogany, Brookline, Arcadia, and Abbott's Run, alongside future planned expansions like North Oak.</p>
            </div>
          </div>
        </section>

      </div>

      <BuilderDeliveryHistory builderName="Minto Homes" />

            <BuilderProfileSeo name="Minto Homes" slug="minto-homes" projects={developerProperties} cities={activeCities.filter((c): c is string => Boolean(c))} />
      <Footer />
    </main>
  );
}