import { Moon, Sun } from 'lucide-react';
import type { ReaderTheme } from '../../types/domain';
import { toggleDarkTheme } from '../../lib/theme';

interface ThemeToggleProps {
  theme: ReaderTheme;
  onChange: (nextTheme: ReaderTheme) => void;
}

export function ThemeToggle({ theme, onChange }: ThemeToggleProps) {
  const isDark = theme === 'night';

  return (
    <button
      type="button"
      onClick={() => onChange(toggleDarkTheme(theme))}
      aria-pressed={isDark}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
    >
      {isDark ? (
        <>
          <Sun className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
          <span>Light</span>
        </>
      ) : (
        <>
          <Moon className="h-4 w-4" aria-hidden="true" />
          <span>Dark</span>
        </>
      )}
    </button>
  );
}
