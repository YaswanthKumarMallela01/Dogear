import { BookOpen, CheckCircle2, Pencil, RotateCcw, Trash2, Trophy } from 'lucide-react';
import {
  calculateProgressPercent,
  formatLastReadDate,
  isBookCompleted,
} from '../../lib/bookFormatters';
import type { BookWithProgress } from '../../lib/libraryApi';
import { formatBytes } from '../../lib/storageLimits';

interface BookCardProps {
  book: BookWithProgress;
  collections?: string[];
  isCached: boolean;
  isOffline?: boolean;
  opening: boolean;
  onOpen: (book: BookWithProgress) => void;
  onEdit: (book: BookWithProgress) => void;
  onDelete: (book: BookWithProgress) => void;
}

export function BookCard({
  book,
  collections = [],
  isCached,
  isOffline = false,
  opening,
  onOpen,
  onEdit,
  onDelete,
}: BookCardProps) {
  const unavailableOffline = isOffline && !isCached;
  const currentPage = book.progress?.currentPage ?? null;
  const percent = calculateProgressPercent(currentPage, book.totalPages);
  const completed = isBookCompleted(currentPage, book.totalPages);
  const lastReadLabel = formatLastReadDate(book.progress?.lastReadAt ?? null);

  return (
    <article
      className={`flex flex-col overflow-hidden rounded-2xl border bg-[var(--bg-surface)] shadow-xs transition hover:shadow-md ${
        completed ? 'border-[var(--success-border)]' : 'border-[var(--border-subtle)]'
      } ${unavailableOffline ? 'opacity-70' : ''}`}
    >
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
          <div className="flex h-full w-full flex-col items-center justify-center p-5 text-center">
            <BookOpen className="h-9 w-9 text-[var(--accent-primary)] opacity-70" />
            <span className="mt-3 line-clamp-3 text-sm font-medium text-[var(--text-primary)]">
              {book.title}
            </span>
          </div>
        )}

        {completed && (
          <span
            title="You finished this book"
            className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-emerald-700/90 px-2 py-0.5 text-[11px] font-medium text-white shadow-xs backdrop-blur-xs"
          >
            <Trophy className="h-3 w-3" aria-hidden="true" />
            Finished
          </span>
        )}

        {isCached && (
          <span
            title="Cached locally on this device"
            className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs"
          >
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            Cached
          </span>
        )}
        {unavailableOffline && (
          <span className="absolute inset-x-2 bottom-2 rounded-lg bg-black/70 px-2 py-1 text-center text-[10px] font-medium text-white backdrop-blur-xs">
            Available when online
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col p-3">
        <h2 className="line-clamp-2 text-sm font-semibold leading-snug text-[var(--text-primary)]">
          {book.title}
        </h2>
        <p className="mt-0.5 line-clamp-1 text-[11px] text-[var(--text-secondary)]">
          {book.author || 'Unknown author'}
        </p>

        {collections.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {collections.slice(0, 2).map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent-primary)]"
              >
                {tag}
              </span>
            ))}
            {collections.length > 2 && (
              <span className="rounded-full bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                +{collections.length - 2}
              </span>
            )}
          </div>
        )}

        <div className="mt-3 space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
            {completed ? (
              <span className="inline-flex items-center gap-1 font-medium text-[var(--success-text)]">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                100% · Finished
              </span>
            ) : (
              <span>{percent}% read</span>
            )}
            <span>
              {completed
                ? `${book.totalPages} pages`
                : currentPage
                  ? `Page ${currentPage} of ${book.totalPages}`
                  : `${book.totalPages} pages`}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
            <div
              className={`h-full rounded-full transition-all ${
                completed ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-[var(--accent-primary)]'
              }`}
              style={{ width: `${percent}%` }}
            />
          </div>
          <div className="flex items-center justify-between pt-0.5 text-[11px] text-[var(--text-secondary)]">
            <span>Last read: {lastReadLabel}</span>
            <span>{formatBytes(book.fileSizeBytes)}</span>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={() => onOpen(book)}
            disabled={opening}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:opacity-60 ${
              completed
                ? 'border border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)] hover:opacity-90'
                : 'bg-[var(--accent-primary)] text-white hover:opacity-95'
            }`}
          >
            {completed && !opening && <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{opening ? 'Opening...' : completed ? 'Read again' : 'Open'}</span>
          </button>
          <button
            type="button"
            onClick={() => onEdit(book)}
            aria-label={`Edit details for ${book.title}`}
            className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(book)}
            aria-label={`Delete ${book.title}`}
            className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] transition hover:border-[var(--danger-border)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)]"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}
