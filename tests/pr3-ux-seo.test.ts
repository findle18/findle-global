import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseDirectoryFilters, directoryFilterQuery } from '../lib/project-matching';
const read=(p:string)=>readFileSync(p,'utf8');
describe('PR3 UX/SEO',()=>{
 it('one shared header, crawlable doors, one nav',()=>{
  const nav=read('app/components/SharedNav.tsx');
  expect(nav).toContain('data-shared-header');
  expect((nav.match(/<nav/g)||[])).toHaveLength(1);
  for(const href of ['/directory','/mls','/rentals','/finance']) expect(nav).toContain(`href: '${href}'`);
  expect(nav).not.toContain('role="list"');
  expect(read('app/components/SiteChrome.tsx')).toContain('<SharedNav />');
  expect(read('app/components/FuturisticHeader.tsx')).toContain('<SharedNav');
  expect(read('app/futuristic-project-detail/FuturisticProjectDetail.tsx')).toContain('<SharedNav active="precon" />');
  expect(read('app/ask/page.tsx')).not.toContain('sticky top-0 bg-[#0E144E]');
 });
 it('pill hidden on /ask and offset above banner/cta/tray',()=>{
  const w=read('app/components/FindleGPTWidget.tsx');
  expect(w).toContain("'/ask'");
  expect(w).toContain('--findle-cookie-offset');
  expect(w).toContain('--findle-sticky-cta-offset');
  expect(read('app/globals.css')).toContain('--findle-cookie-offset: 76px');
 });
 it('ask price wraps with full title; scroll guard',()=>{
  expect(read('app/components/PropertyCard.tsx')).toContain('title={listing.priceText}');
  expect(read('app/components/PropertyCard.tsx')).not.toContain('whitespace-nowrap');
  expect(read('app/ask/page.tsx')).toContain('window.innerHeight * 0.6');
 });
 it('project cards inside main after H1 via topCards',()=>{
  const d=read('app/futuristic-project-detail/FuturisticProjectDetail.tsx');
  expect(d.indexOf('<main>')).toBeLessThan(d.indexOf('<h1>'));
  expect(d.indexOf('<h1>')).toBeLessThan(d.indexOf('{topCards}'));
  const page=read('app/projects/[slug]/page.tsx');
  expect(page).toContain('topCards={<>');
  expect(page.indexOf('topCards')).toBeLessThan(page.indexOf('<DecisionCard'));
 });
 it('directory default complete, logo shrunk',()=>{
  expect(parseDirectoryFilters({}).sort).toBe('complete');
  expect(parseDirectoryFilters({sort:'newest'}).sort).toBe('newest');
  expect(directoryFilterQuery(parseDirectoryFilters({}))).not.toContain('sort=');
  expect(read('app/futuristic-new-projects/FuturisticNewProjects.tsx')).toContain('Most complete / selling now');
  expect(read('app/futuristic-new-projects/futuristic-new-projects.css')).toContain('width: 96px');
 });
 it('specials no directory?q fallback; footer h2 not h4',()=>{
  expect(read('lib/specials.ts')).not.toContain('fallbackHref = `/directory?q=');
  expect(read('app/components/Footer.tsx')).not.toContain('<h4');
  expect(read('app/components/FuturisticFooter.tsx')).not.toContain('<h4');
 });
});
