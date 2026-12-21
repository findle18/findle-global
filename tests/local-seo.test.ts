// Ontario local-SEO eligibility (Dec 3, 2026) — pure index builder.
import { describe, expect, it, vi } from 'vitest';

// lib/local-seo imports the supabase client at module load; the pure
// index builder under test never queries it.
vi.mock('../lib/supabase', () => ({ supabase: { from: () => ({}) } }));
import {
  buildLocalSeoIndex,
  landingAlternatives,
  parseLandingSlug,
  type LocalSeoListingRow,
  type LocalSeoUnitRow,
} from '../lib/local-seo';
import { parseEnquiryIntent, vipTalkUrl } from '../lib/enquiry-intent';

let seq = 0;
function row(partial: Partial<LocalSeoListingRow>): LocalSeoListingRow {
  seq += 1;
  return {
    id: `id-${seq}`,
    slug: `project-${seq}`,
    title: `Project ${seq}`,
    price_text: '$800,000',
    beds_text: '3 Bedroom',
    sqft_text: null,
    image_url: null,
    city: 'Brampton',
    developer: 'Builder',
    selling_status: 'Selling Now',
    neighborhood: null,
    created_at: '2026-12-01T00:00:00Z',
    deposit_list: [],
    highlights: [],
    price_basis: null,
    ...partial,
  };
}

function unit(partial: Partial<LocalSeoUnitRow>): LocalSeoUnitRow {
  seq += 1;
  return {
    id: `unit-${seq}`,
    project_id: 'id-1',
    unit_label: '21 ft Urban Town',
    floor_plan_name: null,
    beds: 3,
    baths: 2,
    sqft_min: 1400,
    sqft_max: 1400,
    price_cents: 70_000_000,
    price_basis: 'hst_included',
    source: 'Builder sheet',
    last_verified_at: '2026-11-27T00:00:00Z',
    verification_state: 'verified',
    status: 'available',
    ...partial,
  };
}

describe('parseLandingSlug', () => {
  it('parses known combos and rejects unknown ones', () => {
    expect(parseLandingSlug('townhomes')?.kind).toBe('type');
    expect(parseLandingSlug('under-900k')?.band).toBe(900_000);
    expect(parseLandingSlug('townhomes-under-900k')?.kind).toBe('type-budget');
    expect(parseLandingSlug('3-bedroom-townhomes-under-900k')).toMatchObject({
      kind: 'plan',
      beds: 3,
      type: 'town',
    });
    expect(parseLandingSlug('rentals')).toBeNull();
    expect(parseLandingSlug('townhomes-under-123k')).toBeNull();
    expect(parseLandingSlug('9-bedroom-townhomes-under-900k')).toBeNull();
  });
});

describe('buildLocalSeoIndex eligibility', () => {
  it('existence only since Dec 21, 2026 (>=1); pipeline never counts', () => {
    // Fixtures must name the type explicitly ("Townhome"): since the
    // Dec 9 type-evidence tightening a bare "Town" (town centre/hall)
    // is not townhome evidence and counts for no type landing.
    const bareTown = buildLocalSeoIndex(
      Array.from({ length: 6 }, (_, i) => row({ title: `Town Project ${i}` })),
      [],
    );
    expect(bareTown.landings.get('brampton/townhomes')!.activeCount).toBe(0);
    const towns = Array.from({ length: 5 }, (_, i) =>
      row({ title: `Townhome Project ${i}`, price_text: '$800,000' }),
    );
    const pipeline = row({
      title: 'Townhome Pipeline',
      price_text: '$700,000',
      selling_status: 'Coming Soon',
    });
    const index = buildLocalSeoIndex([...towns, pipeline], []);
    const landing = index.landings.get('brampton/townhomes-under-900k')!;
    expect(landing.activeCount).toBe(5);
    expect(landing.pipelineCount).toBe(1);
    expect(landing.eligible).toBe(true);
    expect(index.eligible.map((l) => l.href)).toContain(landing.href);

    const six = buildLocalSeoIndex([...towns, row({ title: 'Townhome Six' })], []);
    expect(six.landings.get('brampton/townhomes-under-900k')!.eligible).toBe(true);
  });

  it('budget uses exact starting price only — decade bands never qualify', () => {
    const banded = Array.from({ length: 6 }, (_, i) =>
      row({ title: `Town Band ${i}`, price_text: 'Townhomes from the $600,000s' }),
    );
    const index = buildLocalSeoIndex(banded, []);
    expect(index.landings.get('brampton/townhomes')!.activeCount).toBe(6);
    expect(index.landings.get('brampton/townhomes-under-900k')!.activeCount).toBe(0);
    expect(index.landings.get('brampton/under-900k')!.eligible).toBe(false);
  });

  it('type comes only from the listing own text; semi beats detached', () => {
    const rows = [
      ...Array.from({ length: 6 }, (_, i) =>
        row({ title: `Semi-Detached Homes ${i}`, price_text: '$900,000' }),
      ),
      row({ title: 'Mystery Project', beds_text: 'See floor plans' }),
    ];
    const index = buildLocalSeoIndex(rows, []);
    expect(index.landings.get('brampton/semi-detached')!.activeCount).toBe(6);
    expect(index.landings.get('brampton/detached-homes')!.activeCount).toBe(0);
  });

  it('plan pages need same-unit beds+price+type, verified, >=1 unit', () => {
    const a = row({ title: 'Alpha' });
    const b = row({ title: 'Beta' });
    const units = [
      unit({ project_id: a.id, price_cents: 61_999_000 }),
      unit({ project_id: a.id, price_cents: 65_000_000 }),
      unit({ project_id: b.id, price_cents: 82_499_000 }),
      // Wrong beds, unverified, and type-less label must not count.
      unit({ project_id: b.id, beds: 2 }),
      unit({ project_id: b.id, verification_state: 'project-level' }),
      unit({ project_id: b.id, unit_label: 'The Archdale' }),
      unit({ project_id: b.id, price_cents: 95_000_000 }),
    ];
    const index = buildLocalSeoIndex([a, b], units);
    const landing = index.landings.get('brampton/3-bedroom-townhomes-under-900k')!;
    expect(landing.unitCount).toBe(3);
    expect(landing.activeCount).toBe(2);
    expect(landing.eligible).toBe(true);
    expect(landing.cards[0].plan?.planLabel).toContain('Urban Town');

    const thin = buildLocalSeoIndex([a, b], units.slice(0, 2));
    expect(thin.landings.get('brampton/3-bedroom-townhomes-under-900k')!.eligible).toBe(true);
    const none = buildLocalSeoIndex([a, b], []);
    expect(none.landings.get('brampton/3-bedroom-townhomes-under-900k')!.eligible).toBe(false);

    // Maya pattern: label names no type, project title does — counts.
    // A label naming a different type never counts.
    const maya = row({ title: 'Maya Urban Towns' });
    const withMaya = buildLocalSeoIndex(
      [a, b, maya],
      [
        ...units.slice(0, 3),
        unit({ project_id: maya.id, unit_label: 'Unit 62 — The Poppy', floor_plan_name: 'Poppy' }),
        unit({ project_id: maya.id, unit_label: 'Condo Suite 9' }),
      ],
    );
    const landing2 = withMaya.landings.get('brampton/3-bedroom-townhomes-under-900k')!;
    expect(landing2.unitCount).toBe(4);
    expect(landing2.activeCount).toBe(3);
  });

  it('Alberta cities get no landings', () => {
    const rows = Array.from({ length: 8 }, (_, i) =>
      row({ city: 'Calgary', title: `Calgary Condos ${i}` }),
    );
    const index = buildLocalSeoIndex(rows, []);
    expect(index.cities.has('calgary')).toBe(false);
    expect(index.eligible).toHaveLength(0);
  });

  it('alternatives widen criteria and always include the city hub', () => {
    const rows = Array.from({ length: 7 }, (_, i) =>
      row({ title: `Townhome Project ${i}`, price_text: '$850,000' }),
    );
    const index = buildLocalSeoIndex(rows, []);
    const thin = index.landings.get('brampton/townhomes-under-500k')!;
    expect(thin.eligible).toBe(false);
    const alts = landingAlternatives(index, thin);
    expect(alts.some((a) => a.href === '/cities/brampton/townhomes-under-700k')).toBe(false);
    expect(alts.some((a) => a.href === '/cities/brampton/townhomes')).toBe(true);
    expect(alts[alts.length - 1].href).toBe('/cities/brampton');
  });
});

describe('enquiry intent with city + slug', () => {
  it('round-trips city, slug, title and plan label', () => {
    const url = vipTalkUrl({
      projectTitle: 'Heritage Heights',
      projectSlug: 'heritage-heights',
      city: 'Brampton',
      model: '21 ft Urban Town',
    });
    const parsed = parseEnquiryIntent(url.split('?')[1]);
    expect(parsed).toMatchObject({
      type: 'vip',
      project: 'Heritage Heights',
      projectSlug: 'heritage-heights',
      city: 'Brampton',
      model: '21 ft Urban Town',
    });
  });
});
