// Sample rentals ONLY — My Findle preview fixture (2026-11-26).
//
// SAMPLE fixture ONLY — demo data for /my-findle. Never insert into any
// live table (public.c21_portal_listings or otherwise). Addresses, rents,
// availability and viewing slots below are invented sample values for the
// preview flow only and are labelled SAMPLE everywhere they appear.
// Fixed-rent listings for the pilot; no bidding, no live billing.
//
// Ontario note (wording pending Sam/legal confirmation): no security
// deposit beyond first + last month's rent is shown anywhere here.
export interface SampleViewingSlot {
  id: string;
  /** Display label, e.g. "Sat Dec 5, 2026 · 11:00 AM". Sample date. */
  label: string;
  /** YYYY-MM-DD sample date (for the request record only). */
  date: string;
}

export interface SampleRental {
  id: string;
  address: string;
  area: string;
  city: 'Brampton' | 'Mississauga';
  type: 'Detached' | 'Semi-Detached' | 'Townhouse' | 'Condo Apartment';
  beds: number;
  baths: number;
  sqft: number;
  /** Monthly rent in dollars (sample). */
  monthlyRent: number;
  /** Sample availability label. */
  availableDate: string;
  listerType: 'owner' | 'realtor';
  listerName: string;
  parking: string;
  pets: string;
  utilitiesIncluded: string;
  amenities: string[];
  viewingSlots: SampleViewingSlot[];
}

export const SAMPLE_RENTALS: SampleRental[] = [
  {
    id: 'sample-rent-brampton-1',
    address: '48 Samplegate Drive',
    area: 'Mount Pleasant',
    city: 'Brampton',
    type: 'Townhouse',
    beds: 3,
    baths: 3,
    sqft: 1650,
    monthlyRent: 2600,
    availableDate: 'Dec 15, 2026 (sample)',
    listerType: 'owner',
    listerName: 'Sample Owner',
    parking: '1 garage + driveway',
    pets: 'Small pets considered',
    utilitiesIncluded: 'Water included; hydro extra',
    amenities: ['Finished basement', 'Main-floor laundry', 'Deck', 'Near Mount Pleasant GO'],
    viewingSlots: [
      { id: 's1a', label: 'Sat Dec 5, 2026 · 11:00 AM', date: '2026-12-05' },
      { id: 's1b', label: 'Sat Dec 5, 2026 · 2:00 PM', date: '2026-12-05' },
      { id: 's1c', label: 'Sun Dec 6, 2026 · 12:00 PM', date: '2026-12-06' },
    ],
  },
  {
    id: 'sample-rent-brampton-2',
    address: '112 Samplewood Crescent',
    area: 'Bramalea',
    city: 'Brampton',
    type: 'Semi-Detached',
    beds: 3,
    baths: 2,
    sqft: 1420,
    monthlyRent: 2400,
    availableDate: 'Jan 1, 2027 (sample)',
    listerType: 'realtor',
    listerName: 'Sample Realtor',
    parking: 'Driveway, 2 cars',
    pets: 'No pets',
    utilitiesIncluded: 'Tenant pays all utilities',
    amenities: ['Updated kitchen', 'Backyard', 'Separate entrance to basement (not included)'],
    viewingSlots: [
      { id: 's2a', label: 'Sat Dec 5, 2026 · 10:00 AM', date: '2026-12-05' },
      { id: 's2b', label: 'Wed Dec 9, 2026 · 6:00 PM', date: '2026-12-09' },
    ],
  },
  {
    id: 'sample-rent-brampton-3',
    address: '7 Samplefield Road',
    area: 'Credit Valley',
    city: 'Brampton',
    type: 'Detached',
    beds: 4,
    baths: 3,
    sqft: 2100,
    monthlyRent: 3200,
    availableDate: 'Dec 20, 2026 (sample)',
    listerType: 'owner',
    listerName: 'Sample Owner',
    parking: 'Double garage',
    pets: 'Pets welcome',
    utilitiesIncluded: 'Water included; hydro + gas extra',
    amenities: ['Main-floor bedroom', 'Walkout basement', 'Large lot', 'Near schools'],
    viewingSlots: [
      { id: 's3a', label: 'Sun Dec 6, 2026 · 1:00 PM', date: '2026-12-06' },
      { id: 's3b', label: 'Sat Dec 12, 2026 · 11:00 AM', date: '2026-12-12' },
    ],
  },
  {
    id: 'sample-rent-mississauga-1',
    address: '220 Sampleview Terrace, Unit 1804',
    area: 'City Centre',
    city: 'Mississauga',
    type: 'Condo Apartment',
    beds: 2,
    baths: 2,
    sqft: 980,
    monthlyRent: 2550,
    availableDate: 'Dec 15, 2026 (sample)',
    listerType: 'realtor',
    listerName: 'Sample Realtor',
    parking: '1 underground spot + locker',
    pets: 'Cats only (condo rules)',
    utilitiesIncluded: 'Water + heat included',
    amenities: ['Gym + pool', 'Concierge', 'Balcony', 'Steps to Square One'],
    viewingSlots: [
      { id: 's4a', label: 'Sat Dec 5, 2026 · 1:00 PM', date: '2026-12-05' },
      { id: 's4b', label: 'Tue Dec 8, 2026 · 5:30 PM', date: '2026-12-08' },
    ],
  },
  {
    id: 'sample-rent-mississauga-2',
    address: '64 Samplepark Avenue',
    area: 'Cooksville',
    city: 'Mississauga',
    type: 'Townhouse',
    beds: 2,
    baths: 2,
    sqft: 1180,
    monthlyRent: 2300,
    availableDate: 'Jan 1, 2027 (sample)',
    listerType: 'owner',
    listerName: 'Sample Owner',
    parking: '1 outdoor spot',
    pets: 'Small pets considered',
    utilitiesIncluded: 'Tenant pays all utilities',
    amenities: ['New flooring', 'Patio', 'Near Cooksville GO'],
    viewingSlots: [
      { id: 's5a', label: 'Sun Dec 6, 2026 · 11:00 AM', date: '2026-12-06' },
      { id: 's5b', label: 'Sat Dec 12, 2026 · 2:00 PM', date: '2026-12-12' },
    ],
  },
  {
    id: 'sample-rent-mississauga-3',
    address: '901 Samplegate Boulevard, Unit 402',
    area: 'Port Credit',
    city: 'Mississauga',
    type: 'Condo Apartment',
    beds: 2,
    baths: 1,
    sqft: 860,
    monthlyRent: 2450,
    availableDate: 'Dec 20, 2026 (sample)',
    listerType: 'realtor',
    listerName: 'Sample Realtor',
    parking: '1 underground spot',
    pets: 'No pets (condo rules)',
    utilitiesIncluded: 'Heat + water included',
    amenities: ['Lake view', 'Gym', 'Steps to Port Credit GO'],
    viewingSlots: [
      { id: 's6a', label: 'Sat Dec 5, 2026 · 3:00 PM', date: '2026-12-05' },
      { id: 's6b', label: 'Sun Dec 13, 2026 · 12:00 PM', date: '2026-12-13' },
    ],
  },
];

export function formatRent(dollars: number): string {
  return '$' + dollars.toLocaleString('en-CA') + '/mo';
}

// Words that carry no rental meaning ("Show me 2-bedroom rentals in
// Mississauga" — "show"/"me" must not filter out every sample). The
// free-text tail below only keeps words longer than 2 letters, so
// "show" would otherwise reject all 6 samples. "near" is the same
// kind of word: the brief's example "2-bedroom rentals near Port
// Credit GO" must match the Port Credit sample — "port"/"credit"
// do the matching, "near" carries none.
const RENT_FILLER_WORDS = /\b(show|me|find|please|looking|look|get|want|need|any|some|near)\b/g;

export interface RentQueryFilters {
  city?: 'All' | 'Brampton' | 'Mississauga';
  maxRent?: number;
  minBeds?: number;
  /** YYYY-MM-DD: the visitor wants to move in by this date. A listing
   *  only passes when its published availability is on or before it.
   *  Unknown availability never passes a move-date filter. */
  moveDate?: string;
  /** Must-haves the visitor ticked (parking / pets allowed /
   *  utilities included). Derived from each listing's own published
   *  strings — never invented (see rentalMustHaves). */
  mustHaves?: RentMustHave[];
}

/** Must-have keys the rent filters understand. */
export type RentMustHave = 'parking' | 'pets' | 'utilities-included';

const MUST_HAVE_LABELS: Record<RentMustHave, string> = {
  parking: 'Parking included',
  pets: 'Pets allowed',
  'utilities-included': 'Utilities included',
};

export function mustHaveLabel(h: RentMustHave): string {
  return MUST_HAVE_LABELS[h];
}

/**
 * What a listing actually offers, derived ONLY from its own published
 * strings — nothing invented:
 * - parking: the listing names a parking arrangement.
 * - pets: the pets line welcomes or considers pets ("Cats only" counts
 *   as allowed-with-limits; "No pets" does not).
 * - utilities-included: the utilities line says something is included
 *   ("Tenant pays all utilities" does not).
 */
export function rentalMustHaves(r: SampleRental): Record<RentMustHave, boolean> {
  const pets = r.pets.toLowerCase();
  const utils = r.utilitiesIncluded.toLowerCase();
  return {
    parking: r.parking.trim().length > 0 && !/no parking/i.test(r.parking),
    pets: /welcome|considered|cats only/i.test(pets) && !/no pets/i.test(pets),
    'utilities-included': /included/i.test(utils) && !/tenant pays all/i.test(utils),
  };
}

/**
 * The sample availability label ("Dec 15, 2026 (sample)") as a
 * YYYY-MM-DD date, or null when it cannot be parsed. Live listings
 * will carry a real availability date in this same slot.
 */
export function sampleAvailableDate(r: SampleRental): string | null {
  const cleaned = r.availableDate.replace(/\(sample\)/i, '').trim();
  const d = new Date(`${cleaned} 12:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const MONTH_NAMES = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

/**
 * A month named in the query ("…in Ottawa for February") as the LAST
 * day of the next occurrence of that month (YYYY-MM-DD), or null.
 * "For February" means moved in by the end of February — so the
 * cutoff is the month's last day, never an invented exact move date.
 * `from` defaults to today; tests pass a fixed date.
 */
export function parseMoveMonth(query: string, from: Date = new Date()): string | null {
  const q = query.toLowerCase();
  const idx = MONTH_NAMES.findIndex((m) => new RegExp(`\\b${m}\\b`).test(q));
  if (idx < 0) return null;
  let year = from.getFullYear();
  if (idx < from.getMonth() || (idx === from.getMonth() && from.getDate() > 1)) {
    // This year's occurrence is already past (or this month, already
    // underway) — the visitor means next year's.
    if (idx <= from.getMonth()) year += 1;
  }
  const lastDay = new Date(year, idx + 1, 0).getDate();
  return `${year}-${String(idx + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

/** Ontario cities the SAMPLE catalogue does not cover. A query naming
 *  one of these honestly matches zero samples — the UI says so instead
 *  of silently substituting Brampton/Mississauga. */
const UNSUPPORTED_CITIES = [
  'Ottawa', 'Toronto', 'Hamilton', 'London', 'Kitchener', 'Waterloo',
  'Vaughan', 'Markham', 'Oakville', 'Burlington', 'Oshawa', 'Windsor',
  'Kingston', 'Barrie', 'Guelph', 'Cambridge', 'Whitby', 'Ajax',
  'Pickering', 'Richmond Hill', 'Milton', 'Caledon', 'Brantford',
  'Scarborough', 'Etobicoke', 'North York', 'Niagara Falls', 'St. Catharines',
];

/** The unsupported Ontario city named in the query, if any — null for
 *  Brampton / Mississauga / no city. Title-cased for display. */
export function detectUnsupportedCity(query: string): string | null {
  const q = query.toLowerCase();
  for (const city of UNSUPPORTED_CITIES) {
    if (new RegExp(`\\b${city.toLowerCase().replace('.', '\\.')}\\b`).test(q)) return city;
  }
  return null;
}

/**
 * The homepage rent search over the SAMPLE fixtures — the same matching
 * the MyFindleClient rent view used inline (beds are a minimum, city +
 * "under $X" are exact, the remaining words must all appear in the
 * listing text). Extracted pure so the prompt's example questions can
 * be tested against the real matcher.
 */
export function matchSampleRentals(
  query: string,
  rentals: SampleRental[] = SAMPLE_RENTALS,
  filters: RentQueryFilters = {},
): SampleRental[] {
  const q = query.trim().toLowerCase();
  const bedWords: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
  const bedMatch = q.match(/(one|two|three|four|five|\d)[- ]?(bedroom|bed)/);
  const bedsNeed = bedMatch ? (bedWords[bedMatch[1]] ?? Number(bedMatch[1])) : 0;
  const cityNeed = q.includes('brampton') ? 'Brampton' : q.includes('mississauga') ? 'Mississauga' : null;
  // "under $900K" is a $900,000 cap, not $900 — the K/M suffix matters:
  // without it a buy-side price ("under $900K") would wipe every rental.
  const maxMatch = q.match(/under\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(k|thousand|m|million)?/);
  const maxNeed = maxMatch
    ? Number(maxMatch[1].replace(/,/g, '')) * (maxMatch[2] === 'k' || maxMatch[2] === 'thousand' ? 1000 : maxMatch[2] === 'm' || maxMatch[2] === 'million' ? 1000000 : 1)
    : null;
  // A month named in the query ("for February") is a move-by date: the
  // last day of the next occurrence of that month. It is a filter, not
  // a free-text word — "february" must not also have to appear in the
  // listing text, or it would wipe every sample.
  const monthCutoff = parseMoveMonth(q);
  const unsupportedCity = detectUnsupportedCity(q);
  const monthRe = new RegExp(`\\b(${MONTH_NAMES.join('|')})\\b`, 'g');
  const free = q
    .replace(/(one|two|three|four|five|\d)[- ]?(bedroom|bed)s?/g, ' ')
    .replace(/under\s*\$?\s*[\d,]+/g, ' ')
    .replace(RENT_FILLER_WORDS, ' ')
    .replace(monthRe, ' ')
    .replace(/\brentals?\b|\bin\b|\bfor\b/g, ' ')
    .split(/[^a-z]+/)
    .filter((w) => w.length > 2 && w !== 'brampton' && w !== 'mississauga' && w !== unsupportedCity?.toLowerCase());
  const cityFilter = filters.city ?? 'All';
  const maxRent = filters.maxRent ?? 4000;
  const minBeds = filters.minBeds ?? 0;
  // Explicit move date (filter control) wins over a month named in the
  // query; either way the listing must be available on or before it.
  // Unknown availability never passes a move-date filter.
  const moveCutoff = filters.moveDate ?? monthCutoff;
  const mustHaves = filters.mustHaves ?? [];
  return rentals.filter((r) => {
    if (cityFilter !== 'All' && r.city !== cityFilter) return false;
    if (r.monthlyRent > maxRent) return false;
    if (minBeds > 0 && r.beds < minBeds) return false;
    if (bedsNeed > 0 && r.beds < bedsNeed) return false;
    if (cityNeed && r.city !== cityNeed) return false;
    if (unsupportedCity) return false;
    if (maxNeed !== null && r.monthlyRent > maxNeed) return false;
    if (moveCutoff) {
      const avail = sampleAvailableDate(r);
      if (avail === null || avail > moveCutoff) return false;
    }
    if (mustHaves.length > 0) {
      const offered = rentalMustHaves(r);
      if (!mustHaves.every((h) => offered[h])) return false;
    }
    if (!q) return true;
    if (free.length === 0) return true;
    const hay = [r.address, r.area, r.city, r.type, r.pets, r.parking, r.amenities.join(' ')].join(' ').toLowerCase();
    // Type synonyms in plain words: "townhomes" means the Townhouse
    // type, "condos" means Condo — without this a buy-side phrase like
    // "3-bedroom townhomes" would wipe every rental on the free-text tail.
    const norm = free.map((w) => w.replace(/townhomes?|townhouses?/g, 'townhouse').replace(/condos?/g, 'condo'));
    return norm.every((w) => hay.includes(w));
  });
}

/**
 * Side-by-side rental comparison rows (brief §2 Rentals): rent,
 * included utilities, parking and availability lead — each value is
 * the listing's own published string, never invented. Every row
 * carries the sample flag in the table caption (rendered by the
 * caller); the values themselves are labelled SAMPLE at the card.
 */
export interface RentalCompareRow {
  label: string;
  values: string[];
}

export function rentalCompareRows(rentals: SampleRental[]): RentalCompareRow[] {
  const row = (label: string, pick: (r: SampleRental) => string): RentalCompareRow => ({
    label,
    values: rentals.map(pick),
  });
  return [
    row('Monthly rent', (r) => formatRent(r.monthlyRent)),
    row('Available', (r) => r.availableDate),
    row('Utilities included', (r) => r.utilitiesIncluded),
    row('Parking', (r) => r.parking),
    row('Pets', (r) => r.pets),
    row('Beds / baths', (r) => `${r.beds} bed · ${r.baths} bath`),
    row('Size', (r) => `${r.sqft.toLocaleString()} sq ft`),
    row('Listed by', (r) => (r.listerType === 'realtor' ? `Realtor — ${r.listerName}` : `Owner — ${r.listerName}`)),
  ];
}

/** Lister disclosure line (RECO/TRESA wording for Realtor listings;
 *  owner listings carry the distinct "Findle does not represent" line). */
export function listerDisclosure(r: SampleRental): string {
  if (r.listerType === 'realtor') {
    return 'Listed by a Realtor — Century 21 Property Zone Realty Inc., Brokerage. (SAMPLE listing)';
  }
  return 'Listed by the owner. Findle does not represent the owner. (SAMPLE listing)';
}
