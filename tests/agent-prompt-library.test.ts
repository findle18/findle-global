import { describe, expect, it } from 'vitest';
import { AGENT_PROMPTS, BANNED_PROMPT_PATTERNS, canCopyPrompt, fillPrompt } from '../lib/agent-prompt-library';

const all = { consent: true, withinWindow: true, notOptedOut: true, verifiedChecked: true };

describe('agent prompt library', () => {
  it('has pre-con and WhatsApp prompts with unique ids', () => {
    expect(AGENT_PROMPTS.filter((p) => p.kind === 'precon').length).toBeGreaterThanOrEqual(5);
    expect(AGENT_PROMPTS.filter((p) => p.kind === 'whatsapp').length).toBeGreaterThanOrEqual(5);
    expect(new Set(AGENT_PROMPTS.map((p) => p.id)).size).toBe(AGENT_PROMPTS.length);
  });
  it('no banned wording or numbers in drafts', () => {
    for (const p of AGENT_PROMPTS) for (const re of BANNED_PROMPT_PATTERNS) expect(p.draft).not.toMatch(re);
  });
  it('fill uses vars, falls back, never invents', () => {
    const p = AGENT_PROMPTS[0];
    expect(fillPrompt(p, { first_name: 'Alex', project: 'Arbor Grove', city: 'Brampton' })).toContain('Alex');
    expect(fillPrompt(p, {})).not.toContain('{{');
  });
  it('WhatsApp copy needs consent + window + opt-out + verified', () => {
    const wa = AGENT_PROMPTS.find((p) => p.kind === 'whatsapp')!;
    expect(canCopyPrompt(wa, all)).toBe(true);
    expect(canCopyPrompt(wa, { ...all, consent: false })).toBe(false);
    expect(canCopyPrompt(wa, { ...all, withinWindow: false })).toBe(false);
    expect(canCopyPrompt(wa, { ...all, notOptedOut: false })).toBe(false);
  });
  it('pre-con copy needs verified + not opted out only', () => {
    const pc = AGENT_PROMPTS.find((p) => p.kind === 'precon')!;
    expect(canCopyPrompt(pc, { ...all, consent: false, withinWindow: false })).toBe(true);
    expect(canCopyPrompt(pc, { ...all, verifiedChecked: false })).toBe(false);
  });
  it('has-agent and opt-out prompts respect the lead', () => {
    const text = AGENT_PROMPTS.map((p) => p.draft + p.grounding).join(' ');
    expect(text).toMatch(/will not step on your agent/i);
    expect(text).toMatch(/do-not-contact/i);
  });
});
