import {describe,it,expect} from 'vitest';
import {priceVerificationLabel,splitPriceRows,possibleReasonLabel} from '../lib/ux-labels';
import {parseTypedGuidedQuery,guidedConflicts} from '../lib/guided-flow';
describe('ux spec labels',()=>{
 it('never calls a published starting price verified',()=>{
  expect(priceVerificationLabel({exactPricePublished:true})).toContain('Model price needs confirmation');
  expect(priceVerificationLabel({exactPricePublished:true})).not.toMatch(/Verified pricing/);
  expect(priceVerificationLabel({exactPricePublished:true,verifiedDate:'2026-12-01'})).toContain('Starting price verified 2026-12-01');
 });
 it('splits Cornerstone-style long price by home type',()=>{
  expect(splitPriceRows('Townhomes from $629,990 Detached from $899,990')).toEqual(['Townhomes from $629,990','Detached from $899,990']);
  expect(splitPriceRows('From $629,990 · Net of HST rebate')).toHaveLength(2);
  expect(splitPriceRows('From $629,990')).toEqual(['From $629,990']);
 });
 it('names the actual unknown field',()=>{
  expect(possibleReasonLabel(['Exact unit price'])).toContain('exact unit price');
 });
 it('parses typed query and detects chip conflicts',()=>{
  const t=parseTypedGuidedQuery('Brampton townhomes under $900K 3 bed');
  expect(t).toMatchObject({city:'Brampton',type:'town',maxPrice:900000,minBeds:3});
  expect(guidedConflicts({city:'Oakville',maxPrice:null,type:null,minBeds:null,legalTenure:null,timeline:null,purpose:null},t)).toContain('City');
 });
});
