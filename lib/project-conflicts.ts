// lib/project-conflicts.ts — conflicting claims inside one project
// record (Dec 3, 2026 audit, Arbor Grove).
//
// A record can carry two different answers to the same question in
// different fields: Arbor Grove's neighbourhood field places it north
// of Castlemore Rd / west of Gore Rd while a highlight places it at
// Countryside Dr & McVean Dr. The template must not silently present
// both as settled fact, and must not pick a winner — no builder
// evidence on file decides it. These detectors find the detectable
// conflicts so the page can label them ("conflicting claims on file —
// confirm with the builder") and Sam can resolve them from builder
// evidence. Detection is deliberately narrow: only explicit
// intersection claims and explicit "from $X" price claims count, so
// ordinary descriptive text ("near Gore Meadows") never trips it.

import { parsePriceCents, parsePriceBand } from './finance';

const ROAD_SUFFIX =
  '(?:Rd|Road|Dr|Drive|Ave|Avenue|St|Street|Blvd|Boulevard|Cres|Crescent|Crt|Court|Ln|Lane|Way|Pkwy|Parkway|Hwy|Highway|Line|Side\\s?road)';
const ROAD_RE = new RegExp(
  `\\b([A-Z][A-Za-z'’]+(?:\\s+[A-Z][A-Za-z'’]+)?\\s+${ROAD_SUFFIX})\\b`,
  'g',
);
const INTERSECTION_RE = new RegExp(
  `\\b([A-Z][A-Za-z'’]+(?:\\s+[A-Z][A-Za-z'’]+)?\\s+${ROAD_SUFFIX})\\s*(?:&|and)\\s*([A-Z][A-Za-z'’]+(?:\\s+[A-Z][A-Za-z'’]+)?\\s+${ROAD_SUFFIX})\\b`,
);

function roadsIn(text: string): string[] {
  const out: string[] = [];
  for (const m of (text || '').matchAll(ROAD_RE)) {
    const road = m[1].replace(/\s+/g, ' ').trim();
    if (!out.some((r) => r.toLowerCase() === road.toLowerCase())) out.push(road);
  }
  return out;
}

export interface LocationConflict {
  /** The neighbourhood field's claim, verbatim. */
  neighbourhoodClaim: string;
  /** The highlight line carrying the different intersection, verbatim. */
  highlightClaim: string;
}

/**
 * Two different intersection claims in one record: an explicit
 * "A & B" intersection in the highlights that shares no road with the
 * two-plus roads named in the neighbourhood field, or two different
 * explicit intersections across the highlights themselves. Returns
 * null when the claims agree or either side states no intersection.
 */
export function detectLocationConflict(
  neighbourhood: string | null | undefined,
  highlights: string[],
): LocationConflict | null {
  const intersections: Array<{ pair: string[]; line: string }> = [];
  for (const line of highlights ?? []) {
    if (typeof line !== 'string') continue;
    const m = line.match(INTERSECTION_RE);
    if (m) intersections.push({ pair: [m[1], m[2]], line: line.trim() });
  }
  if (intersections.length === 0) return null;

  const first = intersections[0];
  const firstRoads = first.pair.map((r) => r.toLowerCase());
  const second = intersections.find(
    (x) => !x.pair.some((r) => firstRoads.includes(r.toLowerCase())),
  );
  if (second) {
    return { neighbourhoodClaim: first.line, highlightClaim: second.line };
  }

  const hood = (neighbourhood || '').trim();
  const hoodRoads = roadsIn(hood);
  if (
    hood &&
    hoodRoads.length >= 2 &&
    !hoodRoads.some((r) => firstRoads.includes(r.toLowerCase()))
  ) {
    return { neighbourhoodClaim: hood, highlightClaim: first.line };
  }
  return null;
}

export interface PriceConflict {
  /** The headline starting price in dollars. */
  headlineDollars: number;
  /** The differing "from $X" figure in dollars. */
  claimDollars: number;
  /** The line carrying the differing figure, verbatim. */
  claimLine: string;
}

/** One "Towns from $629,990" style claim, typed by home type when the
 *  text names one. Cornerstone shape (QA Dec 18): headline carries
 *  TWO typed claims (towns $629,990; detached $1,049,990) and a
 *  highlight agrees on towns but prices detached at $1,099,990. The
 *  old detector compared every claim to the FIRST headline figure,
 *  so a legitimate detached price read as a towns conflict and the
 *  whole price was withheld/mislabelled. Claims are modelled per
 *  type: only a same-type disagreement is a conflict, and only that
 *  type's figure is withheld. */
export interface TypedPriceClaim {
  /** Normalized home type ('town' | 'detached' | 'semi' | 'condo') or null. */
  type: string | null;
  dollars: number;
  line: string;
}

const CLAIM_TYPE_RE =
  /\b(townhomes?|townhouses?|towns?|detached|singles?|semi(?:-detached)?|condos?|bungalows?)\b[^$;]{0,24}?(?:from|starting\s+(?:from|at))\s+\$([\d,]+)/gi;
const UNTYPED_CLAIM_RE = /(?:from|starting\s+(?:from|at))\s+\$([\d,]+)/gi;

function normalizeClaimType(raw: string): string {
  const t = raw.toLowerCase();
  if (t.startsWith('town')) return 'town';
  if (t.startsWith('semi')) return 'semi';
  if (t.startsWith('condo')) return 'condo';
  return 'detached'; // detached / single / bungalow
}

export function parseTypedPriceClaims(
  text: string | null | undefined,
): TypedPriceClaim[] {
  const out: TypedPriceClaim[] = [];
  if (!text || /deposit/i.test(text) && !/from\s+\$/i.test(text)) return out;
  for (const line of String(text).split(/\n+/)) {
    if (/^\s*deposit/i.test(line)) continue;
    const typedSpans: Array<[number, number]> = [];
    for (const m of line.matchAll(CLAIM_TYPE_RE)) {
      const dollars = Number(m[2].replace(/,/g, ''));
      if (dollars > 0) {
        out.push({ type: normalizeClaimType(m[1]), dollars, line: line.trim() });
        typedSpans.push([m.index, m.index + m[0].length]);
      }
    }
    for (const m of line.matchAll(UNTYPED_CLAIM_RE)) {
      if (typedSpans.some(([a, b]) => m.index >= a && m.index < b)) continue;
      const dollars = Number(m[1].replace(/,/g, ''));
      if (dollars > 0) out.push({ type: null, dollars, line: line.trim() });
    }
  }
  return out;
}

/**
 * An explicit "from $X" / "starting at $X" claim in the highlights or
 * incentives that disagrees with the headline claim FOR THE SAME
 * home type (or, for untyped claims, with every headline claim).
 * Deposit lines never count (a deposit total is not a price), and a
 * descriptive band headline has no exact figure to conflict with.
 */
export function detectPriceConflict(
  priceText: string | null | undefined,
  lines: string[],
): PriceConflict | null {
  const headlineCents = parsePriceCents(priceText || '');
  if (headlineCents === null || headlineCents <= 0) return null;
  const headlineClaims = parseTypedPriceClaims(priceText);
  const headlineDollars = Math.round(headlineCents / 100);
  for (const line of lines ?? []) {
    if (typeof line !== 'string') continue;
    if (/deposit/i.test(line)) continue;
    for (const claim of parseTypedPriceClaims(line)) {
      if (claim.type) {
        const sameType = headlineClaims.filter((c) => c.type === claim.type);
        const differing = sameType.find((c) => c.dollars !== claim.dollars);
        if (differing) {
          return {
            headlineDollars: differing.dollars,
            claimDollars: claim.dollars,
            claimLine: claim.line,
          };
        }
        // A typed claim for a type the headline never prices is new
        // information, not a conflict with another type's figure —
        // unless the headline price itself is untyped, in which case
        // a differing typed figure contradicts the starting price.
        if (sameType.length === 0) {
          const untyped = headlineClaims.find(
            (c) => !c.type && c.dollars !== claim.dollars,
          );
          if (untyped) {
            return {
              headlineDollars: untyped.dollars,
              claimDollars: claim.dollars,
              claimLine: claim.line,
            };
          }
        }
        continue;
      }
      const known = new Set(headlineClaims.map((c) => c.dollars));
      if (!known.has(claim.dollars) && claim.dollars !== headlineDollars) {
        return {
          headlineDollars,
          claimDollars: claim.dollars,
          claimLine: claim.line,
        };
      }
    }
  }
  return null;
}


export type PriceEvidenceKind = 'exact' | 'band' | 'tba' | 'conflict';
export interface PriceClassification {
  kind: PriceEvidenceKind;
  /** True when no figure may be presented/confirmed until builder confirms. */
  confirmRequired: boolean;
  /** Exact dollars only for kind=exact; null for band/TBA/conflict. */
  exactDollars: number | null;
  label: string;
  conflict: PriceConflict | null;
  /** Every typed claim on file (headline + lines), deduped. */
  claims: TypedPriceClaim[];
  /** Home types whose claims disagree — those figures are withheld. */
  conflictingTypes: string[];
  /** Lowest headline claim whose type is NOT in conflict (the exact
   *  starting price for kind=exact). Null for band/TBA and when every
   *  typed claim conflicts. Calculations may use this figure only
   *  with its type label; a conflicting type's figure never feeds
   *  monthly/finance math. */
  usableExactDollars: number | null;
  usableType: string | null;
}

function claimModel(
  priceText: string | null | undefined,
  lines: string[],
): Pick<PriceClassification, 'claims' | 'conflictingTypes' | 'usableExactDollars' | 'usableType'> {
  const headline = parseTypedPriceClaims(priceText);
  const lineClaims = (lines ?? [])
    .filter((l) => typeof l === 'string' && !/deposit/i.test(l))
    .flatMap((l) => parseTypedPriceClaims(l));
  const seen = new Set<string>();
  const claims = [...headline, ...lineClaims].filter((c) => {
    const k = `${c.type ?? ''}:${c.dollars}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const byType = new Map<string, Set<number>>();
  for (const c of claims) {
    if (!c.type) continue;
    if (!byType.has(c.type)) byType.set(c.type, new Set());
    byType.get(c.type)!.add(c.dollars);
  }
  const conflictingTypes = [...byType.entries()]
    .filter(([, dollars]) => dollars.size > 1)
    .map(([type]) => type);
  const usable = headline
    .filter((c) => !c.type || !conflictingTypes.includes(c.type))
    .sort((a, b) => a.dollars - b.dollars)[0];
  return {
    claims,
    conflictingTypes,
    usableExactDollars: usable?.dollars ?? null,
    usableType: usable?.type ?? null,
  };
}
/**
 * SINGLE SOURCE for price classification (repair preview, Dec 18):
 * every surface (directory matching, project page, cards) classifies
 * through here so a TBA project (Rolling Woods shape) is possible-only
 * everywhere and a conflicting-claims project (Cornerstone shape) is
 * confirm-required everywhere — never confirmed on one surface and
 * unconfirmed on another. Lines = highlights + incentives + facts +
 * description lines the caller has.
 */
export function classifyPriceEvidence(
  priceText: string | null | undefined,
  lines: string[] = [],
): PriceClassification {
  const model = claimModel(priceText, lines);
  const conflict = detectPriceConflict(priceText, lines);
  if (conflict) {
    const types = model.conflictingTypes.length
      ? ` for ${model.conflictingTypes.join(', ')} homes`
      : '';
    return { kind:'conflict', confirmRequired:true, exactDollars:null, conflict, ...model,
      label:`Conflicting price claims on file${types} — confirm with the builder before relying on this figure` };
  }
  const cents = parsePriceCents(priceText || '');
  if (cents !== null && cents > 0) {
    // Multi-type headline: the starting price is the lowest typed
    // claim, not merely the first figure in the string.
    const exactDollars = model.usableExactDollars ?? Math.round(cents / 100);
    return { kind:'exact', confirmRequired:false, exactDollars, conflict:null, ...model,
      usableExactDollars: exactDollars,
      label:'Published starting price — confirm availability with the builder' };
  }
  const band = parsePriceBand(priceText || '');
  if (band) {
    // Highlight band differing from headline band = conflict.
    for (const line of lines) {
      if (typeof line !== 'string' || /deposit/i.test(line)) continue;
      const b = parsePriceBand(line);
      if (b && b.floor !== band.floor) {
        return { kind:'conflict', confirmRequired:true, exactDollars:null, ...model,
          usableExactDollars:null, usableType:null,
          conflict:{ headlineDollars:band.floor, claimDollars:b.floor, claimLine:line.trim() },
          label:'Conflicting price ranges on file — confirm with the builder before relying on this figure' };
      }
    }
    return { kind:'band', confirmRequired:true, exactDollars:null, conflict:null, ...model,
      usableExactDollars:null, usableType:null,
      label:'Published as a descriptive range — exact price needs builder confirmation' };
  }
  return { kind:'tba', confirmRequired:true, exactDollars:null, conflict:null, ...model,
    usableExactDollars:null, usableType:null,
    label:'Pricing TBA — possible match only, not confirmed' };
}
