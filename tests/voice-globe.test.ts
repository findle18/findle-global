// tests/voice-globe.test.ts — Phase 1 voice globe: the state machine
// and the amplitude math. Pure modules only (lib/voice/state-machine,
// lib/voice/amplitude) — no DOM, no providers.

import { describe, expect, it } from 'vitest';
import {
  initialVoiceState,
  voiceReducer,
  voiceStatusLabel,
  type VoiceMachineState,
} from '../lib/voice/state-machine';
import {
  clamp01,
  levelToRingOpacity,
  levelToRingScale,
  rmsFromTimeDomain,
  smoothLevel,
  GLOBE_MAX_RING_SCALE,
} from '../lib/voice/amplitude';

function drive(
  events: Parameters<typeof voiceReducer>[1][],
  from: VoiceMachineState = initialVoiceState,
): VoiceMachineState {
  return events.reduce(voiceReducer, from);
}

const listening = () =>
  drive([{ type: 'START' }, { type: 'MIC_READY' }]);
const processing = () =>
  drive([{ type: 'START' }, { type: 'MIC_READY' }, { type: 'HEARD_FINAL' }]);
const speaking = () =>
  drive([
    { type: 'START' },
    { type: 'MIC_READY' },
    { type: 'HEARD_FINAL' },
    { type: 'SPEAK_START' },
  ]);

describe('voice state machine — happy path', () => {
  it('starts idle, session off', () => {
    expect(initialVoiceState.name).toBe('idle');
    expect(initialVoiceState.context.sessionActive).toBe(false);
  });

  it('idle → connecting → listening on start + mic ready', () => {
    const s = listening();
    expect(s.name).toBe('listening');
    expect(s.context.sessionActive).toBe(true);
    expect(s.context.micOn).toBe(true);
    expect(s.context.error).toBeNull();
  });

  it('listening → processing on a final transcript', () => {
    expect(processing().name).toBe('processing');
  });

  it('processing → speaking when playback starts, → listening when it ends', () => {
    const sp = speaking();
    expect(sp.name).toBe('speaking');
    const done = voiceReducer(sp, { type: 'SPEAK_END' });
    expect(done.name).toBe('listening');
  });

  it('processing → listening directly when the reply is only shown', () => {
    const s = voiceReducer(processing(), { type: 'REPLY_SHOWN' });
    expect(s.name).toBe('listening');
  });

  it('stop session from listening returns to idle with the session off', () => {
    const s = voiceReducer(listening(), { type: 'STOP_SESSION' });
    expect(s.name).toBe('idle');
    expect(s.context.sessionActive).toBe(false);
    expect(s.context.micOn).toBe(false);
  });
});

describe('voice state machine — interrupt (barge-in)', () => {
  it('interrupt during speaking lands in interrupted, settle returns to listening', () => {
    const hit = voiceReducer(speaking(), { type: 'INTERRUPT' });
    expect(hit.name).toBe('interrupted');
    const settled = voiceReducer(hit, { type: 'SETTLE' });
    expect(settled.name).toBe('listening');
  });

  it('interrupt during processing lands in interrupted', () => {
    const hit = voiceReducer(processing(), { type: 'INTERRUPT' });
    expect(hit.name).toBe('interrupted');
  });

  it('interrupt is a no-op while listening (nothing is playing)', () => {
    const s = listening();
    expect(voiceReducer(s, { type: 'INTERRUPT' })).toBe(s);
  });
});

describe('voice state machine — errors and recovery', () => {
  it('mic denied during connecting → error with a permission message', () => {
    const s = drive([{ type: 'START' }, { type: 'MIC_DENIED' }]);
    expect(s.name).toBe('error');
    expect(s.context.error?.kind).toBe('permission');
    expect(s.context.error?.message).toMatch(/blocked/i);
  });

  it('mic denied carries a custom message when provided', () => {
    const s = drive([
      { type: 'START' },
      { type: 'MIC_DENIED', message: 'Custom block.' },
    ]);
    expect(s.context.error?.message).toBe('Custom block.');
  });

  it('no-speech during listening → recoverable error state', () => {
    const s = voiceReducer(listening(), { type: 'NO_SPEECH' });
    expect(s.name).toBe('error');
    expect(s.context.error?.kind).toBe('no-speech');
  });

  it('provider error during speaking → error state', () => {
    const s = voiceReducer(speaking(), {
      type: 'ERROR',
      error: { kind: 'provider', message: 'Voice service down.' },
    });
    expect(s.name).toBe('error');
    expect(s.context.error?.kind).toBe('provider');
  });

  it('retry from error reconnects; dismiss returns to idle with no session', () => {
    const err = drive([{ type: 'START' }, { type: 'MIC_DENIED' }]);
    const retried = voiceReducer(err, { type: 'RETRY' });
    expect(retried.name).toBe('connecting');
    expect(retried.context.error).toBeNull();
    const dismissed = voiceReducer(err, { type: 'DISMISS_ERROR' });
    expect(dismissed.name).toBe('idle');
    expect(dismissed.context.sessionActive).toBe(false);
  });

  it('unknown events leave the state untouched (same reference)', () => {
    const s = listening();
    expect(voiceReducer(s, { type: 'SPEAK_END' })).toBe(s);
    expect(voiceReducer(s, { type: 'SPEAK_START' })).toBe(s);
  });
});

describe('voice state machine — mute + mic toggles', () => {
  it('mute during speaking → muted state; replies stay muted after unmute cycle', () => {
    const m = voiceReducer(speaking(), { type: 'MUTE' });
    expect(m.name).toBe('muted');
    expect(m.context.muted).toBe(true);
    const back = voiceReducer(m, { type: 'UNMUTE' });
    expect(back.context.muted).toBe(false);
    expect(back.name).toBe('listening');
  });

  it('a reply shown while muted settles into the muted state, not speaking', () => {
    const mutedProcessing = drive([
      { type: 'START' },
      { type: 'MIC_READY' },
      { type: 'MUTE' },
      { type: 'HEARD_FINAL' },
    ]);
    expect(mutedProcessing.name).toBe('processing');
    const shown = voiceReducer(mutedProcessing, { type: 'REPLY_SHOWN' });
    expect(shown.name).toBe('muted');
  });

  it('mic off during listening → idle with micOn false (session still active)', () => {
    const s = voiceReducer(listening(), { type: 'MIC_OFF' });
    expect(s.name).toBe('idle');
    expect(s.context.micOn).toBe(false);
    expect(s.context.sessionActive).toBe(true);
  });

  it('stop session from error clears the error', () => {
    const err = drive([{ type: 'START' }, { type: 'MIC_DENIED' }]);
    const s = voiceReducer(err, { type: 'STOP_SESSION' });
    expect(s.name).toBe('idle');
    expect(s.context.error).toBeNull();
  });
});

describe('voice status label — text always carries the state', () => {
  it('labels every state distinctly', () => {
    expect(voiceStatusLabel(initialVoiceState)).toMatch(/tap the globe/i);
    expect(voiceStatusLabel(drive([{ type: 'START' }]))).toBe('Connecting…');
    expect(voiceStatusLabel(listening())).toBe('Listening…');
    expect(voiceStatusLabel(processing())).toBe('Finding that…');
    expect(voiceStatusLabel(speaking())).toMatch(/speaking/i);
    const err = drive([{ type: 'START' }, { type: 'MIC_DENIED' }]);
    expect(voiceStatusLabel(err)).toMatch(/blocked/i);
  });

  it('interrupted and muted labels are explicit', () => {
    const hit = voiceReducer(speaking(), { type: 'INTERRUPT' });
    expect(voiceStatusLabel(hit)).toMatch(/stopped/i);
    const m = voiceReducer(speaking(), { type: 'MUTE' });
    expect(voiceStatusLabel(m)).toMatch(/muted/i);
  });
});

describe('amplitude — RMS from real samples', () => {
  it('digital silence reads exactly 0', () => {
    const data = new Uint8Array(512).fill(128);
    expect(rmsFromTimeDomain(data)).toBe(0);
  });

  it('a loud square wave reads high but never above 1', () => {
    const data = new Uint8Array(512);
    for (let i = 0; i < data.length; i++) data[i] = i % 2 ? 255 : 0;
    const level = rmsFromTimeDomain(data);
    expect(level).toBeGreaterThan(0.9);
    expect(level).toBeLessThanOrEqual(1);
  });

  it('empty input reads 0', () => {
    expect(rmsFromTimeDomain(new Uint8Array(0))).toBe(0);
  });

  it('a quiet signal reads below a loud one (monotonic in energy)', () => {
    const quiet = new Uint8Array(512).fill(140);
    const loud = new Uint8Array(512).fill(200);
    expect(rmsFromTimeDomain(quiet)).toBeLessThan(rmsFromTimeDomain(loud));
  });
});

describe('amplitude — smoothing is bounded and asymmetric', () => {
  it('silence stays 0 through repeated smoothing', () => {
    let level = 0;
    for (let i = 0; i < 60; i++) level = smoothLevel(level, 0);
    expect(level).toBe(0);
  });

  it('a sustained loud input approaches but never exceeds 1', () => {
    let level = 0;
    for (let i = 0; i < 120; i++) {
      level = smoothLevel(level, 1);
      expect(level).toBeLessThanOrEqual(1);
    }
    expect(level).toBeGreaterThan(0.99);
  });

  it('attack is faster than release (rings respond, then settle)', () => {
    const up = smoothLevel(0, 1);
    const down = smoothLevel(1, 0);
    expect(up).toBeGreaterThan(1 - down);
  });

  it('out-of-range inputs are clamped, never propagated', () => {
    expect(smoothLevel(0, 5)).toBeLessThanOrEqual(1);
    expect(smoothLevel(0.5, -3)).toBeGreaterThanOrEqual(0);
    expect(clamp01(Number.NaN)).toBe(0);
  });

  it('ring scale/opacity mappings stay in their bounds', () => {
    expect(levelToRingScale(0)).toBe(1);
    expect(levelToRingScale(1)).toBeCloseTo(GLOBE_MAX_RING_SCALE);
    expect(levelToRingScale(7)).toBeCloseTo(GLOBE_MAX_RING_SCALE);
    expect(levelToRingOpacity(0)).toBeGreaterThan(0);
    expect(levelToRingOpacity(1)).toBe(1);
  });
});
