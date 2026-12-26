import { ArrowLeft, BookA, BookOpen, Highlighter, Sparkles, Trophy, X } from 'lucide-react';

interface BookCompletedModalProps {
  title: string;
  author: string;
  totalPages: number;
  highlightsCount: number;
  meaningsCount: number;
  onBackToLibrary: () => void;
  onKeepReading: () => void;
}

const CONFETTI_PIECES = [
  { left: '8%', delay: '0s', duration: '3.2s', color: '#8b5e3c', rotate: '-18deg' },
  { left: '18%', delay: '0.25s', duration: '3.6s', color: '#10b981', rotate: '14deg' },
  { left: '29%', delay: '0.1s', duration: '2.9s', color: '#d97706', rotate: '28deg' },
  { left: '41%', delay: '0.4s', duration: '3.4s', color: '#b45309', rotate: '-12deg' },
  { left: '53%', delay: '0.18s', duration: '3.1s', color: '#059669', rotate: '22deg' },
  { left: '65%', delay: '0.35s', duration: '3.7s', color: '#8b5e3c', rotate: '-25deg' },
  { left: '76%', delay: '0.08s', duration: '3.0s', color: '#f59e0b', rotate: '16deg' },
  { left: '88%', delay: '0.28s', duration: '3.5s', color: '#10b981', rotate: '-14deg' },
  { left: '13%', delay: '0.6s', duration: '3.3s', color: '#f59e0b', rotate: '10deg' },
  { left: '48%', delay: '0.52s', duration: '3.8s', color: '#8b5e3c', rotate: '-20deg' },
  { left: '71%', delay: '0.48s', duration: '3.2s', color: '#059669', rotate: '18deg' },
  { left: '83%', delay: '0.65s', duration: '3.6s', color: '#d97706', rotate: '-16deg' },
];

export function BookCompletedModal({
  title,
  author,
  totalPages,
  highlightsCount,
  meaningsCount,
  onBackToLibrary,
  onKeepReading,
}: BookCompletedModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-completed-heading"
    >
      <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-[var(--success-border)] bg-[var(--bg-surface)] p-6 text-center text-[var(--text-primary)] shadow-2xl">
        {/* Subtle decorative confetti burst (automatically disabled for reduced-motion users) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          {CONFETTI_PIECES.map((piece, idx) => (
            <span
              key={idx}
              className="dogear-confetti-piece"
              style={{
                left: piece.left,
                backgroundColor: piece.color,
                animationDelay: piece.delay,
                animationDuration: piece.duration,
                transform: `rotate(${piece.rotate})`,
              }}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={onKeepReading}
          aria-label="Close celebration dialog"
          className="absolute right-4 top-4 z-10 rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="relative z-10 flex flex-col items-center">
          <div className="inline-flex items-center gap-1 rounded-full border border-[var(--success-border)] bg-[var(--success-bg)] px-3 py-1 text-[11px] font-medium text-[var(--success-text)]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>100% complete</span>
          </div>

          <div className="mt-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)] shadow-xs">
            <Trophy className="h-7 w-7" aria-hidden="true" />
          </div>

          <h2 id="book-completed-heading" className="mt-4 font-serif text-2xl font-semibold tracking-tight">
            Book finished!
          </h2>
          <p className="mt-1.5 text-sm font-medium text-[var(--text-primary)]">{title}</p>
          {author && (
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{author}</p>
          )}
          <p className="mt-3 max-w-xs text-xs leading-relaxed text-[var(--text-secondary)]">
            You turned the final page. Take a moment to appreciate finishing another read.
          </p>

          <div className="mt-5 grid w-full grid-cols-3 gap-2 text-xs">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2.5">
              <BookOpen className="mx-auto h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <p className="mt-1 text-base font-semibold">{totalPages}</p>
              <p className="text-[10px] text-[var(--text-secondary)]">pages</p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2.5">
              <Highlighter className="mx-auto h-4 w-4 text-amber-600" aria-hidden="true" />
              <p className="mt-1 text-base font-semibold">{highlightsCount}</p>
              <p className="text-[10px] text-[var(--text-secondary)]">
                highlight{highlightsCount === 1 ? '' : 's'}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2.5">
              <BookA className="mx-auto h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
              <p className="mt-1 text-base font-semibold">{meaningsCount}</p>
              <p className="text-[10px] text-[var(--text-secondary)]">
                word{meaningsCount === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          <div className="mt-6 flex w-full flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={onBackToLibrary}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-xs font-medium text-white transition hover:opacity-95"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to bookshelf</span>
            </button>
            <button
              type="button"
              onClick={onKeepReading}
              className="inline-flex flex-1 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs font-medium text-[var(--text-primary)] transition hover:opacity-90"
            >
              Keep reading
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
