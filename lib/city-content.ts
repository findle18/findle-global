// Curated city copy for the directory's city collections (Days 15–30).
//
// Rules: every claim here is either (a) verified against a builder source in
// the F02 field check (~/workspace/findle-seo-days1-14/f02-verification-log.md)
// or (b) a Statistics Canada 2021 Census fact with the source named beside
// it. Counts and price ranges are NEVER hardcoded here — they are computed
// from the live directory query in app/directory/page.tsx and rendered with
// an "as listed on Findle" date. Never add broker commission / co-op text.

export interface CityAnchor {
  /** Full detail-page id, e.g. 'c21-<uuid>'. */
  id: string;
  /** Canonical project slug (SEO Phase 1b) — links use projectUrl(). */
  slug: string;
  title: string;
  developer: string;
  /** One verified fact line about the project. */
  line: string;
  /** Sourcing caveat shown in small text when a figure is not builder-direct. */
  flag?: string;
}

export interface CityFact {
  label: string;
  value: string;
  source: string;
}

export interface CityContent {
  city: string;
  /** 2 short paragraphs: what a buyer should know about pre-con in this city. */
  intro: string[];
  facts: CityFact[];
  anchors: CityAnchor[];
  /** Footnote under the anchor list. */
  anchorNote: string;
  // C3 (Phase C, 2026-12-01) retired `titleWord`: the H1 and title now
  // always say "Homes" (Mississauga's old "Condos" value removed).
  /** Neighbourhood cards, grounded only in the curated copy and anchors. */
  neighbourhoods?: { name: string; text: string }[];
  // --- C3 (Phase C, 2026-12-01) — top-15 city copy. Every figure below
  // was computed Dec 1, 2026 from Findle's own listings
  // (phase-c/drafts/findle-data.md §3) and re-verified live before the
  // build (zero drift). The answer block and data table compute the same
  // figures live; this copy states them as of Dec 1, 2026 and must be
  // refreshed when the figures are recomputed.
  /** Local-context paragraphs for the 5 curated cities (their `intro`
   *  stays the Census/anchor copy; these render as a separate section).
   *  The 10 new cities carry their context paragraphs in `intro`. */
  localContext?: string[];
  /** Meta description pattern with {total} / {median} / {min}
   *  placeholders, substituted from live data at render time. Verbatim
   *  from the Dec 1 draft (verified 147–154 chars). */
  metaPattern?: string;
  /** City-specific deposit-row text for the data table. For the 14
   *  Ontario cities this follows the shared Ontario-wide sentence; for
   *  Calgary it is the whole row (Ontario figure flagged as not a
   *  Calgary figure). */
  depositExamples?: string;
  /** Deposit FAQ answer (draft copy, Dec 1, 2026). */
  depositFaq?: string;
  /** Second sentence of the selling-count FAQ answer (draft copy); the
   *  first sentence is templated from live data. */
  sellingNote?: string;
  /** Rotating third FAQ question + answer (draft copy). */
  thirdFaq?: { q: string; a: string };
}

export const CITY_CONTENT: Record<
  | 'BRAMPTON'
  | 'OAKVILLE'
  | 'TORONTO'
  | 'MISSISSAUGA'
  | 'CALEDON'
  | 'BURLINGTON'
  | 'VAUGHAN'
  | 'MARKHAM'
  | 'PICKERING'
  | 'RICHMOND HILL'
  | 'WHITBY'
  | 'HAMILTON'
  | 'MILTON'
  | 'KITCHENER'
  | 'OSHAWA'
  | 'CALGARY'
  | 'HALTON HILLS'
  | 'EAST GWILLIMBURY'
  | 'GEORGINA'
  | 'KING'
  | 'AURORA'
  | 'NEWMARKET'
  | 'WHITCHURCH-STOUFFVILLE'
  | 'NOBLETON',
  CityContent
> = {
  BRAMPTON: {
    city: 'Brampton',
    intro: [
      "New launches keep landing in Brampton — {count} pre-con projects are listed on Findle here, most of them towns and detached homes in new communities, from Mayfield Village in the northeast to the Mississauga Road corridor in the northwest. Brampton counted 656,480 residents in the 2021 Census — up 10.6% from 2016, the fastest growth of any of Canada's 25 largest cities — and that growth is the story behind the new-build market here.",
      'Deposits, closings and incentives vary by builder, and several Brampton releases have no published pricing yet. The anchors below carry builder-verified terms; for every other project, confirm the current price list with the builder before an offer.',
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '656,480', source: 'Statistics Canada' },
      {
        label: 'Growth, 2016–2021',
        value: '+10.6% — fastest of Canada’s 25 largest cities',
        source: 'Statistics Canada, 2021 Census',
      },
    ],
    anchors: [
      {
        id: 'c21-61d5309c-0b19-416f-95bd-6bdce22c9d28',
        slug: 'navera-at-mayfield-village-brampton',
        title: 'Navera at Mayfield Village',
        developer: 'DiGreen Homes',
        line: 'Detached homes from $999,999 — Legacy 38′ $999,999–$1,279,999, Horizon 41′ $1,199,999–$1,349,999, Prestige 45′ $1,299,999–$1,409,999; 4–8 bedrooms, 2,055–3,655 sq ft; deposits $120,000–$140,000 over 390 days; closing fall 2027. Dev charges capped at $0, free assignment, no POTL fees.',
      },
      {
        id: 'c21-3cf4646d-1f8a-4470-be4d-6ac4785abd4b',
        slug: 'arbor-grove-brampton',
        title: 'Arbor Grove',
        developer: 'Royal Pine Homes',
        line: 'Freehold towns from $711,000 (net of HST rebate), 1,600–2,150 sq ft, in Castlemore; estimated completion 2028.',
        flag: 'The builder’s Nov 24, 2026 price list prices the lowest model at $711,000 net; the builder’s website still advertises from $700,000 — confirm the current price list at launch.',
      },
      {
        id: 'c21-f1157cb0-cdc2-447c-9741-371cf43e5cea',
        slug: 'rolling-woods-brampton',
        title: 'Rolling Woods',
        developer: 'Regency Property',
        line: 'Freehold towns from the $600,000s, 1,325–1,971 sq ft, 3–5 bedrooms; occupancy 2027–2028 (estimated).',
        flag: 'Starting price is the builder’s published range; no exact starting price is published.',
      },
      {
        id: 'c21-866a63b5-d9e6-439e-9d18-eba65ca48356',
        slug: 'heartlake-collection-brampton',
        title: 'Heartlake Collection',
        developer: 'Camcos Living',
        line: 'Master-planned townhome community in North Brampton — traditional, rear-lane, back-to-back and stacked towns; pricing not yet published.',
      },
      {
        id: 'c21-76e1059a-6bf4-4d29-b459-824fdfbdf4e2',
        slug: 'westfield-the-grand-semis-brampton',
        title: 'Westfield — The Grand Semis',
        developer: 'Great Gulf',
        line: 'Super-sized semis at Mississauga Rd & Steeles Ave W; pricing, floor plans and deposits not yet published.',
      },
    ],
    anchorNote:
      'Anchors are the Brampton projects verified against builder sources in Findle’s November 2026 field check; the flags above mark the figures that still need builder confirmation.',
    // C3 (Dec 1, 2026) — draft copy, figures as of Dec 1, 2026.
    localContext: [
      "Brampton is Findle's second-largest market with 52 projects, and its named mix leans low-rise: 12 listings name themselves townhomes, 4 condos and 1 detached home, though 35 listings name no home type in their text, so the true low-rise share is higher than the named count shows. Royal Pine Homes and Paradise Developments are the most active builders here with 5 projects each.",
      "Brampton counted 656,480 residents in the 2021 Census — up 10.6% from 2016, the fastest growth of any of Canada's 25 largest cities (Statistics Canada) — and that growth is the story behind the new-build market here. The median starting price of $881,400 sits above the Ontario-wide median of $749,990. Five of the 52 projects publish deposit information, tied second-most with Vaughan behind Oshawa's 6.",
    ],
    metaPattern:
      '{total} pre-construction projects in Brampton listed on Findle, median start {median}, from {min}. Towns lead — get new Brampton launches by email today.',
    depositExamples:
      'Brampton examples: Arbor Grove $80,000, Rolling Woods $80,000, Maya Urban Towns $80,000, Navera $120,000.',
    depositFaq:
      "Five of Brampton's 52 projects publish deposit information, and the published totals are $80,000 at Arbor Grove, Rolling Woods and Maya Urban Towns, and $120,000 at Navera at Mayfield Village (with a $140,000 total for its 45-foot Prestige collection). Ontario-wide, the median stated deposit total is $100,000 across the 51 projects that publish one.",
    sellingNote:
      'Four in five listings are selling now, which makes Brampton one of the most immediately buyable markets in the top 15 — the coming-soon pipeline is small next to the selling stock.',
    thirdFaq: {
      q: 'What types of new homes are available in Brampton?',
      a: 'By what each listing names: 12 townhomes, 4 condos and 1 detached home. But 35 of the 52 listings name no home type in their text, so that count understates the low-rise share — the builder-verified anchors are overwhelmingly towns and detached homes in Mayfield Village, Castlemore and the Mississauga Road corridor. Confirm the home type on the project page.',
    },
  },
  OAKVILLE: {
    city: 'Oakville',
    intro: [
      'Oakville counted 213,759 residents in the 2021 Census — up 10.3% from 2016 — with a median household income of $128,000, well above the Ontario median of $91,000. The pre-con mix here is broader than Brampton’s: condos along the lakefront and in Uptown sit alongside towns and detached homes in North Oakville and Joshua Creek.',
      'Two Oakville projects below carry builder-verified terms — Five Oaks, per Caivan’s Nov 25, 2026 pricing package, and Distrikt Trailside 2.0, per the builder’s sales agency. The other projects below are shown as listed, and their prices and terms should be confirmed with the builder before an offer.',
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '213,759', source: 'Statistics Canada' },
      {
        label: 'Median household income',
        value: '$128,000 (Ontario: $91,000)',
        source: 'Statistics Canada, 2021 Census',
      },
    ],
    anchors: [
      {
        id: 'c21-cb979544-f156-4be2-ab72-07b14750ae4e',
        slug: 'five-oaks-oakville',
        title: 'Five Oaks',
        developer: 'Caivan',
        line: 'Freehold towns from $799,106 net of HST rebate (Ashford; Advantage towns from $1,099,990 net) and singles from $1,549,990 net; 3–5 bedrooms, 1,388–2,637 sq ft; $80,000 cash off + $10,000 design credit + 5-pc appliances + free assignments; deposits $80,000 (Ashford) / $110,000 (Advantage); closings Aug 2028–Jan 2029 (Ashford) / Oct 2028–Mar 2029 (Advantage).',
      },
      {
        id: 'c21-4bde7c61-d7b1-4532-9883-1803c64a6973',
        slug: 'distrikt-trailside-2-0-condos-oakville',
        title: 'Distrikt Trailside 2.0 Condos',
        developer: 'Distrikt Developments',
        line: 'Condos from $379,900 net of HST rebate (Black Friday pricing); 1–3 bedrooms, 484–1,400 sq ft; move-in ready; 395 Dundas Street West.',
        flag: 'Price is the builder’s Black Friday pricing via its sales agency (Nov 28, 2026 email, corroborated by a broker page citing the builder) — not a standing price list. Confirm the current price list before quoting.',
      },
    ],
    anchorNote:
      'Five Oaks (Caivan, Nov 25, 2026 pricing package) and Distrikt Trailside 2.0 (builder sales agency, Nov 28, 2026) are the Oakville anchors verified against builder sources. Every other Oakville project is shown as listed on Findle and has not been individually verified against a builder price list.',
    neighbourhoods: [
      {
        name: 'Joshua Creek',
        text: 'Joshua Creek Montage (Hallett, Primont & Valery, from $994,990 as listed), Upper Joshua Creek (Mattamy, from $1,114,990 as listed) and Upper Joshua Creek Phase 6 Towns (Mattamy, from $927,990 as listed) — detached homes and towns in North Oakville’s Joshua Creek area.',
      },
      {
        name: 'Bronte',
        text: 'Bronte Lakeside Condos (Alliance United, $779,900 as listed) and The Residences at Bronte Lakeside (Red Pine, $779,900 as listed) — condos on the Bronte lakeshore.',
      },
      {
        name: 'Lions Valley',
        text: 'Five Oaks (Caivan, towns from $799,106 net of HST rebate, builder-verified) sits alongside Sixteen Mile Creek in Lions Valley, near Dundas Street.',
      },
      {
        name: 'Glen Abbey',
        text: 'Glen Abbey Encore (Hallett, $1,859,990 as listed) — detached homes in Glen Abbey, the golf-course community in central Oakville.',
      },
    ],
    // C3 (Dec 1, 2026) — draft copy, figures as of Dec 1, 2026.
    localContext: [
      "Oakville ties Mississauga at 41 projects, but the two markets read very differently. Oakville's median starting price of $927,990 is nearly $200,000 above Mississauga's, and its range tops out at $2,899,900. The named mix is broader than most top-15 cities — 14 condos, 8 townhomes and 2 detached homes named — with 17 listings naming no home type. The listings name Kerr Village, Palermo, Lions Valley and North Oakville. Mattamy Homes leads with 7 projects.",
      "Oakville counted 213,759 residents in the 2021 Census — up 10.3% from 2016 — with a median household income of $128,000, well above the Ontario median of $91,000 (Statistics Canada). The builder-verified anchor, Five Oaks, sits in North Oakville. One Oakville listing is cancelled, the only cancellation among the top 15 outside Toronto.",
    ],
    metaPattern:
      '{total} pre-construction projects in Oakville listed on Findle, median start {median}, from {min}. Mattamy leads — get new Oakville launches by email today.',
    depositExamples:
      'Oakville example: Five Oaks towns $80,000 (Advantage towns $110,000). Only 1 of 41 publishes deposit info.',
    depositFaq:
      "Only 1 of Oakville's 41 projects publishes deposit information: Five Oaks, at $80,000 for its Ashford towns and $110,000 for its Advantage towns. There is no Oakville-wide deposit figure beyond that single project. Ontario-wide, the median stated deposit total is $100,000 across the 51 projects that publish one, with 70.6% staged. Confirm every other Oakville deposit schedule with the builder.",
    sellingNote:
      'More than four in five listings are selling now. The cancelled listing is worth noting — Oakville is one of only two top-15 cities with a cancellation on record.',
    thirdFaq: {
      q: 'What types of new homes are available in Oakville?',
      a: "By what each listing names: 14 condos, 8 townhomes and 2 detached homes, with 17 listings naming no home type. Condos sit along the lakefront and in Uptown; towns and detached homes sit in North Oakville and Joshua Creek, per the city's curated copy. Five Oaks, the builder-verified anchor, offers both towns and singles.",
    },
  },
  TORONTO: {
    city: 'Toronto',
    intro: [
      "Toronto counted 2,794,356 residents in the 2021 Census — up 2.3% from 2016 — and remains Canada's largest city. The pre-con market here is mostly condos: downtown towers and mid-rise buildings from Etobicoke to Scarborough, with townhomes in North York and the west end. Deposits are almost never published — none of Toronto's {count} listed projects carries deposit information in its record — so deposit structure, assignments and closing costs need a direct check with the builder.",
      'Two Toronto projects below carry builder-verified terms — MRKT Alexandra Park, per Tridel’s own current pricing, and 400 Front Street Condos, per builder documents via the project page. Everything else is shown as listed, and the lowest starting prices are directory figures that have not been individually verified against builder price lists — confirm the current price list with the builder before an offer.',
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '2,794,356', source: 'Statistics Canada' },
      {
        label: 'Growth, 2016–2021',
        value: '+2.3%',
        source: 'Statistics Canada, 2021 Census',
      },
      {
        label: 'Median household income',
        value: '$84,000 (Ontario: $91,000)',
        source: 'Statistics Canada, 2021 Census',
      },
    ],
    anchors: [
      {
        id: 'c21-660be044-fa96-4b99-9767-77025d22c109',
        slug: 'mrkt-alexandra-park-toronto',
        title: 'MRKT Alexandra Park',
        developer: 'Tridel',
        line: 'Move-in-ready condos at Dundas & Spadina — 2-bed from $900K, 3-bed from $1.27M, 2-storey towns from $1.39M; up to $250,000 in combined savings on select suites (Tridel, Nov 2026).',
        flag: 'The row lists $1,055,000 from a third-party source; Tridel’s own site currently shows 2-bed from $900K — confirm before quoting.',
      },
      {
        id: 'c21-fdb36b12-e844-4fc1-ac2d-8aef4176288a',
        slug: '400-front-street-condos-toronto',
        title: '400 Front Street Condos',
        developer: 'State Building Group & Stanford Homes',
        line: 'Coming-soon condos at Front & Spadina — 59 storeys, 1,922 suites, studio to 3 bedrooms, from $500,000; registration open, sales launch pending, occupancy TBA.',
        flag: 'Price per builder documents via the project page (updated Nov 28, 2026); launch date approximate — confirm the current price list before quoting.',
      },
    ],
    anchorNote:
      'MRKT is anchored on Tridel’s own current pricing and 400 Front Street Condos on builder documents via the project page (Nov 28, 2026). No other Toronto project on Findle was verified against a builder price list in the November 2026 field check — the top-20 check covered other cities. Every other Toronto project is shown as listed.',
    neighbourhoods: [
      {
        name: 'North York',
        text: 'North York holds 20 Toronto projects on Findle — the largest cluster in the city. Crosstown dominates: Parkside Towns at Crosstown (Aspen Ridge, from $1,490,000 as listed), Townhomes at Crosstown (Aspen Ridge, $1,599,990 as listed) and Crest at Crosstown Condos (Aspen Ridge, $872,990 as listed), plus The Keeley Condos (TAS, $399,000 as listed — the lowest starting price in the cluster) and Nordic Condos (Collecdev, $490,990 as listed).',
      },
      {
        name: 'Scarborough',
        text: 'Scarborough holds 16 Toronto projects on Findle. The Garden Series on Sheppard (95 Developments, $649,900 as listed), Kingside Residences (Altree, $511,990 as listed) and 2992 Sheppard (95 Developments, $566,910 as listed) are the lowest-priced; MILA Phase 1 and Phase 2 (Madison Group, $1,259,990 and $1,089,990 as listed) and Thomson Towns (Mattamy, $1,089,990 as listed) lead the higher end. Three projects are coming soon with pricing TBA.',
      },
      {
        name: 'Etobicoke',
        text: 'Etobicoke holds 8 Toronto projects on Findle. Reina Condos (Urban Capital, $549,000 as listed), Notting Hill Phase 2 Condos (Lanterra, $554,750 as listed) and JOYA (Marlin Spring / Graybrook, $400,000 as listed — the lowest starting price in the cluster) sit beside Edenbridge on the Kingsway (Tridel, $2,180,000 as listed), the dearest. The Tailor (Alterra and Osmington Gerofsky, from the $700,000s as listed) sits on The Queensway.',
      },
      {
        name: 'Downtown & the waterfront',
        text: 'Downtown holds the two builder-verified anchors: MRKT Alexandra Park (Tridel, 2-bed from $900K per the builder’s own site) at Dundas & Spadina, and 400 Front Street Condos (State Building Group & Stanford Homes, from $500,000 per builder documents) at Front & Spadina. Sugar Wharf Phase 1 (Menkes, pricing TBA) sits in East Bayfront and The Whitfield (Menkes, from $590,000 as listed) in St. Lawrence Market.',
      },
    ],
    // C3 (Dec 1, 2026) — draft copy, figures as of Dec 1, 2026.
    localContext: [
      "Toronto is Findle's largest pre-con market by a wide margin — 195 projects, 23.0% of everything on the platform — and it is overwhelmingly a condo market: 114 listings name themselves condos, against 25 townhomes and no detached homes named at all. The named neighbourhoods cluster in North York (20 projects), Scarborough (16) and Etobicoke (8). Tridel leads with 9 projects, followed by 95 Developments (7) and Lanterra (6).",
      "The price spread is the widest of any city on Findle. The median of $773,990 sits close to the Ontario-wide median of $749,990, but the range runs from $398,000 to $5,590,000. Toronto counted 2,794,356 residents in the 2021 Census (up 2.3% from 2016), with a median household income of $84,000 (Statistics Canada). With 49 of 195 listings priced TBA, check the builder's current price list.",
    ],
    metaPattern:
      '{total} pre-construction projects in Toronto listed on Findle, median start {median}, from {min}. Condos lead — get new Toronto launches by email today.',
    depositExamples:
      'In Toronto, none of 195 publishes any deposit info — confirm with the builder.',
    depositFaq:
      "No Toronto project on Findle publishes deposit information — 0 of 195 listings carry any deposit terms. Ontario-wide, the 51 projects that do publish one show a median stated total of $100,000 (range $10,000–$350,000), with 70.6% staged across several payments. Confirm the deposit schedule for any Toronto project with its builder.",
    sellingNote:
      "Selling projects are the clear majority, but nearly a quarter of the city's listings (48) are still in the coming-soon pipeline with no launch date published.",
    thirdFaq: {
      q: 'What is the lowest starting price for a new home in Toronto?',
      a: 'The lowest published starting price among Toronto projects on Findle is $398,000. Of the 195 listings, 146 publish a starting price and 49 are listed as Pricing TBA. Price basis (net, inclusive or exclusive of HST) varies by builder — confirm the current price list before an offer.',
    },
  },
  MISSISSAUGA: {
    city: 'Mississauga',
    intro: [
      "Mississauga counted 717,961 residents in the 2021 Census — down 0.5% from 2016, the first population decline in the city's history — with a median household income of $102,000, above the Ontario median of $91,000. Pre-con here splits three ways: towns and detached homes in Meadowvale and Sherwood Forrest, condos in the City Centre, Cooksville and Port Credit, and townhomes along Derry Road.",
      "The four anchors below are verified against the builders' own price lists or written broker terms. Deposits, assignments and closing dates vary — and for most Mississauga projects they are still unpublished — so confirm the current price list with the builder before an offer. Starting prices shown are as listed on Findle; the lowest figures have not been individually verified against builder price lists.",
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '717,961', source: 'Statistics Canada' },
      {
        label: 'Growth, 2016–2021',
        value: '−0.5% — first decline in the city’s history',
        source: 'Statistics Canada, 2021 Census',
      },
      {
        label: 'Median household income',
        value: '$102,000 (Ontario: $91,000)',
        source: 'Statistics Canada, 2021 Census',
      },
    ],
    anchors: [
      {
        id: 'c21-dfedf3af-a399-4818-877d-51eb7d042204',
        slug: 'derry-lane-mississauga',
        title: 'Derry Lane',
        developer: 'Ballymore Homes',
        line: 'Freehold towns, semis and 30′ detached from $794,990 net of HST rebate (B2B towns $794,990–$829,990; detached to $1,289,990); $150/mo POTL fee on towns; deposits $100K towns / $125K semis-detached; closings towns July 2028, semis/detached fall 2027.',
        flag: 'Assignment terms and development-charge treatment are not stated in the builder’s portal documents.',
      },
      {
        id: 'c21-db9cafb9-5297-4861-8bc3-6aaaba8f69c8',
        slug: 'meadowvale-brooks-mississauga',
        title: 'Meadowvale Brooks',
        developer: 'Camcos Living',
        line: '28′ semis from $1,219,990 net of HST rebate; 32′ singles $1,575,990–$2,166,490; 38′ singles $2,049,990–$2,518,490; 3–4 bedrooms, 2,021–3,549 sq ft; deposits to Chaitons LLP, In Trust.',
        flag: 'Occupancy, assignment and development-charge terms are not published — confirm with the sales centre.',
      },
      {
        id: 'c21-98c43e62-bd5a-4f2f-989c-84e377d9bfd3',
        slug: 'abacot-hill-mississauga',
        title: 'Abacot Hill',
        developer: 'Hallett Homes',
        line: '33′ detached $1,499,990–$1,764,990 and 50′ detached $1,999,990–$2,079,990 (incl. HST); free assignment; $0 capped development charges; $20K–$50K decor dollars; deposits greater of $180K/$230K or 10%.',
        flag: 'Occupancy dates are not stated in the builder’s packages; the 50′ exact bed count is unverified (row shows 4+ bed).',
      },
      {
        id: 'c21-c8e3faf3-8e82-401a-ae96-222f702146c0',
        slug: 'og-urban-towns-mississauga',
        title: 'OG Urban Towns',
        developer: 'Brightstone',
        line: 'Condos from $399,990; 1–3 bedrooms, 566–1,540 sq ft; 10% deposit within 180 days; $0 development charges; closing costs capped $5,000; free assignments; occupancy April 2028.',
        flag: 'Terms per Brightstone’s Oct 30, 2026 broker email; deposit payee and street number (2532 vs 2512 Argyle Rd) unresolved.',
      },
    ],
    anchorNote:
      'Anchors are the Mississauga projects verified against builder sources in Findle’s November 2026 field check; the flags above mark the figures that still need builder confirmation.',
    neighbourhoods: [
      {
        name: 'Meadowvale',
        text: 'Meadowvale Brooks (Camcos Living, 28′ semis from $1,219,990 net, builder-verified) and Derry Lane (Ballymore Homes, towns from $794,990 net, builder-verified) both sit on Derry Road West in Meadowvale.',
      },
      {
        name: 'City Centre',
        text: 'Condominiums at Square One District (Daniels, from $736,900 as listed), M5 Condos (Urban Capital, from $639,900 as listed) and Stak36 Condos (The Daniels Corporation, from $625,900 as listed) cluster around Square One Drive.',
      },
      {
        name: 'Lakeview & Port Credit',
        text: 'Harbourwalk at Lakeview Village (Tridel, from $1,240,000 as listed) and Aura Lakeview Village (Caivan, from $539,990 as listed) line Lakeshore Road East, with Brightwater’s Bridge House (Dream, from $649,900 as listed) on the Port Credit waterfront.',
      },
      {
        name: 'Cooksville',
        text: 'Cawthra Road Towns (Kingridge, pricing not yet published) sits at 3111 Cawthra Road in Cooksville.',
      },
    ],
    // C3 (Dec 1, 2026) — draft copy, figures as of Dec 1, 2026.
    localContext: [
      "Mississauga's 41 projects tie Oakville for fourth place, but it has the best price coverage of any city in the top 15: 38 of 41 listings publish a starting price, leaving only 3 priced TBA. That makes its median of $729,000 one of the most complete medians on Findle. The named mix is condo-led (18 condos, 9 townhomes, no detached named), and no builder dominates: six builders list 2 projects each and nobody lists more.",
      "Mississauga counted 717,961 residents in the 2021 Census — down 0.5% from 2016 — with a median household income of $102,000, above the Ontario median of $91,000 (Statistics Canada). Four of the city's projects publish deposit information, with three stated totals: $100,000 at Derry Lane, $125,000 at Meadowvale Brooks and $180,000 at Abacot Hill.",
    ],
    metaPattern:
      '{total} pre-construction projects in Mississauga on Findle, median start {median}, from {min}. Best price coverage in the GTA — get new launches by email.',
    depositExamples:
      'Mississauga examples: Derry Lane towns $100,000, Meadowvale Brooks $125,000, Abacot Hill $180,000; OG Urban Towns states 10% within 180 days.',
    depositFaq:
      "Four of Mississauga's 41 projects publish deposit information. Stated totals are $100,000 for Derry Lane towns, $125,000 at Meadowvale Brooks and $180,000 at Abacot Hill (the greater of $180,000 or 10%), while OG Urban Towns states 10% within 180 days with no dollar total. Ontario-wide, the median stated total is $100,000.",
    sellingNote:
      'More than four in five listings are selling now, and with only 3 coming soon, the pipeline is small next to the selling stock.',
    thirdFaq: {
      q: 'What types of new homes are available in Mississauga?',
      a: 'By what each listing names: 18 condos and 9 townhomes, with no detached homes named and 14 listings naming no home type. The condos cluster in City Centre, Cooksville and Port Credit; the towns and detached homes sit in Meadowvale and Sherwood Forrest along Derry Road and Mississauga Road.',
    },
  },
  CALEDON: {
    city: 'Caledon',
    intro: [
      "Caledon counted 76,581 residents in the 2021 Census — up 15.2% from 2016, nearly three times Ontario's 5.8% growth — and at 688.8 square kilometres it is the largest municipality by land area in the GTA. The pre-con market here is almost entirely low-rise: freehold towns and detached homes in new communities along Mayfield Road, in Bolton and in Caledon East. Findle lists {count} Caledon projects, most of them selling now.",
      "Only one project below carries builder-verified terms (North Hill, per Solmar's Oct 28, 2026 price list). For every other Caledon project, confirm the current price list with the builder before an offer — most Caledon pricing is as-listed, not builder-verified.",
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '76,581', source: 'Statistics Canada' },
      {
        label: 'Growth, 2016–2021',
        value: '+15.2% (Ontario: +5.8%)',
        source: 'Statistics Canada, 2021 Census',
      },
      {
        label: 'Land area',
        value: '688.8 km² — largest municipality by land area in the GTA',
        source: 'Statistics Canada, 2021 Census',
      },
    ],
    anchors: [
      {
        id: 'c21-e71b8bad-9ea3-48f8-878b-ee29e3f03bd7',
        slug: 'north-hill-bolton',
        title: 'North Hill',
        developer: 'Solmar Developments',
        line: '25′ freehold towns $789,900–$949,900 and 32′/36′ detached $999,900–$1,299,900 (incl. HST rebate), 1,351–2,618 sq ft, 3–4 bedrooms, in Bolton; deposits from $10,000 plus staged payments to 10% at 365 days; closings Summer 2028; capped development charges; 5-appliance package, A/C and $5,000 decor dollars.',
        flag: 'Assignment terms are not stated in the builder’s Oct 28, 2026 price list; the Summer 2028 closing is per broker releases (Oct 2026), not the price list itself.',
      },
    ],
    anchorNote:
      'North Hill is the Caledon project verified against a builder source in Findle’s November 2026 field check; every other Caledon project is shown as listed on Findle and has not been individually verified against a builder price list.',
    neighbourhoods: [
      {
        name: 'Mayfield Road corridor',
        text: 'The southern edge, where most of Caledon’s new building is: Crown of Caledon (Fieldgate, from $614,150 net as listed), Summer Valley (Caivan, from $1,379,990 as listed), Caledon Evergreen (Paradise, registration open) and Caledon Club (Fernbrook & Zancor) all sit along Mayfield Road between Hurontario Street and Gore Road.',
      },
      {
        name: 'Bolton',
        text: 'North Hill (Solmar, towns from $789,900 incl. HST rebate, builder-verified) and Livello in Bolton (Zancor, from $1,199,990 as listed) — Bolton is Caledon’s established town centre in the east.',
      },
      {
        name: 'Caledon East',
        text: 'Highlands Caledon East Homes (Dunsire, from $1,999,990 as listed) and Upper Caledon East Homes (Aspen Ridge, from $1,196,990 as listed) — detached homes in the east end.',
      },
      {
        name: 'Southfields Village',
        text: 'SouthCal, a freehold townhome and detached community by Arista, OPUS and DECO Homes at Hurontario Street and Highway 410; Findle lists Deco’s South Cal release from $779,990 as listed.',
      },
    ],
    // C3 (Dec 1, 2026) — draft copy, figures as of Dec 1, 2026.
    // Copy fixes vs the draft (meaning preserved, flagged in the pack):
    // "the typeSignal mix" was an internal code name leaking into
    // buyer-facing copy; "the city's curated copy" was site-internal
    // language. Both reworded; nothing else changed.
    localContext: [
      'Caledon is the hardest top-15 city to describe from its listings alone. Only 1 of its 21 listings names a home type (a condo), so the mix the listings themselves name — 1 condo, 0 towns, 0 detached, 20 naming no type — says almost nothing about what is actually being built. The city\'s own description fills the gap: the market is almost entirely low-rise, freehold towns and detached homes. The listings name Bolton, Mayfield West and the Chinguacousy Road and Mayfield Road corner; the builder-verified anchor is North Hill in Bolton.',
      'Caledon counted 76,581 residents in the 2021 Census — up 15.2% from 2016 — and at 688.8 square kilometres it is the largest municipality by land area in the GTA (Statistics Canada). The median starting price of $899,990 sits above the Ontario-wide median; the cheapest published starting price is $614,150. Four projects publish deposit information.',
    ],
    metaPattern:
      '{total} pre-construction projects in Caledon on Findle, median start {median}, from {min}. Bolton and Mayfield Road — get new Caledon launches by email.',
    depositExamples: 'Caledon examples: Crown of Caledon $65,000, Caledon Club $90,000.',
    depositFaq:
      "Four of Caledon's 21 projects publish deposit information, and two state a dollar total: Crown of Caledon at $65,000 and Caledon Club at $90,000. Ontario-wide, the median stated deposit total is $100,000 across the 51 projects that publish one, with 70.6% staged. The North Hill anchor in Bolton states deposits from $10,000 plus staged payments to 10% at 365 days.",
    sellingNote:
      'Three-quarters of the catalogue is selling now, and the coming-soon pipeline of 4 projects is proportionally one of the larger ones in the top 15.',
    thirdFaq: {
      q: 'What types of new homes are available in Caledon?',
      a: 'The listings themselves almost never say: only 1 of 21 names a home type. The city\'s own description — grounded in its builder-verified anchor — describes the market as almost entirely low-rise: freehold towns and detached homes along Mayfield Road, in Bolton and in Caledon East.',
    },
  },
  BURLINGTON: {
    city: 'Burlington',
    intro: [
      'Burlington counted 186,948 residents in the 2021 Census — up 2.0% from 2016 — with a median household income of $110,000, well above the Ontario median of $91,000. The pre-con market here is small and lakefront-led: condos and towns on Plains Road East, homes along the downtown waterfront, and larger 4-bedroom homes in Millcroft.',
      'Two Burlington projects below carry builder-verified terms — Northshore Towns and Northshore Condos, per National Homes’ Nov 14, 2026 price lists. The other projects below are shown as listed, and their prices and terms should be confirmed with the builder before an offer.',
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '186,948', source: 'Statistics Canada' },
      {
        label: 'Median household income',
        value: '$110,000 (Ontario: $91,000)',
        source: 'Statistics Canada, 2021 Census',
      },
    ],
    anchors: [
      {
        id: 'c21-0dc3737b-7efe-49b1-aabe-62ff673904f9',
        slug: 'northshore-towns-burlington',
        title: 'Northshore Towns',
        developer: 'National Homes',
        line: 'Freehold towns from $629,195 net of HST rebate (Garden Patio, 856 sq ft; Terrace towns $676,982–$736,274 net); 2–3 bedrooms, 856–1,289 sq ft; 5% deposits ($10,000 with offer, balance to 5% in 30 days); parking + locker included, $0 development charges and closing costs, one year free maintenance; move-in ready; 484 Plains Rd E.',
      },
      {
        id: 'c21-a7f45cc4-dcf9-43f9-b010-6438c4182899',
        slug: 'northshore-condos-burlington',
        title: 'Northshore Condos',
        developer: 'National Homes',
        line: 'Condos from $330,212 net of HST rebate (suite 407, 1 bed + den, 552 sq ft) to $699,106 net (suite 319, 3 bed + den, 998 sq ft); 1–3 bedrooms, 511–998 sq ft; 5% deposits; parking + locker included, $0 development charges and closing costs; condo fee $0.65/sq ft; move-in ready — builder says now 75% sold; 484 Plains Rd E.',
      },
    ],
    anchorNote:
      'Northshore Towns and Northshore Condos (National Homes, Nov 14, 2026 price lists) are the Burlington anchors verified against builder sources. Every other Burlington project is shown as listed on Findle and has not been individually verified against a builder price list.',
    neighbourhoods: [
      {
        name: 'Plains Road East',
        text: 'Northshore Towns (National Homes, towns from $629,195 net of HST rebate, builder-verified) and Northshore Condos (condos from $330,212 net, builder-verified) — move-in-ready condos and towns at 484 Plains Rd E.',
      },
      {
        name: 'Downtown waterfront',
        text: 'Nautique Lakefront Residences (Adi Development, $541,990 as listed) — studio to 2-bedroom-plus-den homes, 494–993 sq ft, at 370 Martha Street, steps from the Burlington waterfront.',
      },
      {
        name: 'Millcroft',
        text: 'Millcroft Grove (Trinity Point Developments, $2,300,000 as listed) — 4-bedroom homes, 3,069–3,673 sq ft, in Millcroft, Burlington’s established golf-course community in the north end.',
      },
      {
        name: 'Ghent Avenue',
        text: 'The Ghent Collective (Northern Cardinal Homes, from $899,000 as listed) — 1,475–2,116 sq ft at 2170 Ghent Avenue in north Burlington.',
      },
    ],
    // C3 (Dec 1, 2026) — draft copy, figures as of Dec 1, 2026.
    localContext: [
      'Burlington is Halton’s smallest pre-con market by project count — 9 projects, against Oakville’s 41 — and its cheapest by starting price. The median starting price of $629,195 sits well below Oakville’s $927,990, and the range runs from $330,212 to $2,300,000. The named mix is thin — 3 condos and 1 townhome named, with 5 listings naming no home type. National Homes leads with 2 projects, both builder-verified anchors on Plains Road East.',
      'Burlington counted 186,948 residents in the 2021 Census — up 2.0% from 2016 — with a median household income of $110,000, well above the Ontario median of $91,000 (Statistics Canada). Five of the 9 listings are selling now, 3 are coming soon and 1 is cancelled — the 1989 Condos cancellation, which stays listed as history.',
    ],
    metaPattern:
      '{total} pre-construction projects in Burlington on Findle, median start {median}, from {min}. National Homes leads — get new Burlington launches by email.',
    depositExamples:
      'Burlington example: Northshore Towns and Condos 5% total ($10,000 with offer, balance to 5% in 30 days). 2 of 9 publish deposit info.',
    depositFaq:
      "Only 2 of Burlington's 9 projects publish deposit information: Northshore Towns and Northshore Condos, both at 5% total — $10,000 with offer, balance to 5% in 30 days (Nov 14, 2026 price lists). Ontario-wide, the median stated deposit total is $100,000 across the 51 projects that publish one, with 70.6% staged. Confirm every other Burlington deposit schedule with the builder.",
    sellingNote:
      'More than half the listings are selling now. The cancelled listing is worth noting — 1989 Condos stays listed as history, not as something to buy.',
    thirdFaq: {
      q: 'What types of new homes are available in Burlington?',
      a: 'By what each listing names: 3 condos and 1 townhome, with 5 listings naming no home type. The named condos and the one townhome project sit along Plains Road East and the downtown waterfront; the larger 4-bedroom homes sit in Millcroft and north Burlington. Northshore Towns and Condos, the builder-verified anchors, offer towns and condos at 484 Plains Rd E.',
    },
  },
  // --- Halton Hills (Flood Ontario, Tier 1 week 4, 2026-12-02) —
  // template-only kit: 3 projects, all selling, no builder-verified
  // anchors yet, no deposit info published. Census facts verified
  // against Statistics Canada, 2021 Census Profile, Dec 2, 2026.
  'HALTON HILLS': {
    city: 'Halton Hills',
    intro: [
      "Halton Hills counted 62,951 residents in the 2021 Census — up 2.9% from 2016 — with a median household income of $127,000, well above the Ontario median of $91,000. The town is the rural north of Halton Region, and its pre-con market is the smallest in Tier 1: Findle lists {count} projects here, all of them selling now.",
      'No Halton Hills project below carries builder-verified terms yet, and none publishes deposit information. The three listings are shown as listed on Findle — confirm the current price list with the builder before an offer.',
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '62,951', source: 'Statistics Canada' },
      {
        label: 'Growth, 2016–2021',
        value: '+2.9% (Ontario: +5.8%)',
        source: 'Statistics Canada, 2021 Census',
      },
      {
        label: 'Median household income',
        value: '$127,000 (Ontario: $91,000)',
        source: 'Statistics Canada, 2021 Census',
      },
    ],
    anchors: [],
    anchorNote: '',
  },
  // --- C3 (Phase C, 2026-12-01) — the 10 cities without curated copy.
  // Each entry carries the Dec 1 draft's local-context paragraphs as
  // `intro` (no Census facts were verified for these 10 — none invented),
  // no anchors, and the draft's deposit / FAQ / meta copy. Figures as of
  // Dec 1, 2026; refresh with the figures when they are recomputed.
  VAUGHAN: {
    city: 'Vaughan',
    intro: [
      "Vaughan's 47 projects make it the third-largest pre-con market on Findle, and its median starting price of exactly $1,000,000 is the second-highest in the top 15 — only Richmond Hill sits above it. The named mix is townhome-led (13 towns, 7 condos, 3 detached), with 24 listings naming no home type. The listings cluster in Kleinburg, Woodbridge, Vaughan Metropolitan Centre and Vellore Village. Cortel Group is the most active builder with 4 projects.",
      'The newest addition to the whole Findle catalogue is a Vaughan project: The Valleys of Thornhill, added December 1, 2026, is listed as Pricing TBA with registration open. Fourteen of 47 listings publish no starting price, so the $1,000,000 median describes only the 33 priced listings. The range still starts at $344,900 and stops at $2,099,990. Valley Brooke Townhomes and Encore at Bravo are the two Vaughan projects verified against builder sources — see the anchors below; every other project is shown as listed.',
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '323,103', source: 'Statistics Canada' },
      {
        label: 'Growth, 2016–2021',
        value: '+5.5% (Ontario: +5.8%)',
        source: 'Statistics Canada, 2021 Census',
      },
      {
        label: 'Median household income',
        value: '$124,000 (Ontario: $91,000)',
        source: 'Statistics Canada, 2021 Census',
      },
    ],
    anchors: [
      {
        id: 'c21-bf320d01-d999-45f2-8a37-6374dbcf214d',
        slug: 'valley-brooke-townhomes-vaughan',
        title: 'Valley Brooke Townhomes',
        developer: 'Tiffany Park Homes',
        line: 'Common-element freehold towns from $888,990 (net of HST rebate) to $1,010,990; 3–5 bedrooms, 1,921–2,383 sq ft; deposits $100,000 staged (5 × $20,000 — with offer, then 30, 60, 120 and 180 days); closing January 2028. Chatfield Drive off Weston Road, Woodbridge.',
        flag: 'Verified against the Tiffany Park broker portal Nov 14, 2026; the price list itself is dated Oct 22, 2026 or earlier — confirm the current price list before an offer.',
      },
      {
        id: 'c21-285dd90d-3542-426c-8168-1a1c2f0a3ba9',
        slug: 'encore-at-bravo-vaughan',
        title: 'Encore at Bravo',
        developer: 'Menkes Developments & QuadReal Property Group',
        line: 'Condos from $353,990 to $765,990 in the Vaughan Metropolitan Centre; studio–2-bed+den, 323–815 sq ft; tentative occupancy Fall 2029. The entry suite at $353,990 is a 323 sq ft studio.',
        flag: 'Per the Menkes South Tower price list, April 2026 — HST is shown separately on that list, not included in the starting price. The list is about eight months old; confirm current pricing and availability with Menkes.',
      },
    ],
    anchorNote:
      'Valley Brooke Townhomes (Tiffany Park broker portal, Nov 14, 2026) and Encore at Bravo (Menkes price list, April 2026) are the Vaughan anchors verified against builder sources. Every other Vaughan project is shown as listed on Findle and has not been individually verified against a builder price list.',
    neighbourhoods: [
      {
        name: 'Kleinburg',
        text: 'Weston Woods (Paradise, from $849,990 as listed) and Bridgelands (Arista, DECO & OPUS, towns from the $700,000s as listed) sit on the Weston Road corridor at Teston Road. Copperwood Kleinburg (Mosaik) and Kleinburg by DECO Homes are pricing TBA, and the New Kleinburg releases list from $989,990 as listed (Arista).',
      },
      {
        name: 'Woodbridge',
        text: 'Valley Brooke Townhomes (Tiffany Park, towns from $888,990 net of HST rebate, builder-verified) sits on Chatfield Drive off Weston Road. UpTown Woodbridge (Fieldgate, from $699,990 as listed) and Archetto Towns (Marlin Spring, from $1,028,000 as listed) are selling now; Signature On 7 (Mosaik) is coming soon, pricing TBA.',
      },
      {
        name: 'Vaughan Metropolitan Centre',
        text: 'Encore at Bravo (Menkes, condos from $353,990 per the April 2026 price list, builder-verified) is the VMC anchor. Nord Towns (Cortel) and ArtWalk Condos (SmartLiving) are pricing TBA; CG Tower (Cortel, $385,549 as listed) and Bravo Condos (Menkes, $704,990 as listed) round out the Jane Street and Highway 7 cluster.',
      },
      {
        name: 'Vellore Village',
        text: 'The Ridge at Rutherford (Royal Pine, towns $993,900–$1,063,900 as listed) is selling now. Vellore Trails (Arista) is pricing TBA, and the Major Mackenzie Drive West townhomes (NJS) are coming soon, pricing TBA.',
      },
      {
        name: 'Thornhill',
        text: 'Merrydale Residences (Liberty, 1-bed from $344,900 as listed) is the lowest starting price in the city. Promenade Park Towers (Liberty) is pricing TBA, Boulevard at The Thornhill (Daniels, $634,900 as listed) is selling now, and Carousel Towns at Thornhill Walk in Maple lists at $1,259,900 as listed.',
      },
    ],
    metaPattern:
      '{total} pre-construction projects in Vaughan on Findle, median start {median}, from {min}. Kleinburg to VMC — get new Vaughan launches by email today.',
    depositExamples:
      'Vaughan examples: Bridgelands towns $80,000, UpTown Woodbridge $80,000, New Kleinburg $100,000, Valley Brooke $100,000.',
    depositFaq:
      "Five of Vaughan's 47 projects publish deposit information, with stated totals of $80,000 for Bridgelands towns and UpTown Woodbridge, and $100,000 for New Kleinburg and Valley Brooke Townhomes. Ontario-wide, the median stated deposit total is $100,000 across the 51 projects that publish one, and 70.6% of those show a staged structure.",
    sellingNote:
      'Roughly one in five listings is still in the coming-soon pipeline, including The Valleys of Thornhill, which joined the catalogue on December 1, 2026 with registration open and pricing TBA.',
    thirdFaq: {
      q: 'What is the lowest starting price for a new home in Vaughan?',
      a: 'The lowest published starting price among Vaughan projects on Findle is $344,900. Of the 47 listings, 33 publish a starting price and 14 are listed as Pricing TBA — the largest TBA share in the top 15 after Toronto. Price basis (net, inclusive or exclusive of HST) varies by builder — confirm the current price list before an offer.',
    },
  },
  MARKHAM: {
    city: 'Markham',
    intro: [
      "Markham's 33 projects make it the sixth-largest pre-con market on Findle, and it is the most townhome-led city in the top 15 by named mix: 12 listings name themselves townhomes, against 8 condos and 1 detached home, with 12 naming no home type. The listings name Unionville (including Uptown Markham / Unionville), Angus Glen, Milliken Mills and the Bayview Avenue and Steeles Avenue East corner in Thornhill. No builder lists more than 2 projects.",
      "The price picture is tight at the top. Markham's median of $909,990 is the fourth-highest in the top 15, and its range tops out at $1,825,000. Seven of the 33 projects are coming soon and none is sold out, on hold or cancelled, so the whole catalogue is either selling or about to be. Deposit transparency is minimal: Unity Towns, at $100,000, is the only Markham project that publishes a deposit total. Unity Towns is also the one Markham project verified against a builder source for this page — see the anchor below; every other project is shown as listed.",
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '338,503', source: 'Statistics Canada' },
      {
        label: 'Growth, 2016–2021',
        value: '+2.9% (Ontario: +5.8%)',
        source: 'Statistics Canada, 2021 Census',
      },
      {
        label: 'Median total household income, 2020',
        value: '$104,000 (Ontario: $91,000)',
        source: 'Statistics Canada, 2021 Census',
      },
    ],
    anchors: [
      {
        id: 'c21-d75ec0fd-c94e-4279-b48b-61a30267c379',
        slug: 'unity-towns-markham',
        title: 'Unity Towns',
        developer: 'Starlane Home Corporation',
        line: 'Townhomes from $799,900; 250 rear-lane and back-to-back townhomes off Warden Avenue, between Elgin Mills Road and Major Mackenzie Drive; Siena and Verona models listed at 1,735–2,750 sq ft.',
        flag: 'Starlane’s official project page was checked Dec 2, 2026. It does not publish the deposit schedule or price basis, and prices are subject to change with lot premiums possible — confirm the current price list before quoting.',
      },
    ],
    anchorNote:
      'Unity Towns (Starlane Home Corporation’s official project page, checked Dec 2, 2026) is the one Markham anchor verified against a builder source. Every other Markham project is shown as listed on Findle and has not been individually verified against a builder price list.',
    neighbourhoods: [
      {
        name: 'Unionville',
        text: 'Robinson Creek Estates is listed in Unionville as coming soon with registration open and pricing TBA, while Pangea Condos is listed in Uptown Markham / Unionville from $629,000 as listed. Starlane places Unity Towns minutes from historic Main Street Unionville.',
      },
      {
        name: 'Angus Glen',
        text: 'Angus Glen Skye Towns is shown from $1,099,000 as listed and Angus Glen South Village from $1,825,000 as listed, both by Kylemore Communities. Neither figure has been individually verified against a builder price list for this page.',
      },
      {
        name: 'Warden Avenue',
        text: 'Unity Towns, the builder-verified anchor, sits off Warden Avenue between Elgin Mills Road and Major Mackenzie Drive, with townhomes from $799,900 per Starlane. Ellia at Unity Towns is also listed, from $699,900 as listed.',
      },
      {
        name: 'Milliken Mills',
        text: 'Kingsmark is the Milliken Mills listing on Findle: coming soon, with towns shown from the $800s as listed and no exact starting price published. Confirm pricing and registration terms with the builder.',
      },
      {
        name: 'Thornhill',
        text: 'Thornhill Heights Towns is listed at Bayview Avenue and Steeles Avenue East from $1,399,990 as listed. Only the eastern portion of Thornhill sits in Markham, so confirm the municipal boundary on the project page.',
      },
      {
        name: 'Cornell',
        text: 'South Cornell is listed from $1,609,990 as listed. Cornell is a planned community in east Markham, distinct from the city’s older heritage villages.',
      },
    ],
    metaPattern:
      '{total} pre-construction projects in Markham on Findle, median start {median}, from {min}. Towns lead in Unionville — get new Markham launches by email.',
    depositExamples: 'Markham example: Unity Towns $100,000. Only 1 of 33 publishes deposit info.',
    depositFaq:
      "Only 1 of Markham's 33 projects publishes deposit information: Unity Towns, with a stated total of $100,000 — $20,000 with offer, then $20,000 at 60, 90, 120 and 150 days. That $100,000 also happens to be the Ontario-wide median stated total across the 51 projects that publish one. Every other Markham deposit schedule has to come from the builder directly.",
    sellingNote:
      'There are no sold-out, on-hold or cancelled listings in Markham at all — the entire catalogue is either buyable now or in the coming-soon pipeline.',
    thirdFaq: {
      q: 'What types of new homes are available in Markham?',
      a: 'By what each listing names: 12 townhomes, 8 condos and 1 detached home, with 12 listings naming no home type. Townhomes are the largest named group, which sets Markham apart from condo-led Toronto and Mississauga. The named pockets are Unionville, Angus Glen, Milliken Mills and Thornhill. Confirm the home type on the project page.',
    },
  },
  PICKERING: {
    city: 'Pickering',
    intro: [
      'Pickering is the most "selling now" market in the top 15: 27 of its 28 projects are selling, with just 1 coming soon and nothing sold out, on hold or cancelled. That makes it the simplest catalogue to shop — almost everything listed is buyable today. The type picture is unusually opaque: only 8 of 28 listings name a home type (3 condos, 4 townhomes, 1 detached), so 20 listings have to be read individually. Where a neighbourhood is named, it is usually Seaton — 5 projects carry the Seaton name, plus a sixth on Burkholder Drive and Alexander Knox Road — with Downtown Pickering also named once.',
      "The median starting price of $800,000 sits just above the Ontario-wide median of $749,990, but the range is wide: from $309,990 to $2,709,646. Mattamy Homes and Fieldgate Homes lead with 4 projects each. Two Pickering projects publish deposit information.",
    ],
    facts: [],
    anchors: [],
    anchorNote: '',
    metaPattern:
      '{total} pre-construction projects in Pickering listed on Findle, median start {median}, from {min}. Seaton leads — get new Pickering launches by email.',
    depositExamples:
      'Pickering examples: Seatonville freehold towns $100,000; 1515 Pickering Parkway states 5% first, 20% total before occupancy.',
    depositFaq:
      "Two of Pickering's 28 projects publish deposit information. Seatonville by Arista Homes states a $100,000 total for its freehold towns ($20,000 with offer, then $20,000 at 30, 90, 120 and 180 days), and 1515 Pickering Parkway states 5% first with a 20% total before occupancy. Ontario-wide, the median stated total is $100,000.",
    sellingNote:
      'That is the highest selling share in the top 15 — 96% of the catalogue is selling now, with no sold-out, on-hold or cancelled listings at all.',
    thirdFaq: {
      q: 'Where in Pickering are the new projects?',
      a: 'Where the listings name a neighbourhood, it is usually Seaton: 5 projects carry the Seaton name and a sixth sits on Burkholder Drive and Alexander Knox Road in Seaton. Downtown Pickering is named once. Most Pickering listings name no neighbourhood at all, so the project page — not the directory filter — is where the location is confirmed.',
    },
  },
  'RICHMOND HILL': {
    city: 'Richmond Hill',
    intro: [
      "Richmond Hill is the most expensive pre-con market in the top 15 by every measure Findle can compute. Its median starting price of $1,249,990 is the highest of the fifteen cities, and its range runs to $3,399,900. The named mix is the most townhome-led in the top 15: 13 townhomes, 1 condo and 1 detached home named. The listings name Oak Ridges, the Elgin Mills Road East and Bayview Avenue corner, Westbrook and Jefferson.",
      "Sunny Communities is the most active builder with 4 projects. Four Richmond Hill projects publish deposit information, but only one states a dollar total: Oxford Estates at $350,000, the largest stated deposit total anywhere on Findle. The other three publish percentage schedules. With 26 of 28 listings priced, the $1,249,990 median is one of the most complete in the top 15. Rosaleen at Auden Grand and King Oak Estates are the two Richmond Hill projects checked against builder sources — see the anchors below; every other project is shown as listed.",
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '202,022', source: 'Statistics Canada' },
      {
        label: 'Growth, 2016–2021',
        value: '+3.6% (Ontario: +5.8%)',
        source: 'Statistics Canada, 2021 Census',
      },
      {
        label: 'Median household income',
        value: '$102,000 (Ontario: $91,000)',
        source: 'Statistics Canada, 2021 Census',
      },
    ],
    anchors: [
      {
        id: 'c21-c89b5e05-8d16-450a-bc2e-17a4dbbcca4e',
        slug: 'rosaleen-at-auden-grand-richmond-hill',
        title: 'Rosaleen at Auden Grand',
        developer: 'Sunny Communities',
        line: 'Three-storey 21-foot rear-lane semi-homes at Elgin Mills Road East & Bayview Avenue, up to 5 bedrooms and 5 bathrooms, 3,202–3,330 sq ft including the finished basement; deposits 10% in total, staged to 210 days.',
        flag: 'Findle lists Rosaleen from $1,198,800 net of the stated HST rebate (Sunny Communities price list, Nov 4, 2026); Sunny Communities’ own Rosaleen page currently says starting at $1,190,900. Confirm which price and basis apply before an offer.',
      },
      {
        id: 'c21-cb724d5e-b502-4bc6-8903-9882340a0a35',
        slug: 'king-oak-estates-richmond-hill',
        title: 'King Oak Estates',
        developer: 'Southbury Homes',
        line: 'Eight detached and linked homes in Oak Ridges, 3–5 bedrooms, 2,497–4,214 sq ft; homes start in the high $1.4Ms, with a limited-time Lot 8 promo price of $1,389,990; expected first occupancy August 27, 2027.',
        flag: 'Builder site checked Dec 2, 2026. The $1,389,990 figure is the Lot 8 promo price, not the general starting price; deposit terms are not published on the builder page.',
      },
    ],
    anchorNote:
      'Rosaleen at Auden Grand (Sunny Communities price list and builder page) and King Oak Estates (Southbury Homes builder site, checked Dec 2, 2026) are the Richmond Hill anchors checked against builder sources. Every other Richmond Hill project is shown as listed on Findle and has not been individually verified against a builder price list.',
    neighbourhoods: [
      {
        name: 'Elgin Mills & Bayview',
        text: 'Sunny Communities’ Auden Grand community anchors this corner: Auden Grand Towns (Prism Collection) from $1,178,800 net as listed, and Rosaleen at Auden Grand, whose builder-page and Findle starting prices differ — see the anchor flag above before relying on either figure.',
      },
      {
        name: 'Oak Ridges',
        text: 'King Oak Estates (Southbury Homes, eight homes, Lot 8 promo $1,389,990, builder-checked) sits off McCachen Street west of Yonge. Bond Towns (Sunny Communities, from $699,900 as listed) and RichCrest of King East Estates (Plaza, pricing TBA) are the other Oak Ridges listings named on Findle.',
      },
      {
        name: 'Jefferson / Harris Avenue',
        text: 'Everpine Towns (Arkfield, from $899,990 as listed) carries the Jefferson–Harris Avenue label. Jefferson Heights (Grand Grace Development, $668,990 as listed — the lowest published starting price in Richmond Hill) and Harris Gate Towns (Ballantry Homes, $1,000,000 as listed) both sit at Yonge Street & Jefferson Side Road.',
      },
      {
        name: 'Westbrook / Yonge & Elgin Mills',
        text: 'Le Sentier Towns (Rysense Development, from $990,000 as listed) is the Westbrook listing on Findle, at Elgin Mills Road East & Yonge Street. Confirm current pricing, deposits and occupancy with the builder.',
      },
    ],
    metaPattern:
      '{total} pre-construction projects in Richmond Hill on Findle, median start {median}, from {min} — the highest in the GTA. Get new launches by email.',
    depositExamples:
      'Richmond Hill examples: Oxford Estates $350,000; Auden Grand Towns and Bond Towns state percentage schedules (5% and 15%).',
    depositFaq:
      "Four of Richmond Hill's 28 projects publish deposit information, but only one states a dollar total: Oxford Estates at $350,000, the largest stated deposit total on Findle. The others state percentages — Auden Grand Towns at 5% (balance to 5% in 120 days) and Bond Towns at 15% in total. Ontario-wide, the median stated total is $100,000.",
    sellingNote: 'There are no sold-out, on-hold or cancelled listings. Six in seven listings are selling now, and the coming-soon pipeline is small.',
    thirdFaq: {
      q: 'Why is Richmond Hill the most expensive city in the top 15?',
      a: "On Findle's December 1, 2026 figures, Richmond Hill leads the top 15 on median starting price ($1,249,990), on the lowest published starting price ($668,990) and on the top of the range ($3,399,900). The mix is part of the story: 13 of the 15 listings that name a home type are townhomes.",
    },
  },
  WHITBY: {
    city: 'Whitby',
    intro: [
      "Whitby lists 26 projects on Findle — 19 selling now and 5 coming soon — with a median starting price of $764,990. The named mix is townhome-led (9 towns, 3 condos, 1 detached), with 13 listings naming no home type. The listings name Brooklin, Port Whitby, Downtown Whitby and North East Whitby. Fieldgate Homes is the most active builder with 3 projects.",
      'Brooklin Trails states a $10,000 total, the smallest stated deposit total anywhere on the platform, against Whitby Meadows at $100,000 for a 36-foot detached home. That $10,000-to-$100,000 spread shows why a single "typical deposit" number misleads. The price range is comparatively narrow at the top: $420,997 to $1,599,900. Five projects are coming soon.',
    ],
    facts: [],
    anchors: [],
    anchorNote: '',
    metaPattern:
      '{total} pre-construction projects in Whitby on Findle, median start {median}, from {min}. Brooklin to Port Whitby — get new Whitby launches by email.',
    depositExamples:
      'Whitby examples: Brooklin Trails $10,000, Whitby Meadows $100,000 (36-foot detached; 40-foot $110,000).',
    depositFaq:
      "Three of Whitby's 26 projects publish deposit information, and two state a dollar total: Brooklin Trails at $10,000 — the smallest stated deposit total on Findle — and Whitby Meadows at $100,000 for a 36-foot detached home ($110,000 for the 40-foot). Ontario-wide, the median stated total is $100,000 across the 51 projects that publish one.",
    sellingNote:
      'Nearly three-quarters of the catalogue is selling now, and the coming-soon pipeline (5 projects) is proportionally larger than in most Durham neighbours.',
    thirdFaq: {
      q: 'What types of new homes are available in Whitby?',
      a: 'By what each listing names: 9 townhomes, 3 condos and 1 detached home, with 13 listings naming no home type. Townhomes are the largest named group. The named pockets are Brooklin, Port Whitby, Downtown Whitby and North East Whitby. Confirm the home type on the project page, since nearly half the listings do not name one.',
    },
  },
  HAMILTON: {
    city: 'Hamilton',
    intro: [
      'Hamilton is the cheapest pre-con market in the top 15 on median and on ceiling: the lowest median starting price ($500,000) and the lowest ceiling ($899,990 — the only top-15 city where every priced listing starts under $900,000). Its 22 projects split 19 selling and 3 coming soon, with nothing sold out, on hold or cancelled. The named mix is townhome-led (9 towns, 5 condos, no detached named), with 8 listings naming no home type. The entry point of $299,990 is among the lowest in the top 15.',
      'The listings name Binbrook, Waterdown, Stoney Creek, Stoney Creek Mountain and Mount Albion. No builder lists more than 2 projects. Deposit transparency is the weakest in the top 15 alongside Kitchener: a single Hamilton project publishes any deposit information, and it states no dollar total, so there is no Hamilton deposit figure to quote at all.',
    ],
    facts: [],
    anchors: [],
    anchorNote: '',
    metaPattern:
      '{total} pre-construction projects in Hamilton on Findle, median start {median}, from {min} — the lowest in the top 15. Get new Hamilton launches by email.',
    depositExamples:
      'Hamilton has no published deposit total: only 1 of 22 publishes any deposit info, and it states no dollar total.',
    depositFaq:
      'There is no Hamilton deposit figure to quote. Only 1 of Hamilton\'s 22 projects publishes any deposit information, and it states no dollar total. Ontario-wide, the 51 projects that do publish one show a median stated total of $100,000 (range $10,000–$350,000), with 70.6% staged — but that is Ontario context, not a Hamilton figure.',
    sellingNote:
      'There are no sold-out, on-hold or cancelled listings in Hamilton at all, so everything listed is either buyable now or in the coming-soon pipeline.',
    thirdFaq: {
      q: 'Why is Hamilton the cheapest city in the top 15?',
      a: "On Findle's December 1, 2026 figures, Hamilton has the lowest median starting price in the top 15 ($500,000) and the lowest ceiling ($899,990). The next-cheapest median is Kitchener at $549,990. The median describes Hamilton's own project mix — townhome-led, with 19 of 22 listings priced — not the same home priced in two cities.",
    },
  },
  MILTON: {
    city: 'Milton',
    intro: [
      "Milton's 22 projects tie Hamilton for tenth place. Milton's median starting price of $819,990 is more than $300,000 above Hamilton's, and its range runs to $1,650,000. Milton on Findle is concentrated: Mattamy Homes lists 9 of the city's 22 projects — the largest single-builder share in any top-15 city — while Branthaven and Greenpark Homes list 2 each. The type picture is the thinnest in the top 15 after Caledon and Oshawa: only 4 of 22 listings name a home type (3 townhomes, 1 condo), so the mix has to be read project by project.",
      'The listings name Southeast Milton, Bronte Street South and Britannia Road, and Derry Road and James Snow Parkway. Price coverage is strong — 20 of 22 listings publish a starting price. Deposit transparency is minimal: Elements, at $70,000, is the only Milton project that publishes a deposit total. Nineteen projects are selling now. Soleil and Elements are the two Milton projects verified against builder sources — see the anchors below; every other project is shown as listed.',
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '132,979', source: 'Statistics Canada' },
      {
        label: 'Growth, 2016–2021',
        value: '+20.7% (Ontario: +5.8%)',
        source: 'Statistics Canada, 2021 Census',
      },
      {
        label: 'Median household income',
        value: '$126,000 (Ontario: $91,000)',
        source: 'Statistics Canada, 2021 Census',
      },
    ],
    anchors: [
      {
        id: 'c21-2f766731-3055-4591-848c-4eb262a6ba09',
        slug: 'soleil-milton',
        title: 'Soleil',
        developer: 'Mattamy Homes',
        line: 'Freehold towns from $822,115 (net of HST rebate) to $886,717; 3–4 bedrooms, 1,572–1,842 sq ft; quick-move-in homes ready March 2027.',
        flag: 'Deposit structure, assignment terms and development charges are not published — confirm with the sales centre. Price range verified against Mattamy’s own site Nov 6, 2026.',
      },
      {
        id: 'c21-126ffbb1-460d-4f69-a014-ba485cdad69e',
        slug: 'elements-milton',
        title: 'Elements',
        developer: 'Trinity Point Developments',
        line: 'Freehold towns from $669,900 (exclusive of HST) to $729,900; 3 bedrooms, 1,856–1,918 sq ft; deposits $70,000 staged ($10,000 with offer, then $20,000 at 30, 90 and 180 days); occupancy Summer 2028; $177/month maintenance.',
        flag: 'Prices are exclusive of HST. Ontario\u2019s enhanced HST relief applies to eligible agreements signed from April 1, 2026 to March 31, 2027. Confirm eligibility and how the rebate is handled with the builder and a tax professional. (Builder price list Oct 19, 2026.)',
      },
    ],
    anchorNote:
      'Soleil (Mattamy’s own site, Nov 6, 2026) and Elements (Trinity Point price list, Oct 19, 2026) are the Milton anchors verified against builder sources. Every other Milton project is shown as listed on Findle and has not been individually verified against a builder price list.',
    neighbourhoods: [
      {
        name: 'Hawthorne East Village',
        text: 'Mattamy’s Hawthorne releases: Hawthorne East Village from $845,348, Phase 4 from $926,426 and Phase 8 from $729,990, all as listed — plus the HAWTHRONE EAST VLG release from $700,000 as listed.',
      },
      {
        name: 'Sixteen Mile Creek',
        text: '16 Mile Creek Homes (Primont, from $1,650,000 as listed), The Valleylands of Sixteen Mile Creek (Fieldgate, from $1,179,990 as listed), Mile and Creek 3 (Mattamy, from $545,990 as listed) and Mile & Creek Phase 2 (Mattamy, pricing TBA) all carry the creek’s name.',
      },
      {
        name: 'Britannia Road',
        text: 'Elements (Trinity Point, freehold towns from $669,900 exclusive of HST, builder-verified) sits at 2933 Britannia Road, at Bronte Street South & Britannia Road. Soleil (Mattamy, towns from $822,115 net of HST rebate, builder-verified) is Milton’s other builder-verified release.',
      },
      {
        name: 'Derry Road West',
        text: 'Creekview Collective (Branthaven, from $699,990 as listed) sits at 9755 Derry Road West. WillowBrooke Towns (Branthaven, from $699,990 as listed) is in registration — Branthaven’s second Milton release.',
      },
      {
        name: 'Old Milton',
        text: 'Thompson Towers (Greenpark, from $619,900 as listed) and Thompson Towers – Sienna (Greenpark, from $464,900 as listed — the lowest starting price in the city) sit at 130 Thompson Road South, a short walk from the Milton GO station. The Laurels Condos (Mattamy, from $574,990 as listed) is the other condo release on Findle in Milton.',
      },
    ],
    depositExamples: 'Milton example: Elements $70,000. Only 1 of 22 publishes deposit info.',
    depositFaq:
      "Only 1 of Milton's 22 projects publishes deposit information: Elements, with a stated total of $70,000 — $10,000 with offer, then $20,000 at 30, 90 and 180 days. Ontario-wide, the median stated deposit total is $100,000 across the 51 projects that publish one, with 70.6% staged. Every other Milton deposit schedule has to come from the builder directly.",
    sellingNote:
      'More than four in five of the 22 listings are selling now, and the coming-soon pipeline is just 2 projects.',
    thirdFaq: {
      q: 'Which builder dominates Milton?',
      a: "Mattamy Homes lists 9 of Milton's 22 projects on Findle — 41% of the city's catalogue and the largest single-builder share in any top-15 city. Branthaven and Greenpark Homes are next with 2 projects each. That concentration means Mattamy's price lists and deposit terms shape Milton more than any one builder shapes any other city on this page.",
    },
  },
  KITCHENER: {
    city: 'Kitchener',
    intro: [
      'Kitchener is the second-cheapest pre-con market in the top 15, behind only Hamilton: its median starting price is $549,990, and it is one of two cities (with Hamilton) where every priced listing starts under $1,000,000. Its 21 projects split 16 selling and 5 coming soon, with nothing sold out, on hold or cancelled. The named mix is the most balanced in the top 15: 6 townhomes and 5 condos named, no detached homes, with 10 listings naming no home type.',
      'The listings name Lackner Ridge, Southwest Kitchener, Williamsburg, Doon South and Otterbein Woods. Fusion Homes is the most active builder with 5 projects, followed by Mattamy Homes with 3. A single Kitchener project publishes any deposit information, and it states no dollar total. Kitchener is the only top-15 city outside the GTA and Hamilton.',
    ],
    facts: [],
    anchors: [],
    anchorNote: '',
    metaPattern:
      '{total} pre-construction projects in Kitchener on Findle, median start {median}, from {min} — every priced listing under $1M. Get new launches by email.',
    depositExamples:
      'Kitchener has no published deposit total: only 1 of 21 publishes any deposit info, and it states no dollar total.',
    depositFaq:
      'There is no Kitchener deposit figure to quote. Only 1 of Kitchener\'s 21 projects publishes any deposit information, and it states no dollar total. Ontario-wide, the 51 projects that do publish one show a median stated total of $100,000 (range $10,000–$350,000), with 70.6% staged — but that is Ontario context, not a Kitchener figure.',
    sellingNote:
      'There are no sold-out, on-hold or cancelled listings in Kitchener at all, so everything listed is either buyable now or in the coming-soon pipeline.',
    thirdFaq: {
      q: 'Is everything in Kitchener under $1,000,000?',
      a: 'Every Kitchener listing with a published starting price starts under $1,000,000 — the range is $364,900 to $999,900 across the 16 priced listings. Kitchener shares that distinction with Hamilton, the only other top-15 city where it holds. But 5 of the 21 listings are priced TBA, and their prices are unknown, so the claim covers the priced listings only.',
    },
  },
  OSHAWA: {
    city: 'Oshawa',
    intro: [
      'Oshawa holds the single most striking price fact on Findle: UC Tower 3, a Tribute Communities tower, lists a starting price of $230,080 net — the cheapest parseable starting price anywhere on the platform, and the reason the Ontario-wide minimum fell from $249,990 on November 6 to $230,080 on December 1. Yet Oshawa\'s median starting price is $799,900, above the Ontario-wide median, because that one cheap tower is an outlier. The type picture is nearly blank, so the mix has to be read project by project.',
      'The listings cluster in North Oshawa, with one at King Street and Harmony Road. Tribute Communities is the most active builder with 4 projects. Six Oshawa projects publish deposit information — the most of any city in the top 15 — though only one states a dollar total (Views, $100,000). The rest state percentages. Sixteen projects are selling now.',
    ],
    facts: [],
    anchors: [],
    anchorNote: '',
    metaPattern:
      '{total} pre-construction projects in Oshawa listed on Findle, median start {median} — including the cheapest listing on Findle. Get launches by email today.',
    depositExamples:
      'Oshawa examples: Views $100,000; UC Tower 2 and UC Tower 3 state "Only 5% deposit"; Homeward Hills states 10% over 300 days.',
    depositFaq:
      "Six of Oshawa's 20 projects publish deposit information — the most of any top-15 city — but only one states a dollar total: Views, at $100,000. The others state percentages: UC Tower 2 and UC Tower 3 state \"Only 5% deposit\", and Homeward Hills states 10% over 300 days. Ontario-wide, the median stated total is $100,000.",
    sellingNote:
      'Four in five listings are selling now, and Oshawa is the second-smallest catalogue in the top 15 — only Calgary, with 17 projects, is smaller.',
    thirdFaq: {
      q: 'What is the cheapest pre-construction listing on Findle?',
      a: 'UC Tower 3 in Oshawa, listed from $230,080 net — the cheapest parseable starting price anywhere on Findle as of December 1, 2026. But it is an outlier: Oshawa\'s median starting price is $799,900, so most Oshawa projects price far above that one tower.',
    },
  },
  CALGARY: {
    city: 'Calgary',
    intro: [
      'Calgary is the only city in the top 15 outside Ontario, and it reads differently from every other page here. It is the smallest catalogue in the top 15 at 17 projects, but it has the most complete pricing: all 17 listings publish a starting price, the only city with zero priced TBA. Its median of $451,000 is the lowest in the top 15, and its range — $288,740 to $641,990 — is the narrowest. Sixteen projects are selling now, none is coming soon, and the seventeenth is listed as resale.',
      'Truman is the most active builder with 5 projects. No Calgary listing names a neighbourhood in its record, so this page names none — the local picture here is the project mix itself, not a neighbourhood map. The Ontario tracker\'s $100,000 median describes Ontario listings only.',
    ],
    facts: [],
    anchors: [],
    anchorNote: '',
    metaPattern:
      '{total} pre-construction projects in Calgary, Alberta listed on Findle, median start {median} — every listing priced. Get new Calgary launches by email.',
    depositExamples:
      'No Calgary project publishes deposit information (0 of 17). The Ontario Deposit Tracker typical (median stated total $100,000, 51 of 847 projects) is Ontario data and is NOT a Calgary figure — confirm deposit terms with the builder.',
    depositFaq:
      'There is no Calgary deposit figure to quote: none of the 17 Calgary projects publishes any deposit information. The Ontario Deposit Tracker median of $100,000 (51 of 847 Ontario projects publishing) is Ontario data. Alberta deposit structures differ from Ontario\'s, and every Calgary deposit schedule has to come from the builder directly.',
    sellingNote:
      'Calgary is the only top-15 city with no coming-soon pipeline at all — everything listed is either selling now or resale.',
    thirdFaq: {
      q: 'Why is Calgary the cheapest city in the top 15?',
      a: "On Findle's December 1, 2026 figures, Calgary has the lowest median starting price in the top 15 ($451,000), the narrowest range ($288,740 to $641,990) and the lowest ceiling. It is also the only Alberta city in the top 15 and the only one with every listing priced — 17 of 17. The median describes Calgary's own project mix.",
    },
  },
  'EAST GWILLIMBURY': {
    city: 'East Gwillimbury',
    intro: [
      'East Gwillimbury counted 34,637 residents in the 2021 Census — up 44.4% from 2016, far above Ontario’s 5.8% growth — with a median household income of $119,000 against the Ontario median of $91,000. Findle lists {count} pre-construction projects here, led by towns and detached homes in Holland Landing and Queensville.',
      'No East Gwillimbury project below carries builder-verified terms yet. Prices are shown as listed on Findle, and the one published deposit schedule is third-party and unconfirmed for its new release — confirm the current price list with the builder before an offer.',
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '34,637', source: 'Statistics Canada' },
      { label: 'Growth, 2016–2021', value: '+44.4% (Ontario: +5.8%)', source: 'Statistics Canada, 2021 Census' },
      { label: 'Median household income', value: '$119,000 (Ontario: $91,000)', source: 'Statistics Canada, 2021 Census' },
    ],
    anchors: [],
    anchorNote: '',
    neighbourhoods: [
      { name: 'Holland Landing', text: 'Hillsborough Holland Landing (Andrin Homes, from $1,039,550 as listed) and Anchor Woods (Aspen Ridge Homes, $1,126,990 as listed) carry the detached end of the East Gwillimbury list.' },
      { name: 'Queensville', text: 'Queens Ville and Queensville (both Lakeview Homes) are the Queensville entries — Queens Ville at $974,990 as listed and Queensville from the high $700s as listed.' },
    ],
    localContext: [
      'East Gwillimbury’s 6 projects come from 5 builders. Five are selling and 1 is coming soon. Four publish an exact starting price, from $699,900 at The Enclave Towns to $1,126,990 at Anchor Woods; the other two publish ranges only.',
      'The census growth rate is the context for the building: 44.4% growth from 2016 to 2021 is the fastest rate among York Region’s smaller towns on this page set. Deposit transparency is thin — only 1 of 6 projects publishes deposit information, and those terms are unconfirmed for the new release.',
    ],
    metaPattern: '{total} pre-construction projects in East Gwillimbury on Findle, median start {median}, from {min}. Holland Landing and Queensville — get launches by email.',
    depositExamples: 'East Gwillimbury: 1 of 6 publishes deposit information, and its terms are third-party, earlier-phase and unconfirmed for the new release.',
    depositFaq: 'Only 1 of East Gwillimbury’s 6 projects publishes deposit information, and that schedule is labelled third-party and earlier-phase, unconfirmed for the new release. Ontario-wide, the median stated deposit total is $100,000 across the 51 projects that publish one. Confirm every East Gwillimbury deposit schedule with the builder.',
    sellingNote: 'Five of the six listings are selling, with Walnut Creek Towns the one coming-soon entry.',
    thirdFaq: { q: 'What is the lowest starting price for a new home in East Gwillimbury?', a: 'The lowest exact starting price as listed on Findle is $699,900 at The Enclave Towns. Four of the 6 projects publish an exact starting price and two publish ranges. None is builder-verified yet — confirm the current price list before an offer.' },
  },
  GEORGINA: {
    city: 'Georgina',
    intro: [
      'Georgina counted 47,642 residents in the 2021 Census — up 4.9% from 2016 — with a median household income of $98,000, above the Ontario median of $91,000. Findle lists {count} pre-construction projects here, all of them selling now, in the Lake Simcoe shoreline communities around Keswick.',
      'Liora below carries terms verified from Treasure Hill price lists dated October 7, 2026, with a current-price flag. Every other Georgina project is shown as listed — confirm the current price list with the builder before an offer.',
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '47,642', source: 'Statistics Canada' },
      { label: 'Growth, 2016–2021', value: '+4.9% (Ontario: +5.8%)', source: 'Statistics Canada, 2021 Census' },
      { label: 'Median household income', value: '$98,000 (Ontario: $91,000)', source: 'Statistics Canada, 2021 Census' },
    ],
    anchors: [
      {
        id: 'c21-aa402707-4b66-4f38-a715-9511672be46a',
        slug: 'liora-georgina',
        title: 'Liora',
        developer: 'Treasure Hill',
        line: 'Single-detached bungalows in Keswick from $679,900 excluding HST (Atessa Collection, 33-foot lots); Savena Collection from $750,900 excluding HST; deposits $80,000 total by bank draft on either collection; construction starts March 2027, closings October–December 2028.',
        flag: 'Verified from Treasure Hill price lists dated October 7, 2026. The builder’s Liora site showed different starting figures in December 2026 — confirm the current price list before an offer.',
      },
    ],
    anchorNote: 'Liora (Treasure Hill, October 7, 2026 price lists) is the Georgina anchor verified against a builder source. Every other Georgina project is shown as listed on Findle and has not been individually verified against a builder price list.',
    neighbourhoods: [
      { name: 'Keswick', text: 'Liora (Treasure Hill, from $679,900 excluding HST per the October 7, 2026 price lists) sits steps from Cook’s Bay and Lake Simcoe, with 2-car garages on every home.' },
    ],
    localContext: [
      'All 6 Georgina projects are selling now, from 5 builders, and all 6 publish an exact starting price — from $679,900 excluding HST at Liora to $999,990 at Simcoe Landing. The median starting price as listed is $919,990.',
      'Georgina grew 4.9% from 2016 to 2021, just under Ontario’s 5.8%, and its $98,000 median household income sits above the Ontario median. Two of the 6 projects publish deposit information: Liora at $80,000 total and Simcoe Landing at $120,000 total, both as listed.',
    ],
    metaPattern: '{total} pre-construction projects in Georgina on Findle, median start {median}, from {min}. Keswick and Lake Simcoe — get new Georgina launches by email.',
    depositExamples: 'Georgina examples: Liora $80,000 total, Simcoe Landing $120,000 total. 2 of 6 publish deposit info.',
    depositFaq: 'Two of Georgina’s 6 projects publish deposit information: Liora at $80,000 total by bank draft (October 7, 2026 price lists) and Simcoe Landing at $120,000 total as listed. Ontario-wide, the median stated deposit total is $100,000 across the 51 projects that publish one. Confirm every other Georgina deposit schedule with the builder.',
    sellingNote: 'Every Georgina listing is selling now — there is no coming-soon pipeline on Findle here.',
    thirdFaq: { q: 'What is the lowest starting price for a new home in Georgina?', a: 'The lowest starting price is Liora from $679,900 excluding HST, verified from Treasure Hill price lists dated October 7, 2026. The builder’s site showed different starting figures in December 2026, so confirm the current price list before an offer.' },
  },
  KING: {
    city: 'King',
    intro: [
      'King Township counted 27,333 residents in the 2021 Census — up 11.5% from 2016 — with a median household income of $141,000, well above the Ontario median of $91,000. Findle lists {count} pre-construction projects here, including King City listings, from towns near King City GO Station to estate homes.',
      'Canterbury Lanes Towns below carries terms from a Milborne price sheet dated November 15, 2026. Every other King project is shown as listed — confirm the current price list with the builder before an offer.',
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '27,333', source: 'Statistics Canada' },
      { label: 'Growth, 2016–2021', value: '+11.5% (Ontario: +5.8%)', source: 'Statistics Canada, 2021 Census' },
      { label: 'Median household income', value: '$141,000 (Ontario: $91,000)', source: 'Statistics Canada, 2021 Census' },
    ],
    anchors: [
      {
        id: 'c21-af1c9c82-2be5-413b-9679-97c6a80818b1',
        slug: 'canterbury-lanes-towns-king-city',
        title: 'Canterbury Lanes Towns',
        developer: 'Camcos Living',
        line: '48 luxury towns near Keele Street and King Road, a walk to King City GO Station, from $986,990 net; 3 bedrooms, 1,718–2,548 sq ft; deposits $25,000 on signing, balance to 5% on firm agreement or in 30 days, plus a further 5% in 120 days for later closings.',
        flag: 'Deposit terms per the Milborne price sheet dated November 15, 2026 — confirm current availability and pricing with the builder.',
      },
    ],
    anchorNote: 'Canterbury Lanes Towns (Camcos Living, Milborne price sheet dated November 15, 2026) is the King anchor verified against a builder source. Every other King project is shown as listed on Findle and has not been individually verified against a builder price list.',
    neighbourhoods: [
      { name: 'King City', text: 'Canterbury Lanes Towns (Camcos Living, from $986,990 net) sits near Keele Street and King Road by King City GO Station; Iris by Acorn is in registration with pricing TBA.' },
      { name: 'Estate lots', text: 'King’s Calling (Zancor Homes, $2,399,990 as listed) and Triple Crown (Greenpark Group, $1,900,000 as listed) carry the estate end of the King list.' },
    ],
    localContext: [
      'King’s 7 projects come from 5 builders. Five are selling now and two are in the coming-soon or registration stage. Five publish an exact starting price, from $799,990 at King Terraces to $2,399,990 at King’s Calling; the median starting price as listed is $1,299,900.',
      'King Township’s $141,000 median household income is the highest among York Region’s smaller towns on this page set, and its 11.5% census growth ran at double Ontario’s rate. Only 1 of the 7 projects publishes deposit information.',
    ],
    metaPattern: '{total} pre-construction projects in King on Findle, median start {median}, from {min}. King City towns to estate homes — get King launches by email.',
    depositExamples: 'King example: Canterbury Lanes Towns $25,000 on signing, balance to 5%, plus a further 5% for later closings. 1 of 7 publishes deposit info.',
    depositFaq: 'Only 1 of King’s 7 projects publishes deposit information: Canterbury Lanes Towns, at $25,000 on signing with the balance to 5% and a further 5% in 120 days for later closings (Milborne price sheet, November 15, 2026). Ontario-wide, the median stated deposit total is $100,000 across the 51 projects that publish one. Confirm every other King deposit schedule with the builder.',
    sellingNote: 'Five listings are selling now; the two Acorn Iris entries are the coming-soon and registration pipeline.',
    thirdFaq: { q: 'What is the lowest starting price for a new home in King?', a: 'The lowest exact starting price as listed on Findle is $799,990 at King Terraces. Five of the 7 projects publish an exact starting price; the two Iris entries are pricing TBA. Confirm the current price list before an offer.' },
  },
  AURORA: {
    city: 'Aurora',
    intro: [
      'Aurora counted 62,057 residents in the 2021 Census — up 11.9% from 2016 — with a median household income of $119,000, above the Ontario median of $91,000. Findle lists {count} pre-construction projects here, all selling now.',
      'No Aurora project below carries builder-verified terms yet, and none publishes deposit information. The listings are shown as listed on Findle — confirm the current price list with the builder before an offer.',
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '62,057', source: 'Statistics Canada' },
      { label: 'Growth, 2016–2021', value: '+11.9% (Ontario: +5.8%)', source: 'Statistics Canada, 2021 Census' },
      { label: 'Median household income', value: '$119,000 (Ontario: $91,000)', source: 'Statistics Canada, 2021 Census' },
    ],
    anchors: [],
    anchorNote: '',
  },
  NEWMARKET: {
    city: 'Newmarket',
    intro: [
      'Newmarket counted 87,942 residents in the 2021 Census — up 4.4% from 2016 — with a median household income of $110,000, above the Ontario median of $91,000. Findle lists {count} pre-construction projects here: three selling and one coming soon.',
      'No Newmarket project below carries builder-verified terms yet, and none publishes deposit information. Two are pricing TBA. The listings are shown as listed on Findle — confirm the current price list with the builder before an offer.',
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '87,942', source: 'Statistics Canada' },
      { label: 'Growth, 2016–2021', value: '+4.4% (Ontario: +5.8%)', source: 'Statistics Canada, 2021 Census' },
      { label: 'Median household income', value: '$110,000 (Ontario: $91,000)', source: 'Statistics Canada, 2021 Census' },
    ],
    anchors: [],
    anchorNote: '',
  },
  'WHITCHURCH-STOUFFVILLE': {
    city: 'Whitchurch-Stouffville',
    intro: [
      'Whitchurch-Stouffville counted 49,864 residents in the 2021 Census — up 8.8% from 2016 — with a median household income of $122,000, above the Ontario median of $91,000. Findle lists {count} pre-construction projects here, including Stouffville listings, from towns to detached homes.',
      'No Whitchurch-Stouffville project below carries builder-verified terms yet. Prices and the one published deposit schedule are shown as listed on Findle — confirm the current price list with the builder before an offer.',
    ],
    facts: [
      { label: 'Population, 2021 Census', value: '49,864', source: 'Statistics Canada' },
      { label: 'Growth, 2016–2021', value: '+8.8% (Ontario: +5.8%)', source: 'Statistics Canada, 2021 Census' },
      { label: 'Median household income', value: '$122,000 (Ontario: $91,000)', source: 'Statistics Canada, 2021 Census' },
    ],
    anchors: [],
    anchorNote: '',
    neighbourhoods: [
      { name: 'Stouffville', text: 'Holloway Towns (City Park Homes, from $709,900 as listed), Chateau 9 (Treasure Hill Homes, $759,900 as listed) and Founders Walk (from $759,990 excluding HST as listed) carry the town end of the list.' },
    ],
    localContext: [
      'Whitchurch-Stouffville’s 5 projects come from 5 builders. Four are selling and 1 is in registration. Four publish an exact starting price, from $709,900 at Holloway Towns to $1,819,990 at Upper Stouffville Homes; Cam Fella Village publishes a range only.',
      'The town grew 8.8% from 2016 to 2021, ahead of Ontario’s 5.8%, with a $122,000 median household income. Only 1 of the 5 projects publishes deposit information: Founders Walk, at $90,000 total for towns and $140,000 for detached as listed.',
    ],
    metaPattern: '{total} pre-construction projects in Whitchurch-Stouffville on Findle, median start {median}, from {min}. Stouffville towns — get launches by email today.',
    depositExamples: 'Whitchurch-Stouffville example: Founders Walk $90,000 total for towns, $140,000 for detached, as listed. 1 of 5 publishes deposit info.',
    depositFaq: 'Only 1 of Whitchurch-Stouffville’s 5 projects publishes deposit information: Founders Walk, at $90,000 total for towns and $140,000 total for detached homes as listed. Ontario-wide, the median stated deposit total is $100,000 across the 51 projects that publish one. Confirm every deposit schedule with the builder.',
    sellingNote: 'Four listings are selling; Cam Fella Village is the one registration-stage entry.',
    thirdFaq: { q: 'What is the lowest starting price for a new home in Whitchurch-Stouffville?', a: 'The lowest exact starting price as listed on Findle is $709,900 at Holloway Towns. Four of the 5 projects publish an exact starting price and one publishes a range. None is builder-verified yet — confirm the current price list before an offer.' },
  },
  NOBLETON: {
    city: 'Nobleton',
    intro: [
      'Nobleton is a community in King Township, which counted 27,333 residents in the 2021 Census — up 11.5% from 2016 — with a median household income of $141,000. Findle lists {count} pre-construction projects here, both selling and both detached estate communities.',
      'Both projects below carry builder price-list terms: Gates of Nobleton per its August 18, 2026 price list and Cavallo Estates per the November 2026 Treasure Hill price list. Confirm current availability with the builder before an offer.',
    ],
    facts: [
      { label: 'King Township population, 2021 Census', value: '27,333', source: 'Statistics Canada' },
      { label: 'King Township growth, 2016–2021', value: '+11.5% (Ontario: +5.8%)', source: 'Statistics Canada, 2021 Census' },
      { label: 'King Township median household income', value: '$141,000 (Ontario: $91,000)', source: 'Statistics Canada, 2021 Census' },
    ],
    anchors: [
      {
        id: 'c21-5c142bdb-35a3-4f6f-a64c-b2ce1f4ecd8f',
        slug: 'gates-of-nobleton',
        title: 'Gates of Nobleton',
        developer: 'Tribute Communities',
        line: 'Detached 50-, 60-, 70- and 80-foot designs plus bungalows from $2,369,000 including HST; 2–5 bedrooms, 2,969–5,457 sq ft; deposits 15% total staged to 180 days.',
        flag: 'Per the August 18, 2026 price list — confirm current pricing and availability with the builder.',
      },
      {
        id: 'c21-eae6110d-1532-4458-bc21-0b9d9abbcadb',
        slug: 'cavallo-estates-nobleton',
        title: 'Cavallo Estates',
        developer: 'Treasure Hill',
        line: 'Single-detached estate community on Highway 27, five collections on 32- to 75-foot lots, from $999,900 excluding HST; deposits $100,000–$200,000 total by collection.',
        flag: 'Per the November 2026 Treasure Hill price list; prices exclude HST — confirm the current price list before an offer.',
      },
    ],
    anchorNote: 'Both Nobleton projects carry builder price-list terms — Gates of Nobleton (August 18, 2026) and Cavallo Estates (November 2026). Price basis differs: Gates of Nobleton includes HST, Cavallo Estates excludes it.',
  },
};

/** C3 (Phase C, 2026-12-01) — nearby cities per top-15 city, keyed by
 *  slug. From the Dec 1 draft (canonical ranking; every slug is in the
 *  sitemap). Region is the county / region the neighbour sits in, shown
 *  as a small tag beside the link. Calgary's neighbours are Alberta
 *  only — never link an Alberta page to Ontario neighbours. Cities
 *  outside the top 15 fall back to the old Peel/Halton/Toronto list in
 *  FuturisticCity (unchanged behaviour for them; a full 87-city map is
 *  out of C3 scope). */
export const CITY_NEIGHBOURS: Record<string, { slug: string; name: string; region: string }[]> = {
  toronto: [
    { slug: 'mississauga', name: 'Mississauga', region: 'Peel' },
    { slug: 'vaughan', name: 'Vaughan', region: 'York' },
    { slug: 'markham', name: 'Markham', region: 'York' },
    { slug: 'richmond-hill', name: 'Richmond Hill', region: 'York' },
    { slug: 'pickering', name: 'Pickering', region: 'Durham' },
  ],
  brampton: [
    { slug: 'mississauga', name: 'Mississauga', region: 'Peel' },
    { slug: 'caledon', name: 'Caledon', region: 'Peel' },
    { slug: 'vaughan', name: 'Vaughan', region: 'York' },
    { slug: 'milton', name: 'Milton', region: 'Halton' },
    { slug: 'halton-hills', name: 'Halton Hills', region: 'Halton' },
  ],
  vaughan: [
    { slug: 'toronto', name: 'Toronto', region: 'Toronto' },
    { slug: 'richmond-hill', name: 'Richmond Hill', region: 'York' },
    { slug: 'markham', name: 'Markham', region: 'York' },
    { slug: 'brampton', name: 'Brampton', region: 'Peel' },
    { slug: 'king', name: 'King', region: 'York' },
  ],
  mississauga: [
    { slug: 'toronto', name: 'Toronto', region: 'Toronto' },
    { slug: 'brampton', name: 'Brampton', region: 'Peel' },
    { slug: 'oakville', name: 'Oakville', region: 'Halton' },
    { slug: 'milton', name: 'Milton', region: 'Halton' },
    { slug: 'halton-hills', name: 'Halton Hills', region: 'Halton' },
  ],
  oakville: [
    { slug: 'mississauga', name: 'Mississauga', region: 'Peel' },
    { slug: 'milton', name: 'Milton', region: 'Halton' },
    { slug: 'burlington', name: 'Burlington', region: 'Halton' },
    { slug: 'hamilton', name: 'Hamilton', region: 'Hamilton' },
  ],
  markham: [
    { slug: 'toronto', name: 'Toronto', region: 'Toronto' },
    { slug: 'richmond-hill', name: 'Richmond Hill', region: 'York' },
    { slug: 'vaughan', name: 'Vaughan', region: 'York' },
    { slug: 'pickering', name: 'Pickering', region: 'Durham' },
    { slug: 'whitchurch-stouffville', name: 'Whitchurch-Stouffville', region: 'York' },
  ],
  pickering: [
    { slug: 'toronto', name: 'Toronto', region: 'Toronto' },
    { slug: 'markham', name: 'Markham', region: 'York' },
    { slug: 'whitby', name: 'Whitby', region: 'Durham' },
    { slug: 'ajax', name: 'Ajax', region: 'Durham' },
    { slug: 'oshawa', name: 'Oshawa', region: 'Durham' },
  ],
  'richmond-hill': [
    { slug: 'toronto', name: 'Toronto', region: 'Toronto' },
    { slug: 'markham', name: 'Markham', region: 'York' },
    { slug: 'vaughan', name: 'Vaughan', region: 'York' },
    { slug: 'aurora', name: 'Aurora', region: 'York' },
    { slug: 'newmarket', name: 'Newmarket', region: 'York' },
  ],
  whitby: [
    { slug: 'pickering', name: 'Pickering', region: 'Durham' },
    { slug: 'oshawa', name: 'Oshawa', region: 'Durham' },
    { slug: 'ajax', name: 'Ajax', region: 'Durham' },
    { slug: 'clarington', name: 'Clarington', region: 'Durham' },
  ],
  hamilton: [
    { slug: 'oakville', name: 'Oakville', region: 'Halton' },
    { slug: 'burlington', name: 'Burlington', region: 'Halton' },
    { slug: 'brantford', name: 'Brantford', region: 'Brant' },
    { slug: 'caledonia', name: 'Caledonia', region: 'Haldimand' },
  ],
  milton: [
    { slug: 'oakville', name: 'Oakville', region: 'Halton' },
    { slug: 'mississauga', name: 'Mississauga', region: 'Peel' },
    { slug: 'brampton', name: 'Brampton', region: 'Peel' },
    { slug: 'burlington', name: 'Burlington', region: 'Halton' },
    { slug: 'halton-hills', name: 'Halton Hills', region: 'Halton' },
  ],
  burlington: [
    { slug: 'oakville', name: 'Oakville', region: 'Halton' },
    { slug: 'hamilton', name: 'Hamilton', region: 'Hamilton' },
    { slug: 'milton', name: 'Milton', region: 'Halton' },
    { slug: 'halton-hills', name: 'Halton Hills', region: 'Halton' },
    { slug: 'mississauga', name: 'Mississauga', region: 'Peel' },
  ],
  caledon: [
    { slug: 'brampton', name: 'Brampton', region: 'Peel' },
    { slug: 'vaughan', name: 'Vaughan', region: 'York' },
    { slug: 'king', name: 'King', region: 'York' },
    { slug: 'halton-hills', name: 'Halton Hills', region: 'Halton' },
    { slug: 'orangeville', name: 'Orangeville', region: 'Dufferin' },
  ],
  kitchener: [
    { slug: 'waterloo', name: 'Waterloo', region: 'Waterloo' },
    { slug: 'cambridge', name: 'Cambridge', region: 'Waterloo' },
    { slug: 'guelph', name: 'Guelph', region: 'Wellington' },
    { slug: 'woolwich', name: 'Woolwich', region: 'Waterloo' },
  ],
  oshawa: [
    { slug: 'whitby', name: 'Whitby', region: 'Durham' },
    { slug: 'pickering', name: 'Pickering', region: 'Durham' },
    { slug: 'clarington', name: 'Clarington', region: 'Durham' },
    { slug: 'bowmanville', name: 'Bowmanville', region: 'Durham' },
  ],
  calgary: [
    { slug: 'airdrie', name: 'Airdrie', region: 'Alberta' },
    { slug: 'chestermere', name: 'Chestermere', region: 'Alberta' },
    { slug: 'rocky-view-county', name: 'Rocky View County', region: 'Alberta' },
  ],
  'east-gwillimbury': [
    { slug: 'newmarket', name: 'Newmarket', region: 'York' },
    { slug: 'georgina', name: 'Georgina', region: 'York' },
    { slug: 'aurora', name: 'Aurora', region: 'York' },
    { slug: 'whitchurch-stouffville', name: 'Whitchurch-Stouffville', region: 'York' },
    { slug: 'king', name: 'King', region: 'York' },
  ],
  georgina: [
    { slug: 'east-gwillimbury', name: 'East Gwillimbury', region: 'York' },
    { slug: 'newmarket', name: 'Newmarket', region: 'York' },
    { slug: 'king', name: 'King', region: 'York' },
    { slug: 'aurora', name: 'Aurora', region: 'York' },
    { slug: 'whitchurch-stouffville', name: 'Whitchurch-Stouffville', region: 'York' },
  ],
  king: [
    { slug: 'vaughan', name: 'Vaughan', region: 'York' },
    { slug: 'richmond-hill', name: 'Richmond Hill', region: 'York' },
    { slug: 'aurora', name: 'Aurora', region: 'York' },
    { slug: 'newmarket', name: 'Newmarket', region: 'York' },
    { slug: 'nobleton', name: 'Nobleton', region: 'York' },
  ],
  aurora: [
    { slug: 'richmond-hill', name: 'Richmond Hill', region: 'York' },
    { slug: 'newmarket', name: 'Newmarket', region: 'York' },
    { slug: 'king', name: 'King', region: 'York' },
    { slug: 'whitchurch-stouffville', name: 'Whitchurch-Stouffville', region: 'York' },
    { slug: 'east-gwillimbury', name: 'East Gwillimbury', region: 'York' },
  ],
  newmarket: [
    { slug: 'aurora', name: 'Aurora', region: 'York' },
    { slug: 'east-gwillimbury', name: 'East Gwillimbury', region: 'York' },
    { slug: 'georgina', name: 'Georgina', region: 'York' },
    { slug: 'king', name: 'King', region: 'York' },
    { slug: 'whitchurch-stouffville', name: 'Whitchurch-Stouffville', region: 'York' },
  ],
  'whitchurch-stouffville': [
    { slug: 'markham', name: 'Markham', region: 'York' },
    { slug: 'aurora', name: 'Aurora', region: 'York' },
    { slug: 'newmarket', name: 'Newmarket', region: 'York' },
    { slug: 'east-gwillimbury', name: 'East Gwillimbury', region: 'York' },
    { slug: 'georgina', name: 'Georgina', region: 'York' },
  ],
  nobleton: [
    { slug: 'king', name: 'King', region: 'York' },
    { slug: 'vaughan', name: 'Vaughan', region: 'York' },
    { slug: 'caledon', name: 'Caledon', region: 'Peel' },
    { slug: 'aurora', name: 'Aurora', region: 'York' },
    { slug: 'richmond-hill', name: 'Richmond Hill', region: 'York' },
  ],
};

/** Slugs of the top-15 C3 cities (by project count, Dec 1, 2026). */
export const C3_CITY_SLUGS = new Set([
  'toronto',
  'brampton',
  'vaughan',
  'mississauga',
  'oakville',
  'markham',
  'pickering',
  'richmond-hill',
  'whitby',
  'hamilton',
  'milton',
  'burlington',
  'caledon',
  'kitchener',
  'oshawa',
  'calgary',
]);

/** Returns the curated copy for a city param, or null when the city has none. */
export function getCityContent(city: string | null): CityContent | null {
  if (!city) return null;
  const key = city.toUpperCase() as keyof typeof CITY_CONTENT;
  return CITY_CONTENT[key] ?? null;
}
