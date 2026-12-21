// lib/voice/earth-adapter.ts — maps the one voice state machine onto
// the Living Earth avatar's inputs (implementation prompt §5/§8).
//
// Pure and DOM-free, like the rest of lib/voice, so the mapping is
// unit-testable. The avatar itself never invents a state: every mode,
// flag and energy value it paints is derived here from the machine's
// state plus the REAL session levels (the mic analyser while
// listening, the playback analyser while speaking).
//
// The one honesty gate that matters most: when spoken playback has NO
// live analyser (the browser-voice fallback path), there is no real
// speaking level to show. `earthEnergies` then returns a low, steady
// RESTRAINED energy — a playback-STATUS treatment, not an amplitude —
// and `outputLive: false` so no surface can present it as measured
// audio. A fabricated pulse envelope must never be substituted
// (the design reference's demo does exactly that; production must not).

import { clamp01 } from './amplitude';
import type { VoiceMachineState } from './state-machine';

/** The avatar's visual modes (prompt §5). `permission` is not a
 * machine state — it is the pre-start UI condition owned by the
 * experience shell (no session yet, explainer visible); the shell
 * passes it explicitly. `thinking` is the machine's `processing`;
 * `offline` is an `error` whose kind is `network`; `stopped` is the
 * transient `interrupted` settle. */
export type EarthMode =
  | 'idle'
  | 'permission'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'stopped'
  | 'offline'
  | 'error';

export function toEarthMode(state: VoiceMachineState): EarthMode {
  switch (state.name) {
    case 'idle':
      return 'idle';
    case 'connecting':
      return 'connecting';
    case 'listening':
      return 'listening';
    case 'processing':
      return 'thinking';
    case 'speaking':
      return 'speaking';
    case 'interrupted':
      return 'stopped';
    case 'muted':
      // Replies are muted (a flag, below) — microphone capture itself
      // continues in this state, so the listening treatment is the
      // truthful one.
      return 'listening';
    case 'error':
      return state.context.error?.kind === 'network' ? 'offline' : 'error';
    default:
      return 'idle';
  }
}

export interface EarthFlags {
  /** Capture is genuinely running (recognition turn in progress). */
  isMicrophoneActive: boolean;
  /** The user has turned the microphone off (context.micOn false). */
  isMicrophoneMuted: boolean;
  /** Response audio is actually playing. */
  isOutputPlaying: boolean;
  /** Spoken replies are muted (context.muted). */
  isOutputMuted: boolean;
}

export function earthFlags(state: VoiceMachineState): EarthFlags {
  const { name, context } = state;
  return {
    isMicrophoneActive: name === 'listening' || name === 'muted',
    isMicrophoneMuted: !context.micOn,
    isOutputPlaying: name === 'speaking',
    isOutputMuted: context.muted,
  };
}

/**
 * The steady speaking energy used when playback is real but no live
 * level exists (browser-voice fallback). Deliberately low and —
 * critically — CONSTANT: it says "speaking" as a status, never "this
 * loud". Bounded well below the live range so it cannot be mistaken
 * for measured amplitude motion.
 */
export const RESTRAINED_SPEAKING_ENERGY = 0.22;

export interface EarthEnergyInputs {
  mode: EarthMode;
  /** The session's live level 0..1 (levelRef.current). */
  level: number;
  /** True only while the speaking level comes from a real analyser
   * (playbackLevelLiveRef.current). */
  playbackLive: boolean;
  isMicrophoneMuted: boolean;
  isOutputMuted: boolean;
}

export interface EarthEnergies {
  /** 0..1 — drives the listening ripples/ring response. Real mic
   * signal only; 0 whenever the mic is off or not listening. */
  input: number;
  /** 0..1 — drives speaking expansion/halo/ribbon energy. The real
   * playback level when `outputLive`, else RESTRAINED_SPEAKING_ENERGY
   * while speaking, else 0. */
  output: number;
  /** True only when `output` is a measured playback level. */
  outputLive: boolean;
}

export function earthEnergies(i: EarthEnergyInputs): EarthEnergies {
  const input =
    i.mode === 'listening' && !i.isMicrophoneMuted ? clamp01(i.level) : 0;
  const speaking = i.mode === 'speaking' && !i.isOutputMuted;
  if (!speaking) return { input, output: 0, outputLive: false };
  if (i.playbackLive) {
    return { input, output: clamp01(i.level), outputLive: true };
  }
  return { input, output: RESTRAINED_SPEAKING_ENERGY, outputLive: false };
}

/** One exponential smoothing step with a time constant (seconds).
 * Used for the avatar's energy envelopes: fast attack (~80 ms),
 * slower release (~300 ms) per prompt §6/§7 tuning. */
export function approachEnergy(
  previous: number,
  target: number,
  dtSeconds: number,
  attackTau = 0.09,
  releaseTau = 0.3,
): number {
  const tau = target > previous ? attackTau : releaseTau;
  const k = 1 - Math.exp(-Math.max(0, dtSeconds) / tau);
  return clamp01(previous + (clamp01(target) - previous) * k);
}
