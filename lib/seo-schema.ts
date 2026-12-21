// lib/seo-schema.ts — shared JSON-LD builders (Principal SEO Batch 2,
// Dec 21, 2026). One Organization @id site-wide; every builder here only
// describes content the caller renders visibly on the same page (FAQ
// text, item lists, calculator name/description). No ratings, reviews,
// prices or offers are ever synthesized here.

export const SITE_URL = 'https://www.findle.global';
export const ORG_ID = `${SITE_URL}/#organization`;

export function jsonLdScript(graph: unknown): string {
  return JSON.stringify(graph).replace(/</g, '\\u003c');
}

export function organizationNode() {
  return {
    '@type': 'Organization',
    '@id': ORG_ID,
    name: 'Findle',
    url: `${SITE_URL}/`,
    logo: `${SITE_URL}/findle.png`,
    telephone: '+1-437-432-0003',
    email: 'connect@findle.global',
  };
}

export interface Crumb { name: string; path: string }

export function breadcrumbNode(crumbs: Crumb[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: c.path === '/' ? `${SITE_URL}/` : `${SITE_URL}${c.path}`,
    })),
  };
}

export interface FaqItem { q: string; a: string }

export function faqNode(faqs: FaqItem[]) {
  return {
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

export interface ListEntry { name: string; path: string }

export function itemListNode(name: string, items: ListEntry[]) {
  return {
    '@type': 'ItemList',
    name,
    numberOfItems: items.length,
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      url: item.path.startsWith('http') ? item.path : `${SITE_URL}${item.path}`,
    })),
  };
}

/** Free, browser-based calculator/tool. No offer price is claimed. */
export function webApplicationNode(input: {
  name: string;
  description: string;
  path: string;
}) {
  return {
    '@type': 'WebApplication',
    name: input.name,
    description: input.description,
    url: `${SITE_URL}${input.path}`,
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Web browser',
    browserRequirements: 'Requires JavaScript',
    isAccessibleForFree: true,
    publisher: { '@id': ORG_ID },
  };
}

export function graph(...nodes: unknown[]) {
  return { '@context': 'https://schema.org', '@graph': nodes };
}
