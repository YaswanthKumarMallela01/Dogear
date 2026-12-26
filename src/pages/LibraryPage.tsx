import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { BookOpen, Flame, Loader2, LogOut, Plus, RefreshCw, ShieldCheck, Trophy } from 'lucide-react';
import type { AmygdalaUser } from '../lib/amygdalaClient';
import { AccountSecurityModal } from '../components/auth/AccountSecurityModal';
import {
  formatReaderFirstName,
  getTimeOfDayGreeting,
  isBookCompleted,
} from '../lib/bookFormatters';
import { computeStreaks } from '../lib/habitStats';
import {
  fetchBooksWithProgress,
  readCachedBooks,
  updateBookMetadata,
  writeCachedBooks,
  type BookWithProgress,
} from '../lib/libraryApi';
import { getCachedBookIds } from '../lib/pdfCache';
import { fetchReadingSessions } from '../lib/sessionsApi';
import { createDefaultUserSettings, fetchUserSettings } from '../lib/settingsApi';
import { BookCard } from '../components/library/BookCard';
import { DeleteBookModal } from '../components/library/DeleteBookModal';
import { EditBookModal } from '../components/library/EditBookModal';
import { StorageMeter } from '../components/library/StorageMeter';
import { UploadBookModal } from '../components/library/UploadBookModal';
import { ThemeToggle } from '../components/layout/ThemeToggle';
import type { ReaderTheme, ReadingSession, UserSettings } from '../types/domain';

interface LibraryPageProps {
  user: User;
  amygdalaUser?: AmygdalaUser | null;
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
  theme = 'day',
  onThemeChange,
  onOpenBook,
  onOpenStats,
  onUpdateProfileName,
  onDeleteAccount,
  onSignOut,
}: LibraryPageProps) {
  const [books, setBooks] = useState<BookWithProgress[]>(() => readCachedBooks(user.id));
  const [sessions, setSessions] = useState<ReadingSession[]>([]);
  const [settings, setSettings] = useState<UserSettings>(() => createDefaultUserSettings(user.id));
  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(() => readCachedBooks(user.id).length === 0);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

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
    if (books.length === 0) {
      setLoading(true);
    }
    try {
      const items = await fetchBooksWithProgress(user.id);
      setBooks(items);
      writeCachedBooks(user.id, items);
      void refreshCachedFlags();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load your library.');
    } finally {
      setLoading(false);
    }
  }, [books.length, refreshCachedFlags, user.id]);

  useEffect(() => {
    let active = true;

    // Fetch books first and unblock rendering immediately without waiting on sessions, settings, or IndexedDB.
    fetchBooksWithProgress(user.id)
      .then((items) => {
        if (!active) return;
        setBooks(items);
        writeCachedBooks(user.id, items);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load your library.');
        setLoading(false);
      });

    void getCachedBookIds(user.id).then((ids) => {
      if (active) setCachedIds(ids);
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

    return () => {
      active = false;
    };
  }, [onThemeChange, user.id]);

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
        <div className="mx-auto flex max-w-7xl flex-col gap-2.5 px-4 py-2.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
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

          <div className="flex flex-wrap items-center gap-2 lg:flex-nowrap lg:shrink-0">
            <button
              type="button"
              onClick={() => onOpenStats(books)}
              className="inline-flex h-8.5 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--accent-soft)]"
            >
              <Flame className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              <span>
                {streaks.currentStreak}d streak ·{' '}
                {settings.dailyGoalUnit === 'minutes'
                  ? `${streaks.todayMinutes}/${settings.dailyGoalTarget}m`
                  : `${streaks.todayPages}/${settings.dailyGoalTarget}p`}
              </span>
            </button>

            <StorageMeter usedBytes={usedBytes} />

            {onThemeChange && (
              <ThemeToggle theme={theme} onChange={(next) => onThemeChange(next, true)} />
            )}

            <button
              type="button"
              onClick={() => setShowUpload(true)}
              className="inline-flex h-8.5 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--accent-primary)] px-3.5 text-xs font-medium text-white transition hover:opacity-95"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Upload PDF</span>
            </button>

            {amygdalaUser && onUpdateProfileName && onDeleteAccount && (
              <button
                type="button"
                onClick={() => setShowAccountModal(true)}
                className="inline-flex h-8.5 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-primary)]" aria-hidden="true" />
                <span>Account</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="inline-flex h-8.5 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{signingOut ? 'Signing out...' : 'Sign out'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-4 sm:px-6">
        <div className="mb-3.5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-serif text-xl font-medium tracking-tight text-[var(--text-primary)] sm:text-2xl">
              {firstName ? `${greeting}, ${firstName}` : greeting}
            </h1>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{welcomeSubtitle}</p>
          </div>
          {books.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[var(--text-secondary)]">
                {books.length} {books.length === 1 ? 'book' : 'books'}
              </span>
              {completedCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--success-border)] bg-[var(--success-bg)] px-2.5 py-0.5 text-[var(--success-text)]">
                  <Trophy className="h-3 w-3" aria-hidden="true" />
                  {completedCount} finished
                </span>
              )}
              {inProgressCount > 0 && (
                <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-2.5 py-0.5 text-[var(--accent-primary)]">
                  {inProgressCount} reading
                </span>
              )}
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
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {books.map((book) => (
              <BookCard
                key={book.id}
                book={book}
                isCached={cachedIds.has(book.id)}
                opening={false}
                onOpen={handleOpenBook}
                onEdit={setEditingBook}
                onDelete={setDeletingBook}
              />
            ))}
          </div>
        )}
      </main>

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
          onClose={() => setEditingBook(null)}
          onSaved={(updated) => {
            setLastEditUndo({
              bookId: updated.id,
              prevTitle: editingBook.title,
              prevAuthor: editingBook.author,
              nextTitle: updated.title,
              nextAuthor: updated.author,
              undone: false,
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
    </div>
  );
}
