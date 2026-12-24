// Share cards (2026-12-24). Sam's rule: shared MLS®/rental cards carry
// ONLY Sam's info — never the listing agent, co-listing brokerage, or
// any commission. The listing page itself keeps full PropTx brokerage
// + MLS® attribution; the share text names Sam + his brokerage
// disclosure and points back to that page.
export const SAM_SHARE = {
  name: 'Sam Sharma',
  title: 'REALTOR®',
  brokerage: 'Century 21 Property Zone Realty Inc., Brokerage',
  phone: '905-805-4955',
  profileUrl: 'https://www.findle.global/agents/sam-sharma',
};

export function samProfileShareText(): string {
  return `${SAM_SHARE.name}, ${SAM_SHARE.title} — ${SAM_SHARE.brokerage}. Luxury pre-construction, resale and investor deals across the GTA. Call ${SAM_SHARE.phone}.`;
}

export function listingShareText(input: {
  address?: string | null;
  city?: string | null;
  priceText: string;
  rental?: boolean;
  mlsNumber?: string | null;
}): string {
  const where = [input.address, input.city].filter(Boolean).join(', ') || 'Ontario home';
  const kind = input.rental ? 'For lease' : 'For sale';
  const mls = input.mlsNumber ? ` MLS® ${input.mlsNumber} (listing brokerage shown on Findle).` : '';
  return `${kind}: ${where} — ${input.priceText}${input.rental ? '/month' : ''}.${mls} Shared by ${SAM_SHARE.name}, ${SAM_SHARE.title}, ${SAM_SHARE.brokerage}. Call ${SAM_SHARE.phone}.`;
}

/** REALM-shared listing (e.g. Lionhead): Sam pastes his REALM share
 *  link; the text carries only Sam. Never scrape/login to REALM. */
export function realmShareText(input: {
  address: string;
  priceText?: string;
  realmUrl: string;
}): string {
  const price = input.priceText ? ` — ${input.priceText}` : '';
  return `For sale: ${input.address}${price}. Details: ${input.realmUrl} Shared by ${SAM_SHARE.name}, ${SAM_SHARE.title}, ${SAM_SHARE.brokerage}. Call ${SAM_SHARE.phone}.`;
}
