// Phase 3 audit fixes (2026-11-27, Days 5–6) — regression tests for the
// pure helpers. No live provider calls; the final section reads the LIVE
// listings table (anon SELECT only, same pattern as stage1-data.test.ts)
// and skips cleanly when .env.local credentials are absent.
//
// lib/supabase.ts creates its client at import time, so the SDK is mocked
// (same pattern as tests/chat-phase-a.test.ts) and the live section pulls
// the REAL client back with vi.importActual.
import { describe, it, expect, vi } from 'vitest';
import dotenv from 'dotenv';

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ from: () => ({}) }),
}));

import { normalizeProjectRow, hasExactPublishedPrice } from '../lib/normalized-project';
import { documentLabel } from '../lib/format';
import { focusSubIntent, composeFocusAnswer } from '../lib/answer-compose';
import { buildNextAction } from '../lib/chat-guide';
import {
  buildPrefillFromRow,
  applyPrefillToDraft,
  emptyDraft,
  listingPriceUpdateOffer,
  singleSchedulePublishedTotal,
  type ProjectPrefill,
} from '../app/components/finance/finance-ui';
import { parseDepositLines } from '../lib/deposits';
import { fmtCents } from '../lib/help-me-choose';
import { compareHeading, depositTotalLabel } from '../app/my-findle/MyFindleClient';
import type { ComparedHome } from '../lib/help-me-choose';

dotenv.config({ path: '.env.local' });

const ROLLING_WOODS_ROW = {
  id: 'f1157cb0-cdc2-447c-9741-371cf43e5cea',
  slug: 'rolling-woods-brampton',
  title: 'Rolling Woods',
  city: 'Brampton',
  developer: 'Regency Property',
  price_text: 'Townhomes from the $600,000s',
  price_basis: null,
  beds_text: '3 - 5 bedrooms',
  sqft_text: '1,325 - 1,971 sq ft',
  deposit_list: ['$80,000 deposit program spread over 180 days'],
  highlights: [
    'Freehold 3- & 4-storey townhomes at 150 Rollingwood Dr, Mavis Rd & Hwy 407',
    '118 townhomes in 6 models; estimated occupancy 2027–2028',
  ],
  facts_list: [],
  incentives_list: [],
  selling_status: 'Selling',
  latitude: null,
  longitude: null,
};

const MAYA_ROW = {
  ...ROLLING_WOODS_ROW,
  id: 'baeaea7c-9760-4a17-8f96-b3cd69a9dc55',
  slug: 'maya-urban-towns-brampton',
  title: 'Maya Urban Towns',
  developer: 'LIV Communities',
  price_text: '$599,990',
  beds_text: '2 Bedroom - 3 Bedroom',
  sqft_text: '1198 - 1709 Sq.Ft',
  deposit_list: ['$80,000 deposit over 210 days — $20,000 on signing, $20,000 at 30 days, $20,000 at 120 days, $20,000 at 210 days (LIV Communities, verified by Circle Nov 7, 2026)'],
  highlights: [],
};

function rollingWoodsFacts() {
  return {
    id: 'f1157cb0-cdc2-447c-9741-371cf43e5cea',
    slug: 'rolling-woods-brampton',
    title: 'Rolling Woods',
    city: 'Brampton',
    developer: 'Regency Property',
    price_text: 'Townhomes from the $600,000s',
    price_basis: null,
    beds_text: '3 - 5 bedrooms',
    sqft_text: '1,325 - 1,971 sq ft',
    selling_status: 'Selling',
    deposit_list: ['$80,000 deposit program spread over 180 days'],
    incentives_list: [],
    highlights: ['118 townhomes in 6 models; estimated occupancy 2027–2028'],
  };
}

describe('item 9 — one shared verified-price field', () => {
  it('a price band is NOT an exact published price (Rolling Woods)', () => {
    const n = normalizeProjectRow(ROLLING_WOODS_ROW);
    expect(n.priceCents.state).toBe('unknown');
    expect(n.priceBand.state).toBe('known');
    expect(hasExactPublishedPrice(n)).toBe(false);
    expect(buildPrefillFromRow(ROLLING_WOODS_ROW).priceVerified).toBe(false);
  });

  it('an exact published price IS verified (Maya $599,990)', () => {
    const n = normalizeProjectRow(MAYA_ROW);
    expect(n.priceCents.state).toBe('known');
    expect(hasExactPublishedPrice(n)).toBe(true);
    expect(buildPrefillFromRow(MAYA_ROW).priceVerified).toBe(true);
  });

  it('a literal $0 is a documented zero, not an unknown', () => {
    const n = normalizeProjectRow({ ...MAYA_ROW, price_text: '$0' });
    expect(n.priceCents.state).toBe('known');
    expect(n.priceCents.value).toBe(0);
    expect(hasExactPublishedPrice(n)).toBe(true);
  });
});

describe('item 8 — document-action labels match their destinations', () => {
  it('a floor-plan file is labelled "View floor plan"', () => {
    expect(documentLabel('https://example.com/Marigold-Floor-Plan.pdf', 0)).toBe('View floor plan');
    expect(documentLabel('https://example.com/floorplans/dahlia.pdf', 0)).toBe('View floor plan');
  });

  it('a spec sheet keeps its filename label (it is not a drawing)', () => {
    expect(documentLabel('https://livhere.ca/images/download/Maya-Unit-62-Spec-Sheet.pdf', 0)).toBe(
      'Maya Unit 62 Spec Sheet',
    );
  });

  it('a price list is labelled by type, date only when the filename carries one', () => {
    // Days 8–30 document labelling superseded the filename label:
    // type only from filename evidence, and a bare month with no
    // day/year is not turned into an invented date.
    expect(documentLabel('https://example.com/Price-List-November.pdf', 0)).toBe('Price list');
    expect(documentLabel('https://example.com/Price-List-November-15-2026.pdf', 0)).toBe(
      'Price list — Nov 15, 2026',
    );
  });

  it('Drive folders keep their accurate labels — unless their contents were verified', () => {
    // The Maya folders were opened Nov 27, 2026 and list only
    // floor-plan images (maya-urban-towns-floor-plan-*), so they are
    // labelled as floor-plan folders, not generic Drive folders.
    expect(documentLabel('https://drive.google.com/drive/folders/15NI3qBOxun36stGd9XRpLekiYE_Zce-6?usp=sharing', 0)).toBe(
      'View floor plans',
    );
    expect(documentLabel('https://drive.google.com/drive/folders/1yYLhCmQiafW-XdwIiEZHq3ta1llDS39e?usp=sharing', 0)).toBe(
      'View floor plans',
    );
    // Dec 3, 2026 audit: bare "Google Drive file/folder" labels are
    // replaced with numbered honest generic labels.
    expect(documentLabel('https://drive.google.com/drive/folders/UNKNOWNFOLDERID?usp=sharing', 0)).toBe(
      'Builder documents folder 1 (Google Drive)',
    );
    expect(documentLabel('https://drive.google.com/file/d/abc123/view?usp=sharing', 0)).toBe(
      'Builder document 1 (Google Drive)',
    );
  });
});

describe('item 15 — chat cash intent', () => {
  it('"How much cash would I need before closing?" is a cash question', () => {
    expect(focusSubIntent('How much cash would I need before closing?')).toBe('cash');
    expect(focusSubIntent('What are the closing costs?')).toBe('cash');
    expect(focusSubIntent('How much money do I need upfront?')).toBe('cash');
  });

  it('closing WITHOUT cash is still a move-in question', () => {
    expect(focusSubIntent('When is closing?')).toBe('movein');
    expect(focusSubIntent('What is the occupancy date?')).toBe('movein');
    expect(focusSubIntent('What is the deposit?')).toBe('deposit');
  });

  it('the cash answer quotes the published deposit, its source and its assumptions', () => {
    const answer = composeFocusAnswer({
      row: rollingWoodsFacts(),
      sub: 'cash',
      correction: false,
      segmentKeyword: null,
      failedCriteria: [],
    });
    expect(answer).toContain('$80,000 deposit program spread over 180 days');
    expect(answer).toContain("builder's published deposit schedule");
    expect(answer).toContain('Assumptions:');
    expect(answer).toContain('separate from the mortgage down payment');
    expect(answer).toContain('Townhomes from the $600,000s');
    expect(answer).not.toContain('Which city are you looking in?');
  });

  it('a project with no published deposit says so instead of inventing a figure', () => {
    const answer = composeFocusAnswer({
      row: { ...rollingWoodsFacts(), deposit_list: [] },
      sub: 'cash',
      correction: false,
      segmentKeyword: null,
      failedCriteria: [],
    });
    expect(answer).toContain("isn't published");
    expect(answer).not.toContain('$0');
  });

  it('the consultation button pre-fills the project', () => {
    const action = buildNextAction({
      focus: { id: 'f1157cb0-cdc2-447c-9741-371cf43e5cea', title: 'Rolling Woods' },
      top: null,
      leadCaptured: false,
      meetingIntent: true,
      meetingLabel: 'Book a consultation',
    });
    expect(action.kind).toBe('meeting');
    expect(action.label).toBe('Book a consultation');
    expect(action.href).toBe('/talk-to-sam?type=consultation&project=Rolling%20Woods');
    expect(action.projectId).toBe('f1157cb0-cdc2-447c-9741-371cf43e5cea');
  });

  it('the default meeting label is unchanged when no override is passed', () => {
    const action = buildNextAction({
      focus: { id: 'x', title: 'Rolling Woods' },
      top: null,
      leadCaptured: false,
      meetingIntent: true,
    });
    expect(action.label).toBe('Request a meeting about Rolling Woods');
  });
});

describe('item 12 — the selected unit carries into Finance', () => {
  const unit62 = {
    id: 'unit-62-test',
    label: 'Unit 62 — The Poppy',
    priceCents: 67499000,
    priceBasis: 'net' as const,
  };

  it('a verified unit price replaces the project starting price', () => {
    const prefill: ProjectPrefill = { ...buildPrefillFromRow(MAYA_ROW), unit: unit62 };
    const draft = applyPrefillToDraft(emptyDraft(), prefill);
    expect(draft.priceCents).toBe(67499000);
    expect(draft.priceBasis).toBe('net');
    expect(draft.priceSource).toBe('selected-unit');
    expect(draft.unitLabel).toBe('Unit 62 — The Poppy');
  });

  it('without a unit the project starting price stands', () => {
    const draft = applyPrefillToDraft(emptyDraft(), buildPrefillFromRow(MAYA_ROW));
    expect(draft.priceCents).toBe(59999000);
    expect(draft.priceSource).toBe('starting-price');
    expect(draft.unitLabel).toBe('');
  });

  it('a unit-priced draft gets NO "listing price changed" offer — the starting price is a different figure, not a newer one', () => {
    const prefill: ProjectPrefill = { ...buildPrefillFromRow(MAYA_ROW), unit: unit62 };
    const draft = applyPrefillToDraft(emptyDraft(), prefill);
    expect(draft.priceSource).toBe('selected-unit');
    expect(draft.sourceSnapshot?.priceCents).toBe(67499000);
    // The project starting price ($599,990) must not be offered as an
    // "update" to the verified unit price ($674,990).
    expect(listingPriceUpdateOffer(draft, buildPrefillFromRow(MAYA_ROW))).toBeNull();
  });

  it('a starting-price draft still gets the offer when the listing price really changes', () => {
    const draft = applyPrefillToDraft(emptyDraft(), buildPrefillFromRow(MAYA_ROW));
    const repriced = { ...buildPrefillFromRow(MAYA_ROW), priceCents: 61999000 };
    expect(listingPriceUpdateOffer(draft, repriced)).toEqual({
      fromCents: 59999000,
      toCents: 61999000,
    });
    expect(listingPriceUpdateOffer(draft, buildPrefillFromRow(MAYA_ROW))).toBeNull();
  });
});

describe('item 7 — a published fixed deposit total is shown even with no exact price', () => {
  const rollingWoodsPlans = parseDepositLines([
    '$80,000 deposit program spread over 180 days',
  ]).plans;

  it('Rolling Woods: the parsed plan carries the $80,000 total, so the section shows it — not "Not published"', () => {
    expect(rollingWoodsPlans).toHaveLength(1);
    expect(rollingWoodsPlans[0].total).toBe(80000);
    expect(rollingWoodsPlans[0].instalments).toBeNull();
    const shown = singleSchedulePublishedTotal(rollingWoodsPlans, null, false);
    expect(shown).toEqual({ cents: 8000000, summary: 'spread over 180 days' });
  });

  it('the fallback never overrides a real engine total', () => {
    expect(singleSchedulePublishedTotal(rollingWoodsPlans, 8000000, false)).toBeNull();
  });

  it('alternatives keep their own totals — no combined fallback', () => {
    expect(singleSchedulePublishedTotal(rollingWoodsPlans, null, true)).toBeNull();
  });

  it('a range total is not a scalar — no fallback', () => {
    const range = parseDepositLines(['Towns: $80,000–$110,000 total, staged signing to 330 days']).plans;
    expect(range[0].total).toBeNull();
    expect(singleSchedulePublishedTotal(range, null, false)).toBeNull();
  });

  it('a plan with instalments stays engine-computed, never re-summed here', () => {
    // Several instalment lines group into one plan with instalments and
    // no scalar total — the engine owns that shape, not this fallback.
    const multi = parseDepositLines([
      '$20,000 on signing',
      '$20,000 at 30 days',
      '$20,000 at 120 days',
    ]).plans;
    expect(multi).toHaveLength(1);
    expect(multi[0].instalments).not.toBeNull();
    expect(multi[0].total).toBeNull();
    expect(singleSchedulePublishedTotal(multi, null, false)).toBeNull();
  });
});

describe('items 6–7 — compare labels and the missing-deposit total', () => {
  const unitChoice = { unitId: 'u1' } as unknown as Parameters<typeof compareHeading>[0][number];
  const projectChoice = { unitId: null } as unknown as Parameters<typeof compareHeading>[0][number];

  it('"Compare floor plans" only when BOTH selections identify actual units', () => {
    expect(compareHeading([unitChoice, unitChoice])).toBe('Compare two floor plans');
    expect(compareHeading([unitChoice, projectChoice])).toBe('Compare two projects');
    expect(compareHeading([projectChoice, projectChoice])).toBe('Compare two projects');
    expect(compareHeading([unitChoice])).toBe('Compare floor plans');
    expect(compareHeading([projectChoice])).toBe('Compare projects');
    expect(compareHeading([])).toBe('Compare projects');
  });

  it('an unpublished deposit total is "Not published", never $0', () => {
    const noWindow = { depositWindow: null } as unknown as ComparedHome;
    const emptyWindow = { depositWindow: { cumulative: [] } } as unknown as ComparedHome;
    expect(depositTotalLabel(noWindow)).toBe('Not published');
    expect(depositTotalLabel(emptyWindow)).toBe('Not published');
    expect(depositTotalLabel(null)).toBe('Not published');
    expect(depositTotalLabel(undefined)).toBe('Not published');
  });

  it('a published deposit total still renders its amount', () => {
    const withTotal = {
      depositWindow: { cumulative: [{ cumulativeCents: 8000000 }] },
    } as unknown as ComparedHome;
    expect(depositTotalLabel(withTotal)).toBe(fmtCents(8000000));
    expect(depositTotalLabel(withTotal)).not.toBe('$0');
  });
});

// --- Live data checks (anon SELECT only; skip without credentials) ---
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const hasEnv = Boolean(url && anonKey);

// The static import of the SDK is the mock (see top of file); the real
// client for the read-only live probes comes from importActual.
async function liveClient() {
  const actual = await vi.importActual<typeof import('@supabase/supabase-js')>(
    '@supabase/supabase-js',
  );
  return actual.createClient(url, anonKey);
}

describe('live data — Maya merge + phone cleanup (item 2, 11)', () => {
  it.skipIf(!hasEnv)('exactly one Maya row survives, with the sourced deposit', async () => {
    const sb = await liveClient();
    const { data, error } = await sb
      .from('c21_portal_listings')
      .select('id,slug,title,price_text,address_text,deposit_list,highlights')
      .ilike('title', '%maya%');
    expect(error).toBeNull();
    expect(data?.length).toBe(1);
    const row = data![0];
    expect(row.slug).toBe('maya-urban-towns-brampton');
    expect(row.price_text).toBe('From $559,990'); // repinned Dec 21, 2026: live Maya price (E2E specs assert the same)
    expect(row.address_text).toContain('11613 Bramalea Road');
    expect((row.deposit_list ?? []).join(' ')).toContain('$80,000 deposit over 210 days');
    expect((row.highlights ?? []).join(' ')).toContain('73 townhomes at 11613 Bramalea Rd'); // repinned Dec 21, 2026: 'Needs review' highlight replaced by sourced copy
  });

  it.skipIf(!hasEnv)('Unit 62 (Poppy) is a verified unit of Maya Urban Towns', async () => {
    const sb = await liveClient();
    const { data, error } = await sb
      .from('project_units')
      .select('unit_label,floor_plan_name,beds,baths,sqft_min,price_cents,price_basis,verification_state,status')
      .eq('project_id', 'baeaea7c-9760-4a17-8f96-b3cd69a9dc55')
      .eq('unit_label', 'Unit 62 — The Poppy')
      .single();
    expect(error).toBeNull();
    expect(data?.floor_plan_name).toBe('Poppy');
    expect(data?.beds).toBe(3);
    expect(Number(data?.baths)).toBe(2.5);
    expect(data?.sqft_min).toBe(1686);
    expect(data?.price_cents).toBe(67499000);
    expect(data?.price_basis).toBe('net');
    expect(data?.verification_state).toBe('verified');
    expect(data?.status).toBe('available');
  });

  it.skipIf(!hasEnv)('no builder sales phone number remains in any highlights', async () => {
    const sb = await liveClient();
    const phoneRe = /\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}/;
    const { data, error } = await sb.from('c21_portal_listings').select('id,title,highlights');
    expect(error).toBeNull();
    const offenders = (data ?? []).filter((r) =>
      (r.highlights ?? []).some((h: string) => phoneRe.test(h)),
    );
    expect(offenders).toEqual([]);
  });
});
