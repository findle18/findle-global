/**
 * DEMO RESALE ADAPTER — clearly labelled demonstration data.
 *
 * Real resale/MLS data requires a licensed feed. Sam's brokerage
 * (Century 21 Property Zone Realty Inc.) must sponsor an IDX/VOW/DLA
 * agreement via dataagreements@trreb.ca before live resale listings
 * can appear here. Do NOT scrape REALM or reuse member credentials.
 *
 * When the licensed feed is live:
 *  1. Implement `fetchLiveResale()` against the approved RESO/IDX endpoint.
 *  2. Set `RESALE_SOURCE = 'live'` and fill `lastRefresh`.
 *  3. Remove this demo dataset or gate it behind `?demo=1`.
 */

import { FINDLEGPT_DEMO_RESALE_ENABLED } from "./flags";

export const RESALE_SOURCE = "demo" as "demo" | "live";
export const RESALE_DEMO_NOTICE =
  "Demo resale data — sample listings for illustration. Live MLS data requires a licensed feed (in progress).";
export const RESALE_LAST_REFRESH = "2026-11-04 (demo snapshot)";

export interface DemoListing {
  id: string;
  address: string;
  city: string;
  price: number;
  beds: number;
  baths: number;
  parking: number;
  sqft: string;
  type: string;
  status: string;
  mls: string;
}

export const DEMO_RESALE: DemoListing[] = [
  {
    id: "demo-1",
    address: "42 Larkspur Rd",
    city: "Brampton",
    price: 899900,
    beds: 4,
    baths: 3,
    parking: 2,
    sqft: "1,800–2,000",
    type: "Detached",
    status: "For Sale",
    mls: "DEMO-W1000001",
  },
  {
    id: "demo-2",
    address: "18 Fernforest Dr",
    city: "Brampton",
    price: 949000,
    beds: 4,
    baths: 4,
    parking: 2,
    sqft: "2,100–2,400",
    type: "Detached",
    status: "For Sale",
    mls: "DEMO-W1000002",
  },
  {
    id: "demo-3",
    address: "7 Silk Oak Ct",
    city: "Mississauga",
    price: 1099000,
    beds: 4,
    baths: 3,
    parking: 2,
    sqft: "2,000–2,300",
    type: "Detached",
    status: "For Sale",
    mls: "DEMO-W1000003",
  },
  {
    id: "demo-4",
    address: "305 Burnhamthorpe Rd W #PH2",
    city: "Mississauga",
    price: 749000,
    beds: 2,
    baths: 2,
    parking: 1,
    sqft: "1,100–1,300",
    type: "Condo",
    status: "For Sale",
    mls: "DEMO-W1000004",
  },
  {
    id: "demo-5",
    address: "22 Oakfield Dr",
    city: "Oakville",
    price: 825000,
    beds: 3,
    baths: 3,
    parking: 1,
    sqft: "1,600–1,800",
    type: "Townhome",
    status: "For Sale",
    mls: "DEMO-W1000005",
  },
];

export function searchDemoResale(filters: {
  city?: string | null;
  maxPrice?: number | null;
  minBeds?: number | null;
  minBaths?: number | null;
  minParking?: number | null;
  type?: string | null;
}): DemoListing[] {
  // PR1: demo hidden by default (lib/flags.ts). Resale answers come
  // from the live MLS® feed or say "no matches".
  if (!FINDLEGPT_DEMO_RESALE_ENABLED) return [];
  return DEMO_RESALE.filter((l) => {
    if (filters.city && !l.city.toLowerCase().includes(filters.city.toLowerCase()))
      return false;
    if (filters.maxPrice && l.price > filters.maxPrice) return false;
    if (filters.minBeds && l.beds < filters.minBeds) return false;
    if (filters.minBaths && l.baths < filters.minBaths) return false;
    if (filters.minParking && l.parking < filters.minParking) return false;
    if (filters.type && !l.type.toLowerCase().includes(filters.type.toLowerCase()))
      return false;
    return true;
  });
}
