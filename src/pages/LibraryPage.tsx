import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { BookOpen, Download, Flame, Loader2, LogOut, Plus, RefreshCw, Search, ShieldCheck, SlidersHorizontal, WifiOff } from 'lucide-react';
import type { AmygdalaUser } from '../lib/amygdalaClient';
import {
  filterAndSortBooks,
  type BookshelfFilterStatus,
  type BookshelfSortOption,
} from '../lib/bookFilters';
import {
  formatReaderFirstName,
  getTimeOfDayGreeting,
  isBookCompleted,
} from '../lib/bookFormatters';
import {
  getAllCollectionNames,
  readCollectionsMap,
  syncCollectionsFromRemote,
} from '../lib/collections';
import { computeStreaks } from '../lib/habitStats';
import {
  fetchBooksWithProgress,
  readCachedBooks,
  updateBookMetadata,
  writeCachedBooks,
  type BookWithProgress,
} from '../lib/libraryApi';
import { flushOfflineQueue, getOfflineQueueCount, isLikelyNetworkError } from '../lib/offlineQueue';
import { getCachedBookIds } from '../lib/pdfCache';
import { saveBookProgress } from '../lib/progressApi';
import {
  isInstallPromptAvailable,
  subscribeInstallPrompt,
  triggerPwaInstall,
} from '../lib/pwa';
import { fetchReadingSessions, readCachedSessions, recordReadingSessionDelta } from '../lib/sessionsApi';
import { createDefaultUserSettings, fetchUserSettings } from '../lib/settingsApi';
import { BookCard } from '../components/library/BookCard';
import { StorageMeter } from '../components/library/StorageMeter';
import { ThemeToggle } from '../components/layout/ThemeToggle';
import type { ReaderTheme, ReadingSession, UserSettings } from '../types/domain';

const AccountSecurityModal = lazy(() =>
  import('../components/auth/AccountSecurityModal').then((m) => ({
    default: m.AccountSecurityModal,
  })),
);
const DeleteBookModal = lazy(() =>
  import('../components/library/DeleteBookModal').then((m) => ({ default: m.DeleteBookModal })),
);
const EditBookModal = lazy(() =>
  import('../components/library/EditBookModal').then((m) => ({ default: m.EditBookModal })),
);
const UploadBookModal = lazy(() =>
  import('../components/library/UploadBookModal').then((m) => ({ default: m.UploadBookModal })),
);

interface LibraryPageProps {
  user: User;
  amygdalaUser?: AmygdalaUser | null;
  isOffline?: boolean;
  verifyingSession?: boolean;
  theme?: ReaderTheme;
  onThemeChange?: (nextTheme: ReaderTheme, persist?: boolean) => void;
  onOpenBook: (book: BookWithProgress) => void;
  onOpenStats: (books: BookWithProgress[]) => void;
  onUpdateProfileName?: (name: string) => Promise<void>;
  onDeleteAccount?: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function LibraryPage({
  user,
  amygdalaUser = null,
  isOffline = false,
  verifyingSession = false,
  theme = 'day',
  onThemeChange,
  onOpenBook,
  onOpenStats,
  onUpdateProfileName,
  onDeleteAccount,
  onSignOut,
}: LibraryPageProps) {
  const [books, setBooks] = useState<BookWithProgress[]>(() => readCachedBooks(user.id));
  const [collectionsMap, setCollectionsMap] = useState<Record<string, string[]>>(() =>
    readCollectionsMap(user.id),
  );
  const [sessions, setSessions] = useState<ReadingSession[]>(() => readCachedSessions(user.id));
  const [settings, setSettings] = useState<UserSettings>(() => createDefaultUserSettings(user.id));
  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(
    () =>
      readCachedBooks(user.id).length === 0 &&
      !(typeof navigator !== 'undefined' && navigator.onLine === false),
  );
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(() => getOfflineQueueCount(user.id));
  const [canInstallPwa, setCanInstallPwa] = useState(() => isInstallPromptAvailable());
  const [browserOffline, setBrowserOffline] = useState(
    () => typeof navigator !== 'undefined' && navigator.onLine === false,
  );
  const [showFilters, setShowFilters] = useState(false);

  const [filterStatus, setFilterStatus] = useState<BookshelfFilterStatus>('all');
  const [activeCollection, setActiveCollection] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<BookshelfSortOption>('recent_added');

  const [showUpload, setShowUpload] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [editingBook, setEditingBook] = useState<BookWithProgress | null>(null);
  const [deletingBook, setDeletingBook] = useState<BookWithProgress | null>(null);
  const [lastEditUndo, setLastEditUndo] = useState<{
    bookId: string;
    prevTitle: string;
    prevAuthor: string;
    nextTitle: string;
    nextAuthor: string;
    undone: boolean;
  } | null>(null);

  const usedBytes = useMemo(
    () => books.reduce((sum, item) => sum + item.fileSizeBytes, 0),
    [books],
  );

  const refreshCachedFlags = useCallback(async () => {
    const ids = await getCachedBookIds(user.id);
    setCachedIds(ids);
  }, [user.id]);

  const loadLibrary = useCallback(async () => {
    setError(null);
    if (isOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      setLoading(false);
      void refreshCachedFlags();
      return;
    }
    if (books.length === 0) {
      setLoading(true);
    }
    try {
      const items = await fetchBooksWithProgress(user.id);
      setBooks(items);
      writeCachedBooks(user.id, items);
      void refreshCachedFlags();
    } catch (err: unknown) {
      if (isLikelyNetworkError(err) && books.length > 0) {
        setBrowserOffline(true);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load your library.');
      }
    } finally {
      setLoading(false);
    }
  }, [books.length, isOffline, refreshCachedFlags, user.id]);

  useEffect(() => {
    let active = true;

    void getCachedBookIds(user.id).then((ids) => {
      if (active) setCachedIds(ids);
    });

    // When offline or while Amygdala is still live-verifying the session, render cached data immediately
    // without firing remote Supabase queries yet.
    if (
      verifyingSession ||
      isOffline ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ) {
      return () => {
        active = false;
      };
    }

    // Fetch books first and unblock rendering immediately without waiting on sessions, settings, or collections.
    fetchBooksWithProgress(user.id)
      .then((items) => {
        if (!active) return;
        setBooks(items);
        writeCachedBooks(user.id, items);
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (isLikelyNetworkError(err) && readCachedBooks(user.id).length > 0) {
          setBrowserOffline(true);
          setError(null);
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load your library.');
        }
        setLoading(false);
      });

    void fetchReadingSessions(user.id)
      .then((loadedSessions) => {
        if (active) setSessions(loadedSessions);
      })
      .catch(() => null);

    void fetchUserSettings(user.id)
      .then((loadedSettings) => {
        if (!active) return;
        setSettings(loadedSettings);
        onThemeChange?.(loadedSettings.theme, false);
      })
      .catch(() => null);

    void syncCollectionsFromRemote(user.id)
      .then((loadedCollections) => {
        if (active) setCollectionsMap(loadedCollections);
      })
      .catch(() => null);

    return () => {
      active = false;
    };
  }, [isOffline, onThemeChange, user.id, verifyingSession]);

  // Progressive PWA install listener + automatic offline queue flush on reconnect.
  useEffect(() => {
    const unsubscribeInstall = subscribeInstallPrompt(setCanInstallPwa);

    const flushPending = () => {
      if (verifyingSession) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (getOfflineQueueCount(user.id) === 0) return;
      void flushOfflineQueue({
        userId: user.id,
        sendProgress: async (entry) => {
          await saveBookProgress({
            userId: user.id,
            bookId: entry.bookId,
            currentPage: entry.currentPage,
          });
        },
        sendSession: async (entry) => {
          await recordReadingSessionDelta({
            userId: user.id,
            bookId: entry.bookId,
            localDate: entry.localDate,
            deltaSeconds: entry.deltaSeconds,
            deltaPages: entry.deltaPages,
          });
        },
      }).then((res) => {
        setPendingSyncCount(res.remaining);
      });
    };

    const handleOnline = () => {
      setBrowserOffline(false);
      setError(null);
      if (verifyingSession) return;
      flushPending();
      void fetchBooksWithProgress(user.id)
        .then((items) => {
          setBooks(items);
          writeCachedBooks(user.id, items);
        })
        .catch(() => null);
      void fetchReadingSessions(user.id)
        .then((loaded) => setSessions(loaded))
        .catch(() => null);
    };
    const handleOffline = () => {
      setBrowserOffline(true);
      setPendingSyncCount(getOfflineQueueCount(user.id));
    };

    flushPending();
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      unsubscribeInstall();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [user.id, verifyingSession]);

  const showOfflineBadge = isOffline || browserOffline;

  const allCollections = useMemo(() => getAllCollectionNames(collectionsMap), [collectionsMap]);
  const visibleBooks = useMemo(
    () =>
      filterAndSortBooks({
        books,
        status: filterStatus,
        searchQuery,
        collection: activeCollection,
        sortBy,
        collectionsByBookId: collectionsMap,
      }),
    [activeCollection, books, collectionsMap, filterStatus, searchQuery, sortBy],
  );
  const hasActiveFilter =
    filterStatus !== 'all' || Boolean(activeCollection) || searchQuery.trim().length > 0;

  const streaks = useMemo(
    () =>
      computeStreaks({
        sessions,
        goalUnit: settings.dailyGoalUnit,
        goalTarget: settings.dailyGoalTarget,
      }),
    [sessions, settings.dailyGoalTarget, settings.dailyGoalUnit],
  );

  const firstName = useMemo(
    () => formatReaderFirstName(amygdalaUser?.name),
    [amygdalaUser?.name],
  );
  const greeting = useMemo(() => getTimeOfDayGreeting(), []);
  const completedCount = useMemo(
    () => books.filter((b) => isBookCompleted(b.progress?.currentPage ?? null, b.totalPages)).length,
    [books],
  );
  const inProgressCount = useMemo(
    () =>
      books.filter(
        (b) =>
          (b.progress?.currentPage ?? 0) > 0 &&
          !isBookCompleted(b.progress?.currentPage ?? null, b.totalPages),
      ).length,
    [books],
  );

  const welcomeSubtitle = streaks.todayGoalMet
    ? "Today's reading goal is complete — enjoy the next chapter."
    : streaks.currentStreak > 0
      ? `Keep your ${streaks.currentStreak}-day streak going — even a few quiet pages count.`
      : 'A calm space to pick up where you left off.';

  function handleOpenBook(book: BookWithProgress) {
    onOpenBook(book);
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await onSignOut();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-2.5 px-4 py-2.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <BookOpen className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <span className="block font-serif text-lg leading-tight font-semibold tracking-tight">
                Dogear
              </span>
              <p className="text-[11px] leading-tight text-[var(--text-secondary)]">
                Personal bookshelf
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 lg:flex-nowrap lg:shrink-0">
            <button
              type="button"
              onClick={() => onOpenStats(books)}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--accent-soft)] sm:h-8.5 sm:px-3"
            >
              <Flame className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              <span>
                {streaks.currentStreak}d ·{' '}
                {settings.dailyGoalUnit === 'minutes'
                  ? `${streaks.todayMinutes}/${settings.dailyGoalTarget}m`
                  : `${streaks.todayPages}/${settings.dailyGoalTarget}p`}
              </span>
            </button>

            <div className="hidden sm:block">
              <StorageMeter usedBytes={usedBytes} />
            </div>

            {onThemeChange && (
              <ThemeToggle theme={theme} onChange={(next) => onThemeChange(next, true)} />
            )}

            <button
              type="button"
              onClick={() => setShowUpload(true)}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--accent-primary)] px-3 text-xs font-medium text-white transition hover:opacity-95 sm:h-8.5 sm:px-3.5"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Upload</span>
            </button>

            {canInstallPwa && (
              <button
                type="button"
                onClick={() => void triggerPwaInstall()}
                aria-label="Install app"
                title="Install Dogear on this device"
                className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--accent-primary)] transition hover:bg-[var(--accent-soft)] sm:h-8.5"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Install</span>
              </button>
            )}

            {amygdalaUser && onUpdateProfileName && onDeleteAccount && (
              <button
                type="button"
                onClick={() => setShowAccountModal(true)}
                aria-label="Account"
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] sm:h-8.5 sm:px-3"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                <span className="hidden sm:inline">Account</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              aria-label="Sign out"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-50 sm:h-8.5 sm:px-3"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{signingOut ? 'Signing out...' : 'Sign out'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-3.5 sm:px-6">
        <div className="mb-3.5 grid grid-cols-1 gap-2.5 sm:gap-3 lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-4">
          <div className="min-w-0 lg:justify-self-start">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-serif text-xl font-medium tracking-tight text-[var(--text-primary)] sm:text-2xl">
                {firstName ? `${greeting}, ${firstName}` : greeting}
              </h1>
              {showOfflineBadge && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--warn-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--warn-text)]">
                  <WifiOff className="h-2.5 w-2.5" aria-hidden="true" />
                  Offline
                </span>
              )}
              {!showOfflineBadge && pendingSyncCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]">
                  <RefreshCw className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />
                  {pendingSyncCount} syncing
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{welcomeSubtitle}</p>
          </div>

          {books.length > 0 && (
            <div
              aria-label="Bookshelf summary"
              className="inline-flex w-fit items-center gap-2.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs tabular-nums shadow-2xs lg:justify-self-center"
            >
              <span className="text-[var(--text-secondary)]">
                <span className="font-semibold text-[var(--text-primary)]">{books.length}</span>{' '}
                {books.length === 1 ? 'book' : 'books'}
              </span>
              {completedCount > 0 && (
                <>
                  <span className="h-3 w-px bg-[var(--border-subtle)]" aria-hidden="true" />
                  <span className="inline-flex items-center gap-1.5 text-[var(--success-text)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" aria-hidden="true" />
                    <span className="font-semibold">{completedCount}</span> finished
                  </span>
                </>
              )}
              {inProgressCount > 0 && (
                <>
                  <span className="h-3 w-px bg-[var(--border-subtle)]" aria-hidden="true" />
                  <span className="inline-flex items-center gap-1.5 text-[var(--accent-primary)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]" aria-hidden="true" />
                    <span className="font-semibold">{inProgressCount}</span> reading
                  </span>
                </>
              )}
            </div>
          )}

          {books.length > 0 && (
            <div className="flex shrink-0 items-center gap-1.5 lg:justify-self-end">
              <div className="relative flex-1 sm:w-44 sm:flex-none">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]"
                  aria-hidden="true"
                />
                <label htmlFor="library-search-input" className="sr-only">
                  Search books
                </label>
                <input
                  id="library-search-input"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search..."
                  className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-8 pr-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                />
              </div>

              <label htmlFor="library-sort-select" className="sr-only">
                Sort books
              </label>
              <select
                id="library-sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as BookshelfSortOption)}
                className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
              >
                <option value="recent_added">Added</option>
                <option value="last_read">Last read</option>
                <option value="title_asc">A–Z</option>
                <option value="progress_desc">Progress</option>
              </select>

              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                aria-expanded={showFilters}
                aria-label="Toggle shelf filters"
                title="Filter by status or collection"
                className={`relative inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition ${
                  showFilters || filterStatus !== 'all' || Boolean(activeCollection)
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Filter</span>
              </button>
            </div>
          )}
        </div>

        {lastEditUndo && (
          <div
            role="status"
            className="mb-4 flex items-center justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-xs"
          >
            <span>
              {lastEditUndo.undone
                ? `Reverted "${lastEditUndo.prevTitle}".`
                : `Updated "${lastEditUndo.nextTitle}".`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = lastEditUndo;
                  const titleToApply = target.undone ? target.nextTitle : target.prevTitle;
                  const authorToApply = target.undone ? target.nextAuthor : target.prevAuthor;
                  void updateBookMetadata({
                    userId: user.id,
                    bookId: target.bookId,
                    title: titleToApply,
                    author: authorToApply,
                  })
                    .then((reverted) => {
                      setBooks((prev) =>
                        prev.map((item) =>
                          item.id === reverted.id
                            ? { ...reverted, progress: item.progress }
                            : item,
                        ),
                      );
                      setLastEditUndo({ ...target, undone: !target.undone });
                    })
                    .catch((err: unknown) => {
                      setError(
                        err instanceof Error ? err.message : 'Could not undo book edit.',
                      );
                    });
                }}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-medium hover:opacity-90"
              >
                {lastEditUndo.undone ? 'Redo' : 'Undo'}
              </button>
              <button
                type="button"
                onClick={() => setLastEditUndo(null)}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-4 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-2.5 text-sm text-[var(--danger-text)]"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadLibrary()}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--danger-border)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--danger-text)] hover:opacity-90"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-[var(--text-secondary)]">
            <Loader2 className="h-7 w-7 animate-spin text-[var(--accent-primary)]" />
            <p className="mt-3 text-sm">Loading your bookshelf...</p>
          </div>
        ) : books.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-14 text-center">
            <BookOpen className="mx-auto h-10 w-10 text-[var(--accent-primary)] opacity-80" />
            <h2 className="mt-4 text-xl font-semibold">Your bookshelf is empty</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-secondary)]">
              Upload a PDF book to extract its cover, save it privately to your library, and cache
              it on this device.
            </p>
            <button
              type="button"
              onClick={() => setShowUpload(true)}
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-95"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Upload your first PDF</span>
            </button>
          </div>
        ) : (
          <>
            {(showFilters || filterStatus !== 'all' || Boolean(activeCollection)) && (
              <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter books">
                {(
                  [
                    ['all', 'All'],
                    ['reading', 'Reading'],
                    ['finished', 'Finished'],
                    ['unread', 'Unread'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={filterStatus === value}
                    onClick={() => setFilterStatus(value)}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                      filterStatus === value
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}

                {allCollections.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={activeCollection === tag}
                    onClick={() => setActiveCollection((prev) => (prev === tag ? null : tag))}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                      activeCollection === tag
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                        : 'border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            )}

            {visibleBooks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-12 text-center">
                <p className="text-sm text-[var(--text-secondary)]">
                  No books match your current filter.
                </p>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setFilterStatus('all');
                      setActiveCollection(null);
                      setSearchQuery('');
                    }}
                    className="mt-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:opacity-90"
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                {visibleBooks.map((book) => (
                  <BookCard
                    key={book.id}
                    book={book}
                    collections={collectionsMap[book.id]}
                    isCached={cachedIds.has(book.id)}
                    isOffline={showOfflineBadge}
                    opening={false}
                    onOpen={handleOpenBook}
                    onEdit={setEditingBook}
                    onDelete={setDeletingBook}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </main>

      <Suspense fallback={null}>
        {showUpload && (
          <UploadBookModal
            userId={user.id}
            currentUsedBytes={usedBytes}
            onClose={() => setShowUpload(false)}
            onUploaded={(created) => {
              setBooks((prev) => {
                const next = [created, ...prev];
                writeCachedBooks(user.id, next);
                return next;
              });
              setCachedIds((prev) => new Set(prev).add(created.id));
              setShowUpload(false);
            }}
          />
        )}

        {editingBook && (
          <EditBookModal
            userId={user.id}
            book={editingBook}
            existingCollections={collectionsMap[editingBook.id] ?? []}
            allCollections={allCollections}
            onClose={() => setEditingBook(null)}
            onSaved={(updated, updatedCollections) => {
              setLastEditUndo({
                bookId: updated.id,
                prevTitle: editingBook.title,
                prevAuthor: editingBook.author,
                nextTitle: updated.title,
                nextAuthor: updated.author,
                undone: false,
              });
              setCollectionsMap((prev) => {
                const next = { ...prev };
                if (updatedCollections.length === 0) {
                  delete next[updated.id];
                } else {
                  next[updated.id] = updatedCollections;
                }
                return next;
              });
              setBooks((prev) => {
                const next = prev.map((item) =>
                  item.id === updated.id ? { ...updated, progress: item.progress } : item,
                );
                writeCachedBooks(user.id, next);
                return next;
              });
              setEditingBook(null);
            }}
          />
        )}

        {deletingBook && (
          <DeleteBookModal
            userId={user.id}
            book={deletingBook}
            onClose={() => setDeletingBook(null)}
            onDeleted={(bookId) => {
              setBooks((prev) => {
                const next = prev.filter((item) => item.id !== bookId);
                writeCachedBooks(user.id, next);
                return next;
              });
              setCollectionsMap((prev) => {
                if (!(bookId in prev)) return prev;
                const next = { ...prev };
                delete next[bookId];
                return next;
              });
              setCachedIds((prev) => {
                const next = new Set(prev);
                next.delete(bookId);
                return next;
              });
              setDeletingBook(null);
            }}
          />
        )}

        {showAccountModal &&
          amygdalaUser &&
          onUpdateProfileName &&
          onDeleteAccount && (
            <AccountSecurityModal
              amygdalaUser={amygdalaUser}
              userId={user.id}
              books={books}
              onOpenBook={(book) => {
                setShowAccountModal(false);
                handleOpenBook(book);
              }}
              onClose={() => setShowAccountModal(false)}
              onUpdateName={onUpdateProfileName}
              onDeleteAccount={onDeleteAccount}
            />
          )}
      </Suspense>
    </div>
  );
}
