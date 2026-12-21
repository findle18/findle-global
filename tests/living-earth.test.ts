// tests/living-earth.test.ts — Living Earth Step 2: the earth
// adapter (lib/voice/earth-adapter). Pure functions only — mode
// mapping from the real state machine, mute-flag derivation, and the
// level gating, above all the honesty gate: speaking WITHOUT a live
// playback analyser must yield the restrained constant, never the
// (possibly placeholder) level value.

import { describe, expect, it } from 'vitest';
import {
  initialVoiceState,
  voiceReducer,
  type VoiceMachineState,
} from '../lib/voice/state-machine';
import {
  RESTRAINED_SPEAKING_ENERGY,
  approachEnergy,
  earthEnergies,
  earthFlags,
  toEarthMode,
} from '../lib/voice/earth-adapter';

function drive(
  events: Parameters<typeof voiceReducer>[1][],
  from: VoiceMachineState = initialVoiceState,
): VoiceMachineState {
  return events.reduce(voiceReducer, from);
}

const listening = () => drive([{ type: 'START' }, { type: 'MIC_READY' }]);
const processing = () =>
  drive([{ type: 'START' }, { type: 'MIC_READY' }, { type: 'HEARD_FINAL' }]);
const speaking = () =>
  drive([
    { type: 'START' },
    { type: 'MIC_READY' },
    { type: 'HEARD_FINAL' },
    { type: 'SPEAK_START' },
  ]);

describe('toEarthMode — every machine state maps to exactly one Earth mode', () => {
  it('idle → idle, connecting → connecting, listening → listening', () => {
    expect(toEarthMode(initialVoiceState)).toBe('idle');
    expect(toEarthMode(drive([{ type: 'START' }]))).toBe('connecting');
    expect(toEarthMode(listening())).toBe('listening');
  });

  it('processing → thinking', () => {
    expect(toEarthMode(processing())).toBe('thinking');
  });

  it('speaking → speaking', () => {
    expect(toEarthMode(speaking())).toBe('speaking');
  });

  it('interrupted → stopped (transient settle)', () => {
    const s = drive(
      [{ type: 'INTERRUPT' }],
      speaking(),
    );
    expect(s.name).toBe('interrupted');
    expect(toEarthMode(s)).toBe('stopped');
  });

  it('muted (replies muted, capture continues) → listening visuals', () => {
    const s = drive([{ type: 'MUTE' }], listening());
    expect(s.name).toBe('muted');
    expect(toEarthMode(s)).toBe('listening');
  });

  it('error kind network → offline; other kinds → error', () => {
    const net = drive(
      [{ type: 'ERROR', error: { kind: 'network', message: 'x' } }],
      listening(),
    );
    expect(toEarthMode(net)).toBe('offline');
    const perm = drive([{ type: 'MIC_DENIED' }], drive([{ type: 'START' }]));
    expect(perm.context.error?.kind).toBe('permission');
    expect(toEarthMode(perm)).toBe('error');
  });
});

describe('earthFlags — mic and output mutes stay separate', () => {
  it('listening: mic active, nothing muted, output not playing', () => {
    const f = earthFlags(listening());
    expect(f.isMicrophoneActive).toBe(true);
    expect(f.isMicrophoneMuted).toBe(false);
    expect(f.isOutputPlaying).toBe(false);
    expect(f.isOutputMuted).toBe(false);
  });

  it('speaking: output playing', () => {
    expect(earthFlags(speaking()).isOutputPlaying).toBe(true);
  });

  it('mic off mid-session: microphone muted flag only', () => {
    const s = drive([{ type: 'MIC_OFF' }], listening());
    const f = earthFlags(s);
    expect(f.isMicrophoneMuted).toBe(true);
    expect(f.isOutputMuted).toBe(false);
    expect(f.isMicrophoneActive).toBe(false);
  });

  it('replies muted: output muted flag only, mic still active', () => {
    const s = drive([{ type: 'MUTE' }], listening());
    const f = earthFlags(s);
    expect(f.isOutputMuted).toBe(true);
    expect(f.isMicrophoneMuted).toBe(false);
    expect(f.isMicrophoneActive).toBe(true);
  });
});

describe('earthEnergies — levels are real or honestly restrained', () => {
  const base = { playbackLive: true, isMicrophoneMuted: false, isOutputMuted: false };

  it('listening passes the real mic level through as input', () => {
    const e = earthEnergies({ ...base, mode: 'listening', level: 0.8 });
    expect(e.input).toBeCloseTo(0.8);
    expect(e.output).toBe(0);
  });

  it('non-listening modes ignore the level for input (no leakage)', () => {
    for (const mode of ['idle', 'thinking', 'speaking', 'connecting'] as const) {
      const e = earthEnergies({ ...base, mode, level: 0.9 });
      expect(e.input).toBe(0);
    }
  });

  it('mic muted suppresses input even in listening mode', () => {
    const e = earthEnergies({
      ...base, mode: 'listening', level: 0.9, isMicrophoneMuted: true,
    });
    expect(e.input).toBe(0);
  });

  it('speaking with a live analyser passes the real playback level', () => {
    const e = earthEnergies({ ...base, mode: 'speaking', level: 0.6 });
    expect(e.output).toBeCloseTo(0.6);
    expect(e.outputLive).toBe(true);
  });

  it('HONESTY GATE: speaking without a live level → restrained constant, whatever the level says', () => {
    for (const level of [0, 0.35, 0.9, 1]) {
      const e = earthEnergies({
        ...base, mode: 'speaking', level, playbackLive: false,
      });
      expect(e.output).toBe(RESTRAINED_SPEAKING_ENERGY);
      expect(e.outputLive).toBe(false);
    }
  });

  it('restrained energy is a low status value, not amplitude theatre', () => {
    expect(RESTRAINED_SPEAKING_ENERGY).toBeGreaterThan(0);
    expect(RESTRAINED_SPEAKING_ENERGY).toBeLessThanOrEqual(0.35);
  });

  it('output muted kills speaking energy entirely', () => {
    const e = earthEnergies({
      ...base, mode: 'speaking', level: 0.9, isOutputMuted: true,
    });
    expect(e.output).toBe(0);
    expect(e.outputLive).toBe(false);
  });

  it('levels are clamped to 0..1', () => {
    const e = earthEnergies({ ...base, mode: 'listening', level: 7 });
    expect(e.input).toBe(1);
  });
});

describe('approachEnergy — prompt §6 attack/release envelope', () => {
  it('rises faster than it falls', () => {
    const up = approachEnergy(0, 1, 0.05);
    const down = approachEnergy(1, 0, 0.05);
    expect(up).toBeGreaterThan(1 - down);
  });

  it('stays bounded and reaches the target over time', () => {
    let v = 0;
    for (let i = 0; i < 200; i++) v = approachEnergy(v, 1, 1 / 60);
    expect(v).toBeGreaterThan(0.99);
    expect(v).toBeLessThanOrEqual(1);
  });
});
