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
  title: 'Hallett Homes | Pre-Construction & New Homes in GTA | Findle',
  description: 'Explore Hallett Homes\' pre-construction homes and communities across Burlington, Oakville, Mississauga, Brampton, and the GTA on Findle.',
  alternates: {
    canonical: 'https://www.findle.global/developers/hallett-homes',
  },
};

export default async function HallettHomesPage() {
  // Phase A (§4): developer pages read c21_portal_listings only — the
  // legacy `projects` table has 0 rows and was only a wasted query.
  const allListings = await fetchDeveloperListings();

  // 2. Filter properties specifically for Hallett Homes using clean normalization
  const cleanString = (str: string) => 
    str.toLowerCase().replace(/-(homes|developments|inc|ltd|corporation)|(homes|developments|inc|ltd|corporation)/g, '').replace(/[^a-z0-9]/g, '');

  const targetSlug = cleanString('hallett homes');

  const developerProperties = allListings.filter((item) => {
    if (!item.developer) return false;
    return cleanString(item.developer).includes(targetSlug) || targetSlug.includes(cleanString(item.developer));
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
                Verified Developer Profile // BILD GTA Developer Builder
              </div>

              <h1 className="text-3xl font-black uppercase tracking-[-0.05em] text-[#FFFFFF] sm:text-4xl">
                Hallett Homes
              </h1>

              <p className="mt-4 max-w-2xl text-sm leading-6 text-[#D9D9D9] font-sans">
                Hallett Homes is an Ontario homebuilder and developer headquartered in Burlington, with a portfolio focused on low-rise residential communities across the Greater Toronto Area. The Canadian Home Builders' Association lists the company in the BILD Greater Toronto Area Developer Builder category. Its current markets span Burlington, Oakville, and Mississauga, with historical development documented in Brampton. The company places an emphasis on individualized home design, craftsmanship, and homeowner customization across detached, single-family, and townhome formats.
              </p>
            </div>

            <div className="relative min-w-0">
              <div className="overflow-hidden rounded-xl border border-[#263C6D] bg-[#0E144E]">
                <Image
                  src="https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQw_y3usqrFIAEqhum9aYx4e6iHnkBXPMWhBHySo_HGzw&s"
                  alt="Hallett Homes logo"
                  width={640} height={260}
                  className="h-[260px] w-full min-w-0 object-contain object-center bg-[#0E144E] p-4"
                />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-[#263C6D] bg-[#0E144E]/80 p-3">
                  <span className="block text-[8px] uppercase tracking-[0.2em] text-[#9A9CA8]">Featured Developments</span>
                  <span className="mt-1 block text-xl font-bold text-[#FFFFFF]">{totalProjects}</span>
                </div>
                <div className="rounded-lg border border-[#263C6D] bg-[#0E144E]/80 p-3">
                  <span className="block text-[8px] uppercase tracking-[0.2em] text-[#9A9CA8]">Cities</span>
                  <span className="mt-1 block text-xl font-bold text-[#FFFFFF]">{activeCities.length > 0 ? activeCities.length : 4}</span>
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
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Developer:</strong> Hallett Homes</li>
              {/* <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Founded:</strong> Not publicly verified</li> */}
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Headquarters:</strong> Burlington, Ontario</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Primary Market:</strong> Greater Toronto Area</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Current Markets:</strong> Burlington, Oakville, Mississauga</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Historical Market:</strong> Brampton</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Property Types:</strong> Detached homes, single-family homes and townhomes</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Current Selling Community:</strong> The Legacy, Burlington</li>
              <li><strong className="text-[#FFFFFF] font-sans text-xs uppercase">Upcoming Communities:</strong> Joshua Creek Montage Phase 3, Oakville; Abacot Hill, Mississauga; Rosemont Grove, Brampton</li>
            </ul>
          </div>

          <div>
            <h2 className="text-xl font-bold text-[#FFFFFF] uppercase tracking-tight mb-4 border-b border-[#263C6D] pb-2">
              Key Development Regions
            </h2>
            <div className="space-y-4 text-sm text-[#D9D9D9] font-sans">
              <div>
                <strong className="text-[#FFFFFF] font-sans text-xs uppercase block text-[#FFFFFF]">Burlington</strong>
                <p className="text-xs mt-1">Current headquarters location and active market. The Legacy in Millcroft features 50' and 60' estate single-detached residences around two residential cul-de-sac enclaves near Appleby Line and Dundas Street West.</p>
              </div>
              <div>
                <strong className="text-[#FFFFFF] font-sans text-xs uppercase block text-[#FFFFFF]">Oakville</strong>
                <p className="text-xs mt-1">Major market featuring Joshua Creek Montage Phase 3 (coming soon with 38' singles and back-to-back towns north of Dundas Street East), alongside past projects featuring three-storey towns and 42' to 60' singles.</p>
              </div>
              <div>
                <strong className="text-[#FFFFFF] font-sans text-xs uppercase block text-[#FFFFFF]">Mississauga</strong>
                <p className="text-xs mt-1">Home to Abacot Hill in Sherwood Forrest near Mississauga Road featuring an intimate collection of 33', 49', and 57' detached residences, plus historical activity with 34' to 55' detached homes.</p>
              </div>
              <div>
                <strong className="text-[#FFFFFF] font-sans text-xs uppercase block text-[#FFFFFF]">Brampton</strong>
                <p className="text-xs mt-1">Documented historical development footprint with past communities featuring 30' to 45' single-family homes, alongside upcoming opportunities like Rosemont Grove.</p>
              </div>
            </div>
          </div>
        </section>

        {/* Property Grid Section */}
        <section>
          <div className="text-xs tracking-[0.2em] text-[#D9D9D9] uppercase mb-6 flex items-center justify-between border-b border-[#263C6D] pb-4">
            <span>ACTIVE & FEATURED DEVELOPMENTS ({totalProjects})</span>
            <span className="text-[#9A9CA8]">GTA REGIONAL PIPELINE</span>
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
                        ● {property.selling_status || 'Active'}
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
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">● Now Selling</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">The Legacy</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Millcroft, Burlington (Appleby Line & Dundas St W)</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">50' & 60' Estate Detached Homes</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">○ Coming Soon</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Joshua Creek Montage (Phase 3)</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Joshua Creek, Oakville</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">Detached Homes & Back-to-Back Townhomes</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">○ Coming Soon</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Abacot Hill</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Sherwood Forrest, Mississauga</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">33', 49' & 57' Detached Residences</div>
              </div>
              <div className="border border-[#263C6D] bg-[#0E144E]/70 rounded-xl p-6">
                <span className="text-[9px] text-[#FFFFFF] font-bold uppercase">○ Coming Soon</span>
                <h3 className="text-lg font-bold text-[#FFFFFF] mt-2">Rosemont Grove</h3>
                <p className="text-xs text-[#D9D9D9] mt-1">Heritage Rd & Steeles Ave W, Brampton</p>
                <div className="mt-4 pt-4 border-t border-[#263C6D] text-xs text-[#D9D9D9]">59 Detached Residences (38' & 41' Lots)</div>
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
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">Who is Hallett Homes?</h3>
              <p className="text-[#D9D9D9]">Hallett Homes is an Ontario homebuilder and developer headquartered in Burlington, with residential development activity across the Greater Toronto Area. The company's documented portfolio includes Burlington, Oakville, Mississauga, and Brampton.</p>
            </div>
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">Where does Hallett Homes build?</h3>
              <p className="text-[#D9D9D9]">Current Hallett Homes communities are associated with Burlington, Oakville, and Mississauga. The builder's historical community portfolio also includes Brampton.</p>
            </div>
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">What types of homes does Hallett Homes build?</h3>
              <p className="text-[#D9D9D9]">The builder develops primarily low-rise residential communities, including detached and single-family homes as well as townhomes.</p>
            </div>
            <div className="border border-[#263C6D] bg-[#0E144E]/30 p-6 rounded-xl">
              <h3 className="font-bold text-[#FFFFFF] font-sans uppercase text-xs mb-2 text-[#FFFFFF]">What are Hallett Homes' current communities?</h3>
              <p className="text-[#D9D9D9]">The Legacy in Burlington is currently presented as selling. Joshua Creek Montage Phase 3 in Oakville, Abacot Hill in Mississauga, and Rosemont Grove in Brampton are currently presented as upcoming or registration opportunities.</p>
            </div>
          </div>
        </section>

      </div>

      <BuilderDeliveryHistory builderName="Hallett Homes" />

            <BuilderProfileSeo name="Hallett Homes" slug="hallett-homes" projects={developerProperties} cities={activeCities.filter((c): c is string => Boolean(c))} />
      <Footer />
    </main>
  );
}