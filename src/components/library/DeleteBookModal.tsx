import { useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import { deleteBookComplete, type BookWithProgress } from '../../lib/libraryApi';

interface DeleteBookModalProps {
  userId: string;
  book: BookWithProgress;
  onClose: () => void;
  onDeleted: (bookId: string) => void;
}

export function DeleteBookModal({ userId, book, onClose, onDeleted }: DeleteBookModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirmDelete() {
    setError(null);
    setDeleting(true);
    try {
      await deleteBookComplete({ userId, book });
      onDeleted(book.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete book.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-book-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[var(--danger-text)]">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <h2 id="delete-book-title" className="text-lg font-semibold text-[var(--text-primary)]">
              Delete book?
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            aria-label="Close delete confirmation"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
          Permanently delete <strong className="text-[var(--text-primary)]">{book.title}</strong>?
          This removes the PDF file from cloud storage, clears your local cache, and deletes all
          reading progress, highlights, notes, bookmarks, and OCR text for this book.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger-text)]"
          >
            {error}
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="rounded-lg border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmDelete}
            disabled={deleting}
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700 disabled:opacity-60"
          >
            {deleting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{deleting ? 'Deleting...' : 'Delete permanently'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
