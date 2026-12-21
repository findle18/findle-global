import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const read=(p:string)=>readFileSync(p,'utf8');
describe('guided flow spec validation Dec 9',()=>{
 it('shared nav vocabulary',()=>{const h=read('app/components/FuturisticHeader.tsx');for(const l of ['Projects','Cities','Finance','Saved Homes'])expect(h).toContain(`label: '${l}'`);expect(h).not.toContain("label: 'New Projects'")});
 it('rental honesty in footer',()=>{const f=read('app/components/FuturisticFooter.tsx');expect(f).toContain('Rentals coming soon');expect(f).toContain('List a rental (coming soon)')});
 it('honest homepage metadata',()=>{expect(read('app/page.tsx')).toContain('published prices, deposits and closing dates where available')});
 it('accessible primary colour and focus',()=>{expect(read('app/components/compare-tray.css')).toContain('#0e7490');expect(read('app/components/guided-flow.css')).toContain('outline: 3px solid #0e7490')});
});
