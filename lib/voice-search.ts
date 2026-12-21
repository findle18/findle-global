// Voice search for the Ask Findle bar (Sam, Nov 27, 2026): a mic button
// lets someone speak their search instead of typing it.
//
// Web Speech API (SpeechRecognition / webkitSpeechRecognition), language
// en-CA. iOS Safari has no SpeechRecognition, so the mic is hidden there
// — never a dead button. Microphone-permission denial is surfaced once
// as an inline note; nothing re-prompts or loops.
//
// DIAGNOSIS (Nov 27, 2026 — Sam's Samsung/DeX): tapping the mic went
// straight to "Microphone blocked" with NO browser prompt, in the
// in-app browser, a Chrome Custom Tab AND full Chrome — while Chrome's
// global mic setting was "Sites can ask", the per-site blocked list was
// EMPTY, the Android Chrome mic permission was ON, and the mic worked
// in other apps. A real 'not-allowed' denial would have shown a prompt
// on first use and would sit in the blocked list. The failure that fits
// is 'service-not-allowed': Chrome's speech-recognition SERVICE itself
// can't start on this device (Google's speech service unavailable /
// disabled), so no prompt is ever shown and it fails identically in
// every Chrome-based browser on the phone. The old code collapsed both
// codes into the same "blocked" message, which sent everyone chasing
// permission settings that were already correct.
//
// The flow below therefore distinguishes the cases at runtime instead
// of guessing: on tap it first asks for the microphone the standard
// way (getUserMedia — the call that makes Chrome show its REAL
// permission prompt and proves the mic is reachable), releases it,
// and only then starts recognition. Each failure maps to its own
// plain message; a non-denial error never shows the blocked message.
//
// Kept as pure helpers + small factories (no React) so vitest can drive
// the whole flow with mocks — see tests/voice-search.test.ts.

export interface VoiceResultLike {
  isFinal: boolean;
  /** Best alternative's transcript for this result. */
  transcript: string;
}

/** Split a recognition result list into the interim and final text. */
export function combineVoiceResults(results: readonly VoiceResultLike[]): {
  interim: string;
  final: string;
} {
  let interim = '';
  let final = '';
  for (const r of results) {
    const text = r.transcript.trim();
    if (!text) continue;
    if (r.isFinal) final += (final ? ' ' : '') + text;
    else interim += (interim ? ' ' : '') + text;
  }
  return { interim, final };
}

export interface VoiceResultEvent {
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}

export interface VoiceErrorEvent {
  error: string;
}

export interface VoiceRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: VoiceResultEvent) => void) | null;
  onerror: ((event: VoiceErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export type VoiceRecognitionCtor = new () => VoiceRecognitionInstance;

/** The browser's SpeechRecognition constructor, if it has one. */
export function getVoiceRecognitionCtor(): VoiceRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return typeof ctor === 'function' ? (ctor as VoiceRecognitionCtor) : null;
}

/** True when this browser can do on-device speech recognition. */
export function isVoiceSearchSupported(): boolean {
  return getVoiceRecognitionCtor() !== null;
}

export interface VoiceSearchCallbacks {
  /** Live interim transcript — show it in the field as they speak. */
  onInterim: (text: string) => void;
  /** Final transcript — submit the search with this text. */
  onFinal: (text: string) => void;
  /** Recognition error code, e.g. 'not-allowed' when mic is blocked. */
  onError: (code: string) => void;
  /** Recognition ended (natural end, stop, or after an error). */
  onEnd: () => void;
}

export interface VoiceSearchHandle {
  stop: () => void;
}

/**
 * Start listening. Returns a handle to stop, or null when the browser
 * has no SpeechRecognition support. The optional ctor is for tests —
 * callers pass nothing and the window constructor is used.
 */
export function startVoiceSearch(
  callbacks: VoiceSearchCallbacks,
  ctor: VoiceRecognitionCtor | null = getVoiceRecognitionCtor(),
): VoiceSearchHandle | null {
  if (!ctor) return null;
  const rec = new ctor();
  rec.lang = 'en-CA';
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  rec.onresult = (event) => {
    const results: VoiceResultLike[] = [];
    for (let i = 0; i < event.results.length; i++) {
      const r = event.results[i];
      results.push({ isFinal: r.isFinal, transcript: r[0]?.transcript ?? '' });
    }
    const { interim, final } = combineVoiceResults(results);
    if (final) callbacks.onFinal(final);
    else if (interim) callbacks.onInterim(interim);
  };
  rec.onerror = (event) => {
    callbacks.onError(event.error ?? 'unknown');
  };
  rec.onend = () => {
    callbacks.onEnd();
  };
  rec.start();
  return {
    stop: () => {
      try {
        rec.stop();
      } catch {
        // Already stopped — nothing to do.
      }
    },
  };
}

// --- Mic-first flow (Nov 27, 2026): getUserMedia before recognition ---
//
// SpeechRecognition alone cannot tell a real permission denial from a
// missing speech service — and on some devices it never even shows the
// permission prompt. So the mic tap first asks for the microphone the
// standard way. That call is what makes Chrome show its real prompt
// and proves the mic is reachable; only then does recognition start.

export interface MediaStreamTrackLike {
  stop: () => void;
}

export interface MediaStreamLike {
  getTracks: () => MediaStreamTrackLike[];
}

export interface MediaDevicesLike {
  getUserMedia: (constraints: { audio: boolean }) => Promise<MediaStreamLike>;
}

function defaultMediaDevices(): MediaDevicesLike | null {
  if (typeof navigator === 'undefined') return null;
  const md = (navigator as unknown as { mediaDevices?: MediaDevicesLike }).mediaDevices;
  return md && typeof md.getUserMedia === 'function' ? md : null;
}

/** Map a getUserMedia failure to a distinct error code (never 'unknown'). */
export function mapMicError(err: unknown): string {
  const name = (err as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'mic-denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'mic-not-found';
  if (name === 'NotReadableError' || name === 'AbortError') return 'mic-in-use';
  return 'mic-unavailable';
}

/**
 * Plain-language note for a voice error code, or null when the error
 * stays silent (aborted / no-speech / unrecognised codes). A non-denial
 * error NEVER maps to the blocked message.
 */
export function voiceErrorMessage(code: string): string | null {
  switch (code) {
    case 'not-allowed':
    case 'mic-denied':
      return 'Microphone blocked — check browser permissions';
    case 'service-not-allowed':
      return "Voice search isn't available in this browser on this device — type your search instead.";
    case 'network':
      return "Couldn't reach the speech service — check your connection and try again";
    case 'mic-not-found':
      return 'No microphone found on this device';
    case 'mic-in-use':
      return 'Microphone is in use by another app — close it and try again';
    case 'mic-unavailable':
      return "Couldn't start the microphone — type your search instead.";
    default:
      return null;
  }
}

export interface VoiceSearchDeps {
  /** Override for tests; defaults to the window constructor. */
  recognitionCtor?: VoiceRecognitionCtor | null;
  /**
   * Override for tests; defaults to navigator.mediaDevices. Pass null
   * explicitly to force the direct-recognition fallback.
   */
  mediaDevices?: MediaDevicesLike | null;
}

/**
 * Start listening, probing the microphone first. When getUserMedia is
 * available it runs first: on success the stream's tracks are stopped
 * immediately (so the mic is free) and recognition starts; on failure
 * the mapped error is reported and recognition never starts. When
 * getUserMedia is unavailable the flow falls back to starting
 * recognition directly (the previous behaviour). Returns null when
 * the browser has no SpeechRecognition support.
 */
export async function startVoiceSearchWithMicCheck(
  callbacks: VoiceSearchCallbacks,
  deps: VoiceSearchDeps = {},
): Promise<VoiceSearchHandle | null> {
  const ctor =
    deps.recognitionCtor !== undefined ? deps.recognitionCtor : getVoiceRecognitionCtor();
  if (!ctor) return null;
  const md = deps.mediaDevices !== undefined ? deps.mediaDevices : defaultMediaDevices();
  if (md) {
    let stream: MediaStreamLike;
    try {
      stream = await md.getUserMedia({ audio: true });
    } catch (err) {
      callbacks.onError(mapMicError(err));
      return null;
    }
    try {
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      // Already released — nothing to do.
    }
  }
  return startVoiceSearch(callbacks, ctor);
}
