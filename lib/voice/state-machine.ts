// lib/voice/state-machine.ts — the single state machine for the
// Findle voice globe. Pure and DOM-free so it is unit-testable.
//
// One machine drives the globe animation, the status label, the
// microphone and the audio: components render `state.name` and
// `state.context`, and side effects (start/stop mic, cancel speech)
// are performed by the session layer in response to transitions —
// never inferred independently by the UI.

import type { VoiceError, VoiceStateName } from './types';

export interface VoiceContext {
  /** A voice session has been explicitly started by the user. */
  sessionActive: boolean;
  /** Microphone capture is currently wanted (user has not muted it). */
  micOn: boolean;
  /** Spoken replies are muted (text still shows). */
  muted: boolean;
  /** The error that put the machine into `error`, else null. */
  error: VoiceError | null;
}

export interface VoiceMachineState {
  name: VoiceStateName;
  context: VoiceContext;
}

export type VoiceEvent =
  | { type: 'START' }
  | { type: 'MIC_READY' }
  | { type: 'MIC_DENIED'; message?: string }
  | { type: 'HEARD_FINAL' }
  | { type: 'REPLY_SHOWN' }
  | { type: 'SPEAK_START' }
  | { type: 'SPEAK_END' }
  | { type: 'INTERRUPT' }
  | { type: 'SETTLE' }
  | { type: 'NO_SPEECH' }
  | { type: 'MUTE' }
  | { type: 'UNMUTE' }
  | { type: 'MIC_OFF' }
  | { type: 'MIC_ON' }
  | { type: 'ERROR'; error: VoiceError }
  | { type: 'RETRY' }
  | { type: 'DISMISS_ERROR' }
  | { type: 'STOP_SESSION' };

export const initialVoiceState: VoiceMachineState = {
  name: 'idle',
  context: { sessionActive: false, micOn: false, muted: false, error: null },
};

const PERMISSION_MESSAGE =
  'Microphone access was blocked. You can type instead, or allow the microphone in your browser settings and try again.';
const NO_SPEECH_MESSAGE =
  "I didn't catch that. Try again a little closer to the microphone, or type your question.";

function permissionError(message?: string): VoiceError {
  return { kind: 'permission', message: message || PERMISSION_MESSAGE };
}

function noSpeechError(): VoiceError {
  return { kind: 'no-speech', message: NO_SPEECH_MESSAGE };
}

/** Where the machine settles when an activity (speaking, an
 * interruption, a shown reply) finishes: muted wins, then a live
 * listening session, then plain idle. */
function restName(ctx: VoiceContext): VoiceStateName {
  if (ctx.muted) return 'muted';
  if (ctx.sessionActive && ctx.micOn) return 'listening';
  return 'idle';
}

function toError(state: VoiceMachineState, error: VoiceError): VoiceMachineState {
  return { name: 'error', context: { ...state.context, error } };
}

export function voiceReducer(
  state: VoiceMachineState,
  event: VoiceEvent,
): VoiceMachineState {
  const ctx = state.context;
  switch (state.name) {
    case 'idle': {
      switch (event.type) {
        case 'START':
          return {
            name: 'connecting',
            context: { sessionActive: true, micOn: true, muted: ctx.muted, error: null },
          };
        case 'MUTE':
          return { name: 'idle', context: { ...ctx, muted: true } };
        case 'UNMUTE':
          return { name: 'idle', context: { ...ctx, muted: false } };
        default:
          return state;
      }
    }
    case 'connecting': {
      switch (event.type) {
        case 'MIC_READY':
          return { name: 'listening', context: { ...ctx, error: null } };
        case 'MIC_DENIED':
          return toError(state, permissionError(event.message));
        case 'ERROR':
          return toError(state, event.error);
        case 'STOP_SESSION':
          return {
            name: 'idle',
            context: { ...ctx, sessionActive: false, micOn: false },
          };
        default:
          return state;
      }
    }
    case 'listening': {
      switch (event.type) {
        case 'HEARD_FINAL':
          return { name: 'processing', context: ctx };
        case 'NO_SPEECH':
          return toError(state, noSpeechError());
        case 'ERROR':
          return toError(state, event.error);
        case 'INTERRUPT':
          return state;
        case 'MIC_OFF':
          return { name: 'idle', context: { ...ctx, micOn: false } };
        case 'MUTE':
          return { name: 'muted', context: { ...ctx, muted: true } };
        case 'STOP_SESSION':
          return {
            name: 'idle',
            context: { ...ctx, sessionActive: false, micOn: false },
          };
        default:
          return state;
      }
    }
    case 'processing': {
      switch (event.type) {
        case 'SPEAK_START':
          return { name: 'speaking', context: ctx };
        case 'REPLY_SHOWN': {
          const next = { ...ctx };
          return { name: restName(next), context: next };
        }
        case 'INTERRUPT':
          return { name: 'interrupted', context: ctx };
        case 'ERROR':
          return toError(state, event.error);
        case 'STOP_SESSION':
          return {
            name: 'idle',
            context: { ...ctx, sessionActive: false, micOn: false },
          };
        default:
          return state;
      }
    }
    case 'speaking': {
      switch (event.type) {
        case 'SPEAK_END': {
          return { name: restName(ctx), context: ctx };
        }
        case 'INTERRUPT':
          return { name: 'interrupted', context: ctx };
        case 'MUTE':
          return { name: 'muted', context: { ...ctx, muted: true } };
        case 'ERROR':
          return toError(state, event.error);
        case 'STOP_SESSION':
          return {
            name: 'idle',
            context: { ...ctx, sessionActive: false, micOn: false },
          };
        default:
          return state;
      }
    }
    case 'interrupted': {
      switch (event.type) {
        case 'SETTLE': {
          return { name: restName(ctx), context: ctx };
        }
        case 'STOP_SESSION':
          return {
            name: 'idle',
            context: { ...ctx, sessionActive: false, micOn: false },
          };
        case 'ERROR':
          return toError(state, event.error);
        default:
          return state;
      }
    }
    case 'muted': {
      switch (event.type) {
        case 'UNMUTE': {
          const next = { ...ctx, muted: false };
          return { name: restName(next), context: next };
        }
        case 'HEARD_FINAL':
          return { name: 'processing', context: ctx };
        case 'NO_SPEECH':
          return toError(state, noSpeechError());
        case 'ERROR':
          return toError(state, event.error);
        case 'MIC_OFF':
          return { name: 'idle', context: { ...ctx, micOn: false } };
        case 'STOP_SESSION':
          return {
            name: 'idle',
            context: { ...ctx, sessionActive: false, micOn: false },
          };
        default:
          return state;
      }
    }
    case 'error': {
      switch (event.type) {
        case 'RETRY':
        case 'START':
          return {
            name: 'connecting',
            context: { sessionActive: true, micOn: true, muted: ctx.muted, error: null },
          };
        case 'DISMISS_ERROR':
          return {
            name: 'idle',
            context: { ...ctx, sessionActive: false, micOn: false, error: null },
          };
        case 'STOP_SESSION':
          return {
            name: 'idle',
            context: { ...ctx, sessionActive: false, micOn: false, error: null },
          };
        default:
          return state;
      }
    }
    default:
      return state;
  }
}

/** The one status line shown under the globe. Text, never colour
 * alone, carries the state — this string is also the accessible
 * status (aria-live) for the control. */
export function voiceStatusLabel(state: VoiceMachineState): string {
  const { name, context } = state;
  switch (name) {
    case 'idle':
      return context.sessionActive
        ? context.micOn
          ? 'Ready when you are'
          : 'Microphone is off — tap to resume, or type below'
        : 'Tap the globe to talk to Findle';
    case 'connecting':
      return 'Connecting…';
    case 'listening':
      return 'Listening…';
    case 'processing':
      return 'Finding that…';
    case 'speaking':
      return 'Findle is speaking…';
    case 'interrupted':
      return 'Stopped — go ahead';
    case 'muted':
      return 'Voice replies are muted — answers still appear on screen';
    case 'error':
      return context.error?.message || 'Something went wrong.';
    default:
      return '';
  }
}
