import { describe, expect, it } from 'vitest';
import { applyTheme, getStoredTheme, THEME_STORAGE_KEY, toggleDarkTheme } from './theme';

describe('theme helpers', () => {
  it('toggles cleanly between dark (night) and light (day)', () => {
    expect(toggleDarkTheme('day')).toBe('night');
    expect(toggleDarkTheme('sepia')).toBe('night');
    expect(toggleDarkTheme('night')).toBe('day');
  });

  it('persists and applies theme to documentElement', () => {
    applyTheme('night');
    expect(document.documentElement.dataset.theme).toBe('night');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('night');
    expect(getStoredTheme()).toBe('night');

    applyTheme('day');
    expect(document.documentElement.dataset.theme).toBe('day');
    expect(getStoredTheme()).toBe('day');
  });
});
