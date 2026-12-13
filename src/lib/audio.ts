export interface PageTurnAudioController {
  play: (enabled: boolean, volume: number) => void;
  preload: () => void;
}

const DEFAULT_SOUND_SRC = '/sounds/page-turn.ogg';

export function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 0.5;
  return Math.min(1, Math.max(0, volume));
}

/**
 * Finds the start offset (in seconds) of the first audible sample in an AudioBuffer
 * so leading silence in audio files does not delay playback.
 */
export function findAudibleStartOffsetSeconds(
  samples: Float32Array,
  sampleRate: number,
  threshold: number = 0.015,
): number {
  if (sampleRate <= 0 || samples.length === 0) return 0;
  for (let i = 0; i < samples.length; i += 1) {
    if (Math.abs(samples[i]) >= threshold) {
      // Keep a tiny 4ms pre-roll to avoid clicking on attack.
      return Math.max(0, i / sampleRate - 0.004);
    }
  }
  return 0;
}

/**
 * Zero-latency page-turn sound player backed by a pre-decoded Web Audio API AudioBuffer
 * with automatic leading-silence trimming, plus HTMLAudioElement fallback.
 */
export function createPageTurnAudio(src: string = DEFAULT_SOUND_SRC): PageTurnAudioController {
  let audioCtx: AudioContext | null = null;
  let decodedBuffer: AudioBuffer | null = null;
  let trimStartSec = 0;
  let loadingPromise: Promise<void> | null = null;
  let fallbackAudio: HTMLAudioElement | null = null;

  function ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtx) {
      audioCtx = new Ctor();
    }
    return audioCtx;
  }

  function preload(): void {
    const ctx = ensureContext();
    if (!ctx || decodedBuffer || loadingPromise || typeof fetch !== 'function') return;

    loadingPromise = fetch(src)
      .then((res) => {
        if (!res.ok) throw new Error('Audio fetch failed');
        return res.arrayBuffer();
      })
      .then((bytes) => ctx.decodeAudioData(bytes))
      .then((buffer) => {
        decodedBuffer = buffer;
        if (buffer.numberOfChannels > 0) {
          trimStartSec = findAudibleStartOffsetSeconds(
            buffer.getChannelData(0),
            buffer.sampleRate,
          );
        }
      })
      .catch(() => {
        loadingPromise = null;
      });
  }

  function playFallback(clamped: number): void {
    if (typeof Audio === 'undefined') return;
    if (!fallbackAudio) {
      fallbackAudio = new Audio(src);
      fallbackAudio.preload = 'auto';
    }
    try {
      fallbackAudio.volume = clamped;
      fallbackAudio.currentTime = trimStartSec;
      const promise = fallbackAudio.play();
      if (promise && typeof promise.catch === 'function') {
        promise.catch(() => {});
      }
    } catch {
      // Ignore environments without audio codecs.
    }
  }

  return {
    preload,
    play(enabled: boolean, volume: number) {
      if (!enabled) return;
      const clamped = clampVolume(volume);
      if (clamped <= 0) return;

      const ctx = ensureContext();
      if (!ctx) {
        playFallback(clamped);
        return;
      }

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      if (!decodedBuffer) {
        preload();
        playFallback(clamped);
        return;
      }

      try {
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        source.buffer = decodedBuffer;
        gain.gain.value = clamped;
        source.connect(gain);
        gain.connect(ctx.destination);

        const maxDuration = Math.max(0.1, Math.min(0.65, decodedBuffer.duration - trimStartSec));
        source.start(0, trimStartSec, maxDuration);
      } catch {
        playFallback(clamped);
      }
    },
  };
}
