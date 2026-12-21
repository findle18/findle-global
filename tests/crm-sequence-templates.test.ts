import { describe, expect, it } from 'vitest';
import {
  SEQUENCE_TEMPLATES,
  channelGateNote,
  personalizeSequenceText,
  sensaiStepTypeToChannel,
  sequenceTemplateById,
  sequenceTemplateGate,
  templateToSequenceInput,
} from '../lib/crm-sequence-templates';
import { validateSequenceInput } from '../lib/followup-sequences';

describe('CRM sequence templates (SensAI-adapted, gated, no sends)', () => {
  it('ships a real library with unique ids, triggers and descriptions', () => {
    expect(SEQUENCE_TEMPLATES.length).toBeGreaterThanOrEqual(6);
    expect(new Set(SEQUENCE_TEMPLATES.map((t) => t.id)).size).toBe(SEQUENCE_TEMPLATES.length);
    for (const t of SEQUENCE_TEMPLATES) {
      expect(t.name.length).toBeGreaterThan(0);
      expect(t.description.length).toBeGreaterThan(20);
      expect(t.trigger.length).toBeGreaterThan(0);
      expect(sequenceTemplateById(t.id)).toBe(t);
    }
    expect(sequenceTemplateById('nope')).toBeNull();
  });

  it('every template passes the live sequence validator unchanged', () => {
    for (const t of SEQUENCE_TEMPLATES) {
      const input = templateToSequenceInput(t);
      const result = validateSequenceInput({
        name: input.name,
        isActive: input.isActive,
        steps: input.steps,
      });
      expect(result.error, t.id).toBeUndefined();
      expect(result.sequence?.steps.length).toBe(t.steps.length);
    }
  });

  it('copying a template is inactive by default — nothing enrols or activates', () => {
    for (const t of SEQUENCE_TEMPLATES) {
      expect(templateToSequenceInput(t).isActive).toBe(false);
      expect(templateToSequenceInput(t, {}).isActive).toBe(false);
    }
    expect(templateToSequenceInput(SEQUENCE_TEMPLATES[0], { activate: true }).isActive).toBe(true);
  });

  it('steps are in day order within engine limits', () => {
    for (const t of SEQUENCE_TEMPLATES) {
      expect(t.steps.length).toBeLessThanOrEqual(10);
      for (let i = 0; i < t.steps.length; i += 1) {
        expect(t.steps[i].dayOffset).toBeGreaterThanOrEqual(0);
        expect(t.steps[i].dayOffset).toBeLessThanOrEqual(90);
        expect(t.steps[i].suggestedText.length).toBeLessThanOrEqual(500);
        if (i > 0) expect(t.steps[i].dayOffset).toBeGreaterThanOrEqual(t.steps[i - 1].dayOffset);
      }
    }
  });

  it('no commission, co-op, SensAI branding, invented numbers or return promises', () => {
    const all = SEQUENCE_TEMPLATES
      .map((t) => `${t.name} ${t.description} ${t.steps.map((s) => `${s.title} ${s.suggestedText}`).join(' ')}`)
      .join(' ');
    expect(all).not.toMatch(/commission|co-?op\b|sensai/i);
    expect(all).not.toMatch(/\$\s?\d|guaranteed|roi\b|return on investment|%\s*(off|return|yield)/i);
  });

  it('personalisation uses values, then inline fallbacks, then safe defaults', () => {
    expect(personalizeSequenceText('Hi {{first_name|there}} in {{city}}', { first_name: 'Alex', city: 'Brampton' }))
      .toBe('Hi Alex in Brampton');
    expect(personalizeSequenceText('Hi {{first_name|there}} in {{city}}', {}))
      .toBe('Hi there in your area');
    expect(personalizeSequenceText('{{project}} / {{unknown_field}}', { project: 'Arbor Grove' }))
      .toBe('Arbor Grove / ');
  });

  it('gate blocks suppressed and unconsented leads, allows consented', () => {
    expect(sequenceTemplateGate({ contactConsent: true, suppressed: true }).allowed).toBe(false);
    expect(sequenceTemplateGate({ contactConsent: false }).allowed).toBe(false);
    expect(sequenceTemplateGate({ contactConsent: null }).allowed).toBe(false);
    expect(sequenceTemplateGate({ contactConsent: undefined }).allowed).toBe(false);
    const ok = sequenceTemplateGate({ contactConsent: true });
    expect(ok.allowed).toBe(true);
    expect(ok.reason).toMatch(/nothing is sent/i);
  });

  it('SensAI step types map to Findle channels; wait has no channel', () => {
    expect(sensaiStepTypeToChannel('email')).toBe('email');
    expect(sensaiStepTypeToChannel('text')).toBe('text');
    expect(sensaiStepTypeToChannel('call_reminder')).toBe('call');
    expect(sensaiStepTypeToChannel('task')).toBe('call');
    expect(sensaiStepTypeToChannel('wait')).toBeNull();
    expect(sensaiStepTypeToChannel('carrier_pigeon')).toBeNull();
  });

  it('every channel note says the agent sends — draft reminders only', () => {
    for (const c of ['call', 'email', 'text', 'whatsapp'] as const) {
      expect(channelGateNote(c)).toMatch(/you (dial|write and send|send)/i);
    }
    expect(channelGateNote('whatsapp')).toMatch(/supervised/i);
  });
});
