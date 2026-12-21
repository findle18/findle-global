// lib/voice/amplitude.ts — turning real audio signals into a calm,
// bounded 0..1 level for the globe's reactive rings.
//
// The level ALWAYS comes from a live AnalyserNode fed by the actual
// microphone (listening) or the actual playback element (speaking).
// Nothing here generates a fake waveform: when no analyser is
// available the caller gets silence (0), and the report/UI say so.

/** RMS level of one frame of time-domain samples (bytes, 128-centred
 * as delivered by AnalyserNode.getByteTimeDomainData). Returns 0..1. */
export function rmsFromTimeDomain(data: Uint8Array): number {
  if (!data.length) return 0;
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const v = (data[i] - 128) / 128;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / data.length);
  // Speech RMS sits well below 1; scale up so normal speech lands in
  // a visually useful range, then clamp.
  return clamp01(rms * 2.4);
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export interface SmoothingOptions {
  /** How fast the level rises toward a louder target (0..1 per frame). */
  attack?: number;
  /** How fast the level falls back toward silence (0..1 per frame). */
  release?: number;
}

export const DEFAULT_ATTACK = 0.55;
export const DEFAULT_RELEASE = 0.14;

/**
 * One smoothing step. Fast attack (rings respond when speech starts),
 * slow release (rings settle instead of flickering). Output is always
 * bounded to 0..1 regardless of input.
 */
export function smoothLevel(
  previous: number,
  target: number,
  options: SmoothingOptions = {},
): number {
  const attack = options.attack ?? DEFAULT_ATTACK;
  const release = options.release ?? DEFAULT_RELEASE;
  const t = clamp01(target);
  const p = clamp01(previous);
  const rate = t > p ? attack : release;
  return clamp01(p + (t - p) * rate);
}

/** Ring scale for a level: 1 at silence, GLOBE_MAX_RING_SCALE at full. */
export const GLOBE_MAX_RING_SCALE = 1.45;

export function levelToRingScale(level: number): number {
  return 1 + clamp01(level) * (GLOBE_MAX_RING_SCALE - 1);
}

/** Ring opacity for a level: faint at silence, full at loud input. */
export function levelToRingOpacity(level: number): number {
  return 0.25 + clamp01(level) * 0.75;
}
