// lib/seo-phase3.ts — SEO/AI Phase 3 (Dec 15, 2026, PREVIEW ONLY).
// Workstreams 8–12 from ~/workspace/your_files/findle-seo-ai-rollout/
// phase-3-and-ongoing.md. Rules:
// - Tools capture consent only. NO sends: alert emails are parked last
//   (Sam, Dec 14) — every capture is stored gated/dry-run in the CRM.
// - No invented numbers. Unknowns labelled "Not published — confirm
//   with the builder." Never promise price, rebate, return, availability.
// - Never mention broker commission/co-op. Compliance line on all pages.
// - Pre-construction only; resale MLS®/rentals separate, no MLS AI data.

import { COMPLIANCE_LINE } from './seo-phase2';
export { COMPLIANCE_LINE };

// ---------------------------------------------------------------------------
// 8c HST rebate calculator — formula config with source + verified date.
// Sources checked Dec 15, 2026:
//  * Ontario Ministry of Finance media briefing, Mar 25, 2026
//    "Expanding Ontario's HST Rebates for New Homes"
//    https://news.ontario.ca/assets/files/20260325/2eefe6f1395d191fdd2d4192e7bc685f.pdf
//    Enhanced relief: agreements Apr 1, 2026–Mar 31, 2027, primary
//    residence (or rental), up to $130,000 = full 13% HST to $1M,
//    $130,000 flat $1M–$1.5M, reduced $1.5M–$1.85M, $24,000 above $1.85M
//    under the pre-existing rebate; construction begins by Dec 31, 2028,
//    substantially complete by Dec 31, 2031.
//  * CRA GST/HST Notice 346 + Guide RC4028 (as summarised in Dec 2026
//    sources read Dec 15, 2026): standing federal new housing rebate
//    36% of the 5% federal part, max $6,300, full ≤$350,000, phased out
//    $350,000–$450,000, nil ≥$450,000; standing Ontario rebate 75% of
//    the 8% provincial part, max $24,000.
// Estimate only, may-qualify language everywhere. First-time-buyer
// additional relief is NOT included in the estimate (labelled, not
// guessed) because stacking with the enhanced relief depends on facts.
// The $1.5M–$1.85M reduction is modelled linearly from $130,000 to
// $24,000 and labelled as an assumption on the result.
// ---------------------------------------------------------------------------

export const HST_CONFIG = {
  verifiedAt: '2026-12-15',
  sources: [
    {
      label: 'Ontario Ministry of Finance — Expanding Ontario’s HST Rebates for New Homes (Mar 25, 2026)',
      url: 'https://news.ontario.ca/assets/files/20260325/2eefe6f1395d191fdd2d4192e7bc685f.pdf',
    },
    { label: 'CRA GST/HST Notice 346 and Guide RC4028 (new housing rebates)', url: null as string | null },
  ],
  hstRate: 0.13,
  federalRate: 0.05,
  provincialRate: 0.08,
  enhancedWindowStart: '2026-04-01',
  enhancedWindowEnd: '2027-03-31', // agreement signed on/before this date
  enhancedFullTo: 1_000_000,
  enhancedFlatTo: 1_500_000,
  enhancedMax: 130_000,
  enhancedPhaseOutTo: 1_850_000,
  standingOntarioMax: 24_000,
  standingFederalMax: 6_300,
  standingFederalFullTo: 350_000,
  standingFederalNilAt: 450_000,
  disclaimer:
    'Estimate only, not tax or legal advice. HST rules and rebates depend on your situation and dates. You may qualify — confirm with your lawyer, accountant, and the builder. ' +
    COMPLIANCE_LINE,
} as const;

export interface HstInput {
  /** Purchase price before HST, dollars. */
  price: number;
  primaryResidence: boolean;
  firstTimeBuyer: boolean;
  /** Agreement date YYYY-MM-DD, or null if not yet signed. */
  agreementDate: string | null;
}

export interface HstEstimate {
  hst: number;
  estimatedRelief: number;
  netHst: number;
  scenario: 'enhanced-window' | 'standing' | 'not-primary-residence' | 'invalid';
  assumptions: string[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function estimateHst(input: HstInput): HstEstimate {
  const { price } = input;
  if (!Number.isFinite(price) || price <= 0) {
    return { hst: 0, estimatedRelief: 0, netHst: 0, scenario: 'invalid', assumptions: ['Enter a purchase price above $0.'] };
  }
  const hst = round2(price * HST_CONFIG.hstRate);
  const assumptions: string[] = [
    'Price entered is before HST. If your price already includes HST or is shown net of a rebate, the estimate does not apply — confirm the price basis with the builder.',
    'Additional first-time-buyer relief may apply and is not included in this estimate.',
    'Construction-start and completion deadlines and other conditions are not checked by this calculator.',
  ];
  if (!input.primaryResidence) {
    assumptions.push(
      'New-housing rebates generally require the home to be your or a relation’s primary residence. A separate rental-property rebate may exist — eligibility is unknown here, so $0 relief is estimated. Get tax advice.',
    );
    return { hst, estimatedRelief: 0, netHst: hst, scenario: 'not-primary-residence', assumptions };
  }
  const d = input.agreementDate;
  const inWindow = !!d && d >= HST_CONFIG.enhancedWindowStart && d <= HST_CONFIG.enhancedWindowEnd;
  if (inWindow) {
    let relief: number;
    if (price <= HST_CONFIG.enhancedFullTo) relief = hst;
    else if (price <= HST_CONFIG.enhancedFlatTo) relief = HST_CONFIG.enhancedMax;
    else if (price < HST_CONFIG.enhancedPhaseOutTo) {
      const t = (price - HST_CONFIG.enhancedFlatTo) / (HST_CONFIG.enhancedPhaseOutTo - HST_CONFIG.enhancedFlatTo);
      relief = HST_CONFIG.enhancedMax - t * (HST_CONFIG.enhancedMax - HST_CONFIG.standingOntarioMax);
      assumptions.push('Between $1.5M and $1.85M relief is reduced; this estimate models the reduction linearly — the exact amount is unknown until confirmed.');
    } else relief = HST_CONFIG.standingOntarioMax;
    assumptions.push(
      'Agreement date falls in the April 1, 2026 to March 31, 2027 enhanced-relief window. You may qualify, subject to primary-residence and other conditions — eligibility is never promised.',
    );
    relief = round2(Math.min(relief, hst));
    return { hst, estimatedRelief: relief, netHst: round2(hst - relief), scenario: 'enhanced-window', assumptions };
  }
  // Standing rebates (outside the enhanced window).
  const federalBase = Math.min(HST_CONFIG.standingFederalMax, price * HST_CONFIG.federalRate * 0.36);
  const federal =
    price <= HST_CONFIG.standingFederalFullTo
      ? federalBase
      : price >= HST_CONFIG.standingFederalNilAt
        ? 0
        : (federalBase * (HST_CONFIG.standingFederalNilAt - price)) /
          (HST_CONFIG.standingFederalNilAt - HST_CONFIG.standingFederalFullTo);
  const ontario = Math.min(HST_CONFIG.standingOntarioMax, price * HST_CONFIG.provincialRate * 0.75);
  assumptions.push(
    'Agreement date is outside the enhanced-relief window, so only the standing federal and Ontario new-housing rebates are estimated. Rules after March 31, 2027 may change — confirm current rules before relying on this.',
  );
  const relief = round2(Math.min(federal + ontario, hst));
  return { hst, estimatedRelief: relief, netHst: round2(hst - relief), scenario: 'standing', assumptions };
}

// ---------------------------------------------------------------------------
// 8a/8b/8d tool definitions + shared capture validation.
// ---------------------------------------------------------------------------

export type ToolSlug = 'price-change-tracker' | 'new-launch-alerts' | 'hst-rebate-calculator' | 'deal-score';

export interface ToolDef {
  slug: ToolSlug;
  sourceTag: string;
  h1: string;
  meta: string;
  promise: string;
  sub: string;
  cta: string;
  extraField: { name: string; label: string; placeholder: string } | null;
  faq: { q: string; a: string }[];
}

export const TOOLS: ToolDef[] = [
  {
    slug: 'price-change-tracker',
    sourceTag: 'tool:price-tracker',
    h1: 'Pre-Construction Price-Change Tracker in Ontario',
    meta: 'Track published price and incentive changes on Ontario pre-construction projects on Findle. Consent-based alerts, no spam. Confirm with builder.',
    promise: 'Know when a project’s price or incentives change — before the next release.',
    sub: 'Track any of 858+ Ontario pre-construction projects. We record your consent now; alert emails start only when Findle turns sending on, and only for verified changes on projects you track. No spam. Unsubscribe anytime.',
    cta: 'Start tracking — free',
    extraField: { name: 'project', label: 'Project to track', placeholder: 'Project name (or “any in my city”)' },
    faq: [
      { q: 'When will I get a price-change email?', a: 'Alert sending is not switched on yet. Your consent is stored with a timestamp, and emails begin only after Findle enables sending — you can unsubscribe at any time. No change means no email.' },
      { q: 'What counts as a price change?', a: 'A change in the published price or incentive on the project record, verified before alerting. If the price basis is unknown, the alert says “published price updated” — never “price dropped” without builder confirmation. ' + COMPLIANCE_LINE },
      { q: 'Does tracking cost anything?', a: 'No. Tracking is free and you can stop at any time.' },
    ],
  },
  {
    slug: 'new-launch-alerts',
    sourceTag: 'tool:launch-alerts',
    h1: 'New Pre-Construction Launches in Ontario — Weekly Alert',
    meta: 'Ontario’s new pre-construction launches every week in one email, filtered to your cities, from Findle. Consent-based. Confirm with builder.',
    promise: 'Ontario’s new pre-construction launches, every week. One email.',
    sub: 'New projects, new releases and verified price updates — filtered to the cities you pick. We record your consent now; the weekly email starts only when Findle turns sending on.',
    cta: 'Get the weekly launch list',
    extraField: { name: 'cities', label: 'Cities to watch', placeholder: 'e.g. Brampton, Mississauga' },
    faq: [
      { q: 'When does the weekly launch email start?', a: 'Sending is not switched on yet. Your consent is stored with a timestamp and the first issue goes out only after Findle enables sending. Unsubscribe anytime.' },
      { q: 'What prices appear in the launch list?', a: 'A starting price appears only where the builder has published one; otherwise the listing says price on request — confirm with the builder. ' + COMPLIANCE_LINE },
      { q: 'Are resale or rental homes included?', a: 'No. This alert is pre-construction only. Resale MLS® homes and rentals stay in their own separate Findle sections.' },
    ],
  },
  {
    slug: 'hst-rebate-calculator',
    sourceTag: 'tool:hst-calculator',
    h1: 'Ontario HST Rebate Calculator for New Homes',
    meta: 'Estimate HST on a new Ontario home and what a rebate could mean before March 31, 2027. Estimate only — you may qualify. Confirm with builder.',
    promise: 'Estimate your HST on a new home — and what a rebate could mean for your closing costs.',
    sub: 'Answer a few questions. Get an estimate, the assumptions behind it, and what to confirm with your lawyer and builder. Agreements signed April 1, 2026 to March 31, 2027 may qualify for enhanced relief.',
    cta: 'Estimate my HST',
    extraField: null,
    faq: [
      { q: 'Does HST apply to pre-construction homes in Ontario?', a: 'HST generally applies to newly built homes bought from a builder; resale homes are generally exempt. Confirm the HST treatment and price basis in your agreement with the builder.' },
      { q: 'Do I qualify for the HST rebate?', a: 'You may qualify — eligibility depends on primary-residence use, agreement dates, construction timing and price. This calculator estimates only and never promises eligibility. Confirm with your lawyer, accountant, and the builder.' },
      { q: 'What is the March 31, 2027 date?', a: 'Ontario’s enhanced HST relief applies to builder agreements signed April 1, 2026 to March 31, 2027, subject to conditions including construction beginning by December 31, 2028 and substantial completion by December 31, 2031 (Ontario Ministry of Finance, March 25, 2026).' },
    ],
  },
  {
    slug: 'deal-score',
    sourceTag: 'tool:deal-score',
    h1: 'Pre-Con Deal Score: How a Project Is Documented',
    meta: 'Findle Score (0–100) shows how completely a pre-construction project is documented — price, deposits, status, builder. Methodology published.',
    promise: 'A clear score for any pre-construction project — and the reasons behind it.',
    sub: 'Findle Score measures documentation completeness from verified fields only: published price and HST basis, deposit schedule, home details, selling status, location, builder and dated source. It is not a rating of price value or investment return, and “insufficient data” is shown, never hidden.',
    cta: 'Get my Deal Score report',
    extraField: { name: 'project', label: 'Project to score', placeholder: 'Project name' },
    faq: [
      { q: 'What does the Deal Score measure?', a: 'How completely a project is documented on Findle, 0–100, from verified fields only. A missing field earns no points and is named as missing; it is never estimated. See the full methodology on the Findle Score page.' },
      { q: 'Is a high score a good investment?', a: 'No. The score says nothing about price value, rent, appreciation or return. It tells you what is verified and what you still need to confirm with the builder. ' + COMPLIANCE_LINE },
      { q: 'Where do I see a project’s score?', a: 'On every Findle project page, with the factor breakdown and confidence level. Browse the directory and open any project.' },
    ],
  },
];

export function toolBySlug(slug: string): ToolDef | null {
  return TOOLS.find((t) => t.slug === slug) ?? null;
}

export const TOOL_CONSENT_TEXT =
  'I agree that Findle Global may email me about this tool and related pre-construction updates. I can unsubscribe at any time.';
// Phase 2 (Dec 20, 2026): the one combined box is split — required
// service box (this tool) + optional marketing box (wording above,
// kept verbatim as the marketing sentence).

export interface ToolLeadInput {
  tool: string;
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  city?: unknown;
  extra?: unknown;
  consent?: unknown; // legacy combined box — counts as service ONLY, never marketing
  contactConsent?: unknown;
  marketingConsent?: unknown;
  website?: unknown; // honeypot
}

export type ToolLeadResult =
  | { ok: true; spam: boolean; lead: { source: string; name: string; email: string; phone: string; city: string; extra: string; contactConsent: boolean; marketingConsent: boolean } }
  | { ok: false; error: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Pure validation. Spam (honeypot / extreme gibberish) returns ok+spam
 *  so the API can answer silently — no notify, no email, no reject. */
export function validateToolLead(input: ToolLeadInput, gibberishScore: (name: unknown) => number): ToolLeadResult {
  const def = toolBySlug(typeof input.tool === 'string' ? input.tool : '');
  if (!def) return { ok: false, error: 'Unknown tool.' };
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const name = str(input.name);
  const email = str(input.email).toLowerCase();
  const phone = str(input.phone);
  const city = str(input.city);
  const extra = str(input.extra).slice(0, 300);
  const contactConsent = input.contactConsent === true || input.consent === true;
  const marketingConsent = input.marketingConsent === true;
  const lead = { source: def.sourceTag, name, email, phone, city, extra, contactConsent, marketingConsent };
  if (str(input.website)) return { ok: true, spam: true, lead };
  if (gibberishScore(name) >= 8) return { ok: true, spam: true, lead };
  if (!name) return { ok: false, error: 'Please enter your name.' };
  if (!EMAIL_RE.test(email)) return { ok: false, error: 'Please enter a valid email address.' };
  if (phone.replace(/\D/g, '').length < 10) return { ok: false, error: 'Please enter a valid phone number.' };
  if (!city) return { ok: false, error: 'Please enter your city of interest.' };
  if (!contactConsent) return { ok: false, error: 'Please tick the required box so we may contact you about this tool.' };
  return { ok: true, spam: false, lead };
}

// ---------------------------------------------------------------------------
// 9 Guides index — first articles. Existing pages are linked, not
// duplicated; best-of pages carry real live inventory inserts.
// ---------------------------------------------------------------------------

export const GUIDES = [
  {
    title: 'Best pre-construction homes in Brampton',
    href: '/best-pre-construction-homes-brampton',
    blurb: 'Brampton condos, townhomes and detached projects ranked on verified data, with live inventory and honest “not published” labels.',
  },
  {
    title: 'Best pre-construction condos in Mississauga',
    href: '/pre-construction-condos-mississauga',
    blurb: 'Mississauga condo projects with published prices, deposits and occupancy where builders have released them.',
  },
  {
    title: 'Ontario HST rebate on new homes: March 31, 2027 guide',
    href: '/hst-rebate-new-homes-ontario',
    blurb: 'Who may qualify for enhanced HST relief, price basis explained, and what to confirm before you sign.',
  },
  {
    title: 'Pre-construction deposit structures explained',
    href: '/learn/pre-construction-deposit-schedules',
    blurb: 'Deposit schedule vs mortgage down payment, extended structures, and what to confirm in writing.',
  },
  {
    title: 'Pre-construction closing costs in Ontario',
    href: '/learn/pre-construction-closing-costs-ontario',
    blurb: 'HST, land transfer tax, development levies, occupancy fees — budget beyond the purchase price.',
  },
  {
    title: 'Assignment sales explained',
    href: '/pre-construction-assignments-ontario',
    blurb: 'Builder consent, assignment fees and HST treatment when buying or selling before closing.',
  },
] as const;

// ---------------------------------------------------------------------------
// 10/11/12 Admin-only drafts & templates (CRM, noindex, NOT sent).
// ---------------------------------------------------------------------------

export const BACKLINK_PLAN = [
  { window: 'Days 1–30', focus: 'Builder partner pages for projects Findle tracks accurately; legitimate Ontario directories; Google Business Profile posts linking city guides (Sam posts).' },
  { window: 'Days 31–60', focus: 'Local news/data pitches from verified catalogue only; mortgage-broker and real-estate-lawyer resource pages linking the HST/deposit/closing-cost guides.' },
  { window: 'Days 61–90', focus: 'Podcast/guest features on Ontario pre-con data and Deal Score methodology; university housing resources; builder co-marketing on verified launches.' },
  { window: 'Ongoing', focus: 'Digital PR on monthly tracker findings; broken-link reclamation; unlinked brand mentions → polite link ask. No paid links, no link schemes, no fake reviews.' },
] as const;

export const BACKLINK_DRAFTS = [
  {
    name: 'Builder partner page',
    subject: 'Your [Project] page on Findle — link for your buyers?',
    body: 'Hi [Name], Findle tracks [Project] in [City] with [verified price/deposit/occupancy status]. Buyers researching [Project] already land there. Would you add a link from your [Project] page to the Findle page so buyers can compare floor plans and track price changes? Happy to correct anything you flag — accuracy is the point. — Sam Sharma, Findle.global · Prices and incentives subject to change. Confirm with the builder.',
  },
  {
    name: 'Mortgage broker resource',
    subject: 'Free HST + deposit guides for your pre-con clients',
    body: 'Hi [Name], we published plain-language guides on HST rebates, deposit structures, and closing costs for Ontario pre-construction buyers. If useful, link them from your client resources page — no signup wall on the guides. Happy to co-host a buyer Q&A. — Sam',
  },
  {
    name: 'Real estate lawyer resource',
    subject: 'Assignment + closing-cost explainers for your clients',
    body: 'Hi [Name], Findle’s assignment and closing-cost guides are written to send clients to their lawyer early, not replace legal advice. Open to a link from your resources page, and corrections welcome. — Sam',
  },
  {
    name: 'Local news data pitch',
    subject: '[City] pre-construction: [verified launch/price-band stat]',
    body: 'Hi [Name], Findle tracks 858+ Ontario pre-construction projects. For [City], verified data shows [stat + date + methodology]. I can share the underlying list and a quote on what it means for buyers. Data is yours to check. — Sam',
  },
  {
    name: 'Podcast / guest feature',
    subject: 'Guest idea: what Ontario pre-con buyers get wrong on HST and deposits',
    body: 'Hi [Name], I run Findle.global (858+ tracked projects) and sell pre-construction across the GTA. I can bring verified launch data, the March 31, 2027 HST deadline story, and deposit/assignment traps buyers miss. 30 minutes, no pitch. — Sam',
  },
] as const;

export const MONTHLY_TRACKER_ROWS = [
  'AI mentions (x/75)', 'AI citations with link (x/75)', 'Share of voice %',
  'Top-25 subset mentions', 'Google rankings: target keywords top 3 / top 10',
  'Organic sessions', 'Leads: Price Tracker / Launch Alerts / HST Calc / Deal Score',
  'Backlinks live (new / total referring domains)', 'City guides indexed / project pages indexed',
] as const;

export const REPURPOSING_DRAFTS = [
  {
    article: 'Best pre-construction homes in Brampton',
    reel: 'Silent on-screen text. Hook: “Buying pre-con in Brampton? Check these 5 first.” Cards: 1 Verified price, not a teaser. 2 Total deposit + schedule. 3 Levy cap — yes or no? 4 Assignment clause. 5 HST treatment in writing. End: “Compare Brampton projects on Findle. Link in bio.” Findle branding only, no headshot. Prices and incentives subject to change. Confirm with the builder.',
    linkedin: 'Brampton pre-construction buyers: the starting price is the least important number. Total deposit, levy cap, assignment clause, and HST treatment decide your real cost. We ranked Brampton projects on verified data — and labelled what is not verified. [link]',
    carousel: 'Slide 1 title. Slides 2–6 the 5 checks. Slide 7 “See the Brampton list” + link prompt.',
    newsletter: '“Brampton best-of is live” — 3 verified highlights [insert at send], checklist link, Price Tracker CTA. Sending gated — Sam approves each issue.',
  },
  {
    article: 'Ontario HST rebate March 31, 2027 guide',
    reel: 'Silent on-screen text. Hook: “New home in Ontario? March 31, 2027 matters.” Cards: HST applies to new homes. A rebate may apply — conditions matter. Dates in your agreement decide. Get it in writing. Confirm with your lawyer. End: “Estimate yours: Findle HST Calculator.” Pronunciation if voiced: Findle = “finn-d-le”, like kindle with an F.',
    linkedin: 'HST is the biggest closing-cost line on a new Ontario home, and rebate rules are date-sensitive. Our guide lists what to confirm before you sign — and what not to assume. [link] Estimate only; confirm with your lawyer and builder.',
    carousel: 'Slide 1 deadline. Slides 2–5 the guide steps. Slide 6 calculator CTA.',
    newsletter: '“HST deadline checklist” — 4 steps, calculator link, reply prompt. No rule statements beyond verified wording at send time. Sending gated.',
  },
] as const;
