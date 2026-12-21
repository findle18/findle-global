import { describe, it, expect } from 'vitest';
import { priceBasisLabel } from '../lib/talk-helpers';

// Guards the helpers the text chat surfaces still use. (The voice
// navigator's speech helpers were removed with /talk on 2026-11-14,
// along with their cases.)
describe('priceBasisLabel', () => {
  it('maps known bases to the site labels', () => {
    expect(priceBasisLabel('net')).toBe('Net of HST rebate');
    expect(priceBasisLabel('inclusive')).toBe('HST included');
    expect(priceBasisLabel('exclusive')).toBe('HST extra');
  });

  it('says not published when the basis is unstated', () => {
    expect(priceBasisLabel(null)).toBe('Price basis not published');
    expect(priceBasisLabel('')).toBe('Price basis not published');
    expect(priceBasisLabel('weird')).toBe('Price basis not published');
  });
});
