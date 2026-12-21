// lib/voice/types.ts — shared types for the voice state machine.
//
// What remains of the voice layer after the /talk voice navigator was
// removed (2026-11-14): the pure state machine (state-machine.ts) and
// the Living Earth earth-adapter, which the homepage greeter's avatar
// still uses for its visual modes. The provider-adapter interfaces
// (recognition / spoken playback) were deleted with the session hook
// and its adapters.

/** Every visual/session state the globe can be in. Animation, status
 * label, microphone state and audio all derive from this one value so
 * they can never disagree. */
export type VoiceStateName =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'interrupted'
  | 'muted'
  | 'error';

export type VoiceErrorKind =
  | 'permission'
  | 'no-speech'
  | 'network'
  | 'provider'
  | 'unsupported'
  | 'unknown';

export interface VoiceError {
  kind: VoiceErrorKind;
  /** User-facing explanation, plain language, no provider jargon. */
  message: string;
}
