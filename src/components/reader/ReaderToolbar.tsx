import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Moon,
  RefreshCw,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { ReaderTheme } from '../../types/domain';

interface ReaderToolbarProps {
  title: string;
  currentPage: number;
  totalPages: number;
  theme: ReaderTheme;
  soundEnabled: boolean;
  soundVolume: number;
  isFullscreen: boolean;
  hiddenInFullscreen: boolean;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  saveError: string | null;
  onBack: () => void;
  onJumpToPage: (page: number) => void;
  onThemeChange: (theme: ReaderTheme) => void;
  onToggleSound: () => void;
  onVolumeChange: (volume: number) => void;
  onToggleFullscreen: () => void;
  onRetrySave: () => void;
}

export function ReaderToolbar({
  title,
  currentPage,
  totalPages,
  theme,
  soundEnabled,
  soundVolume,
  isFullscreen,
  hiddenInFullscreen,
  saveStatus,
  saveError,
  onBack,
  onJumpToPage,
  onThemeChange,
  onToggleSound,
  onVolumeChange,
  onToggleFullscreen,
  onRetrySave,
}: ReaderToolbarProps) {
  const [draft, setDraft] = useState<{ syncedPage: number; text: string }>({
    syncedPage: currentPage,
    text: String(currentPage),
  });

  const inputValue = draft.syncedPage === currentPage ? draft.text : String(currentPage);

  function handleJumpSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = Number.parseInt(inputValue, 10);
    if (Number.isFinite(parsed)) {
      const clamped = Math.min(Math.max(1, parsed), totalPages);
      onJumpToPage(clamped);
      setDraft({ syncedPage: clamped, text: String(clamped) });
    } else {
      setDraft({ syncedPage: currentPage, text: String(currentPage) });
    }
  }

  return (
    <header
      className={`sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-xs transition-all duration-200 ${
        hiddenInFullscreen ? 'pointer-events-none -translate-y-full opacity-0' : 'translate-y-0 opacity-100'
      }`}
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Library</span>
          </button>

          <h1 className="max-w-[200px] truncate text-sm font-semibold sm:max-w-xs">{title}</h1>
        </div>

        <form onSubmit={handleJumpSubmit} className="flex items-center gap-1.5 text-xs">
          <label htmlFor="reader-jump-page" className="text-[var(--text-secondary)]">
            Page
          </label>
          <input
            id="reader-jump-page"
            type="number"
            min={1}
            max={totalPages}
            value={inputValue}
            onChange={(e) => setDraft({ syncedPage: currentPage, text: e.target.value })}
            className="w-16 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-center text-xs outline-none focus:border-[var(--accent-primary)]"
          />
          <span className="text-[var(--text-secondary)]">of {totalPages}</span>
          <button
            type="submit"
            className="rounded-md border border-[var(--border-subtle)] px-2 py-1 font-medium hover:bg-[var(--bg-elevated)]"
          >
            Go
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 text-xs"
            role="group"
            aria-label="Reader theme"
          >
            <button
              type="button"
              onClick={() => onThemeChange('day')}
              aria-pressed={theme === 'day'}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                theme === 'day'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Day</span>
            </button>
            <button
              type="button"
              onClick={() => onThemeChange('sepia')}
              aria-pressed={theme === 'sepia'}
              className={`rounded-md px-2 py-1 font-medium transition ${
                theme === 'sepia'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Sepia
            </button>
            <button
              type="button"
              onClick={() => onThemeChange('night')}
              aria-pressed={theme === 'night'}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                theme === 'night'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Night</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2 py-1">
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Mute page turn sound' : 'Unmute page turn sound'}
              className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={soundEnabled ? soundVolume : 0}
              aria-label="Page turn sound volume"
              onChange={(e) => onVolumeChange(Number.parseFloat(e.target.value))}
              className="w-16 accent-[var(--accent-primary)]"
            />
          </div>

          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen (Esc)' : 'Enter fullscreen (F)'}
            title="Fullscreen (F)"
            className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {saveStatus === 'saving' && (
            <span className="text-[11px] text-[var(--text-secondary)]">Saving...</span>
          )}
          {saveStatus === 'saved' && (
            <span className="text-[11px] text-[var(--text-secondary)]">Saved</span>
          )}
          {saveStatus === 'error' && (
            <button
              type="button"
              onClick={onRetrySave}
              title={saveError ?? 'Retry saving'}
              className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-2 py-1 text-[11px] font-medium text-red-800"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Retry save
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
