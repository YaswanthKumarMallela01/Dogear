import { BookOpen, CheckCircle2, Pencil, Trash2 } from 'lucide-react';
import { calculateProgressPercent, formatLastReadDate } from '../../lib/bookFormatters';
import type { BookWithProgress } from '../../lib/libraryApi';
import { formatBytes } from '../../lib/storageLimits';

interface BookCardProps {
  book: BookWithProgress;
  isCached: boolean;
  opening: boolean;
  onOpen: (book: BookWithProgress) => void;
  onEdit: (book: BookWithProgress) => void;
  onDelete: (book: BookWithProgress) => void;
}

export function BookCard({
  book,
  isCached,
  opening,
  onOpen,
  onEdit,
  onDelete,
}: BookCardProps) {
  const currentPage = book.progress?.currentPage ?? null;
  const percent = calculateProgressPercent(currentPage, book.totalPages);
  const lastReadLabel = formatLastReadDate(book.progress?.lastReadAt ?? null);

  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xs transition hover:shadow-md">
      <button
        type="button"
        onClick={() => onOpen(book)}
        disabled={opening}
        className="group relative flex aspect-[3/4] w-full items-center justify-center overflow-hidden bg-[var(--bg-elevated)] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
        aria-label={`Open ${book.title}`}
      >
        {book.coverDataUrl ? (
          <img
            src={book.coverDataUrl}
            alt={`Cover of ${book.title}`}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center">
            <BookOpen className="h-10 w-10 text-[var(--accent-primary)] opacity-70" />
            <span className="mt-3 line-clamp-3 text-sm font-medium text-[var(--text-primary)]">
              {book.title}
            </span>
          </div>
        )}

        {isCached && (
          <span
            title="Cached locally on this device"
            className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs"
          >
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            Cached
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col p-4">
        <h2 className="line-clamp-2 text-base font-semibold leading-snug text-[var(--text-primary)]">
          {book.title}
        </h2>
        <p className="mt-0.5 line-clamp-1 text-xs text-[var(--text-secondary)]">
          {book.author || 'Unknown author'}
        </p>

        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>{percent}% read</span>
            <span>
              {currentPage ? `Page ${currentPage} of ${book.totalPages}` : `${book.totalPages} pages`}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
            <div
              className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
              style={{ width: `${percent}%` }}
            />
          </div>
          <div className="flex items-center justify-between pt-1 text-[11px] text-[var(--text-secondary)]">
            <span>Last read: {lastReadLabel}</span>
            <span>{formatBytes(book.fileSizeBytes)}</span>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onOpen(book)}
            disabled={opening}
            className="flex-1 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-white transition hover:opacity-95 disabled:opacity-60"
          >
            {opening ? 'Opening...' : 'Open'}
          </button>
          <button
            type="button"
            onClick={() => onEdit(book)}
            aria-label={`Edit details for ${book.title}`}
            className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(book)}
            aria-label={`Delete ${book.title}`}
            className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] transition hover:border-[var(--danger-border)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)]"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
