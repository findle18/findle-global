// Voice search (Sam, Nov 27, 2026) — mic in the Ask Findle pill.
// Pure lib tests: transcript combining, support detection, and the full
// listen flow driven through a mock SpeechRecognition constructor.
// No live provider calls, no microphone.
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  combineVoiceResults,
  getVoiceRecognitionCtor,
  isVoiceSearchSupported,
  mapMicError,
  startVoiceSearch,
  startVoiceSearchWithMicCheck,
  voiceErrorMessage,
  type MediaDevicesLike,
  type VoiceRecognitionCtor,
  type VoiceSearchCallbacks,
} from '../lib/voice-search';

// Minimal stand-in for the browser's SpeechRecognition. The test drives
// its event handlers directly, exactly as the browser would.
class FakeRecognition {
  lang = '';
  interimResults = false;
  continuous = false;
  maxAlternatives = 1;
  onresult: ((e: any) => void) | null = null;
  onerror: ((e: any) => void) | null = null;
  onend: (() => void) | null = null;
  started = false;
  stopped = false;
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
    this.onend?.();
  }
}

function makeCallbacks(): VoiceSearchCallbacks & {
  interim: string[];
  final: string[];
  errors: string[];
  ends: number;
} {
  const calls = {
    interim: [] as string[],
    final: [] as string[],
    errors: [] as string[],
    ends: 0,
    onInterim: (text: string) => {
      calls.interim.push(text);
    },
    onFinal: (text: string) => {
      calls.final.push(text);
    },
    onError: (code: string) => {
      calls.errors.push(code);
    },
    onEnd: () => {
      calls.ends += 1;
    },
  };
  return calls;
}

// Build a SpeechRecognitionResultList-shaped value from [isFinal, text]
// pairs. The factory only reads length, [i].isFinal and [i][0].transcript.
function fakeResults(pairs: Array<[boolean, string]>): any {
  return pairs.map(([isFinal, transcript]) => ({
    isFinal,
    0: { transcript },
    length: 1,
  }));
}

afterEach(() => {
  // Support-detection tests set a fake window; always clean it up.
  delete (globalThis as any).window;
});

describe('combineVoiceResults', () => {
  it('returns interim text for non-final results', () => {
    const out = combineVoiceResults([{ isFinal: false, transcript: 'three bed' }]);
    expect(out.interim).toBe('three bed');
    expect(out.final).toBe('');
  });

  it('returns final text for final results', () => {
    const out = combineVoiceResults([{ isFinal: true, transcript: 'townhomes in Brampton' }]);
    expect(out.final).toBe('townhomes in Brampton');
    expect(out.interim).toBe('');
  });

  it('keeps final and interim separate when both are present', () => {
    const out = combineVoiceResults([
      { isFinal: true, transcript: 'townhomes in Brampton' },
      { isFinal: false, transcript: 'under nine' },
    ]);
    expect(out.final).toBe('townhomes in Brampton');
    expect(out.interim).toBe('under nine');
  });

  it('joins multiple results of the same kind with a space', () => {
    const out = combineVoiceResults([
      { isFinal: true, transcript: 'three-bedroom' },
      { isFinal: true, transcript: 'townhome' },
    ]);
    expect(out.final).toBe('three-bedroom townhome');
  });

  it('returns empty strings for an empty list and skips blank transcripts', () => {
    expect(combineVoiceResults([])).toEqual({ interim: '', final: '' });
    expect(combineVoiceResults([{ isFinal: false, transcript: '   ' }])).toEqual({
      interim: '',
      final: '',
    });
  });
});

describe('isVoiceSearchSupported', () => {
  it('is false with no window (SSR / node)', () => {
    expect(isVoiceSearchSupported()).toBe(false);
    expect(getVoiceRecognitionCtor()).toBeNull();
  });

  it('is true with SpeechRecognition on the window', () => {
    (globalThis as any).window = { SpeechRecognition: FakeRecognition };
    expect(isVoiceSearchSupported()).toBe(true);
    expect(getVoiceRecognitionCtor()).toBe(FakeRecognition as unknown as VoiceRecognitionCtor);
  });

  it('falls back to webkitSpeechRecognition (older Chrome / Edge)', () => {
    (globalThis as any).window = { webkitSpeechRecognition: FakeRecognition };
    expect(isVoiceSearchSupported()).toBe(true);
  });

  it('is false when the window has neither (iOS Safari hides the mic)', () => {
    (globalThis as any).window = {};
    expect(isVoiceSearchSupported()).toBe(false);
  });
});

describe('startVoiceSearch', () => {
  it('returns null without a constructor', () => {
    expect(startVoiceSearch(makeCallbacks(), null)).toBeNull();
  });

  it('configures en-CA, interim results, single utterance, and starts', () => {
    const created: FakeRecognition[] = [];
    class Tracked extends FakeRecognition {
      constructor() {
        super();
        created.push(this);
      }
    }
    const handle = startVoiceSearch(makeCallbacks(), Tracked as unknown as VoiceRecognitionCtor);
    expect(handle).not.toBeNull();
    const rec = created[0];
    expect(rec.lang).toBe('en-CA');
    expect(rec.interimResults).toBe(true);
    expect(rec.continuous).toBe(false);
    expect(rec.maxAlternatives).toBe(1);
    expect(rec.started).toBe(true);
  });

  it('streams interim transcripts and delivers the final transcript once', () => {
    const created: FakeRecognition[] = [];
    class Tracked extends FakeRecognition {
      constructor() {
        super();
        created.push(this);
      }
    }
    const cb = makeCallbacks();
    startVoiceSearch(cb, Tracked as unknown as VoiceRecognitionCtor);
    const rec = created[0];

    rec.onresult!({ results: fakeResults([[false, 'three bed']]) });
    expect(cb.interim).toEqual(['three bed']);
    expect(cb.final).toEqual([]);

    rec.onresult!({ results: fakeResults([[true, 'three bedroom townhome in Brampton']]) });
    expect(cb.final).toEqual(['three bedroom townhome in Brampton']);
    // The final result does not also fire as interim.
    expect(cb.interim).toEqual(['three bed']);
  });

  it('reports a denied microphone as an error and stop() ends the session', () => {
    const created: FakeRecognition[] = [];
    class Tracked extends FakeRecognition {
      constructor() {
        super();
        created.push(this);
      }
    }
    const cb = makeCallbacks();
    const handle = startVoiceSearch(cb, Tracked as unknown as VoiceRecognitionCtor)!;
    const rec = created[0];

    rec.onerror!({ error: 'not-allowed' });
    expect(cb.errors).toEqual(['not-allowed']);

    handle.stop();
    expect(rec.stopped).toBe(true);
    expect(cb.ends).toBe(1);
  });

  it('fires onEnd when recognition ends on its own', () => {
    const created: FakeRecognition[] = [];
    class Tracked extends FakeRecognition {
      constructor() {
        super();
        created.push(this);
      }
    }
    const cb = makeCallbacks();
    startVoiceSearch(cb, Tracked as unknown as VoiceRecognitionCtor);
    created[0].onend!();
    expect(cb.ends).toBe(1);
  });
});

// --- Mic-first flow: getUserMedia before recognition (Nov 27, 2026) ---

function fakeStream() {
  const stops: number[] = [];
  return {
    stream: {
      getTracks: () => [{ stop: () => stops.push(1) }],
    },
    stops,
  };
}

function micError(name: string): any {
  const err = new Error(name);
  (err as any).name = name;
  return err;
}

function trackedCtor(created: FakeRecognition[]) {
  return class Tracked extends FakeRecognition {
    constructor() {
      super();
      created.push(this);
    }
  } as unknown as VoiceRecognitionCtor;
}

describe('startVoiceSearchWithMicCheck', () => {
  it('getUserMedia success: mic proven, tracks stopped, recognition starts', async () => {
    const created: FakeRecognition[] = [];
    const { stream, stops } = fakeStream();
    const md: MediaDevicesLike = { getUserMedia: vi.fn().mockResolvedValue(stream) };
    const cb = makeCallbacks();
    const handle = await startVoiceSearchWithMicCheck(cb, {
      recognitionCtor: trackedCtor(created),
      mediaDevices: md,
    });
    expect(handle).not.toBeNull();
    expect(created.length).toBe(1);
    expect(created[0].started).toBe(true);
    expect(stops).toEqual([1]);
    expect(cb.errors).toEqual([]);
  });

  it('getUserMedia NotAllowedError: blocked note, recognition never starts', async () => {
    const created: FakeRecognition[] = [];
    const md: MediaDevicesLike = {
      getUserMedia: vi.fn().mockRejectedValue(micError('NotAllowedError')),
    };
    const cb = makeCallbacks();
    const handle = await startVoiceSearchWithMicCheck(cb, {
      recognitionCtor: trackedCtor(created),
      mediaDevices: md,
    });
    expect(handle).toBeNull();
    expect(created.length).toBe(0);
    expect(cb.errors).toEqual(['mic-denied']);
  });

  it('getUserMedia SecurityError is also a denial, not a service error', async () => {
    const created: FakeRecognition[] = [];
    const md: MediaDevicesLike = {
      getUserMedia: vi.fn().mockRejectedValue(micError('SecurityError')),
    };
    const cb = makeCallbacks();
    await startVoiceSearchWithMicCheck(cb, {
      recognitionCtor: trackedCtor(created),
      mediaDevices: md,
    });
    expect(created.length).toBe(0);
    expect(cb.errors).toEqual(['mic-denied']);
  });

  it('getUserMedia NotFoundError / OverconstrainedError: no-mic message, no start', async () => {
    for (const name of ['NotFoundError', 'OverconstrainedError']) {
      const created: FakeRecognition[] = [];
      const md: MediaDevicesLike = {
        getUserMedia: vi.fn().mockRejectedValue(micError(name)),
      };
      const cb = makeCallbacks();
      const handle = await startVoiceSearchWithMicCheck(cb, {
        recognitionCtor: trackedCtor(created),
        mediaDevices: md,
      });
      expect(handle).toBeNull();
      expect(created.length).toBe(0);
      expect(cb.errors).toEqual(['mic-not-found']);
    }
  });

  it('getUserMedia NotReadableError / AbortError: mic-in-use message, no start', async () => {
    for (const name of ['NotReadableError', 'AbortError']) {
      const created: FakeRecognition[] = [];
      const md: MediaDevicesLike = {
        getUserMedia: vi.fn().mockRejectedValue(micError(name)),
      };
      const cb = makeCallbacks();
      await startVoiceSearchWithMicCheck(cb, {
        recognitionCtor: trackedCtor(created),
        mediaDevices: md,
      });
      expect(created.length).toBe(0);
      expect(cb.errors).toEqual(['mic-in-use']);
    }
  });

  it('getUserMedia unknown failure: neutral code, never the blocked code', async () => {
    const created: FakeRecognition[] = [];
    const md: MediaDevicesLike = {
      getUserMedia: vi.fn().mockRejectedValue(micError('TypeError')),
    };
    const cb = makeCallbacks();
    await startVoiceSearchWithMicCheck(cb, {
      recognitionCtor: trackedCtor(created),
      mediaDevices: md,
    });
    expect(created.length).toBe(0);
    expect(cb.errors).toEqual(['mic-unavailable']);
  });

  it("recognition 'service-not-allowed' is reported distinctly from blocked", async () => {
    const created: FakeRecognition[] = [];
    const { stream } = fakeStream();
    const md: MediaDevicesLike = { getUserMedia: vi.fn().mockResolvedValue(stream) };
    const cb = makeCallbacks();
    await startVoiceSearchWithMicCheck(cb, {
      recognitionCtor: trackedCtor(created),
      mediaDevices: md,
    });
    const rec = created[0];
    expect(rec.started).toBe(true);
    rec.onerror!({ error: 'service-not-allowed' });
    expect(cb.errors).toEqual(['service-not-allowed']);
    // Distinct from the denial code — the UI must not show "blocked".
    expect(cb.errors).not.toContain('not-allowed');
    expect(cb.errors).not.toContain('mic-denied');
  });

  it('getUserMedia missing: falls back to starting recognition directly', async () => {
    const created: FakeRecognition[] = [];
    const cb = makeCallbacks();
    const handle = await startVoiceSearchWithMicCheck(cb, {
      recognitionCtor: trackedCtor(created),
      mediaDevices: null,
    });
    expect(handle).not.toBeNull();
    expect(created.length).toBe(1);
    expect(created[0].started).toBe(true);
    expect(cb.errors).toEqual([]);
  });

  it('returns null without a recognition constructor', async () => {
    const cb = makeCallbacks();
    const handle = await startVoiceSearchWithMicCheck(cb, {
      recognitionCtor: null,
      mediaDevices: null,
    });
    expect(handle).toBeNull();
    expect(cb.errors).toEqual([]);
  });
});

describe('mapMicError', () => {
  it('maps denial names to mic-denied', () => {
    expect(mapMicError(micError('NotAllowedError'))).toBe('mic-denied');
    expect(mapMicError(micError('SecurityError'))).toBe('mic-denied');
  });

  it('maps missing-mic names to mic-not-found', () => {
    expect(mapMicError(micError('NotFoundError'))).toBe('mic-not-found');
    expect(mapMicError(micError('OverconstrainedError'))).toBe('mic-not-found');
  });

  it('maps busy-mic names to mic-in-use', () => {
    expect(mapMicError(micError('NotReadableError'))).toBe('mic-in-use');
    expect(mapMicError(micError('AbortError'))).toBe('mic-in-use');
  });

  it('maps anything else to mic-unavailable, never to a denial code', () => {
    expect(mapMicError(micError('TypeError'))).toBe('mic-unavailable');
    expect(mapMicError(new Error('boom'))).toBe('mic-unavailable');
    expect(mapMicError(undefined)).toBe('mic-unavailable');
  });
});

describe('voiceErrorMessage', () => {
  it('denial codes show the blocked note', () => {
    expect(voiceErrorMessage('not-allowed')).toBe(
      'Microphone blocked — check browser permissions',
    );
    expect(voiceErrorMessage('mic-denied')).toBe(
      'Microphone blocked — check browser permissions',
    );
  });

  it('service-not-allowed says the service is unavailable and to type instead', () => {
    const msg = voiceErrorMessage('service-not-allowed')!;
    expect(msg).toContain("isn't available");
    expect(msg).toContain('type your search instead');
    expect(msg).not.toContain('blocked');
  });

  it('network errors ask for a connection check', () => {
    expect(voiceErrorMessage('network')).toContain('check your connection');
  });

  it('mic-not-found and mic-in-use get their own plain messages', () => {
    expect(voiceErrorMessage('mic-not-found')).toBe('No microphone found on this device');
    expect(voiceErrorMessage('mic-in-use')).toBe(
      'Microphone is in use by another app — close it and try again',
    );
  });

  it('aborted and no-speech stay silent, as do unrecognised codes', () => {
    expect(voiceErrorMessage('aborted')).toBeNull();
    expect(voiceErrorMessage('no-speech')).toBeNull();
    expect(voiceErrorMessage('audio-capture')).toBeNull();
    expect(voiceErrorMessage('whatever')).toBeNull();
  });
});
