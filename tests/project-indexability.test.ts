import { describe, expect, it } from 'vitest';
import { projectFactScore, isProjectIndexable, projectRobots, isSoldOutOrCancelled } from '../lib/project-indexability';

// SEO round 2: score = Truth Sheet 7 key facts only.
const rich = {
  developer: 'Mattamy Homes',
  deposit_list: ['$5,000 on signing', '$5,000 in 30 days', 'Total $10,000'],
  highlights: ['Assignment allowed with builder consent', 'Occupancy: Fall 2028'],
};
describe('project indexability — Truth 7 rule', () => {
  it('counts Truth facts, not price/beds/image', () => {
    expect(projectFactScore(rich)).toBeGreaterThanOrEqual(4);
    expect(projectFactScore({ developer: 'Mattamy Homes' })).toBe(1);
    expect(projectFactScore({})).toBe(0);
  });
  it('threshold at 4, robots explicit both ways', () => {
    expect(isProjectIndexable(rich)).toBe(true);
    expect(projectRobots(rich)).toEqual({ index: true, follow: true });
    expect(projectRobots({ developer: 'X' })).toEqual({ index: false, follow: true });
  });
  it('sold out / cancelled', () => {
    expect(isSoldOutOrCancelled({ selling_status: 'Sold Out - Completed' })).toBe(true);
    expect(isSoldOutOrCancelled({ selling_status: 'Cancelled' })).toBe(true);
    expect(isSoldOutOrCancelled({ selling_status: 'Selling Now' })).toBe(false);
  });
});
