import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
const read=(p:string)=>readFileSync(p,'utf8');
describe('signup phase5 speed',()=>{
 it('project page ISR 300 and no server searchParams',()=>{
   const s=read('app/projects/[slug]/page.tsx');
   expect(s).toContain('export const revalidate = 300');
   expect(s).not.toContain('await searchParams');
 });
 it('city data cached 300 public only',()=>{
   expect(read('lib/city-page.ts')).toContain("unstable_cache");
   expect(read('app/cities/[city]/page.tsx')).toContain('export const revalidate = 300');
 });
 it('chat lazy',()=>{ expect(read('app/components/SiteChrome.tsx')).toContain('LazyFindleGPTWidget'); });
});
