import { describe, expect, it, vi } from 'vitest';
import { clampVolume, createPageTurnAudio } from './audio';

describe('audio', () => {
  it('clamps volume cleanly between 0 and 1', () => {
    expect(clampVolume(-0.4)).toBe(0);
    expect(clampVolume(1.8)).toBe(1);
    expect(clampVolume(0.65)).toBe(0.65);
    expect(clampVolume(Number.NaN)).toBe(0.5);
  });

  it('plays audio only when enabled and volume > 0', () => {
    const playMock = vi.fn().mockResolvedValue(undefined);
    const createdInstance = {
      preload: '',
      volume: 0,
      currentTime: 5,
      play: playMock,
    };

    const AudioStub = vi.fn(function AudioMock() {
      return createdInstance;
    });

    vi.stubGlobal('Audio', AudioStub);
    try {
      const controller = createPageTurnAudio('/sounds/page-turn.ogg');
      controller.play(false, 0.8);
      controller.play(true, 0);
      expect(playMock).not.toHaveBeenCalled();

      controller.play(true, 0.4);
      expect(AudioStub).toHaveBeenCalledWith('/sounds/page-turn.ogg');
      expect(createdInstance.volume).toBe(0.4);
      expect(createdInstance.currentTime).toBe(0);
      expect(playMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
