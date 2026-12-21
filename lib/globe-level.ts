// lib/globe-level.ts — turning a 0..1 audio level into the Findle
// globe's reactive-ring geometry. Ported from the voice worktree
// (lib/voice/amplitude.ts) for the homepage greeter globe, which is
// amplitude-independent at rest: when no live level is supplied the
// level is 0, the rings sit at scale 1, and the CSS idle animation
// (orbit + breathe + ambient pulse) carries the motion. Nothing here
// generates a fake waveform.

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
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
