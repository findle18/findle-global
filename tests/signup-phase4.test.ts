
import { describe,it,expect } from 'vitest';
import { phase4ProjectTitle, PHASE4_HOME_TITLE } from '../lib/signup-phase4';
describe('phase4 titles',()=>{
 it('specified',()=>{expect(PHASE4_HOME_TITLE).toBe('Findle Global: Pre-Construction Homes in Canada');expect(phase4ProjectTitle({title:'Westfield - The Grand Semis',city:'Brampton',developer:'Great Gulf',slug:'westfield-the-grand-semis-brampton',hasPrice:false,hasDeposit:false,hasFloorPlans:false})).toBe('Westfield Grand Semis, Brampton by Great Gulf | Findle');});
 it('price deposit plans',()=>{expect(phase4ProjectTitle({title:'A',city:'Milton',developer:'B',hasPrice:true,hasDeposit:true,hasFloorPlans:true})).toContain('Prices, Plans & Deposits');expect(phase4ProjectTitle({title:'A',city:'Milton',developer:'B',hasPrice:true,hasDeposit:true,hasFloorPlans:false})).not.toContain('Plans');});
 it('fallback builder and length',()=>{const t=phase4ProjectTitle({title:'A Very Long Project Name Residences At Somewhere',city:'Mississauga',developer:'Builder',hasPrice:false,hasDeposit:false,hasFloorPlans:false});expect(t.length).toBeLessThanOrEqual(60);});
});
