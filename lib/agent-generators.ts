// lib/agent-generators.ts — SensAI Tier 1 generators ported to the
// Findle Experts agent workspace (Dec 12, 2026; map:
// ~/workspace/sensai/SENSAI-TO-FINDLE-MAP.md, sequence item 1).
//
// Three generators — social caption, listing description, email
// draft — adapted from the SensAI SocialMediaBot /
// ListingDescriptionBot / EmailBot prompt patterns. Brands stay
// separate: no SensAI name, claims, or scoring anywhere in output.
//
// Grounding (Findle standing rules): copy is built ONLY from the
// verified fields of a real c21_portal_listings row, copied
// server-side by slug — never free-typed by the agent and never
// invented. Unknown fields are omitted, not filled. Price is quoted
// only when published, with its basis when known. No broker
// commission/co-op mention, ever. Nothing is sent or posted: every
// output is a draft the agent reviews and copies.
//
// AI gate: the LLM phrasing layer is OFF unless
// FINDLE_AGENT_AI_ENABLED=true AND a provider key (GROQ_API_KEY or
// GEMINI_API_KEY) is configured. With the gate off — the default,
// and whenever no key is set — the deterministic template composer
// below produces the draft and the UI labels it as template mode.
// AI keys are only ever enabled on Sam's go.

export type GeneratorKind = 'social' | 'listing' | 'email';
export type GeneratorTone = 'professional' | 'friendly' | 'luxury';

export const GENERATOR_KINDS: GeneratorKind[] = ['social', 'listing', 'email'];
export const GENERATOR_TONES: GeneratorTone[] = ['professional', 'friendly', 'luxury'];

/** The verified row fields the generators may read. Anything not
 *  listed here (commission, internal notes, raw highlights) never
 *  reaches a draft or a prompt. */
export interface GeneratorProject {
  slug: string;
  title: string;
  city: string | null;
  developer: string | null;
  price_text: string | null;
  price_basis: string | null;
  beds_text: string | null;
  sqft_text: string | null;
  selling_status: string | null;
  neighborhood: string | null;
}

export const GENERATOR_SELECT =
  'slug, title, city, developer, price_text, price_basis, beds_text, sqft_text, selling_status, neighborhood';

const clean = (v: string | null | undefined): string | null => {
  const t = (v || '').trim();
  return t ? t : null;
};

/** Published price line, or null when unpublished/TBA. Basis is
 *  appended only when the row carries one (net/gross/etc.). */
export function publishedPrice(p: GeneratorProject): string | null {
  const t = clean(p.price_text);
  if (!t || !/\d/.test(t) || /tba|to be announced|contact/i.test(t)) return null;
  const basis = clean(p.price_basis);
  return basis && !t.toLowerCase().includes(basis.toLowerCase()) ? `${t} (${basis})` : t;
}

export interface VerifiedFacts {
  title: string;
  city: string | null;
  developer: string | null;
  price: string | null;
  beds: string | null;
  sqft: string | null;
  status: string | null;
  neighborhood: string | null;
  url: string;
  /** Labels of fields that were present — shown to the agent so they
   *  can see exactly what the draft was grounded in. */
  usedFields: string[];
}

export function verifiedFacts(p: GeneratorProject): VerifiedFacts {
  const facts: VerifiedFacts = {
    title: p.title.trim(),
    city: clean(p.city),
    developer: clean(p.developer),
    price: publishedPrice(p),
    beds: clean(p.beds_text),
    sqft: clean(p.sqft_text),
    status: clean(p.selling_status),
    neighborhood: clean(p.neighborhood),
    url: `https://www.findle.global/projects/${p.slug}`,
    usedFields: ['title'],
  };
  const label: [keyof VerifiedFacts, string][] = [
    ['city', 'city'],
    ['developer', 'builder'],
    ['price', 'published price'],
    ['beds', 'bedrooms'],
    ['sqft', 'size'],
    ['status', 'selling status'],
    ['neighborhood', 'neighbourhood'],
  ];
  for (const [key, name] of label) if (facts[key]) facts.usedFields.push(name);
  return facts;
}

/** AI phrasing gate. Off by default; needs the explicit env flag
 *  AND a provider key. No key → template mode, never an error. */
export function aiGate(env: Record<string, string | undefined>): {
  enabled: boolean;
  reason: string;
} {
  if ((env.FINDLE_AGENT_AI_ENABLED || '').trim().toLowerCase() !== 'true') {
    return { enabled: false, reason: 'AI phrasing is off (FINDLE_AGENT_AI_ENABLED not set) — template draft.' };
  }
  if (!clean(env.GROQ_API_KEY) && !clean(env.GEMINI_API_KEY)) {
    return { enabled: false, reason: 'No AI provider key configured — template draft.' };
  }
  return { enabled: true, reason: 'AI phrasing on, grounded in verified fields only.' };
}

const factLine = (f: VerifiedFacts): string =>
  [
    f.city ? `in ${f.city}` : null,
    f.neighborhood ? `(${f.neighborhood})` : null,
    f.developer ? `by ${f.developer}` : null,
    f.beds ? `${f.beds} bedrooms` : null,
    f.sqft ? f.sqft : null,
    f.price ? `from ${f.price}` : null,
    f.status ? `— ${f.status}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

const hashtags = (f: VerifiedFacts): string => {
  const tag = (s: string) => '#' + s.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('');
  const tags = ['#Findle', '#PreConstruction', '#NewHomesOntario'];
  if (f.city) tags.splice(1, 0, tag(`${f.city} homes`), tag(f.city));
  return [...new Set(tags)].slice(0, 6).join(' ');
};

export interface GeneratedDraft {
  kind: GeneratorKind;
  headline: string;
  body: string;
  usedFields: string[];
  mode: 'template' | 'ai';
}

/** Deterministic template composer — the default and the fallback.
 *  Every figure comes from VerifiedFacts; nothing is invented. */
export function composeDraft(
  kind: GeneratorKind,
  p: GeneratorProject,
  tone: GeneratorTone = 'professional',
  agentName?: string | null,
): GeneratedDraft {
  const f = verifiedFacts(p);
  const line = factLine(f);
  const sign = clean(agentName) ? `\n\n— ${clean(agentName)}` : '';
  if (kind === 'social') {
    const hook =
      tone === 'luxury'
        ? `Now presenting ${f.title}${f.city ? `, ${f.city}` : ''}.`
        : tone === 'friendly'
          ? `Have you seen ${f.title}${f.city ? ` in ${f.city}` : ''}?`
          : `${f.title}${f.city ? ` — ${f.city}` : ''} is on Findle.`;
    const body = [
      hook,
      line || null,
      f.price ? null : 'Pricing is not published yet — register for updates as soon as it lands.',
      `See floor plans, deposits and details: ${f.url}`,
      'DM me "INVEST" and I will send the full package.',
      hashtags(f),
    ]
      .filter(Boolean)
      .join('\n\n');
    return { kind, headline: `Social caption — ${f.title}`, body, usedFields: f.usedFields, mode: 'template' };
  }
  if (kind === 'listing') {
    const opener =
      tone === 'luxury'
        ? `${f.title} brings a new standard of living${f.city ? ` to ${f.city}` : ''}.`
        : tone === 'friendly'
          ? `Welcome to ${f.title}${f.city ? ` in ${f.city}` : ''} — a new-build community worth a closer look.`
          : `${f.title} is a pre-construction community${f.city ? ` in ${f.city}` : ''}${f.developer ? ` by ${f.developer}` : ''}.`;
    const details = [
      f.beds ? `Homes offer ${f.beds} bedrooms` : null,
      f.sqft ? `with ${f.sqft} of living space` : null,
      f.price ? `published from ${f.price}` : 'with pricing to be announced',
      f.status ? `and is currently ${f.status.toLowerCase()}` : null,
    ]
      .filter(Boolean)
      .join(', ');
    const body = [
      opener,
      `${details.charAt(0).toUpperCase()}${details.slice(1)}.`,
      f.neighborhood ? `Located in ${f.neighborhood}${f.city ? `, ${f.city}` : ''}.` : null,
      `Full details, floor plans and deposit structure: ${f.url}`,
      'Prices and availability change — confirm current terms before writing an offer.',
    ]
      .filter(Boolean)
      .join('\n\n');
    return { kind, headline: `${f.title}${f.city ? ` | ${f.city}` : ''}${f.price ? ` | ${f.price}` : ''}`, body, usedFields: f.usedFields, mode: 'template' };
  }
  const subject = f.price
    ? `${f.title}${f.city ? `, ${f.city}` : ''} — from ${f.price}`
    : `${f.title}${f.city ? `, ${f.city}` : ''} — new launch details`;
  const body = [
    'Hi {{first_name}},',
    tone === 'friendly'
      ? `Quick heads-up on a project I think fits what you are looking for: ${f.title}${f.city ? ` in ${f.city}` : ''}.`
      : `I wanted to share a project that may fit your search: ${f.title}${f.city ? ` in ${f.city}` : ''}.`,
    line || null,
    f.price ? null : 'Pricing is not published yet — I can register you for first access when it is released.',
    `Full details here: ${f.url}`,
    'Want floor plans and the deposit structure? Reply to this email and I will send them over.',
    `Best regards${sign}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  return { kind, headline: `Subject: ${subject}`, body, usedFields: f.usedFields, mode: 'template' };
}

/** Prompt for the gated AI phrasing layer, adapted from the SensAI
 *  bot patterns. The model may only rephrase the verified facts and
 *  the template draft — it receives nothing else to invent from. */
export function buildPrompt(
  kind: GeneratorKind,
  p: GeneratorProject,
  tone: GeneratorTone,
  agentName?: string | null,
): { system: string; user: string } {
  const f = verifiedFacts(p);
  const draft = composeDraft(kind, p, tone, agentName);
  const role =
    kind === 'social'
      ? 'a social media copywriter for Canadian real estate agents (hook first, one CTA, hashtags at the end)'
      : kind === 'listing'
        ? 'an MLS listing copywriter for Canadian pre-construction projects (clear, factual, no unverifiable superlatives)'
        : 'a real estate email copywriter (short paragraphs, one CTA, subject line first)';
  return {
    system: [
      `You are ${role}.`,
      'Rewrite the draft below in a ' + tone + ' tone.',
      'HARD RULES: use ONLY the verified facts given. Never invent prices, deposits, dates, incentives, availability, amenities, or returns.',
      'If a fact is not listed, do not mention it. Never mention broker commission or co-op.',
      'No hype claims ("best", "guaranteed", "won\'t last"). Keep the Findle project link exactly as given.',
      'Output only the finished draft text, no JSON, no explanation.',
    ].join('\n'),
    user: [
      `Verified facts: ${JSON.stringify({ ...f, url: undefined })}`,
      `Project link: ${f.url}`,
      '',
      'Draft to rewrite:',
      draft.headline,
      '',
      draft.body,
    ].join('\n'),
  };
}
