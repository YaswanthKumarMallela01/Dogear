import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { BookOpen, CheckCircle2, Loader2, LogOut, Plus, RefreshCw, X } from 'lucide-react';
import {
  fetchBooksWithProgress,
  loadBookPdfBytes,
  type BookWithProgress,
} from '../lib/libraryApi';
import { hasCachedPdf } from '../lib/pdfCache';
import { formatBytes } from '../lib/storageLimits';
import { BookCard } from '../components/library/BookCard';
import { DeleteBookModal } from '../components/library/DeleteBookModal';
import { EditBookModal } from '../components/library/EditBookModal';
import { StorageMeter } from '../components/library/StorageMeter';
import { UploadBookModal } from '../components/library/UploadBookModal';

interface LibraryPageProps {
  user: User;
  onSignOut: () => Promise<void>;
}

interface OpenedBookVerification {
  book: BookWithProgress;
  source: 'cache' | 'network';
  totalPages: number;
  byteLength: number;
}

export function LibraryPage({ user, onSignOut }: LibraryPageProps) {
  const [books, setBooks] = useState<BookWithProgress[]>([]);
  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openingBookId, setOpeningBookId] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const [showUpload, setShowUpload] = useState(false);
  const [editingBook, setEditingBook] = useState<BookWithProgress | null>(null);
  const [deletingBook, setDeletingBook] = useState<BookWithProgress | null>(null);
  const [openedPreview, setOpenedPreview] = useState<OpenedBookVerification | null>(null);

  const usedBytes = useMemo(
    () => books.reduce((sum, item) => sum + item.fileSizeBytes, 0),
    [books],
  );

  const refreshCachedFlags = useCallback(
    async (items: BookWithProgress[]) => {
      const checks = await Promise.all(
        items.map(async (b) => ((await hasCachedPdf(user.id, b.id)) ? b.id : null)),
      );
      setCachedIds(new Set(checks.filter((id): id is string => id !== null)));
    },
    [user.id],
  );

  const loadLibrary = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const items = await fetchBooksWithProgress(user.id);
      setBooks(items);
      await refreshCachedFlags(items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load your library.');
    } finally {
      setLoading(false);
    }
  }, [refreshCachedFlags, user.id]);

  useEffect(() => {
    let active = true;

    fetchBooksWithProgress(user.id)
      .then(async (items) => {
        if (!active) return;
        setBooks(items);
        await refreshCachedFlags(items);
        if (active) setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load your library.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshCachedFlags, user.id]);

  async function handleOpenBook(book: BookWithProgress) {
    setError(null);
    setOpeningBookId(book.id);
    try {
      const loaded = await loadBookPdfBytes({ userId: user.id, book });
      setCachedIds((prev) => new Set(prev).add(book.id));
      setOpenedPreview({
        book,
        source: loaded.source,
        totalPages: loaded.totalPages,
        byteLength: loaded.bytes.byteLength,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to open this PDF.');
    } finally {
      setOpeningBookId(null);
    }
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
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <BookOpen className="h-5 w-5 text-[var(--accent-primary)]" aria-hidden="true" />
            <div>
              <span className="text-lg font-semibold tracking-tight">Dogear</span>
              <p className="text-xs text-[var(--text-secondary)]">{user.email}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <StorageMeter usedBytes={usedBytes} />

            <button
              type="button"
              onClick={() => setShowUpload(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white transition hover:opacity-95"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Upload PDF</span>
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>{signingOut ? 'Signing out...' : 'Sign out'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        {error && (
          <div
            role="alert"
            className="mb-6 flex items-center justify-between gap-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadLibrary()}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-800 hover:bg-red-100"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 text-[var(--text-secondary)]">
            <Loader2 className="h-7 w-7 animate-spin text-[var(--accent-primary)]" />
            <p className="mt-3 text-sm">Loading your bookshelf...</p>
          </div>
        ) : books.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-16 text-center">
            <BookOpen className="mx-auto h-10 w-10 text-[var(--accent-primary)] opacity-80" />
            <h1 className="mt-4 text-xl font-semibold">Your bookshelf is empty</h1>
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
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {books.map((book) => (
              <BookCard
                key={book.id}
                book={book}
                isCached={cachedIds.has(book.id)}
                opening={openingBookId === book.id}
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
            setBooks((prev) => [created, ...prev]);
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
            setBooks((prev) =>
              prev.map((item) =>
                item.id === updated.id ? { ...updated, progress: item.progress } : item,
              ),
            );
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
            setBooks((prev) => prev.filter((item) => item.id !== bookId));
            setCachedIds((prev) => {
              const next = new Set(prev);
              next.delete(bookId);
              return next;
            });
            setDeletingBook(null);
          }}
        />
      )}

      {openedPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="opened-book-preview-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-700">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                <h2 id="opened-book-preview-title" className="text-lg font-semibold text-[var(--text-primary)]">
                  Book loaded &amp; ready
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOpenedPreview(null)}
                aria-label="Close preview"
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-sm">
              <p className="font-semibold">{openedPreview.book.title}</p>
              <p className="text-xs text-[var(--text-secondary)]">
                {openedPreview.book.author || 'Unknown author'} · {openedPreview.totalPages} pages ·{' '}
                {formatBytes(openedPreview.byteLength)}
              </p>
              <p className="pt-1 text-xs font-medium text-[var(--accent-primary)]">
                {openedPreview.source === 'cache'
                  ? 'Loaded from local IndexedDB cache (0 network download).'
                  : 'Downloaded from private Supabase storage and cached locally.'}
              </p>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-[var(--text-secondary)]">
              The realistic page-flip reader, themes, and navigation arrive in Phase 2.
            </p>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setOpenedPreview(null)}
                className="rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
