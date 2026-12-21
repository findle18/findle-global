// Shared listing-detail foundation: classification, price basis, finance
// handoff and commercial math for every category Findle actually carries.
// Categories with no live source (assignments, standalone land/commercial
// feeds) are classified only when an MLS record itself says so — never
// invented inventory.
export type ListingCategory =
  | 'resale-home' | 'condo' | 'rental' | 'pre-construction'
  | 'commercial' | 'land' | 'multi-unit' | 'assignment';

export function classifyListing(input: {
  kind?: string; propertyType?: string; propertySubType?: string; remarks?: string;
}): ListingCategory[] {
  const t = `${input.propertyType ?? ''} ${input.propertySubType ?? ''}`.toLowerCase();
  const cats: ListingCategory[] = [];
  if (input.kind === 'rental') cats.push('rental');
  if (/condo|apartment|co-op|co-ownership/.test(t)) cats.push('condo');
  if (/commercial|industrial|retail|office|business/.test(t)) cats.push('commercial');
  if (/vacant land|land|lot/.test(t) && !/townhouse|detached|semi/.test(t)) cats.push('land');
  if (/duplex|triplex|fourplex|multiplex|multi/.test(t)) cats.push('multi-unit');
  if (/assignment/.test(t) || /\bassignment sale\b/i.test(input.remarks ?? '')) cats.push('assignment');
  if (!cats.length || (input.kind !== 'rental' && !cats.includes('commercial') && !cats.includes('land')))
    if (!cats.includes('resale-home') && input.kind !== 'rental') cats.push('resale-home');
  return cats;
}

export function priceBasisLabel(cats: ListingCategory[], rental: boolean): string {
  if (cats.includes('commercial')) return rental ? 'Asking rent (basis as listed)' : 'Asking price';
  if (rental) return 'Monthly rent';
  if (cats.includes('assignment')) return 'Assignment asking price';
  return 'Asking price';
}

/** Commercial base rent: $/sq ft/year × rentable sq ft ÷ 12. */
export function commercialMonthlyBaseRent(ratePerSqFtYear: number, rentableSqFt: number): number {
  if (!(ratePerSqFtYear > 0) || !(rentableSqFt > 0)) return 0;
  return Math.round((ratePerSqFtYear * rentableSqFt) / 12);
}

/** Finance handoff preserving selected property + price. */
export function financeHref(opts: {
  price?: number; label?: string; listingKey?: string; projectSlug?: string; unitId?: string; rental?: boolean;
}): string {
  const p = new URLSearchParams();
  if (opts.projectSlug) p.set('project', opts.projectSlug);
  if (opts.unitId) p.set('unit', opts.unitId);
  if (opts.listingKey) p.set('listing', opts.listingKey);
  if (opts.price && opts.price > 0) p.set('price', String(Math.round(opts.price)));
  if (opts.label) p.set('property', opts.label.slice(0, 120));
  p.set('source', opts.rental ? 'rental-listing' : 'listing-detail');
  return `/finance/readiness?${p.toString()}`;
}

/** Deposit cash due within windows, from dated instalments (days from signing). */
export function depositWindows(instalments: { days: number; amount: number }[]) {
  const sum = (max: number) => instalments.filter(i => i.days <= max).reduce((s, i) => s + i.amount, 0);
  return { within30: sum(30), within90: sum(90), within365: sum(365), total: sum(Infinity) };
}

/** Cap rate only when both inputs documented. */
export function capRate(price?: number, noi?: number): number | null {
  if (!price || price <= 0 || noi == null) return null;
  return Math.round((noi / price) * 10000) / 100;
}
