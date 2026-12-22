import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  AudioLines,
  BookA,
  Bookmark,
  Highlighter,
  ListTree,
  Maximize2,
  Minimize2,
  Moon,
  Redo2,
  RefreshCw,
  ScanSearch,
  Search,
  Sun,
  Undo2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { MAX_ZOOM, MIN_ZOOM } from '../../lib/zoom';
import type { ReaderTheme } from '../../types/domain';

interface ReaderToolbarProps {
  title: string;
  currentPage: number;
  totalPages: number;
  zoom: number;
  magnifierEnabled: boolean;
  isPageBookmarked: boolean;
  readAloudOpen?: boolean;
  theme: ReaderTheme;
  soundEnabled: boolean;
  soundVolume: number;
  isFullscreen: boolean;
  hiddenInFullscreen: boolean;
  ocrStatusText?: string | null;
  canUndo?: boolean;
  canRedo?: boolean;
  undoLabel?: string | null;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  saveError: string | null;
  onBack: () => void;
  onJumpToPage: (page: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  onToggleMagnifier: () => void;
  onToggleBookmark: () => void;
  onToggleReadAloud?: () => void;
  onOpenSidebar: (tab: 'toc' | 'bookmarks' | 'annotations' | 'meanings' | 'search') => void;
  onUndo?: () => void;
  onRedo?: () => void;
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
  zoom,
  magnifierEnabled,
  isPageBookmarked,
  readAloudOpen = false,
  theme,
  soundEnabled,
  soundVolume,
  isFullscreen,
  hiddenInFullscreen,
  ocrStatusText,
  canUndo = false,
  canRedo = false,
  undoLabel = null,
  saveStatus,
  saveError,
  onBack,
  onJumpToPage,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  onToggleMagnifier,
  onToggleBookmark,
  onToggleReadAloud,
  onOpenSidebar,
  onUndo,
  onRedo,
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
      className={`${
        isFullscreen ? 'fixed inset-x-0 top-0 z-40' : 'sticky top-0 z-30 shrink-0'
      } border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-xs transition-all duration-200 ${
        hiddenInFullscreen ? 'pointer-events-none -translate-y-full opacity-0' : 'translate-y-0 opacity-100'
      }`}
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-4 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Library</span>
          </button>

          <h1 className="max-w-[160px] truncate text-sm font-semibold sm:max-w-[220px]">{title}</h1>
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
            className="w-14 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-center text-xs outline-none focus:border-[var(--accent-primary)]"
          />
          <span className="text-[var(--text-secondary)]">of {totalPages}</span>
          <button
            type="submit"
            className="rounded-md border border-[var(--border-subtle)] px-2 py-1 font-medium hover:bg-[var(--bg-elevated)]"
          >
            Go
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Zoom controls */}
          <div
            className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 text-xs"
            role="group"
            aria-label="Zoom controls"
          >
            <button
              type="button"
              onClick={onZoomOut}
              disabled={zoom <= MIN_ZOOM}
              aria-label="Zoom out"
              title="Zoom out (-)"
              className="rounded-md p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onZoomReset}
              title="Reset zoom (0)"
              className="min-w-[44px] px-1.5 text-center font-medium text-[var(--text-primary)]"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={onZoomIn}
              disabled={zoom >= MAX_ZOOM}
              aria-label="Zoom in"
              title="Zoom in (+)"
              className="rounded-md p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {onUndo && onRedo && (
            <div
              className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5"
              role="group"
              aria-label="Undo and redo"
            >
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                aria-label="Undo"
                title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
                className="rounded-md p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
              >
                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                aria-label="Redo"
                title="Redo (Ctrl+Y)"
                className="rounded-md p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-35"
              >
                <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleMagnifier}
            aria-pressed={magnifierEnabled}
            aria-label="Toggle magnifying lens"
            title="Magnifying lens (M)"
            className={`rounded-lg border p-1.5 transition ${
              magnifierEnabled
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ScanSearch className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onOpenSidebar('search')}
            aria-label="Search inside book"
            title="Search book"
            className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onToggleBookmark}
            aria-pressed={isPageBookmarked}
            aria-label={isPageBookmarked ? 'Remove bookmark for this page' : 'Bookmark this page'}
            title={isPageBookmarked ? 'Remove bookmark' : 'Bookmark this page'}
            className={`rounded-lg border p-1.5 transition ${
              isPageBookmarked
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Bookmark
              className={`h-4 w-4 ${isPageBookmarked ? 'fill-current' : ''}`}
              aria-hidden="true"
            />
          </button>

          {onToggleReadAloud && (
            <button
              type="button"
              onClick={onToggleReadAloud}
              aria-pressed={readAloudOpen}
              aria-label="Read aloud"
              title="Read aloud"
              className={`rounded-lg border p-1.5 transition ${
                readAloudOpen
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                  : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              <AudioLines className="h-4 w-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenSidebar('toc')}
            aria-label="Table of contents and bookmarks"
            title="Contents & Bookmarks"
            className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <ListTree className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onOpenSidebar('annotations')}
            aria-label="Highlights and notes"
            title="Highlights & Notes"
            className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <Highlighter className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onOpenSidebar('meanings')}
            aria-label="Saved meanings"
            title="Saved meanings"
            className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <BookA className="h-4 w-4" aria-hidden="true" />
          </button>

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
              <span className="hidden lg:inline">Day</span>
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
              <span className="hidden lg:inline">Night</span>
            </button>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2 py-1">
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
              className="hidden w-14 accent-[var(--accent-primary)] sm:block"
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

          {ocrStatusText && (
            <span className="rounded-md bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
              {ocrStatusText}
            </span>
          )}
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
              className="inline-flex items-center gap-1 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-2 py-1 text-[11px] font-medium text-[var(--danger-text)]"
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
