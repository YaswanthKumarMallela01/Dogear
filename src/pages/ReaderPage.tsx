import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Loader2, RefreshCw } from 'lucide-react';
import {
  createHighlight,
  createNote,
  deleteHighlight,
  deleteNote,
  fetchBookAnnotations,
  updateHighlightColor,
  updateNote,
} from '../lib/annotationsApi';
import { createPageTurnAudio } from '../lib/audio';
import { deleteBookmark, fetchBookmarks, upsertBookmark } from '../lib/bookmarksApi';
import { captureSelectionFromDocument, type CapturedSelection } from '../lib/coordinates';
import { loadBookPdfBytes, type BookWithProgress } from '../lib/libraryApi';
import { downloadMarkdownFile, formatAnnotationsMarkdown } from '../lib/markdownExport';
import {
  extractPdfOutline,
  getPageAspectRatio,
  openPdfDocument,
  type OutlineNode,
} from '../lib/pdfEngine';
import { fetchBookProgress, saveBookProgress } from '../lib/progressApi';
import { createDefaultUserSettings, fetchUserSettings, saveUserSettings } from '../lib/settingsApi';
import { MIN_ZOOM, stepZoom } from '../lib/zoom';
import type {
  Bookmark,
  Highlight,
  HighlightColor,
  Note,
  ReaderTheme,
  UserSettings,
} from '../types/domain';
import { FlipBookReader, type FlipBookHandle } from '../components/reader/FlipBookReader';
import { MagnifierLens } from '../components/reader/MagnifierLens';
import { ReaderSidebar, type ReaderSidebarTab } from '../components/reader/ReaderSidebar';
import { ReaderToolbar } from '../components/reader/ReaderToolbar';
import { SelectionPopover } from '../components/reader/SelectionPopover';
import { ZoomedSpreadReader } from '../components/reader/ZoomedSpreadReader';

interface ReaderPageProps {
  user: User;
  book: BookWithProgress;
  onBack: (latestPage: number) => void;
}

export function ReaderPage({ user, book, onBack }: ReaderPageProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stageContainerRef = useRef<HTMLElement | null>(null);
  const flipBookRef = useRef<FlipBookHandle | null>(null);
  const audioRef = useRef(createPageTurnAudio());
  const hideTimerRef = useRef<number | null>(null);
  const activePdfRef = useRef<PDFDocumentProxy | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [totalPages, setTotalPages] = useState(book.totalPages);
  const [aspectRatio, setAspectRatio] = useState(0.72);
  const [currentPage, setCurrentPage] = useState(book.progress?.currentPage ?? 1);
  const [settings, setSettings] = useState<UserSettings>(() => createDefaultUserSettings(user.id));

  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [magnifierEnabled, setMagnifierEnabled] = useState(false);
  const [outline, setOutline] = useState<OutlineNode[]>([]);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [capturedSelection, setCapturedSelection] = useState<CapturedSelection | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<ReaderSidebarTab>('toc');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingRetry, setPendingRetry] = useState<(() => Promise<void>) | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [toolbarHidden, setToolbarHidden] = useState(false);

  const currentPageRef = useRef(currentPage);
  const settingsRef = useRef(settings);
  const zoomRef = useRef(zoom);

  useEffect(() => {
    currentPageRef.current = currentPage;
    settingsRef.current = settings;
    zoomRef.current = zoom;
  }, [currentPage, settings, zoom]);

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
      fetchBookmarks(user.id, book.id).catch(() => [] as Bookmark[]),
      fetchBookAnnotations(user.id, book.id).catch(() => ({ highlights: [], notes: [] })),
    ])
      .then(async ([loadedPdf, remoteProgress, remoteSettings, remoteBookmarks, annotations]) => {
        openedDoc = await openPdfDocument(loadedPdf.bytes);
        const [ratio, toc] = await Promise.all([
          getPageAspectRatio(openedDoc, 1),
          extractPdfOutline(openedDoc).catch(() => [] as OutlineNode[]),
        ]);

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
        setOutline(toc);
        setBookmarks(remoteBookmarks);
        setHighlights(annotations.highlights);
        setNotes(annotations.notes);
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

  const highlightsByPage = useMemo(() => {
    const map = new Map<number, Highlight[]>();
    for (const hl of highlights) {
      const list = map.get(hl.pageNumber) ?? [];
      list.push(hl);
      map.set(hl.pageNumber, list);
    }
    return map;
  }, [highlights]);

  const handleRetryLoad = () => {
    setLoadError(null);
    setLoading(true);
    setReloadToken((n) => n + 1);
  };

  const runReliableSave = useCallback(async (action: () => Promise<void>, fallbackMessage: string) => {
    setSaveStatus('saving');
    setSaveError(null);
    try {
      await action();
      setPendingRetry(null);
      setSaveStatus('saved');
    } catch (err: unknown) {
      setSaveStatus('error');
      setSaveError(err instanceof Error ? err.message : fallbackMessage);
      setPendingRetry(() => action);
    }
  }, []);

  const persistProgress = useCallback(
    async (page: number) => {
      await runReliableSave(async () => {
        await saveBookProgress({ userId: user.id, bookId: book.id, currentPage: page });
      }, 'Failed to save progress.');
    },
    [book.id, runReliableSave, user.id],
  );

  useEffect(() => {
    if (loading || !pdfDoc) return;
    const timer = window.setTimeout(() => {
      void persistProgress(currentPage);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [currentPage, loading, pdfDoc, persistProgress]);

  const updateSettings = useCallback(
    async (updater: (prev: UserSettings) => UserSettings) => {
      const nextValue = updater(settingsRef.current);
      settingsRef.current = nextValue;
      setSettings(nextValue);
      await runReliableSave(async () => {
        const saved = await saveUserSettings(nextValue);
        settingsRef.current = saved;
        setSettings(saved);
      }, 'Failed to save settings.');
    },
    [runReliableSave],
  );

  const currentBookmark = useMemo(
    () => bookmarks.find((bm) => bm.pageNumber === currentPage) ?? null,
    [bookmarks, currentPage],
  );

  const handleToggleBookmark = async () => {
    await runReliableSave(async () => {
      if (currentBookmark) {
        await deleteBookmark(user.id, currentBookmark.id);
        setBookmarks((prev) => prev.filter((item) => item.id !== currentBookmark.id));
      } else {
        const created = await upsertBookmark({
          userId: user.id,
          bookId: book.id,
          pageNumber: currentPage,
        });
        setBookmarks((prev) =>
          [...prev.filter((item) => item.id !== created.id), created].sort(
            (a, b) => a.pageNumber - b.pageNumber,
          ),
        );
      }
    }, 'Failed to update bookmark.');
  };

  const handleDeleteBookmark = async (bookmarkId: string) => {
    await runReliableSave(async () => {
      await deleteBookmark(user.id, bookmarkId);
      setBookmarks((prev) => prev.filter((item) => item.id !== bookmarkId));
    }, 'Failed to delete bookmark.');
  };

  // Capture text selection cleanly on mouseup / keyup inside the reading stage.
  useEffect(() => {
    const stageEl = stageContainerRef.current;
    if (!stageEl) return;

    const handleSelectionCheck = () => {
      window.setTimeout(() => {
        const next = captureSelectionFromDocument();
        setCapturedSelection(next);
      }, 10);
    };

    stageEl.addEventListener('mouseup', handleSelectionCheck);
    stageEl.addEventListener('keyup', handleSelectionCheck);
    return () => {
      stageEl.removeEventListener('mouseup', handleSelectionCheck);
      stageEl.removeEventListener('keyup', handleSelectionCheck);
    };
  }, [loading]);

  const handleSaveHighlight = async (color: HighlightColor, noteText?: string) => {
    if (!capturedSelection) return;
    const selectionSnapshot = capturedSelection;

    await runReliableSave(async () => {
      const createdHl = await createHighlight({
        userId: user.id,
        bookId: book.id,
        pageNumber: selectionSnapshot.pageNumber,
        selectedText: selectionSnapshot.selectedText,
        color,
        rects: selectionSnapshot.rects,
      });
      setHighlights((prev) =>
        [...prev, createdHl].sort((a, b) => a.pageNumber - b.pageNumber),
      );

      if (noteText?.trim()) {
        const createdNote = await createNote({
          userId: user.id,
          bookId: book.id,
          highlightId: createdHl.id,
          pageNumber: selectionSnapshot.pageNumber,
          content: noteText.trim(),
        });
        setNotes((prev) =>
          [...prev, createdNote].sort((a, b) => a.pageNumber - b.pageNumber),
        );
      }

      window.getSelection()?.removeAllRanges();
      setCapturedSelection(null);
    }, 'Failed to save highlight.');
  };

  const handleUpdateHighlightColor = async (highlightId: string, color: HighlightColor) => {
    await runReliableSave(async () => {
      const updated = await updateHighlightColor({ userId: user.id, highlightId, color });
      setHighlights((prev) => prev.map((item) => (item.id === highlightId ? updated : item)));
    }, 'Failed to update highlight.');
  };

  const handleDeleteHighlight = async (highlightId: string) => {
    await runReliableSave(async () => {
      await deleteHighlight(user.id, highlightId);
      setHighlights((prev) => prev.filter((item) => item.id !== highlightId));
      setNotes((prev) => prev.filter((item) => item.highlightId !== highlightId));
    }, 'Failed to delete highlight.');
  };

  const handleCreateNote = async (highlightId: string | null, pageNumber: number, content: string) => {
    await runReliableSave(async () => {
      const created = await createNote({
        userId: user.id,
        bookId: book.id,
        highlightId,
        pageNumber,
        content,
      });
      setNotes((prev) => [...prev, created].sort((a, b) => a.pageNumber - b.pageNumber));
    }, 'Failed to save note.');
  };

  const handleUpdateNote = async (noteId: string, content: string) => {
    await runReliableSave(async () => {
      const updated = await updateNote({ userId: user.id, noteId, content });
      setNotes((prev) => prev.map((item) => (item.id === noteId ? updated : item)));
    }, 'Failed to update note.');
  };

  const handleDeleteNote = async (noteId: string) => {
    await runReliableSave(async () => {
      await deleteNote(user.id, noteId);
      setNotes((prev) => prev.filter((item) => item.id !== noteId));
    }, 'Failed to delete note.');
  };

  const handleExportMarkdown = () => {
    const md = formatAnnotationsMarkdown({ book, highlights, notes });
    const safeName =
      book.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'book';
    downloadMarkdownFile(`${safeName}-notes.md`, md);
  };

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
    const stageEl = stageContainerRef.current;
    if (!stageEl) return;

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom((prev) => stepZoom(prev, event.deltaY < 0 ? 1 : -1));
    };

    stageEl.addEventListener('wheel', onWheel, { passive: false });
    return () => stageEl.removeEventListener('wheel', onWheel);
  }, [loading]);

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
        if (zoomRef.current > MIN_ZOOM) {
          const step = window.innerWidth < 900 ? 1 : 2;
          setCurrentPage((prev) => Math.min(totalPages, prev + step));
        } else {
          flipBookRef.current?.flipNext();
        }
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        if (zoomRef.current > MIN_ZOOM) {
          const step = window.innerWidth < 900 ? 1 : 2;
          setCurrentPage((prev) => Math.max(1, prev - step));
        } else {
          flipBookRef.current?.flipPrev();
        }
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        setZoom((prev) => stepZoom(prev, 1));
      } else if (event.key === '-') {
        event.preventDefault();
        setZoom((prev) => stepZoom(prev, -1));
      } else if (event.key === '0') {
        event.preventDefault();
        setZoom(MIN_ZOOM);
      } else if (event.key === 'm' || event.key === 'M') {
        event.preventDefault();
        setMagnifierEnabled((prev) => !prev);
      } else if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        void handleToggleFullscreen();
      } else if (event.key === 'Escape') {
        if (capturedSelection) {
          setCapturedSelection(null);
        } else if (sidebarOpen) {
          setSidebarOpen(false);
        } else if (isFullscreen) {
          if (document.fullscreenElement && document.exitFullscreen) {
            void document.exitFullscreen();
          } else {
            setIsFullscreen(false);
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [capturedSelection, handleToggleFullscreen, isFullscreen, sidebarOpen, totalPages]);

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
        zoom={zoom}
        magnifierEnabled={magnifierEnabled}
        isPageBookmarked={Boolean(currentBookmark)}
        theme={settings.theme}
        soundEnabled={settings.soundEnabled}
        soundVolume={settings.soundVolume}
        isFullscreen={isFullscreen}
        hiddenInFullscreen={isFullscreen && toolbarHidden}
        saveStatus={saveStatus}
        saveError={saveError}
        onBack={handleBack}
        onJumpToPage={setCurrentPage}
        onZoomIn={() => setZoom((prev) => stepZoom(prev, 1))}
        onZoomOut={() => setZoom((prev) => stepZoom(prev, -1))}
        onZoomReset={() => setZoom(MIN_ZOOM)}
        onToggleMagnifier={() => setMagnifierEnabled((prev) => !prev)}
        onToggleBookmark={() => void handleToggleBookmark()}
        onOpenSidebar={(tab) => {
          setSidebarTab(tab);
          setSidebarOpen(true);
        }}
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
        onRetrySave={() => {
          if (pendingRetry) {
            void runReliableSave(pendingRetry, 'Retry failed.');
          } else {
            void persistProgress(currentPageRef.current);
          }
        }}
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
        <main
          ref={stageContainerRef}
          className="relative flex flex-1 flex-col items-center justify-center overflow-hidden"
        >
          {zoom <= MIN_ZOOM ? (
            <FlipBookReader
              ref={flipBookRef}
              pdfDoc={pdfDoc}
              totalPages={totalPages}
              currentPage={currentPage}
              aspectRatio={aspectRatio}
              highlightsByPage={highlightsByPage}
              onPageChange={setCurrentPage}
              onFlipSound={handlePlaySound}
            />
          ) : (
            <ZoomedSpreadReader
              pdfDoc={pdfDoc}
              totalPages={totalPages}
              currentPage={currentPage}
              aspectRatio={aspectRatio}
              zoom={zoom}
              highlightsByPage={highlightsByPage}
              onPageChange={setCurrentPage}
              onFlipSound={handlePlaySound}
            />
          )}

          <MagnifierLens
            enabled={magnifierEnabled}
            pdfDoc={pdfDoc}
            containerRef={stageContainerRef}
          />

          {capturedSelection && (
            <SelectionPopover
              selection={capturedSelection}
              onSaveHighlight={handleSaveHighlight}
              onDismiss={() => setCapturedSelection(null)}
            />
          )}
        </main>
      )}

      <ReaderSidebar
        open={sidebarOpen}
        activeTab={sidebarTab}
        outline={outline}
        bookmarks={bookmarks}
        highlights={highlights}
        notes={notes}
        currentPage={currentPage}
        onTabChange={setSidebarTab}
        onClose={() => setSidebarOpen(false)}
        onJumpToPage={(page) => {
          setCurrentPage(page);
          setSidebarOpen(false);
        }}
        onDeleteBookmark={(id) => void handleDeleteBookmark(id)}
        onUpdateHighlightColor={handleUpdateHighlightColor}
        onDeleteHighlight={handleDeleteHighlight}
        onCreateNote={handleCreateNote}
        onUpdateNote={handleUpdateNote}
        onDeleteNote={handleDeleteNote}
        onExportMarkdown={handleExportMarkdown}
      />
    </div>
  );
}
