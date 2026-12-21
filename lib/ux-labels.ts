// Shared field-specific verification + price-row helpers (UX spec Dec 10).
// One vocabulary across search / project / compare / finance: a published
// starting price is NOT a verified model price. Only a dated builder-sheet
// check may say "verified", and it names the field + date.
export function priceVerificationLabel(opts:{exactPricePublished:boolean;verifiedDate?:string|null;priceBasisLabel?:string|null}):string{
  const basis=opts.priceBasisLabel?` · ${opts.priceBasisLabel}`:'';
  if(opts.verifiedDate) return `Starting price verified ${opts.verifiedDate}${basis} · Model price needs confirmation`;
  if(opts.exactPricePublished) return `Starting price published${basis} · Model price needs confirmation`;
  return `Starting price not published${basis} · Model price needs confirmation`;
}
export const MODEL_PRICE_LABEL='Model price needs confirmation';
/** Split a long multi-type price line into one row per home type/segment so
 *  cards wrap instead of clipping (Cornerstone). Never invents a segment. */
export function splitPriceRows(text:string):string[]{
  const s=(text||'').trim(); if(!s) return [];
  const bySep=s.split(/\s*[·;|]\s*/).map(x=>x.trim()).filter(Boolean);
  if(bySep.length>1) return bySep;
  // "Townhomes from $629,990 Detached from $899,990" / "..., Detached ..."
  const re=/(?=(?:Townhomes?|Townhouses?|Detached|Semi[- ]detached|Condos?|Stacked(?: towns?)?)\s+(?:from|starting))/gi;
  const parts=s.split(re).map(x=>x.replace(/[,\s]+$/,'').trim()).filter(Boolean);
  return parts.length>1?parts:[s];
}
export function possibleReasonLabel(missing:string[]):string{
  const clean=[...new Set(missing.map(m=>m.trim()).filter(Boolean))];
  if(!clean.length) return 'Possible match';
  return `Possible match — ${clean.join(', ').toLowerCase()} needs confirmation`;
}
