// tests/price-plan-audit.test.ts — Price & Floor Plan Audit (2026-11-27).
//
// Pure-logic tests only — fictional fixtures, NEVER live listings.
// Proves the seven test cases (a)–(g) at the logic level; the live
// findings behind (a), (b) and (f) are seeded from verified reads
// (see ~/workspace/findle-qa/price-plan-audit-2026-11-26/02-build.md),
// not from these fixtures.

import { describe, it, expect } from 'vitest';
import {
  AUDIT_FIXTURE_CASES,
  AUDIT_PLACEMENTS,
  PILOT_PROJECTS,
  bandFloorAsNumber,
  checkStartingPriceSupport,
  classifyPlacementPrice,
  comparePlanToUnit,
  documentLinkInspectability,
  evidenceForProject,
  isSoldOutStillAdvertised,
  issueDedupeKey,
  noDatedSourceMessage,
  pageRenderVerdict,
  parsePriceSegments,
  resolveGate,
  soldOutPlacementsMessage,
  unsupportedStartingPriceMessage,
} from '../lib/price-plan-audit';
import { parsePriceCents } from '../lib/finance';

// --- Case (b): band-floor divergence ------------------------------------
// Rolling Woods: "Townhomes from the $600,000s". Exact-only parsers
// return null; the directory filter / Explore picker return the
// $600,000 floor as if exact.
describe('(b) band-floor divergence — exact-only rule', () => {
  it('classifies a decade band as band, never exact', () => {
    const c = classifyPlacementPrice('Townhomes from the $600,000s');
    expect(c.kind).toBe('band');
    expect(c.cents).toBeNull();
    expect(parsePriceCents('Townhomes from the $600,000s')).toBeNull();
  });

  it('detects the directory / Explore band-floor-as-number divergence', () => {
    expect(bandFloorAsNumber('Townhomes from the $600,000s')).toBe(60000000);
    // Exact prices do not diverge.
    expect(bandFloorAsNumber('$799,990')).toBeNull();
    expect(bandFloorAsNumber('Coming soon')).toBeNull();
  });

  it('parses multi-price lines per segment (Bridgelands)', () => {
    const segs = parsePriceSegments('Towns from the $700,000s; detached from the $1.1Ms (net of HST rebate)');
    expect(segs).toHaveLength(2);
    expect(segs[0].label).toMatch(/towns/i);
    expect(segs[0].kind).toBe('band');
    expect(segs[0].cents).toBeNull();
    expect(segs[1].label).toMatch(/detached/i);
    expect(segs[1].kind).toBe('band');
    // The HST basis is still detectable on the second segment.
    expect(segs[1].basis).toBe('net');
  });

  it('keeps an exact "From $X" starting price parseable', () => {
    const c = classifyPlacementPrice('From $711,000');
    expect(c.kind).toBe('exact');
    expect(c.cents).toBe(71100000);
  });
});

// --- Case (a): sold unit still supplies the advertised starting price ---
describe('(a) sold-out projects still advertise their price', () => {
  it('flags a Sold Out row carrying an exact $ price', () => {
    expect(isSoldOutStillAdvertised('Sold Out', '$1,579,900')).toBe(true);
    expect(isSoldOutStillAdvertised('Sold Out', 'Coming soon')).toBe(false);
    expect(isSoldOutStillAdvertised('Selling Now', '$1,579,900')).toBe(false);
  });

  it('names every placement in the explanation, not just the project page', () => {
    const msg = soldOutPlacementsMessage('Classic Drive', '$1,579,900');
    expect(msg).toContain('Classic Drive');
    expect(msg).toContain('$1,579,900');
    expect(msg).toContain('every placement');
  });
});

// --- Starting-price support: Heritage / Parkside (real pilot figures) ---
describe('starting-price support — headline vs verified available units', () => {
  const heritageUnits = [
    { label: 'The Archdale', priceCents: 61999000, priceBasis: 'hst_included', status: 'available', verificationState: 'verified' },
    { label: 'The Edinburg', priceCents: 83699000, priceBasis: 'hst_included', status: 'available', verificationState: 'verified' },
  ];
  const parksideUnits = [
    { label: 'The Ancona', priceCents: 79999000, priceBasis: 'hst_included', status: 'available', verificationState: 'verified' },
    { label: 'The Dartmouth', priceCents: 86999000, priceBasis: 'hst_included', status: 'available', verificationState: 'verified' },
  ];

  it('Heritage $799,990 is UNSUPPORTED — inside the range but matches no unit', () => {
    const r = checkStartingPriceSupport(79999000, heritageUnits);
    expect(r.state).toBe('unsupported');
    if (r.state === 'unsupported') {
      expect(r.minCents).toBe(61999000);
      expect(r.maxCents).toBe(83699000);
    }
    const msg = unsupportedStartingPriceMessage('Heritage Heights', 79999000, 61999000, 83699000, '2026-10-20');
    expect(msg).toContain('$799,990');
    expect(msg).toContain('$619,990');
    expect(msg).toContain('$836,990');
    expect(msg).toContain('2026-10-20');
  });

  it('Parkside $759,990 is UNSUPPORTED — below the cheapest verified unit', () => {
    const r = checkStartingPriceSupport(75999000, parksideUnits);
    expect(r.state).toBe('unsupported');
  });

  it('a headline that matches a verified available unit is SUPPORTED', () => {
    const r = checkStartingPriceSupport(61999000, heritageUnits);
    expect(r.state).toBe('supported');
    if (r.state === 'supported') expect(r.unitLabel).toBe('The Archdale');
  });

  it('no verified units means availability UNKNOWN — never inferred', () => {
    const r = checkStartingPriceSupport(61999000, []);
    expect(r.state).toBe('unknown');
    if (r.state === 'unknown') expect(r.reason).toMatch(/unknown/i);
    // A sold unit cannot support a starting price either.
    const sold = checkStartingPriceSupport(61999000, [
      { label: 'The Archdale', priceCents: 61999000, priceBasis: 'hst_included', status: 'sold', verificationState: 'verified' },
    ]);
    expect(sold.state).toBe('unknown');
  });
});

// --- Case (f): no dated builder source -----------------------------------
describe('(f) no dated builder source — first-class state', () => {
  it('evidence is empty without a dated sheet or external verified sheet', () => {
    const ev = evidenceForProject('68c785cc-008a-4ad6-bca7-0e109b8fed4a', [], new Date('2026-11-27T00:00:00Z'));
    expect(ev.sheetDate).toBeNull();
    expect(ev.sheetSource).toBeNull();
    expect(ev.withinWindow).toBe(false);
  });

  it('a stale sheet is flagged, not treated as current', () => {
    const ev = evidenceForProject('2316ed7b-c058-431b-8866-902c5c0c0471', [], new Date('2026-11-27T00:00:00Z'));
    expect(ev.sheetDate).toBe('2026-01-28');
    expect(ev.stale).toBe(true);
    expect(ev.withinWindow).toBe(false);
  });

  it('a current sheet is within the window', () => {
    const ev = evidenceForProject('60586363-57f7-4527-87b7-82217f744ea8', [], new Date('2026-11-27T00:00:00Z'));
    expect(ev.sheetDate).toBe('2026-10-20');
    expect(ev.stale).toBe(false);
    expect(ev.withinWindow).toBe(true);
  });

  it('the missing-evidence message names exactly what is missing', () => {
    const msg = noDatedSourceMessage('Maya Towns', 1, 'Drive links only (kind unknown from URL)');
    expect(msg).toContain('no dated builder source');
    expect(msg).toContain('Maya Towns');
  });
});

// --- Cases (c) + (d): plan identity + blank render ------------------------
describe('(c) wrong-model plan + (d) blank render', () => {
  it('a plan for another model is WRONG MODEL, not "renders"', () => {
    const r = comparePlanToUnit(
      { modelCode: 'The Bordeaux', beds: 3, sqft: 1625 },
      { modelCode: 'The Ancona', beds: 3, sqftMin: 1500, sqftMax: 1500 },
    );
    expect(r.verdict).toBe('wrong-model');
    expect(r.mismatches.join(' ')).toMatch(/model code/);
  });

  it('a matching plan renders', () => {
    const r = comparePlanToUnit(
      { modelCode: 'The Ancona', beds: 3, sqft: 1500 },
      { modelCode: 'The Ancona', beds: 3, sqftMin: 1500, sqftMax: 1500 },
    );
    expect(r.verdict).toBe('renders');
    expect(r.mismatches).toHaveLength(0);
  });

  it('a page with no text layer is a blank candidate, never "renders"', () => {
    expect(pageRenderVerdict('')).toBe('blank-candidate');
    expect(pageRenderVerdict('   \n  ')).toBe('blank-candidate');
    expect(pageRenderVerdict('THE ANCONA — 3 BEDROOM TOWNHOME 1,500 SQ FT')).toBe('renders');
  });

  it('a Drive folder is uninspectable — never verified because it loaded', () => {
    const folder = documentLinkInspectability('https://drive.google.com/drive/folders/1yYLhCmQiafW-XdwIiEZHq3ta1llDS39e?usp=sharing');
    expect(folder.inspectable).toBe(false);
    expect(folder.reason).toMatch(/Drive folder/);
    const file = documentLinkInspectability('https://drive.google.com/file/d/1nPC_1X9pB58ieUqLU7AV-2KRRa_Cljzv/view?usp=drive_link');
    expect(file.inspectable).toBe(false);
    expect(file.reason).toMatch(/viewer/);
    const pdf = documentLinkInspectability('https://paradisedevelopments.com/now-selling/fall-multi-site-sales/pdf/pricelist/pricelist-heritage.pdf');
    expect(pdf.inspectable).toBe(true);
  });
});

// --- Case (g): resolve gate ------------------------------------------------
describe('(g) recheck-EVERY-placement before resolving', () => {
  it('blocks resolve while any affected placement is unrechecked', () => {
    const gate = resolveGate(['P1', 'P2'], { P1: '2026-11-27T10:00:00Z', P2: null }, '2026-11-27T09:00:00Z');
    expect(gate.canResolve).toBe(false);
    expect(gate.unrechecked).toEqual(['P2']);
  });

  it('blocks resolve when a placement was checked BEFORE the correction', () => {
    const gate = resolveGate(['P1', 'P2'], { P1: '2026-11-27T10:00:00Z', P2: '2026-11-27T08:00:00Z' }, '2026-11-27T09:00:00Z');
    expect(gate.canResolve).toBe(false);
    expect(gate.unrechecked).toEqual(['P2']);
  });

  it('allows resolve once every affected placement was rechecked after the correction', () => {
    const gate = resolveGate(['P1', 'P2'], { P1: '2026-11-27T10:00:00Z', P2: '2026-11-27T10:30:00Z' }, '2026-11-27T09:00:00Z');
    expect(gate.canResolve).toBe(true);
    expect(gate.unrechecked).toEqual([]);
  });
});

// --- Dedupe, inventory, fixtures ------------------------------------------
describe('dedupe + inventory + fixture catalogue', () => {
  it('repeated runs reuse the same dedupe key (no duplicates)', () => {
    const a = issueDedupeKey('60586363-57f7-4527-87b7-82217f744ea8', 'headline-vs-verified-units');
    const b = issueDedupeKey('60586363-57f7-4527-87b7-82217f744ea8', 'headline-vs-verified-units');
    expect(a).toBe(b);
    // Placement-specific checks differ per document.
    const c = issueDedupeKey('68c785cc-008a-4ad6-bca7-0e109b8fed4a', 'document-uninspectable', 'P4', 'https://x.example/a');
    const d = issueDedupeKey('68c785cc-008a-4ad6-bca7-0e109b8fed4a', 'document-uninspectable', 'P4', 'https://x.example/b');
    expect(c).not.toBe(d);
  });

  it('the placement inventory covers P1–P18 and records P18 as absent', () => {
    expect(AUDIT_PLACEMENTS).toHaveLength(18);
    const p18 = AUDIT_PLACEMENTS.find((p) => p.code === 'P18');
    expect(p18?.exists).toBe(false);
    expect(AUDIT_PLACEMENTS.filter((p) => p.kind === 'price')).toHaveLength(16);
    expect(AUDIT_PLACEMENTS.filter((p) => p.kind === 'plan')).toHaveLength(2);
  });

  it('the pilot is the HMC five plus Arbor Grove (6, coordinator-selected)', () => {
    expect(PILOT_PROJECTS).toHaveLength(6);
    expect(PILOT_PROJECTS.map((p) => p.title)).toEqual([
      'Heritage Heights', 'Parkside Heights', 'Rolling Woods', 'Maya Towns', 'Daniels MPV2-TH', 'Arbor Grove',
    ]);
  });

  it('all seven prove-it cases are catalogued, with real vs fixture labelled', () => {
    expect(AUDIT_FIXTURE_CASES.map((c) => c.id)).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    const real = AUDIT_FIXTURE_CASES.filter((c) => c.realData === 'real').map((c) => c.id);
    expect(real).toEqual(['a', 'b', 'f']);
  });
});
