import type { ReaderTheme } from '../types/domain';

export const THEME_STORAGE_KEY = 'dogear-theme';

export function isValidReaderTheme(value: unknown): value is ReaderTheme {
  return value === 'day' || value === 'sepia' || value === 'night';
}

export function getStoredTheme(): ReaderTheme {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (isValidReaderTheme(saved)) {
        return saved;
      }
    } catch {
      // Ignore restricted storage access.
    }
    if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      return 'night';
    }
  }
  return 'day';
}

export function applyTheme(theme: ReaderTheme): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = theme;
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore restricted storage access.
    }
  }
}

export function toggleDarkTheme(current: ReaderTheme): ReaderTheme {
  return current === 'night' ? 'day' : 'night';
}
