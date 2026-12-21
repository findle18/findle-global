// Phase 1 search brain (Sam, Dec 18, 2026): deterministic natural-language
// layer on top of parseFiltersDeterministic. Same layout, smarter inside:
// typo correction, conversational refinements against prior filters, and
// editable chips describing exactly what was recognized. No MLS data, no AI
// call needed for recognized queries.
import {
  parseFiltersDeterministic, emptySearchFilters, type SearchFilters,
} from "./project-matching";

const CORRECTIONS: [RegExp, string, string][] = [
  [/\borchid park\b/gi, "Orchard Park", "Orchid Park → Orchard Park"],
  [/\bmissisagua\b/gi, "Mississauga", "Missisagua → Mississauga"],
  [/\bbramptn\b/gi, "Brampton", "Bramptn → Brampton"],
  [/\bcaledn\b/gi, "Caledon", "Caledn → Caledon"],
  [/\btownhoms?\b/gi, "townhomes", "townhom → townhomes"],
  [/\bdetatched\b/gi, "detached", "detatched → detached"],
];

export interface SearchChip { key: string; label: string; param: string | null }
export interface SearchBrainResult {
  filters: SearchFilters;
  correctedQuery: string;
  corrections: string[];
  chips: SearchChip[];
  recognized: string[];
  isRefinement: boolean;
}

export function runSearchBrain(query: string, prior?: Partial<SearchFilters> | null): SearchBrainResult {
  let corrected = query.trim().slice(0,500);
  const corrections: string[] = [];
  for (const [re, to, label] of CORRECTIONS) {
    if (re.test(corrected)) { corrected = corrected.replace(re, to); corrections.push(label); }
  }
  const base: SearchFilters = { ...emptySearchFilters(), ...(prior ?? {}), mustHaves: [...(prior?.mustHaves ?? [])] };
  const q = corrected.toLowerCase();
  const isRefinement = /\b(cheaper|closer|remove|add|only|bigger|smaller)\b/.test(q) && !!(base.city || base.maxPrice || base.propertyType || base.minBeds);
  const f = parseFiltersDeterministic(corrected, base);

  // Conversational refinements (context kept from prior filters).
  if (/\b(make it |show )?(cheaper|less expensive|lower price)\b/.test(q) && base.maxPrice) {
    f.maxPrice = Math.round(base.maxPrice * 0.9 / 1000) * 1000;
  }
  if (/\bremove condos?\b|\bno condos?\b/.test(q) && f.propertyType === "condo") f.propertyType = null;
  if (/\bremove condos?\b|\bno condos?\b/.test(q)) f.mustHaves = [...new Set([...f.mustHaves, "no condos"])];
  if (/\b(add )?(a )?finished basement\b/.test(q)) f.mustHaves = [...new Set([...f.mustHaves, "finished basement"])];
  if (/\bcorner lots?\b/.test(q)) f.mustHaves = [...new Set([...f.mustHaves, "corner lot"])];
  if (/\bdouble garage\b/.test(q)) { f.minParking = Math.max(f.minParking ?? 0, 2); f.mustHaves = [...new Set([...f.mustHaves, "double garage"])]; }
  if (/\bbigger\b/.test(q) && base.minBeds) f.minBeds = base.minBeds + 1;

  // Deposit / closing / affordability recognized (display + chips; deposit
  // filtering stays on project data, never invented).
  const recognized: string[] = [];
  const dep = q.match(/deposit[^$]*\$?\s*([\d,]+)\s*(k)?/);
  if (dep) recognized.push(`Deposit under $${(parseFloat(dep[1].replace(/,/g, "")) * (dep[2] ? 1000 : 1)).toLocaleString("en-CA")}`);
  const closing = q.match(/closing (?:in )?(20\d\d)/);
  if (closing) recognized.push(`Closing ${closing[1]}`);
  const income = q.match(/earn[^$]*\$?\s*([\d,]+)\s*(k)?/);
  const saved = q.match(/saved[^$]*\$?\s*([\d,]+)\s*(k)?/);
  if (income && saved) {
    const inc = parseFloat(income[1].replace(/,/g, "")) * (income[2] ? 1000 : 1);
    const sav = parseFloat(saved[1].replace(/,/g, "")) * (saved[2] ? 1000 : 1);
    // Rough affordability guide only (4x income + savings), labelled estimate.
    if (!f.maxPrice) f.maxPrice = Math.round((inc * 4 + sav) / 1000) * 1000;
    recognized.push(`Affordability estimate from $${inc.toLocaleString("en-CA")} income + $${sav.toLocaleString("en-CA")} saved — confirm with lender`);
  }

  const chips: SearchChip[] = [];
  if (f.city) chips.push({ key: "city", label: f.city, param: "city" });
  if (f.propertyType) chips.push({ key: "type", label: f.propertyType, param: "type" });
  if (f.minBeds) chips.push({ key: "beds", label: `${f.minBeds}+ beds`, param: "beds" });
  if (f.maxPrice) chips.push({ key: "maxPrice", label: `Under $${f.maxPrice.toLocaleString("en-CA")}`, param: "maxPrice" });
  if (f.occupancyBefore) chips.push({ key: "occ", label: `Occupancy before ${f.occupancyBefore}`, param: null });
  for (const mh of f.mustHaves) chips.push({ key: `mh-${mh}`, label: mh, param: null });
  for (const r of recognized) chips.push({ key: `r-${r}`, label: r, param: null });

  return { filters: f, correctedQuery: corrected, corrections, chips, recognized, isRefinement };
}
