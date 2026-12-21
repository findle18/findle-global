// SEO round 2: RealEstateAgent company schema + WebSite.
// Rendered in the root layout <head> (app/layout.tsx) so JSON-LD is
// inside <head> in the first HTML response — inline scripts in page
// components render in <body> and do not hoist (verified Dec 21, 2026).
// Values as shown in the site footer; Sam approved Dec 21, 2026.
export const companyJsonLd = {
'@context': 'https://schema.org',
'@graph': [
  {
    '@type': 'RealEstateAgent',
    '@id': 'https://www.findle.global/#organization',
    name: 'Findle',
    alternateName: 'Findle Global',
    url: 'https://www.findle.global',
    logo: 'https://www.findle.global/assets/findle-logo.webp',
    telephone: '+1-905-805-4955',
    email: 'connect@findle.global',
    address: {
      '@type': 'PostalAddress',
      streetAddress: '5 Montpelier Street, Unit 313',
      addressLocality: 'Brampton',
      addressRegion: 'ON',
      postalCode: 'L6Y 6H4',
      addressCountry: 'CA',
    },
    employee: { '@type': 'Person', name: 'Sam Sharma', jobTitle: 'REALTOR®' },
    parentOrganization: {
      '@type': 'RealEstateAgent',
      name: 'Century 21 Property Zone Realty Inc., Brokerage',
    },
    areaServed: 'CA',
    sameAs: [
      'https://www.instagram.com/findle.global/',
      'https://www.linkedin.com/company/findle-global/',
      'https://www.youtube.com/channel/UCRexlwxb4vhhfAxxMM6ya-Q',
      'https://x.com/FindleGlobal',
      'https://www.tiktok.com/@findleglobal',
      'https://www.facebook.com/profile.php?id=61579885229639',
    ],
  },
  {
    '@type': 'WebSite',
    '@id': 'https://www.findle.global/#website',
    url: 'https://www.findle.global/',
    name: 'Findle',
    publisher: { '@id': 'https://www.findle.global/#organization' },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: 'https://www.findle.global/directory?q={search_term_string}',
      },
      'query-input': 'required name=search_term_string',
    },
  },
],
};
