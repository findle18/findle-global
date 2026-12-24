// lib/developer-aliases.ts — builder identity normalization (remediation
// 2026-11-13, R4).
//
// The listings table carries 344 distinct `developer` strings for 757
// rows: the same firm appears under case variants, suffix variants and a
// handful of outright misspellings, fragmenting developer pages, facets
// and counts. This module is the reviewed alias table: it maps a raw
// source string to a canonical builder identity at the CODE layer only.
// The original source text is always retained (the adapter keeps the raw
// `developer` field untouched); nothing here rewrites the database.
//
// Inclusion rule: a pair is aliased only on CERTAIN evidence (pure case /
// punctuation, or the same project carried under both spellings) or
// STRONG evidence (edit-distance-1 misspelling + same product family /
// partner pairing in-table). "Near-certain" suffix variants from the
// Nov 13 census are included with their evidence noted. Pairs with only
// medium/probable evidence are NOT aliased — they are listed at the
// bottom as flagged-only, pending one external check:
//   - Camcos Living (8) vs Comcos Living (1) — probable typo, no shared
//     project/city evidence in-table.
//   - Brookfield Residential vs Brookfield Residentials — probable typo.
//   - The Daniel Corporation (1) — possible typo of Daniels, could be a
//     distinct small firm.
//   - Mountainview Building Group vs Mountainview Homes — legal vs brand
//     name, no shared projects.
//   - Metropia vs Metropia Urban Landscapes — short vs full form.
//   - Coscorp vs Coscorp Inc.; Smart Living vs SmartLiving;
//     Diamond Corporation vs Diamondcorp — probable variants.
// Joint-venture strings ("Arista, DECO & OPUS Homes", …) are legitimate
// multi-builder credits and are never aliased to a single builder; the
// one exception is a whole-string entry fixing a misspelled partner name
// inside a JV credit (Zancor/Frenbrook), which changes no attribution.
//
// Census + per-pair evidence: ~/workspace/findle-qa/remediation-2026-11-13/
// track-data-queensville.md §3 (run 2026-11-13 against the live table).

/** Normalize a developer string for alias lookup: case/punct/space only. */
export function developerKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** normalized-key → canonical display name. */
const CANONICAL: Record<string, string> = {
  // Case / suffix variants — same projects under both spellings.
  'branthaven': 'Branthaven Homes',
  'branthaven homes': 'Branthaven Homes',
  'opus homes': 'OPUS Homes',
  'great gulf': 'Great Gulf',
  'fusion homes': 'Fusion Homes',
  'deco homes': 'DECO Homes',
  'treasure hill': 'Treasure Hill Homes',
  'treasure hill homes': 'Treasure Hill Homes',
  'caivan': 'Caivan Communities',
  'caivan communities': 'Caivan Communities',
  'daniels corporation': 'The Daniels Corporation',
  'the daniels corporation': 'The Daniels Corporation',
  'greenpark': 'Greenpark Group',
  'greenpark homes': 'Greenpark Group',
  'greenpark group': 'Greenpark Group',
  'greenpark groups': 'Greenpark Group',
  'kingsmen group': 'Kingsmen Group',
  'kingsmen group inc': 'Kingsmen Group',
  'the kingsmen group': 'Kingsmen Group',
  'sean': 'Sean Homes',
  'sean homes': 'Sean Homes',
  'solmar development corp': 'Solmar Development Corp.',
  'solmar developments': 'Solmar Development Corp.',
  'marlin spring development': 'Marlin Spring Developments',
  'marlin spring developments': 'Marlin Spring Developments',
  'remington homes': 'The Remington Group',
  'the remington group': 'The Remington Group',
  'rosehaven': 'Rosehaven Homes',
  'rosehaven homes': 'Rosehaven Homes',
  'empire communities': 'Empire Communities',
  'empire homes': 'Empire Communities',
  'plaza': 'Plaza Corporation',
  'plaza corporation': 'Plaza Corporation',
  'emblem': 'Emblem Developments',
  'emblem developments': 'Emblem Developments',
  'brightstone': 'Brightstone Developments',
  'brightstone developments': 'Brightstone Developments',
  'reids heritage homes': "Reid's Heritage Homes",
  'reid s heritage homes': "Reid's Heritage Homes",
  'countrywide homes': 'CountryWide Homes',
  'country wide homes ltd': 'CountryWide Homes',
  'harlo capital': 'Harlo Capital',
  // Case variant — the firm's own styling is "DiGreen".
  'digreen homes': 'DiGreen Homes',
  // Fernbrook standalone forms.
  'fernbrook': 'Fernbrook Homes',
  'fernbrook homes': 'Fernbrook Homes',
  // Misspellings — strong in-table evidence (see header note + census).
  'tressure hills': 'Treasure Hill Homes', // Mirra family also filed under Treasure Hill, same town
  'roseheavn homes': 'Rosehaven Homes', // transposed letters; Rebecca project family matches
  // Certain-tier duplicate merge 2026-12-23 (Sam picked item 4): remaining
  // variants so re-imported raw strings display canonically.
  'streetside development corporation': 'StreetSide Developments',
  'streetside developments': 'StreetSide Developments',
  'minto': 'Minto Communities',
  'minto communities': 'Minto Communities',
  'homes by avi': 'Homes by Avi',
  'polygon homes': 'Polygon Homes',
  'polygon homes ltd': 'Polygon Homes',
  'menkes developments': 'Menkes Developments',
  'menkes developments ltd': 'Menkes Developments',
  'liberty development corp': 'Liberty Developments',
  'liberty development corporation': 'Liberty Developments',
  'liberty developments': 'Liberty Developments',
  'lamb development corp': 'Lamb Development Corp',
  'adi development': 'ADI Development Group',
  'adi development group': 'ADI Development Group',
  'amexon development': 'Amexon Development Corporation',
  'amexon development corporation': 'Amexon Development Corporation',
  'colpitts developments': 'Colpitts Developments',
  'colpitts developments ltd': 'Colpitts Developments',
  'dava developments': 'Dava Developments',
  'dava developments ltd': 'Dava Developments',
  'flato developments': 'Flato Developments Inc.',
  'flato developments inc': 'Flato Developments Inc.',
  'royalton homes': 'Royalton Homes',
  'royalton homes inc': 'Royalton Homes',
  // Whole-string JV credit with a misspelled partner (attribution unchanged).
  'zancor homes frenbrook': 'Zancor Homes / Fernbrook',
};

/**
 * Canonical builder display name for a raw source string. Returns the
 * trimmed original when no reviewed alias applies — never guesses.
 */
export function canonicalDeveloperName(raw: string | null | undefined): string {
  const original = (raw ?? '').trim();
  if (!original) return '';
  return CANONICAL[developerKey(original)] ?? original;
}

/** True when the raw string is a reviewed alias of a different canonical. */
export function isAliasedDeveloper(raw: string | null | undefined): boolean {
  const original = (raw ?? '').trim();
  if (!original) return false;
  const canonical = CANONICAL[developerKey(original)];
  return canonical !== undefined && canonical !== original;
}
