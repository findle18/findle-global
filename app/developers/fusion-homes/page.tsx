import { projectUrl } from '../../../lib/project-url';
import BuilderProfileSeo from '../../components/BuilderProfileSeo';
import { fetchDeveloperListings } from '../../../lib/developer-listings';
import { placeholderLocalPath } from '../../../lib/placeholder';
import { projectImageAlt } from '../../../lib/project-image';
import Link from 'next/link';
import Footer from '../../components/Footer';
import BuilderDeliveryHistory from '../../components/BuilderDeliveryHistory';
import { BuilderPhase4 } from '../../components/Phase4Sections';
import type { Metadata } from 'next';
import Image from 'next/image';
import SafeImage from '../../components/SafeImage';

export const metadata: Metadata = {
  title: 'Fusion Homes: New Homes in Guelph & Kitchener | Findle',
  description: 'Explore Fusion Homes communities, detached homes, townhomes, urban towns, and condos across Guelph, Kitchener, Cambridge, and Southwestern Ontario on Findle.',
  openGraph: { images: [{ url: '/og-share.jpg', width: 1200, height: 630, alt: 'Findle — Pre-construction homes in Canada' }] },
  alternates: {
    canonical: 'https://www.findle.global/developers/fusion-homes',
  },
};

export default async function FusionHomesPage() {
  // Phase A (§4): developer pages read c21_portal_listings only — the
  // legacy `projects` table has 0 rows and was only a wasted query.
  const allListings = await fetchDeveloperListings();

  // 2. Filter properties specifically for Fusion Homes using clean normalization
  const cleanString = (str: string) => 
    str.toLowerCase().replace(/-(homes|developments|inc|ltd|corporation)|(homes|developments|inc|ltd|corporation)/g, '').replace(/[^a-z0-9]/g, '');

  const targetSlug = cleanString('fusion homes');

  const developerProperties = allListings.filter((item) => {
    if (!item.developer) return false;
    const itemDev = cleanString(item.developer);
    return itemDev.includes('fusion') || targetSlug.includes(itemDev);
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
                Verified Developer Profile // Founded 1999 // 6x Tarion Award Winner
              </div>

              <h1 className="text-3xl font-black uppercase tracking-[-0.05em] text-[#FFFFFF] sm:text-4xl">
                Fusion Homes
              </h1>

              <p className="mt-4 max-w-2xl text-sm leading-6 text-[#D9D9D9] font-sans">
                Fusion Homes is an award-winning Ontario homebuilder headquartered in Guelph, Ontario. Founded in 1999 by Lee Piccoli, the company has built a reputation for delivering high-quality detached homes, townhomes, urban towns, and condominium communities throughout Southwestern Ontario with a strong focus on customer satisfaction.
              </p>
            </div>

            <div className="relative min-w-0">
              <div className="overflow-hidden rounded-xl border border-[#263C6D] bg-[#0E144E] flex items-center justify-center p-6">
                <Image
                  src="/images/developers/fusion-logo.svg"
                  alt="Fusion Homes logo"
                  width={480} height={120}
                  className="h-[120px] w-full min-w-0 object-contain object-center rounded-lg bg-[#0E144E] p-2"
                />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-[#263C6D] bg-[#0E144E]/80 p-3">
                  <span className="block text-[8px] uppercase tracking-[0.2em] text-[#9A9CA8]">Featured Developments</span>
                  <span className="mt-1 block text-xl font-bold text-[#FFFFFF]">{totalProjects > 0 ? totalProjects : 9}</span>
                </div>
                <div className="rounded-lg border border-[#263C6D] bg-[#0E144E]/80 p-3">
                  <span className="block text-[8px] uppercase tracking-[0.2em] text-[#9A9CA8]">Active Markets</span>
                  <span className="mt-1 block text-xl font-bold text-[#FFFFFF]">{activeCities.length > 0 ? activeCities.length : 5}</span>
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
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Developer:</strong> Fusion Homes</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Founded:</strong> 1999 (Lee Piccoli)</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Headquarters:</strong> Guelph, Ontario</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Primary Markets:</strong> Guelph, Kitchener, Cambridge, Waterloo Region, Woodstock</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Property Types:</strong> Detached Homes, Townhomes, Urban Towns, Condominiums</li>
            </ul>
          </div>

          <div>
            <h2 className="text-xl font-bold text-[#FFFFFF] uppercase tracking-tight mb-4 border-b border-[#263C6D] pb-2">
              Key Development Regions
            </h2>
            <div className="space-y-4 text-sm text-[#D9D9D9] font-sans">
              <div>
                <strong className="text-[#FFFFFF] font-sans text-xs uppercase block text-[#FFFFFF]">Guelph Headquarters & Wellington County</strong>
                <p className="text-xs mt-1">Headquartered in Guelph with prominent developments including Solterra, The Metalworks, and the upcoming Guelph Innovation District.</p>
              </div>
              <div>
                <strong className="text-[#FFFFFF] font-sans text-xs uppercase block text-[#FFFFFF]">Waterloo Region & Oxford County</strong>
                <p className="text-xs mt-1">Active communities spanning Kitchener, Cambridge, Waterloo, and Woodstock.</p>
              </div>
            </div>
          </div>
        </section>

        {/* Property Grid Section */}
        <section>
          <div className="text-xs tracking-[0.2em] text-[#D9D9D9] uppercase mb-6 flex items-center justify-between border-b border-[#263C6D] pb-4">
            <span>ACTIVE & FEATURED DEVELOPMENTS ({totalProjects > 0 ? totalProjects : 9})</span>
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
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Alister at Solterra</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Guelph, Ontario</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">Detached Homes</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">● Active Community</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Anthem at The Metalworks</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Downtown Guelph, Ontario</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">Condominiums</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">● Active Community</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Sora at The Glade</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Guelph, Ontario</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">Townhomes</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">● Now Selling</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">NOMI</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Kitchener, Ontario</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">Urban Townhomes</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">● Active Community</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Mari at Williamsburg</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Kitchener, Ontario</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">Townhomes</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">● Active Community</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Trussler West</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Kitchener, Ontario</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">Detached Homes & Townhomes</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">● Active Community</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Wallaceton Urban Towns</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Kitchener, Ontario</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">Urban Townhomes</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">● Active Community</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Cadence</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Cambridge, Ontario</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">Detached Homes & Townhomes</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">● Active Community</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Tidra</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Woodstock, Ontario</p>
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
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">Who is Fusion Homes?</h3>
              <p className="text-[#D9D9D9]">Fusion Homes is a Guelph-based Ontario homebuilder founded in 1999 by Lee Piccoli that develops detached homes, townhomes, urban towns, and condominium communities throughout Southwestern Ontario.</p>
            </div>
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">Where is Fusion Homes headquartered?</h3>
              <p className="text-[#D9D9D9]">The company is headquartered in Guelph, Ontario, with active developments spanning Guelph, Kitchener, Cambridge, Waterloo Region, and Woodstock.</p>
            </div>
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">What types of homes does Fusion Homes build?</h3>
              <p className="text-[#D9D9D9]">Fusion Homes develops detached homes, traditional townhomes, urban townhomes, and condominium residences.</p>
            </div>
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">What are Fusion Homes’ current communities?</h3>
              <p className="text-[#D9D9D9]">Current communities include Alister at Solterra, Anthem at The Metalworks, Sora at The Glade, NOMI, Mari at Williamsburg, Trussler West, Wallaceton Urban Towns, Cadence, and Tidra.</p>
            </div>
          </div>
        </section>

      </div>

      <BuilderPhase4 name="Fusion Homes" projects={developerProperties} />
      <BuilderDeliveryHistory builderName="Fusion Homes" />

            <BuilderProfileSeo name="Fusion Homes" slug="fusion-homes" projects={developerProperties} cities={activeCities.filter((c): c is string => Boolean(c))} />
      <Footer />
    </main>
  );
}