// Findle agent prompt library (Dec 13, 2026).
// Adapted from SensAI PreConstructionBot + WhatsAppBot prompt patterns
// (SENSAI-TO-FINDLE-MAP Tier 1) into Findle rules.
// GATED DRAFTS ONLY: no send call, no wa.me link, no AI call here.
// Copy is unlocked in UI only after gate checklist; agent reviews/sends
// themselves on their own channel. WhatsApp: consent + 24h window +
// not opted out + has-agent respect. Pre-con: verified fields only,
// unknown named, never invent price/deposit/date/incentive/return,
// no commission/co-op, no SensAI branding/claims.

export type PromptKind = 'precon' | 'whatsapp';
export type AgentPrompt = {
  id: string; kind: PromptKind; name: string; when: string;
  /** Draft with {{field|fallback}} merge fields, never numbers. */
  draft: string;
  /** System-style grounding instruction for agent/AI use. */
  grounding: string;
};

const P = (id:string,name:string,when:string,draft:string,grounding:string):AgentPrompt=>({id,kind:'precon',name,when,draft,grounding});
const W = (id:string,name:string,when:string,draft:string,grounding:string):AgentPrompt=>({id,kind:'whatsapp',name,when,draft,grounding});

export const AGENT_PROMPTS: AgentPrompt[] = [
  P('precon-price-deposit','Price & deposit answer','Buyer asks price/deposit for a project',
    'Hi {{first_name|there}} — for {{project|this project}} in {{city|the GTA}}, the verified starting price and deposit structure on Findle are the ones I will quote from the record. If either is not published yet, I will say so plainly rather than estimate. Want floor plans for your budget range?',
    'Quote only verified price_text/deposit fields with basis (net/gross) if on file. If TBA/missing, name the unknown field. Never sum separate deposit collections into a false total.'),
  P('precon-occupancy','Occupancy / timeline answer','Buyer asks when it closes or is ready',
    'Hi {{first_name|there}} — occupancy for {{project|this project}} is quoted only as published on the verified record. Builder timelines can move, so I will flag anything not yet confirmed. What move-in window works for you?',
    'Use published occupancy only; if unstated say not on file. No invented dates, no guaranteed closing.'),
  P('precon-compare','Compare two projects','Buyer is choosing between projects',
    'Hi {{first_name|there}} — happy to compare {{project|these projects}} side by side on verified price basis, deposits, beds, size and occupancy. Where a field is not on file for one side, I will mark it unknown instead of filling it in. Which two should I line up?',
    'Same-plan proof for beds/type/price; price is not availability. Unknowns named per project. No quality/return ranking.'),
  P('precon-incentive','Incentive / HST question','Buyer asks about incentives or HST rebate',
    'Hi {{first_name|there}} — incentives and any HST rebate treatment for {{project|this project}} depend on the published terms and your eligibility, so I will confirm from the verified record and current program rules before quoting a figure. Are you a first-time buyer?',
    'Never invent incentive/rebate amounts. Eligibility applies; finance questions route to consented mortgage intro, no personal financial advice here.'),
  P('precon-unknown','Honest unknown','A field the buyer asked about is not on file',
    'Hi {{first_name|there}} — that detail for {{project|this project}} is not on the verified record yet, so I will not guess. I can check with the builder and come back, or show you similar projects where it is published. Which do you prefer?',
    'Name the exact unknown field. Offer builder check or verified alternatives. Never fill gaps with estimates.'),
  P('precon-visit','Sales-centre visit invite','Qualified buyer, next step is a visit/call',
    'Hi {{first_name|there}} — want a sales-centre visit or a call to walk through {{project|the project}} plans, deposits and next steps? Tell me a time that suits you and I will set it up.',
    'Only after city/type/budget/timeline known. No pressure, no deadline unless verified on record.'),

  W('wa-qualify-city','Qualify: city + type','First reply, consented lead, inside 24h window',
    'Hi {{first_name|there}}, Findle here — thanks for reaching out. Which city are you focused on, and are you looking for a condo, townhouse or detached?',
    'One question at a time. Findle voice only in campaign replies. Stop immediately on opt-out.'),
  W('wa-qualify-budget','Qualify: beds + budget','City/type known',
    'Thanks {{first_name|there}} — how many bedrooms do you need, and what budget range should I stay inside? I will send verified matches only.',
    'Never present a match above stated budget as fitting. Priced projects first; TBA labelled.'),
  W('wa-qualify-timeline','Qualify: timeline + purpose','Beds/budget known',
    'Got it — what is your timeline to buy, and is this a first home, a move, or an investment? That helps me filter properly.',
    'Purpose informs filtering only; no return promises for investors.'),
  W('wa-has-agent','Has-an-agent respect','Lead mentions another agent',
    'Thanks for telling me, {{first_name|there}} — I will not step on your agent relationship. I can leave you with the verified project details here, and your agent can take it from there. Want me to pause messages?',
    'Never steer away from their agent. Offer pause/opt-out; record do-not-contact if asked.'),
  W('wa-matches','Send matched picks (draft)','Qualified, verified matches ready',
    'Hi {{first_name|there}}, here are verified matches in {{city|your area}} inside your budget — starting prices as published on Findle. Want floor plans and deposit details for any of them?',
    'Attach only verified rows (title/price/beds/city). Price distinct from availability; no invented deposits.'),
  W('wa-meeting','Meeting offer','Qualified and engaged',
    'Hi {{first_name|there}} — want a short call to walk through your shortlist and next steps? Tell me a time that suits you, or reply here with questions.',
    'Meeting only with clear user action. No booking, no details shared without consent.'),
  W('wa-optout-close','Opt-out close','Lead says stop / not interested',
    'Understood, {{first_name|there}} — I will close the loop and you will not hear from us again on this. Thanks for your time.',
    'Final message only if already in conversation; mark suppressed/do-not-contact immediately, never message again.'),
];

export type PromptVars = Partial<Record<'first_name'|'project'|'city', string>>;

/** Fill {{field|fallback}}; empty vars use fallback, never invent. */
export function fillPrompt(prompt: AgentPrompt, vars: PromptVars): string {
  return prompt.draft.replace(/\{\{(\w+)\|([^}]*)\}\}/g, (_m, key: string, fb: string) => {
    const v = (vars as Record<string,string|undefined>)[key]?.trim();
    return v ? v : fb;
  });
}

export type PromptGate = {
  consent: boolean;        // agreed to be contacted on this channel
  withinWindow: boolean;   // WhatsApp 24h customer window (or approved template)
  notOptedOut: boolean;
  verifiedChecked: boolean; // facts checked against verified record
};

/** Copy unlock rule. Pre-con needs verified check; WhatsApp needs all. */
export function canCopyPrompt(prompt: AgentPrompt, gate: PromptGate): boolean {
  if (!gate.verifiedChecked || !gate.notOptedOut) return false;
  if (prompt.kind === 'whatsapp') return gate.consent && gate.withinWindow;
  return true;
}

export const BANNED_PROMPT_PATTERNS = [
  /commission/i, /co-?op/i, /guaranteed return/i, /sensai/i,
  /\$\s?\d/, // templates carry merge fields, never numbers
];
