import { describe, expect, it } from 'vitest';
process.env.NEXT_PUBLIC_SUPABASE_URL ??= 'https://test.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= 'test-anon-key';
const { applyPrefillToDraft, emptyDraft } = await import('../app/components/finance/finance-ui');
type ProjectPrefill = Parameters<typeof applyPrefillToDraft>[1];
import { addSavedAcrossStores, canonicalSavedKey, readSavedIds } from '../lib/saved-homes';
import { mergeDirectoryParams } from '../lib/project-matching';

const prefill = (id: string, priceCents: number): ProjectPrefill => ({
  id, slug: id, title: id, city: 'Brampton', developer: 'Builder', priceText: '', priceCents,
  priceBasis: 'net', depositPlans: [], depositPayee: null, incentives: [], occupancyLines: [],
  closingLines: [], noCondoFees: false, isPilot: false, pilotNote: '', priceVerified: false,
});

describe('guided flow P0', () => {
  it('clears prior-project finance assumptions on project change', () => {
    const prior = { ...emptyDraft(), projectId: 'old', priceCents: 79_999_000, plannedDownCents: 15_999_800, plannedDownPct: 20, ratePct: 5, paidDeposits: [{ label: 'Paid', amountCents: 100, date: '2026-01-01', deductedFromFunds: true } as never], occupancyDate: '2028-01-01', planName: 'Old plan', savedPlanId: 'saved-1', fundsCents: 20_000_000, firstTimeBuyer: true } as ReturnType<typeof emptyDraft>;
    const next = applyPrefillToDraft(prior, prefill('arbor-grove', 71_100_000));
    expect(next.priceCents).toBe(71_100_000);
    expect(next.plannedDownCents).toBeNull();
    expect(next.plannedDownPct).toBeNull();
    expect(next.ratePct).toBeNull();
    expect(next.paidDeposits).toEqual([]);
    expect(next.occupancyDate).toBe('');
    expect(next.savedPlanId).toBeNull();
    expect(next.planName).toContain('arbor-grove');
    expect(next.fundsCents).toBe(20_000_000);
    expect(next.firstTimeBuyer).toBe(true);
  });

  it('directory save uses canonical saved stores', () => {
    const data = new Map<string,string>();
    const store = { getItem: (k:string)=>data.get(k) ?? null, setItem: (k:string,v:string)=>{data.set(k,v);} };
    addSavedAcrossStores(store, { id:'local-c21-abc', listing_id:'c21-abc', listing_title:'A', source:'directory', created_at:'2026-12-08T00:00:00Z' });
    expect(readSavedIds(store).has(canonicalSavedKey('c21-abc'))).toBe(true);
    expect(data.has('findle_favorites')).toBe(true);
    expect(data.has('mymove_saved')).toBe(true);
  });

  it('preserves directory filters when merging params', () => {
    const qs = mergeDirectoryParams({ q:'3-bedroom freehold townhomes in Brampton under $900K', city:'Brampton' }, { view:'map' });
    expect(qs).toContain('city=Brampton');
    expect(qs).toContain('view=map');
    expect(decodeURIComponent(qs.replace(/\+/g,' '))).toContain('Brampton under $900K');
  });
});
