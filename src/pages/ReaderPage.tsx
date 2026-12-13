import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Loader2, RefreshCw } from 'lucide-react';
import { createPageTurnAudio } from '../lib/audio';
import { loadBookPdfBytes, type BookWithProgress } from '../lib/libraryApi';
import { getPageAspectRatio, openPdfDocument } from '../lib/pdfEngine';
import { fetchBookProgress, saveBookProgress } from '../lib/progressApi';
import { createDefaultUserSettings, fetchUserSettings, saveUserSettings } from '../lib/settingsApi';
import type { ReaderTheme, UserSettings } from '../types/domain';
import { FlipBookReader, type FlipBookHandle } from '../components/reader/FlipBookReader';
import { ReaderToolbar } from '../components/reader/ReaderToolbar';

interface ReaderPageProps {
  user: User;
  book: BookWithProgress;
  onBack: (latestPage: number) => void;
}

export function ReaderPage({ user, book, onBack }: ReaderPageProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const flipBookRef = useRef<FlipBookHandle | null>(null);
  const audioRef = useRef(createPageTurnAudio());
  const hideTimerRef = useRef<number | null>(null);
  const activePdfRef = useRef<PDFDocumentProxy | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [totalPages, setTotalPages] = useState(book.totalPages);
  const [aspectRatio, setAspectRatio] = useState(0.72);
  const [currentPage, setCurrentPage] = useState(book.progress?.currentPage ?? 1);
  const [settings, setSettings] = useState<UserSettings>(() => createDefaultUserSettings(user.id));

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [toolbarHidden, setToolbarHidden] = useState(false);

  const currentPageRef = useRef(currentPage);
  const settingsRef = useRef(settings);

  useEffect(() => {
    currentPageRef.current = currentPage;
    settingsRef.current = settings;
  }, [currentPage, settings]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
  }, [settings.theme]);

  useEffect(() => {
    let active = true;
    let openedDoc: PDFDocumentProxy | null = null;

    Promise.all([
      loadBookPdfBytes({ userId: user.id, book }),
      fetchBookProgress(user.id, book.id).catch(() => null),
      fetchUserSettings(user.id).catch(() => createDefaultUserSettings(user.id)),
    ])
      .then(async ([loadedPdf, remoteProgress, remoteSettings]) => {
        openedDoc = await openPdfDocument(loadedPdf.bytes);
        const ratio = await getPageAspectRatio(openedDoc, 1);

        if (!active) {
          await openedDoc.destroy();
          return;
        }

        const resumePage = Math.min(
          Math.max(1, remoteProgress?.currentPage ?? book.progress?.currentPage ?? 1),
          openedDoc.numPages,
        );

        if (activePdfRef.current && activePdfRef.current !== openedDoc) {
          void activePdfRef.current.destroy();
        }
        activePdfRef.current = openedDoc;

        setPdfDoc(openedDoc);
        setTotalPages(openedDoc.numPages);
        setAspectRatio(ratio);
        setCurrentPage(resumePage);
        setSettings(remoteSettings);
        setLoadError(null);
        setLoading(false);
      })
      .catch(async (err: unknown) => {
        if (openedDoc) {
          await openedDoc.destroy();
        }
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Unable to open this PDF.');
        setLoading(false);
      });

    return () => {
      active = false;
      if (activePdfRef.current) {
        void activePdfRef.current.destroy();
        activePdfRef.current = null;
      }
    };
  }, [book, reloadToken, user.id]);

  const handleRetryLoad = () => {
    setLoadError(null);
    setLoading(true);
    setReloadToken((n) => n + 1);
  };

  const persistProgress = useCallback(
    async (page: number) => {
      setSaveStatus('saving');
      setSaveError(null);
      try {
        await saveBookProgress({ userId: user.id, bookId: book.id, currentPage: page });
        setSaveStatus('saved');
      } catch (err: unknown) {
        setSaveStatus('error');
        setSaveError(err instanceof Error ? err.message : 'Failed to save progress.');
      }
    },
    [book.id, user.id],
  );

  useEffect(() => {
    if (loading || !pdfDoc) return;
    const timer = window.setTimeout(() => {
      void persistProgress(currentPage);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [currentPage, loading, pdfDoc, persistProgress]);

  const updateSettings = useCallback(async (updater: (prev: UserSettings) => UserSettings) => {
    const nextValue = updater(settingsRef.current);
    settingsRef.current = nextValue;
    setSettings(nextValue);
    setSaveStatus('saving');
    setSaveError(null);
    try {
      const saved = await saveUserSettings(nextValue);
      settingsRef.current = saved;
      setSettings(saved);
      setSaveStatus('saved');
    } catch (err: unknown) {
      setSaveStatus('error');
      setSaveError(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    const el = rootRef.current;
    try {
      if (!document.fullscreenElement && el?.requestFullscreen) {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      } else {
        setIsFullscreen((prev) => !prev);
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active) {
        setToolbarHidden(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!isFullscreen) {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
      return;
    }

    const scheduleHide = () => {
      setToolbarHidden(false);
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
      hideTimerRef.current = window.setTimeout(() => {
        setToolbarHidden(true);
      }, 2200);
    };

    scheduleHide();
    window.addEventListener('mousemove', scheduleHide);
    window.addEventListener('keydown', scheduleHide);

    return () => {
      window.removeEventListener('mousemove', scheduleHide);
      window.removeEventListener('keydown', scheduleHide);
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, [isFullscreen]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        flipBookRef.current?.flipNext();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        flipBookRef.current?.flipPrev();
      } else if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        void handleToggleFullscreen();
      } else if (event.key === 'Escape' && isFullscreen) {
        if (document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen();
        } else {
          setIsFullscreen(false);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleToggleFullscreen, isFullscreen]);

  const handlePlaySound = useCallback(() => {
    audioRef.current.play(settings.soundEnabled, settings.soundVolume);
  }, [settings.soundEnabled, settings.soundVolume]);

  const handleBack = () => {
    void persistProgress(currentPageRef.current);
    onBack(currentPageRef.current);
  };

  return (
    <div
      ref={rootRef}
      className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      <ReaderToolbar
        title={book.title}
        currentPage={currentPage}
        totalPages={totalPages}
        theme={settings.theme}
        soundEnabled={settings.soundEnabled}
        soundVolume={settings.soundVolume}
        isFullscreen={isFullscreen}
        hiddenInFullscreen={isFullscreen && toolbarHidden}
        saveStatus={saveStatus}
        saveError={saveError}
        onBack={handleBack}
        onJumpToPage={setCurrentPage}
        onThemeChange={(theme: ReaderTheme) => void updateSettings((prev) => ({ ...prev, theme }))}
        onToggleSound={() =>
          void updateSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
        }
        onVolumeChange={(volume) =>
          void updateSettings((prev) => ({
            ...prev,
            soundEnabled: volume > 0,
            soundVolume: volume,
          }))
        }
        onToggleFullscreen={() => void handleToggleFullscreen()}
        onRetrySave={() => void persistProgress(currentPageRef.current)}
      />

      {loading ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-[var(--text-secondary)]">
          <Loader2 className="h-8 w-8 animate-spin text-[var(--accent-primary)]" />
          <p className="mt-3 text-sm">Opening {book.title}...</p>
        </div>
      ) : loadError || !pdfDoc ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <p className="max-w-md text-sm text-red-700">{loadError ?? 'Could not open PDF.'}</p>
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              onClick={handleRetryLoad}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry
            </button>
            <button
              type="button"
              onClick={handleBack}
              className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium"
            >
              Back to library
            </button>
          </div>
        </div>
      ) : (
        <main className="flex flex-1 flex-col items-center justify-center overflow-hidden">
          <FlipBookReader
            ref={flipBookRef}
            pdfDoc={pdfDoc}
            totalPages={totalPages}
            currentPage={currentPage}
            aspectRatio={aspectRatio}
            onPageChange={setCurrentPage}
            onFlipSound={handlePlaySound}
          />
        </main>
      )}
    </div>
  );
}
