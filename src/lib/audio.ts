export interface PageTurnAudioController {
  play: (enabled: boolean, volume: number) => void;
}

const DEFAULT_SOUND_SRC = '/sounds/page-turn.ogg';

export function clampVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 0.5;
  return Math.min(1, Math.max(0, volume));
}

export function createPageTurnAudio(src: string = DEFAULT_SOUND_SRC): PageTurnAudioController {
  let audio: HTMLAudioElement | null = null;

  function ensureAudio(): HTMLAudioElement | null {
    if (typeof Audio === 'undefined') return null;
    if (!audio) {
      audio = new Audio(src);
      audio.preload = 'auto';
    }
    return audio;
  }

  return {
    play(enabled: boolean, volume: number) {
      if (!enabled) return;
      const clamped = clampVolume(volume);
      if (clamped <= 0) return;

      const element = ensureAudio();
      if (!element) return;

      try {
        element.volume = clamped;
        element.currentTime = 0;
        const promise = element.play();
        if (promise && typeof promise.catch === 'function') {
          promise.catch(() => {
            // Autoplay or headless environments may reject audio playback; fail silently.
          });
        }
      } catch {
        // Ignore audio errors in environments without media codecs.
      }
    },
  };
}
