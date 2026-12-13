import { describe, expect, it } from 'vitest';
import { isActiveReadingWindow } from './useReadingTracker';

describe('isActiveReadingWindow', () => {
  it('counts time only when tab is visible and user was active recently or speaking', () => {
    const now = 100_000;

    expect(
      isActiveReadingWindow({
        visibilityState: 'hidden',
        nowMs: now,
        lastActivityMs: now - 1000,
        isSpeaking: true,
      }),
    ).toBe(false);

    expect(
      isActiveReadingWindow({
        visibilityState: 'visible',
        nowMs: now,
        lastActivityMs: now - 30_000,
        isSpeaking: false,
      }),
    ).toBe(true);

    expect(
      isActiveReadingWindow({
        visibilityState: 'visible',
        nowMs: now,
        lastActivityMs: now - 90_000,
        isSpeaking: false,
      }),
    ).toBe(false);

    expect(
      isActiveReadingWindow({
        visibilityState: 'visible',
        nowMs: now,
        lastActivityMs: now - 90_000,
        isSpeaking: true,
      }),
    ).toBe(true);
  });
});
