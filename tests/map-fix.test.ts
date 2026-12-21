import { describe, expect, it } from 'vitest';
import { spiderfy } from '../app/mls/map';
describe('map fix Dec 19', () => {
  it('spiderfies same-coordinate stacks, keeps singles exact', () => {
    const pins = Array.from({length:73},(_,i)=>({key:String(i),lat:43.73,lng:-79.76,label:'~$900k',href:'#',title:''}));
    const out = spiderfy([...pins,{key:'x',lat:43.7,lng:-79.38,label:'$1M',href:'#',title:''}]);
    expect(new Set(out.map(p=>`${p.lat},${p.lng}`)).size).toBe(74);
    expect(out[73].lat).toBe(43.7);
  });
});
