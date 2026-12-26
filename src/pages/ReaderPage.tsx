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
import {
  buildBookTextIndex,
  MIN_USABLE_TEXT_CHARS,
  searchIndexedBook,
  type IndexedBookPage,
} from '../lib/bookSearch';
import { captureSelectionFromDocument, type CapturedSelection } from '../lib/coordinates';
import {
  deleteWordDefinition,
  fetchBookWordDefinitions,
  findHoveredDefinition,
  lookupWordDefinition,
  saveWordDefinition,
} from '../lib/dictionaryApi';
import { loadBookPdfBytes, type BookWithProgress } from '../lib/libraryApi';
import { downloadMarkdownFile, formatAnnotationsMarkdown } from '../lib/markdownExport';
import {
  getOcrTargetPages,
  recognizePdfPageWithOcr,
  terminateOcrWorker,
} from '../lib/ocrWorker';
import { fetchBookPageTexts, savePageText } from '../lib/pageTextApi';
import {
  extractPdfOutline,
  getPageAspectRatio,
  openPdfDocument,
  type OutlineNode,
} from '../lib/pdfEngine';
import { fetchBookProgress, saveBookProgress } from '../lib/progressApi';
import { createDefaultUserSettings, fetchUserSettings, saveUserSettings } from '../lib/settingsApi';
import { applyTheme } from '../lib/theme';
import { MIN_ZOOM, stepZoom } from '../lib/zoom';
import type {
  Bookmark,
  Highlight,
  HighlightColor,
  Note,
  PageText,
  ReaderTheme,
  UserSettings,
  WordDefinition,
} from '../types/domain';
import { BookCompletedModal } from '../components/reader/BookCompletedModal';
import { FlipBookReader, type FlipBookHandle } from '../components/reader/FlipBookReader';
import { MagnifierLens } from '../components/reader/MagnifierLens';
import { ReadAloudBar } from '../components/reader/ReadAloudBar';
import { ReaderSidebar, type ReaderSidebarTab } from '../components/reader/ReaderSidebar';
import { ReaderToolbar } from '../components/reader/ReaderToolbar';
import { SelectionPopover } from '../components/reader/SelectionPopover';
import { WordDefinitionTooltip } from '../components/reader/WordDefinitionTooltip';
import { ZoomedSpreadReader } from '../components/reader/ZoomedSpreadReader';
import { useReadAloud } from '../hooks/useReadAloud';
import { useReadingTracker } from '../hooks/useReadingTracker';
import { useAnnotationHistory } from '../hooks/useAnnotationHistory';
import { estimateReadingTimeLeft, formatDurationShort } from '../lib/habitStats';
import { fetchReadingSessions } from '../lib/sessionsApi';
import type { ReadingSession } from '../types/domain';

interface ReaderPageProps {
  user: User;
  book: BookWithProgress;
  onThemeSync?: (theme: ReaderTheme) => void;
  onBack: (latestPage: number) => void;
}

export function ReaderPage({ user, book, onThemeSync, onBack }: ReaderPageProps) {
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
  const [wordDefinitions, setWordDefinitions] = useState<WordDefinition[]>([]);
  const [hoveredDefinition, setHoveredDefinition] = useState<{
    definition: WordDefinition;
    anchorX: number;
    anchorY: number;
  } | null>(null);
  const tooltipHideTimerRef = useRef<number | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [sessions, setSessions] = useState<ReadingSession[]>([]);
  const [pageTexts, setPageTexts] = useState<Map<number, PageText>>(() => new Map());
  const [bookTextIndex, setBookTextIndex] = useState<Map<number, IndexedBookPage>>(
    () => new Map(),
  );
  const [indexingSearch, setIndexingSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [ocrActivePage, setOcrActivePage] = useState<number | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);

  const [capturedSelection, setCapturedSelection] = useState<CapturedSelection | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<ReaderSidebarTab>('toc');
  const [readAloudOpen, setReadAloudOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingRetry, setPendingRetry] = useState<(() => Promise<void>) | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [toolbarHidden, setToolbarHidden] = useState(false);
  const [showCompletedModal, setShowCompletedModal] = useState(false);

  const currentPageRef = useRef(currentPage);
  const prevPageRef = useRef<number | null>(null);
  const celebratedBookRef = useRef(false);
  const settingsRef = useRef(settings);
  const zoomRef = useRef(zoom);
  const pageTextsRef = useRef(pageTexts);
  const bookTextIndexRef = useRef(bookTextIndex);
  const highlightsRef = useRef(highlights);
  const notesRef = useRef(notes);
  const bookmarksRef = useRef(bookmarks);

  const history = useAnnotationHistory();

  useEffect(() => {
    audioRef.current.preload();
  }, []);

  useEffect(() => {
    currentPageRef.current = currentPage;
    settingsRef.current = settings;
    zoomRef.current = zoom;
    pageTextsRef.current = pageTexts;
    bookTextIndexRef.current = bookTextIndex;
    highlightsRef.current = highlights;
    notesRef.current = notes;
    bookmarksRef.current = bookmarks;
  }, [bookTextIndex, bookmarks, currentPage, highlights, notes, pageTexts, settings, zoom]);

  useEffect(() => {
    applyTheme(settings.theme);
    onThemeSync?.(settings.theme);
  }, [onThemeSync, settings.theme]);

  useEffect(() => {
    let active = true;
    let openedDoc: PDFDocumentProxy | null = null;

    Promise.all([
      loadBookPdfBytes({ userId: user.id, book }),
      fetchBookProgress(user.id, book.id).catch(() => null),
      fetchUserSettings(user.id).catch(() => createDefaultUserSettings(user.id)),
      fetchBookmarks(user.id, book.id).catch(() => [] as Bookmark[]),
      fetchBookAnnotations(user.id, book.id).catch(() => ({ highlights: [], notes: [] })),
      fetchBookWordDefinitions(user.id, book.id).catch(() => [] as WordDefinition[]),
      fetchBookPageTexts(user.id, book.id).catch(() => new Map<number, PageText>()),
      fetchReadingSessions(user.id).catch(() => [] as ReadingSession[]),
    ])
      .then(
        async ([
          loadedPdf,
          remoteProgress,
          remoteSettings,
          remoteBookmarks,
          annotations,
          remoteWordDefinitions,
          remotePageTexts,
          remoteSessions,
        ]) => {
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
          setWordDefinitions(remoteWordDefinitions);
          setNotes(annotations.notes);
          setPageTexts(remotePageTexts);
          setSessions(remoteSessions);
          prevPageRef.current = resumePage;
          celebratedBookRef.current = false;
          setCurrentPage(resumePage);
          setSettings(remoteSettings);
          setLoadError(null);
          setLoading(false);
        },
      )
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
      void terminateOcrWorker();
      if (activePdfRef.current) {
        void activePdfRef.current.destroy();
        activePdfRef.current = null;
      }
    };
  }, [book, reloadToken, user.id]);

  // Build search index across PDF text layers + cached OCR pages in idle slices.
  useEffect(() => {
    if (!pdfDoc) return;
    const controller = new AbortController();

    Promise.resolve()
      .then(() => {
        if (!controller.signal.aborted) {
          setIndexingSearch(true);
        }
        return buildBookTextIndex({
          pdfDoc,
          cachedPageTexts: pageTextsRef.current,
          signal: controller.signal,
        });
      })
      .then((built) => {
        if (controller.signal.aborted) return;
        setBookTextIndex(built);
        setIndexingSearch(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setIndexingSearch(false);
        }
      });

    return () => controller.abort();
  }, [pdfDoc]);

  // Rolling non-blocking OCR queue for current + next 2 pages when a page lacks usable text.
  useEffect(() => {
    if (!pdfDoc || loading) return;
    let cancelled = false;
    const targets = getOcrTargetPages(currentPage, totalPages, 2);

    const processQueue = async () => {
      for (const pageNum of targets) {
        if (cancelled) return;
        if (pageTextsRef.current.has(pageNum)) continue;

        const indexed = bookTextIndexRef.current.get(pageNum);
        if (indexed && indexed.source === 'pdf') continue;

        // Check native PDF text quickly before invoking Tesseract.
        try {
          const page = await pdfDoc.getPage(pageNum);
          const textContent = await page.getTextContent();
          page.cleanup();
          const nativeText = textContent.items
            .map((item) => ('str' in item ? item.str : ''))
            .join(' ')
            .replace(/\s+/g, ' ')
            .trim();

          if (nativeText.length >= MIN_USABLE_TEXT_CHARS) {
            setBookTextIndex((prev) => {
              const next = new Map(prev);
              next.set(pageNum, { pageNumber: pageNum, text: nativeText, source: 'pdf' });
              return next;
            });
            continue;
          }
        } catch {
          // Proceed with OCR attempt if text check fails.
        }

        if (cancelled) return;
        setOcrActivePage(pageNum);
        setOcrError(null);

        try {
          const ocr = await recognizePdfPageWithOcr(pdfDoc, pageNum);
          if (cancelled) return;

          const saved = await savePageText({
            userId: user.id,
            bookId: book.id,
            pageNumber: pageNum,
            text: ocr.text,
            words: ocr.words,
            source: 'ocr',
          });

          setPageTexts((prev) => {
            const next = new Map(prev);
            next.set(pageNum, saved);
            return next;
          });
          setBookTextIndex((prev) => {
            const next = new Map(prev);
            next.set(pageNum, { pageNumber: pageNum, text: saved.text, source: 'ocr' });
            return next;
          });
        } catch (err: unknown) {
          if (!cancelled) {
            setOcrError(err instanceof Error ? err.message : 'OCR failed on scanned page.');
          }
        }
      }

      if (!cancelled) {
        setOcrActivePage(null);
      }
    };

    void processQueue();

    return () => {
      cancelled = true;
    };
  }, [book.id, currentPage, loading, pdfDoc, totalPages, user.id]);

  const highlightsByPage = useMemo(() => {
    const map = new Map<number, Highlight[]>();
    for (const hl of highlights) {
      const list = map.get(hl.pageNumber) ?? [];
      list.push(hl);
      map.set(hl.pageNumber, list);
    }
    return map;
  }, [highlights]);

  const wordDefinitionsByPage = useMemo(() => {
    const map = new Map<number, WordDefinition[]>();
    for (const def of wordDefinitions) {
      const list = map.get(def.pageNumber) ?? [];
      list.push(def);
      map.set(def.pageNumber, list);
    }
    return map;
  }, [wordDefinitions]);

  const clearTooltipHideTimer = useCallback(() => {
    if (tooltipHideTimerRef.current !== null) {
      window.clearTimeout(tooltipHideTimerRef.current);
      tooltipHideTimerRef.current = null;
    }
  }, []);

  const scheduleTooltipHide = useCallback(() => {
    clearTooltipHideTimer();
    tooltipHideTimerRef.current = window.setTimeout(() => {
      setHoveredDefinition(null);
    }, 180);
  }, [clearTooltipHideTimer]);

  useEffect(() => {
    const stageEl = stageContainerRef.current;
    if (!stageEl || loading || wordDefinitions.length === 0) {
      return;
    }

    const handleMouseMove = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-word-tooltip="true"]')) {
        clearTooltipHideTimer();
        return;
      }
      if (target?.closest('[data-selection-popover="true"]') || magnifierEnabled) {
        scheduleTooltipHide();
        return;
      }
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && selection.toString().trim().length > 0) {
        scheduleTooltipHide();
        return;
      }

      const pageEl = target?.closest<HTMLElement>('[data-page-number]');
      if (!pageEl) {
        scheduleTooltipHide();
        return;
      }

      const pageNumber = Number.parseInt(pageEl.dataset.pageNumber ?? '', 10);
      const defsOnPage = wordDefinitionsByPage.get(pageNumber);
      if (!defsOnPage || defsOnPage.length === 0) {
        scheduleTooltipHide();
        return;
      }

      const rect = pageEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        return;
      }
      const normX = (event.clientX - rect.left) / rect.width;
      const normY = (event.clientY - rect.top) / rect.height;
      const match = findHoveredDefinition(defsOnPage, normX, normY);
      if (!match) {
        scheduleTooltipHide();
        return;
      }

      clearTooltipHideTimer();
      const firstRect = match.rects[0];
      const anchorX = firstRect
        ? rect.left + (firstRect.x + firstRect.width / 2) * rect.width
        : event.clientX;
      const anchorY = firstRect ? rect.top + firstRect.y * rect.height : event.clientY;
      setHoveredDefinition({ definition: match, anchorX, anchorY });
    };

    const handleMouseLeave = () => {
      scheduleTooltipHide();
    };

    stageEl.addEventListener('mousemove', handleMouseMove);
    stageEl.addEventListener('mouseleave', handleMouseLeave);
    return () => {
      stageEl.removeEventListener('mousemove', handleMouseMove);
      stageEl.removeEventListener('mouseleave', handleMouseLeave);
      clearTooltipHideTimer();
    };
  }, [clearTooltipHideTimer, loading, magnifierEnabled, scheduleTooltipHide, wordDefinitions.length, wordDefinitionsByPage]);

  const handleLookupWordDefinition = async (selection: CapturedSelection): Promise<WordDefinition> => {
    const lookup = await lookupWordDefinition(selection.selectedText);
    const saved = await saveWordDefinition({
      userId: user.id,
      bookId: book.id,
      pageNumber: selection.pageNumber,
      lookup,
      rects: selection.rects,
    });
    setWordDefinitions((prev) => [...prev, saved]);
    return saved;
  };

  const handleRemoveWordDefinition = (definitionId: string) => {
    setHoveredDefinition((prev) => (prev?.definition.id === definitionId ? null : prev));
    setWordDefinitions((prev) => prev.filter((item) => item.id !== definitionId));
    void deleteWordDefinition(user.id, book.id, definitionId);
  };

  const searchResult = useMemo(
    () => searchIndexedBook(bookTextIndex, totalPages, searchQuery),
    [bookTextIndex, searchQuery, totalPages],
  );

  const ocrStatusText = useMemo(() => {
    if (ocrActivePage !== null) {
      return `OCR: scanning page ${ocrActivePage}...`;
    }
    if (ocrError) {
      return `OCR error: ${ocrError}`;
    }
    if (pageTexts.has(currentPage)) {
      return 'OCR cached';
    }
    return null;
  }, [currentPage, ocrActivePage, ocrError, pageTexts]);

  const handleRetryLoad = () => {
    setLoadError(null);
    setLoading(true);
    setReloadToken((n) => n + 1);
  };

  const runReliableSave = useCallback(
    async (
      action: () => Promise<void>,
      fallbackMessage: string,
      options?: { isBackground?: boolean },
    ) => {
      if (options?.isBackground) {
        setSaveStatus((prev) => (prev === 'error' ? 'error' : 'saving'));
      } else {
        setSaveStatus('saving');
        setSaveError(null);
      }
      try {
        await action();
        if (!options?.isBackground) {
          setPendingRetry(null);
          setSaveError(null);
          setSaveStatus('saved');
        } else {
          setSaveStatus((prev) => (prev === 'error' ? 'error' : 'saved'));
        }
      } catch (err: unknown) {
        setSaveStatus('error');
        setSaveError(err instanceof Error ? err.message : fallbackMessage);
        setPendingRetry(() => action);
      }
    },
    [],
  );

  const persistProgress = useCallback(
    async (page: number) => {
      await runReliableSave(
        async () => {
          await saveBookProgress({ userId: user.id, bookId: book.id, currentPage: page });
        },
        'Failed to save progress.',
        { isBackground: true },
      );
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

  // Trigger a tasteful celebration once when the reader turns onto the final page/spread.
  useEffect(() => {
    if (loading || !pdfDoc || totalPages <= 1) return;
    const isTwoPageDesktop = typeof window !== 'undefined' && window.innerWidth >= 900;
    const completionThreshold =
      isTwoPageDesktop && totalPages % 2 === 0 ? totalPages - 1 : totalPages;
    const prev = prevPageRef.current;
    prevPageRef.current = currentPage;

    if (
      prev !== null &&
      prev < completionThreshold &&
      currentPage >= completionThreshold &&
      !celebratedBookRef.current
    ) {
      celebratedBookRef.current = true;
      const timer = window.setTimeout(() => {
        setShowCompletedModal(true);
      }, 420);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [currentPage, loading, pdfDoc, totalPages]);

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
    const existing = currentBookmark;
    await runReliableSave(async () => {
      if (existing) {
        let currentId = existing.id;
        await deleteBookmark(user.id, currentId);
        setBookmarks((prev) => prev.filter((item) => item.id !== currentId));

        history.recordCommand({
          label: `Remove bookmark (p.${existing.pageNumber})`,
          undo: async () => {
            await runReliableSave(async () => {
              const restored = await upsertBookmark({
                userId: user.id,
                bookId: book.id,
                pageNumber: existing.pageNumber,
                label: existing.label,
              });
              currentId = restored.id;
              setBookmarks((prev) =>
                [...prev.filter((item) => item.id !== restored.id), restored].sort(
                  (a, b) => a.pageNumber - b.pageNumber,
                ),
              );
            }, 'Failed to undo bookmark removal.');
          },
          redo: async () => {
            await runReliableSave(async () => {
              await deleteBookmark(user.id, currentId);
              setBookmarks((prev) => prev.filter((item) => item.id !== currentId));
            }, 'Failed to redo bookmark removal.');
          },
        });
      } else {
        const created = await upsertBookmark({
          userId: user.id,
          bookId: book.id,
          pageNumber: currentPage,
        });
        let currentId = created.id;
        const pageNum = created.pageNumber;
        const label = created.label;
        setBookmarks((prev) =>
          [...prev.filter((item) => item.id !== created.id), created].sort(
            (a, b) => a.pageNumber - b.pageNumber,
          ),
        );

        history.recordCommand({
          label: `Add bookmark (p.${pageNum})`,
          undo: async () => {
            await runReliableSave(async () => {
              await deleteBookmark(user.id, currentId);
              setBookmarks((prev) => prev.filter((item) => item.id !== currentId));
            }, 'Failed to undo bookmark.');
          },
          redo: async () => {
            await runReliableSave(async () => {
              const restored = await upsertBookmark({
                userId: user.id,
                bookId: book.id,
                pageNumber: pageNum,
                label,
              });
              currentId = restored.id;
              setBookmarks((prev) =>
                [...prev.filter((item) => item.id !== restored.id), restored].sort(
                  (a, b) => a.pageNumber - b.pageNumber,
                ),
              );
            }, 'Failed to redo bookmark.');
          },
        });
      }
    }, 'Failed to update bookmark.');
  };

  const handleDeleteBookmark = async (bookmarkId: string) => {
    const target = bookmarksRef.current.find((b) => b.id === bookmarkId);
    await runReliableSave(async () => {
      let currentId = bookmarkId;
      await deleteBookmark(user.id, currentId);
      setBookmarks((prev) => prev.filter((item) => item.id !== currentId));

      if (target) {
        history.recordCommand({
          label: `Delete bookmark (p.${target.pageNumber})`,
          undo: async () => {
            await runReliableSave(async () => {
              const restored = await upsertBookmark({
                userId: user.id,
                bookId: book.id,
                pageNumber: target.pageNumber,
                label: target.label,
              });
              currentId = restored.id;
              setBookmarks((prev) =>
                [...prev.filter((item) => item.id !== restored.id), restored].sort(
                  (a, b) => a.pageNumber - b.pageNumber,
                ),
              );
            }, 'Failed to undo bookmark deletion.');
          },
          redo: async () => {
            await runReliableSave(async () => {
              await deleteBookmark(user.id, currentId);
              setBookmarks((prev) => prev.filter((item) => item.id !== currentId));
            }, 'Failed to redo bookmark deletion.');
          },
        });
      }
    }, 'Failed to delete bookmark.');
  };

  useEffect(() => {
    const stageEl = stageContainerRef.current;
    if (!stageEl) return;

    const handleSelectionCheck = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-selection-popover="true"]')) {
        return;
      }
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
    const trimmedNote = noteText?.trim() ?? '';

    await runReliableSave(async () => {
      const createdHl = await createHighlight({
        userId: user.id,
        bookId: book.id,
        pageNumber: selectionSnapshot.pageNumber,
        selectedText: selectionSnapshot.selectedText,
        color,
        rects: selectionSnapshot.rects,
      });
      let currentHighlightId = createdHl.id;
      setHighlights((prev) =>
        [...prev, createdHl].sort((a, b) => a.pageNumber - b.pageNumber),
      );

      if (trimmedNote) {
        const createdNote = await createNote({
          userId: user.id,
          bookId: book.id,
          highlightId: createdHl.id,
          pageNumber: selectionSnapshot.pageNumber,
          content: trimmedNote,
        });
        setNotes((prev) =>
          [...prev, createdNote].sort((a, b) => a.pageNumber - b.pageNumber),
        );
      }

      window.getSelection()?.removeAllRanges();
      setCapturedSelection(null);

      history.recordCommand({
        label: `Highlight (p.${selectionSnapshot.pageNumber})`,
        undo: async () => {
          await runReliableSave(async () => {
            await deleteHighlight(user.id, currentHighlightId);
            setHighlights((prev) => prev.filter((item) => item.id !== currentHighlightId));
            setNotes((prev) => prev.filter((item) => item.highlightId !== currentHighlightId));
          }, 'Failed to undo highlight.');
        },
        redo: async () => {
          await runReliableSave(async () => {
            const recreatedHl = await createHighlight({
              userId: user.id,
              bookId: book.id,
              pageNumber: selectionSnapshot.pageNumber,
              selectedText: selectionSnapshot.selectedText,
              color,
              rects: selectionSnapshot.rects,
            });
            currentHighlightId = recreatedHl.id;
            setHighlights((prev) =>
              [...prev, recreatedHl].sort((a, b) => a.pageNumber - b.pageNumber),
            );
            if (trimmedNote) {
              const recreatedNote = await createNote({
                userId: user.id,
                bookId: book.id,
                highlightId: recreatedHl.id,
                pageNumber: selectionSnapshot.pageNumber,
                content: trimmedNote,
              });
              setNotes((prev) =>
                [...prev, recreatedNote].sort((a, b) => a.pageNumber - b.pageNumber),
              );
            }
          }, 'Failed to redo highlight.');
        },
      });
    }, 'Failed to save highlight.');
  };

  const handleUpdateHighlightColor = async (highlightId: string, color: HighlightColor) => {
    const existing = highlightsRef.current.find((h) => h.id === highlightId);
    const prevColor = existing?.color;
    await runReliableSave(async () => {
      const updated = await updateHighlightColor({ userId: user.id, highlightId, color });
      setHighlights((prev) => prev.map((item) => (item.id === highlightId ? updated : item)));

      if (prevColor && prevColor !== color) {
        history.recordCommand({
          label: 'Change highlight color',
          undo: async () => {
            await runReliableSave(async () => {
              const reverted = await updateHighlightColor({
                userId: user.id,
                highlightId,
                color: prevColor,
              });
              setHighlights((prev) =>
                prev.map((item) => (item.id === highlightId ? reverted : item)),
              );
            }, 'Failed to undo highlight color.');
          },
          redo: async () => {
            await runReliableSave(async () => {
              const reapplied = await updateHighlightColor({
                userId: user.id,
                highlightId,
                color,
              });
              setHighlights((prev) =>
                prev.map((item) => (item.id === highlightId ? reapplied : item)),
              );
            }, 'Failed to redo highlight color.');
          },
        });
      }
    }, 'Failed to update highlight.');
  };

  const handleDeleteHighlight = async (highlightId: string) => {
    const targetHl = highlightsRef.current.find((h) => h.id === highlightId);
    const attachedNotes = notesRef.current.filter((n) => n.highlightId === highlightId);

    await runReliableSave(async () => {
      let currentHighlightId = highlightId;
      await deleteHighlight(user.id, currentHighlightId);
      setHighlights((prev) => prev.filter((item) => item.id !== currentHighlightId));
      setNotes((prev) => prev.filter((item) => item.highlightId !== currentHighlightId));

      if (targetHl) {
        history.recordCommand({
          label: `Delete highlight (p.${targetHl.pageNumber})`,
          undo: async () => {
            await runReliableSave(async () => {
              const restoredHl = await createHighlight({
                userId: user.id,
                bookId: book.id,
                pageNumber: targetHl.pageNumber,
                selectedText: targetHl.selectedText,
                color: targetHl.color,
                rects: targetHl.rects,
              });
              currentHighlightId = restoredHl.id;
              setHighlights((prev) =>
                [...prev, restoredHl].sort((a, b) => a.pageNumber - b.pageNumber),
              );

              for (const n of attachedNotes) {
                const restoredNote = await createNote({
                  userId: user.id,
                  bookId: book.id,
                  highlightId: restoredHl.id,
                  pageNumber: n.pageNumber,
                  content: n.content,
                });
                setNotes((prev) =>
                  [...prev, restoredNote].sort((a, b) => a.pageNumber - b.pageNumber),
                );
              }
            }, 'Failed to undo highlight deletion.');
          },
          redo: async () => {
            await runReliableSave(async () => {
              await deleteHighlight(user.id, currentHighlightId);
              setHighlights((prev) => prev.filter((item) => item.id !== currentHighlightId));
              setNotes((prev) => prev.filter((item) => item.highlightId !== currentHighlightId));
            }, 'Failed to redo highlight deletion.');
          },
        });
      }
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
      let currentNoteId = created.id;
      setNotes((prev) => [...prev, created].sort((a, b) => a.pageNumber - b.pageNumber));

      history.recordCommand({
        label: `Add note (p.${pageNumber})`,
        undo: async () => {
          await runReliableSave(async () => {
            await deleteNote(user.id, currentNoteId);
            setNotes((prev) => prev.filter((item) => item.id !== currentNoteId));
          }, 'Failed to undo note.');
        },
        redo: async () => {
          await runReliableSave(async () => {
            const recreated = await createNote({
              userId: user.id,
              bookId: book.id,
              highlightId,
              pageNumber,
              content,
            });
            currentNoteId = recreated.id;
            setNotes((prev) => [...prev, recreated].sort((a, b) => a.pageNumber - b.pageNumber));
          }, 'Failed to redo note.');
        },
      });
    }, 'Failed to save note.');
  };

  const handleUpdateNote = async (noteId: string, content: string) => {
    const existing = notesRef.current.find((n) => n.id === noteId);
    const prevContent = existing?.content;
    await runReliableSave(async () => {
      const updated = await updateNote({ userId: user.id, noteId, content });
      setNotes((prev) => prev.map((item) => (item.id === noteId ? updated : item)));

      if (prevContent !== undefined && prevContent !== content) {
        history.recordCommand({
          label: 'Edit note',
          undo: async () => {
            await runReliableSave(async () => {
              const reverted = await updateNote({ userId: user.id, noteId, content: prevContent });
              setNotes((prev) => prev.map((item) => (item.id === noteId ? reverted : item)));
            }, 'Failed to undo note edit.');
          },
          redo: async () => {
            await runReliableSave(async () => {
              const reapplied = await updateNote({ userId: user.id, noteId, content });
              setNotes((prev) => prev.map((item) => (item.id === noteId ? reapplied : item)));
            }, 'Failed to redo note edit.');
          },
        });
      }
    }, 'Failed to update note.');
  };

  const handleDeleteNote = async (noteId: string) => {
    const target = notesRef.current.find((n) => n.id === noteId);
    await runReliableSave(async () => {
      let currentNoteId = noteId;
      await deleteNote(user.id, currentNoteId);
      setNotes((prev) => prev.filter((item) => item.id !== currentNoteId));

      if (target) {
        history.recordCommand({
          label: `Delete note (p.${target.pageNumber})`,
          undo: async () => {
            await runReliableSave(async () => {
              const restored = await createNote({
                userId: user.id,
                bookId: book.id,
                highlightId: target.highlightId,
                pageNumber: target.pageNumber,
                content: target.content,
              });
              currentNoteId = restored.id;
              setNotes((prev) => [...prev, restored].sort((a, b) => a.pageNumber - b.pageNumber));
            }, 'Failed to undo note deletion.');
          },
          redo: async () => {
            await runReliableSave(async () => {
              await deleteNote(user.id, currentNoteId);
              setNotes((prev) => prev.filter((item) => item.id !== currentNoteId));
            }, 'Failed to redo note deletion.');
          },
        });
      }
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
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        setSidebarTab('search');
        setSidebarOpen(true);
        return;
      }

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

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          void history.redo();
        } else {
          void history.undo();
        }
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        void history.redo();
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
  }, [capturedSelection, handleToggleFullscreen, history, isFullscreen, sidebarOpen, totalPages]);

  const handlePlaySound = useCallback(() => {
    audioRef.current.play(settings.soundEnabled, settings.soundVolume);
  }, [settings.soundEnabled, settings.soundVolume]);

  const readAloud = useReadAloud({
    pdfDoc,
    totalPages,
    pageTextsRef,
    speechRate: settings.speechRate,
    speechVoiceUri: settings.speechVoiceUri,
    onTurnToPage: setCurrentPage,
  });

  useReadingTracker({
    userId: user.id,
    bookId: book.id,
    currentPage,
    enabled: !loading && Boolean(pdfDoc),
    isSpeaking: readAloud.status === 'playing',
    onSessionSynced: (deltaSeconds, deltaPages, localDate) => {
      setSessions((prev) => [
        ...prev,
        {
          id: `local-${Date.now()}`,
          userId: user.id,
          bookId: book.id,
          localDate,
          activeSeconds: deltaSeconds,
          pagesRead: deltaPages,
          updatedAt: new Date().toISOString(),
        },
      ]);
    },
  });

  const readingEstimate = useMemo(
    () =>
      estimateReadingTimeLeft({
        sessions,
        currentPage,
        totalPages,
        outline,
      }),
    [currentPage, outline, sessions, totalPages],
  );

  const handleBack = () => {
    readAloud.stop();
    void persistProgress(currentPageRef.current);
    onBack(currentPageRef.current);
  };

  return (
    <div
      ref={rootRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-40 flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]'
          : 'flex h-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]'
      }
    >
      <ReaderToolbar
        title={book.title}
        currentPage={currentPage}
        totalPages={totalPages}
        zoom={zoom}
        magnifierEnabled={magnifierEnabled}
        isPageBookmarked={Boolean(currentBookmark)}
        readAloudOpen={readAloudOpen}
        theme={settings.theme}
        soundEnabled={settings.soundEnabled}
        soundVolume={settings.soundVolume}
        isFullscreen={isFullscreen}
        hiddenInFullscreen={isFullscreen && toolbarHidden}
        ocrStatusText={ocrStatusText}
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        undoLabel={history.lastActionLabel}
        saveStatus={saveStatus}
        saveError={saveError}
        onBack={handleBack}
        onJumpToPage={setCurrentPage}
        onZoomIn={() => setZoom((prev) => stepZoom(prev, 1))}
        onZoomOut={() => setZoom((prev) => stepZoom(prev, -1))}
        onZoomReset={() => setZoom(MIN_ZOOM)}
        onToggleMagnifier={() => setMagnifierEnabled((prev) => !prev)}
        onToggleBookmark={() => void handleToggleBookmark()}
        onToggleReadAloud={() => setReadAloudOpen((prev) => !prev)}
        onOpenSidebar={(tab) => {
          setSidebarTab(tab);
          setSidebarOpen(true);
        }}
        onUndo={() => void history.undo()}
        onRedo={() => void history.redo()}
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

      {saveStatus === 'error' && saveError && (
        <div
          role="alert"
          className="z-30 flex items-center justify-between gap-3 border-b border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-2 text-xs text-[var(--danger-text)]"
        >
          <span>{saveError}</span>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (pendingRetry) {
                  void runReliableSave(pendingRetry, 'Retry failed.');
                } else {
                  void persistProgress(currentPageRef.current);
                }
              }}
              className="rounded-md border border-[var(--danger-border)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--danger-text)]"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => {
                setSaveStatus('idle');
                setSaveError(null);
              }}
              className="underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-[var(--text-secondary)]">
          <Loader2 className="h-8 w-8 animate-spin text-[var(--accent-primary)]" />
          <p className="mt-3 text-sm">Opening {book.title}...</p>
        </div>
      ) : loadError || !pdfDoc ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <p className="max-w-md text-sm text-[var(--danger-text)]">{loadError ?? 'Could not open PDF.'}</p>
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
              wordDefinitionsByPage={wordDefinitionsByPage}
              pageTexts={pageTexts}
              searchQuery={searchQuery}
              activeSpeech={readAloud.activeSpeech}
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
              wordDefinitionsByPage={wordDefinitionsByPage}
              pageTexts={pageTexts}
              searchQuery={searchQuery}
              activeSpeech={readAloud.activeSpeech}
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
              onLookupWordDefinition={handleLookupWordDefinition}
              onReadFromSelection={(pageNumber, selectedText) => {
                setReadAloudOpen(true);
                readAloud.playFromSelection(pageNumber, selectedText);
                window.getSelection()?.removeAllRanges();
                setCapturedSelection(null);
              }}
              onDismiss={() => setCapturedSelection(null)}
            />
          )}

          {hoveredDefinition && !capturedSelection && !magnifierEnabled && (
            <WordDefinitionTooltip
              definition={hoveredDefinition.definition}
              anchorX={hoveredDefinition.anchorX}
              anchorY={hoveredDefinition.anchorY}
              onMouseEnter={clearTooltipHideTimer}
              onMouseLeave={scheduleTooltipHide}
              onRemove={handleRemoveWordDefinition}
            />
          )}

          {!isFullscreen && (
            <div className="pointer-events-none pb-2 text-center text-[11px] text-[var(--text-secondary)]">
              {readingEstimate.chapterSecondsLeft !== null && readingEstimate.chapterTitle
                ? `${readingEstimate.chapterTitle}: ~${formatDurationShort(readingEstimate.chapterSecondsLeft)} left · `
                : ''}
              Book: ~{formatDurationShort(readingEstimate.bookSecondsLeft)} left
              {readingEstimate.isCalibrated ? '' : ' (default pace)'}
            </div>
          )}
        </main>
      )}

      {readAloudOpen && pdfDoc && (
        <ReadAloudBar
          supported={readAloud.supported}
          status={readAloud.status}
          activePage={readAloud.activeSpeech?.pageNumber ?? currentPage}
          activeSentence={readAloud.activeSpeech?.sentence ?? null}
          speechRate={settings.speechRate}
          voices={readAloud.voices}
          selectedVoiceUri={settings.speechVoiceUri}
          onPlay={() => readAloud.playFromPage(currentPage)}
          onPause={readAloud.pause}
          onResume={readAloud.resume}
          onStop={readAloud.stop}
          onRateChange={(speechRate) =>
            void updateSettings((prev) => ({ ...prev, speechRate }))
          }
          onVoiceChange={(speechVoiceUri) =>
            void updateSettings((prev) => ({ ...prev, speechVoiceUri }))
          }
          onClose={() => {
            readAloud.stop();
            setReadAloudOpen(false);
          }}
        />
      )}

      <ReaderSidebar
        open={sidebarOpen}
        activeTab={sidebarTab}
        outline={outline}
        bookmarks={bookmarks}
        highlights={highlights}
        notes={notes}
        wordDefinitions={wordDefinitions}
        currentPage={currentPage}
        searchQuery={searchQuery}
        searchResult={searchResult}
        indexingSearch={indexingSearch}
        ocrStatusText={ocrStatusText}
        onSearchQueryChange={setSearchQuery}
        onTabChange={setSidebarTab}
        onClose={() => setSidebarOpen(false)}
        onJumpToPage={(page) => {
          setCurrentPage(page);
          setSidebarOpen(false);
        }}
        onDeleteBookmark={(id) => void handleDeleteBookmark(id)}
        onDeleteWordDefinition={handleRemoveWordDefinition}
        onUpdateHighlightColor={handleUpdateHighlightColor}
        onDeleteHighlight={handleDeleteHighlight}
        onCreateNote={handleCreateNote}
        onUpdateNote={handleUpdateNote}
        onDeleteNote={handleDeleteNote}
        onExportMarkdown={handleExportMarkdown}
      />

      {showCompletedModal && (
        <BookCompletedModal
          title={book.title}
          author={book.author}
          totalPages={totalPages}
          highlightsCount={highlights.length}
          meaningsCount={wordDefinitions.length}
          onBackToLibrary={handleBack}
          onKeepReading={() => setShowCompletedModal(false)}
        />
      )}
    </div>
  );
}
