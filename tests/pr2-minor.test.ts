import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import { parseProjectId } from '../lib/project-resolver';
import { cardEvidence } from '../lib/ask-findle';
import { locationLabel } from '../lib/location-label';

const UUID = '3cf4646d-1f8a-4470-be4d-6ac4785abd4b';

describe('PR2 minor data fixes', () => {
  it('bare UUID and c21- form normalize to one canonical id', () => {
    expect(parseProjectId(UUID).canonicalRouteId).toBe(`c21-${UUID}`);
    expect(parseProjectId(`c21-${UUID}`).canonicalRouteId).toBe(`c21-${UUID}`);
  });
  it('FindleGPT card finance/compare links carry c21- id', () => {
    const ev = cardEvidence({ id: UUID, slug: 'arbor-grove-brampton' });
    for (const a of ev.actions.filter((x) => x.kind === 'finance' || x.kind === 'compare')) {
      expect(a.href).toContain(`c21-${UUID}`);
    }
  });
  it('no duplicated location text', () => {
    expect(locationLabel('Brampton', 'Brampton')).toBe('Brampton');
    expect(locationLabel('Castlemore', 'Brampton')).toBe('Castlemore · Brampton');
    expect(locationLabel(null, 'Brampton')).toBe('Brampton');
  });
  it('price sliders step=1 so initial $711,000 is exact (no 710/700 snap)', () => {
    const src = fs.readFileSync('app/projects/[slug]/DetailClient.tsx', 'utf8');
    const sliders = src.match(/type="range" min=\{300000\}[^>]*value=\{price\}/g) ?? [];
    expect(sliders.length).toBe(2);
    for (const s of sliders) expect(s).toContain('step={1}');
  });
});
