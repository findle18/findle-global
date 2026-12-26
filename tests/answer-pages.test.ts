import { describe, it, expect } from 'vitest';
import { ANSWER_PAGES, answerPageBySlug, matchesAnswerPage } from '../lib/answer-pages';
const row = (o: object) => ({ id:'1', slug:'x', title:'Test Towns', price_text:'From $700,000', beds_text:'3-4 Bed Townhomes', sqft_text:'', image_url:null, city:'Brampton', developer:'B', selling_status:'Selling Now', neighborhood:null, created_at:null, deposit_list:['$5,000 on signing'], highlights:[], price_basis:null, ...o } as never);
describe('answer pages', () => {
  it('16 pages (4 original + 12 Phase 4 expansion)', () => expect(ANSWER_PAGES).toHaveLength(16));
  it('brampton town+deposit only', () => { const d = answerPageBySlug('brampton-townhome-deposit-schedules')!;
    expect(matchesAnswerPage(d, row({}))).toBe(true);
    expect(matchesAnswerPage(d, row({ deposit_list: [] }))).toBe(false); });
  it('caledon needs BOTH features explicit', () => { const d = answerPageBySlug('caledon-double-garage-finished-basement')!;
    expect(matchesAnswerPage(d, row({ city:'Caledon', highlights:['Double car garage'] }))).toBe(false);
    expect(matchesAnswerPage(d, row({ city:'Caledon', highlights:['Double car garage','Finished basement included'] }))).toBe(true); });
  it('mississauga condo under 750k + deposit', () => { const d = answerPageBySlug('mississauga-condos-under-750k-deposits')!;
    expect(matchesAnswerPage(d, row({ city:'Mississauga', title:'Test Condos', beds_text:'1-2 Bed Condos' }))).toBe(true);
    expect(matchesAnswerPage(d, row({ city:'Mississauga', title:'Test Condos', beds_text:'1-2 Bed Condos', price_text:'From $800,000' }))).toBe(false); });
  it('oakville beds include 3 + starting under 1.1m', () => { const d = answerPageBySlug('oakville-3-bedroom-under-1-1m')!;
    expect(matchesAnswerPage(d, row({ city:'Oakville', price_text:'From $999,000' }))).toBe(true);
    expect(matchesAnswerPage(d, row({ city:'Oakville', beds_text:'4-5 Bed', price_text:'From $999,000' }))).toBe(false); });
});
