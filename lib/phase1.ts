// Phase 1 (Dec 14, 2026): paste-saved-address matching, shared lists with
// co-buyer votes, MLS saved-search alerts. Pure logic only — no DB, no AI,
// and never any VOW/sold data (IDX active sale/rental + pre-con only).

export type SharedKind = 'mls_sale' | 'mls_rental' | 'precon';
export const SHARED_KINDS: SharedKind[] = ['mls_sale', 'mls_rental', 'precon'];

export interface SharedItemInput { kind: SharedKind; refKey: string }

/** Server-generated internal href for a validated item. Client hrefs are never trusted. */
export function sharedItemHref(kind: SharedKind, refKey: string): string | null {
  if (kind === 'precon') {
    return /^[a-z0-9][a-z0-9-]{0,120}$/.test(refKey) ? `/projects/${refKey}` : null;
  }
  if (kind === 'mls_sale' || kind === 'mls_rental') {
    return /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/.test(refKey) ? `/mls/${encodeURIComponent(refKey)}` : null;
  }
  return null;
}

export function validateSharedItems(raw: unknown): { items: SharedItemInput[]; error: string | null } {
  if (!Array.isArray(raw) || raw.length === 0) return { items: [], error: 'Add at least one home to share.' };
  if (raw.length > 30) return { items: [], error: 'A shared list can hold at most 30 homes.' };
  const seen = new Set<string>(); const items: SharedItemInput[] = [];
  for (const r of raw) {
    const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
    const kind = o.kind as SharedKind;
    const refKey = typeof o.refKey === 'string' ? o.refKey.trim() : '';
    if (!SHARED_KINDS.includes(kind) || !sharedItemHref(kind, refKey)) {
      return { items: [], error: 'One home has an invalid type or reference.' };
    }
    const key = `${kind}:${refKey}`;
    if (!seen.has(key)) { seen.add(key); items.push({ kind, refKey }); }
  }
  return { items, error: null };
}

export function cleanLabel(raw: unknown, fallback: string, max = 80): string {
  const s = typeof raw === 'string' ? raw.replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, max) : '';
  return s || fallback;
}

// ---- Address matching -------------------------------------------------------
const SUFFIX: Record<string, string> = {
  street: 'st', avenue: 'ave', road: 'rd', drive: 'dr', crescent: 'cres',
  boulevard: 'blvd', court: 'ct', lane: 'ln', trail: 'trl', parkway: 'pkwy',
  place: 'pl', circle: 'cir', terrace: 'terr', highway: 'hwy', square: 'sq',
  north: 'n', south: 's', east: 'e', west: 'w',
};
const DROP = new Set(['unit', 'suite', 'apt', 'apartment', 'on', 'ontario', 'canada', 'the']);

export interface ParsedAddress { number: string | null; core: string[]; postal: string | null; tokens: string[] }

export function parseAddress(raw: string): ParsedAddress {
  const postalMatch = raw.toUpperCase().match(/[A-Z]\d[A-Z][ -]?\d[A-Z]\d/);
  const postal = postalMatch ? postalMatch[0].replace(/[ -]/g, '') : null;
  let s = raw.toLowerCase().replace(/[a-z]\d[a-z][ -]?\d[a-z]\d/g, ' ');
  // Drop a leading unit designator like "1205 - 123 Main St" or "#1205 123 Main".
  s = s.replace(/^\s*#?\s*\d{1,6}\s*[-–]\s*(?=\d)/, ' ');
  s = s.replace(/[^a-z0-9 ]/g, ' ');
  const tokens = s.split(/\s+/).filter(Boolean)
    .map((t) => SUFFIX[t] ?? t)
    .filter((t) => !DROP.has(t));
  const numIdx = tokens.findIndex((t) => /^\d+[a-z]?$/.test(t));
  const number = numIdx >= 0 ? tokens[numIdx] : null;
  // Core street-name tokens: after the number, before suffix/direction/city noise.
  const suffixes = new Set(Object.values(SUFFIX));
  const core: string[] = [];
  if (numIdx >= 0) {
    for (const t of tokens.slice(numIdx + 1)) {
      if (suffixes.has(t) || /^\d+$/.test(t)) break;
      core.push(t);
      if (core.length >= 4) break;
    }
  }
  return { number, core, postal, tokens };
}

/**
 * Score 0..1 that two address strings are the same home. Requires the same
 * street number and overlapping street-name core; postal code agreement is a
 * strong boost, disagreement a veto when both are present and cores are weak.
 */
export function addressScore(aRaw: string, bRaw: string): number {
  const a = parseAddress(aRaw); const b = parseAddress(bRaw);
  if (!a.number || !b.number || a.number !== b.number) return 0;
  if (a.core.length === 0 || b.core.length === 0) return 0;
  const bSet = new Set(b.core);
  const overlap = a.core.filter((t) => bSet.has(t)).length;
  if (overlap === 0) return 0;
  const coreScore = overlap / Math.max(a.core.length, b.core.length);
  let score = 0.55 + 0.35 * coreScore;
  if (a.postal && b.postal) score += a.postal === b.postal ? 0.1 : -0.25;
  return Math.max(0, Math.min(1, score));
}
export const ADDRESS_MATCH_THRESHOLD = 0.8;

export function parsePastedAddresses(text: string): string[] {
  return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 30)
    .map((l) => l.slice(0, 200));
}

// ---- MLS alert filters ------------------------------------------------------
export interface MlsAlertFilters {
  kind: 'sale' | 'rental'; city: string | null;
  minPrice: number | null; maxPrice: number | null;
  minBeds: number | null; homeType: string | null;
  /** Phase 0: 'daily' digest (default) or 'instant' as detected. */
  frequency: 'instant' | 'daily';
}
export function normalizeAlertFilters(raw: unknown): { filters: MlsAlertFilters; error: string | null } {
  const f = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const kind = f.kind === 'rental' ? 'rental' : f.kind === 'sale' || f.kind == null || f.kind === '' ? 'sale' : null;
  if (!kind) return { filters: null as never, error: 'Choose for-sale or rental alerts.' };
  const num = (v: unknown, max: number): number | null | -1 => {
    if (v == null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n) : -1;
  };
  const minPrice = num(f.minPrice, 100_000_000); const maxPrice = num(f.maxPrice, 100_000_000);
  const minBeds = num(f.minBeds, 20);
  if (minPrice === -1 || maxPrice === -1 || minBeds === -1) {
    return { filters: null as never, error: 'Price and bedroom filters must be sensible numbers.' };
  }
  if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
    return { filters: null as never, error: 'Minimum price cannot be above maximum price.' };
  }
  const city = typeof f.city === 'string' && f.city.trim() ? cleanLabel(f.city, '', 60) : null;
  const homeType = typeof f.homeType === 'string' && f.homeType.trim() ? cleanLabel(f.homeType, '', 40) : null;
  if (!city && minPrice == null && maxPrice == null && minBeds == null && !homeType) {
    return { filters: null as never, error: 'Add at least one filter (city, price, beds or type) so alerts stay useful.' };
  }
  const frequency = f.frequency === 'instant' ? 'instant' : 'daily';
  return { filters: { kind, city, minPrice, maxPrice, minBeds, homeType, frequency }, error: null };
}

export const ALERT_CONSENT_VERSION = 'mls-alerts-2026-12-16';
export const ALERT_CONSENT_TEXT =
  'Email me MLS® saved-search alerts (new listings and price drops matching these filters, at the frequency I chose; if a home leaves the market, a sign-in link only — sold prices are never emailed). I can unsubscribe at any time.';

export function isValidEmail(email: string): boolean {
  return /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email) && email.length <= 254;
}
