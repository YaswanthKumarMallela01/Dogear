import { useEffect, useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, RotateCcw, Sparkles, X } from 'lucide-react';
import {
  createInitialReviewState,
  fetchWordReviewProgress,
  getDueDefinitions,
  readLocalReviewProgress,
  reviewCard,
  saveWordReviewProgress,
  type ReviewRating,
  type WordReviewState,
} from '../../lib/flashcards';
import type { BookWithProgress } from '../../lib/libraryApi';
import type { WordDefinition } from '../../types/domain';

interface FlashcardModalProps {
  userId: string;
  definitions: WordDefinition[];
  books: BookWithProgress[];
  onClose: () => void;
}

export function FlashcardModal({ userId, definitions, books, onClose }: FlashcardModalProps) {
  const [progressMap, setProgressMap] = useState<Record<string, WordReviewState>>(() =>
    readLocalReviewProgress(userId),
  );
  const [selectedBookId, setSelectedBookId] = useState<string>('all');
  const [revealed, setRevealed] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);

  useEffect(() => {
    let active = true;
    void fetchWordReviewProgress(userId).then((loaded) => {
      if (active) setProgressMap(loaded);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const booksById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  const availableBookIds = useMemo(() => {
    const ids = new Set(definitions.map((d) => d.bookId));
    return [...ids];
  }, [definitions]);

  const filteredDefs = useMemo(
    () =>
      selectedBookId === 'all'
        ? definitions
        : definitions.filter((d) => d.bookId === selectedBookId),
    [definitions, selectedBookId],
  );

  const dueCards = useMemo(
    () => getDueDefinitions(filteredDefs, progressMap),
    [filteredDefs, progressMap],
  );

  const activeCard = dueCards[0] ?? null;

  function handleRate(rating: ReviewRating) {
    if (!activeCard) return;
    const prev = progressMap[activeCard.id] ?? createInitialReviewState(activeCard.id);
    const next = reviewCard(prev, rating);
    setProgressMap((m) => ({ ...m, [activeCard.id]: next }));
    setReviewedCount((c) => c + 1);
    setRevealed(false);
    void saveWordReviewProgress(userId, next);
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (!activeCard) return;
      if (event.key === ' ' || event.key === 'Enter') {
        if (!revealed) {
          event.preventDefault();
          setRevealed(true);
        }
        return;
      }
      if (!revealed) return;
      if (event.key === '1') handleRate('again');
      else if (event.key === '2') handleRate('hard');
      else if (event.key === '3') handleRate('good');
      else if (event.key === '4') handleRate('easy');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const bookTitle = activeCard ? (booksById.get(activeCard.bookId)?.title ?? 'Saved word') : '';

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Vocabulary flashcards review"
    >
      <div className="w-full max-w-lg rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-[var(--text-primary)] shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-xl font-medium">Vocabulary review</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {dueCards.length} due · {reviewedCount} reviewed this session
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close flashcards"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {availableBookIds.length > 1 && (
          <div className="mt-3">
            <label htmlFor="flashcard-book-filter" className="sr-only">
              Filter flashcards by book
            </label>
            <select
              id="flashcard-book-filter"
              value={selectedBookId}
              onChange={(e) => {
                setSelectedBookId(e.target.value);
                setRevealed(false);
              }}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs outline-none focus:border-[var(--accent-primary)]"
            >
              <option value="all">All books ({definitions.length} words)</option>
              {availableBookIds.map((id) => (
                <option key={id} value={id}>
                  {booksById.get(id)?.title ?? 'Removed book'}
                </option>
              ))}
            </select>
          </div>
        )}

        {!activeCard ? (
          <div className="mt-6 rounded-2xl border border-[var(--success-border)] bg-[var(--success-bg)] px-6 py-10 text-center">
            <CheckCircle2 className="mx-auto h-9 w-9 text-[var(--success-text)]" />
            <h3 className="mt-3 font-serif text-lg font-medium text-[var(--success-text)]">
              All caught up!
            </h3>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              You&apos;ve reviewed every due word. Save more while reading or come back tomorrow.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-medium text-white hover:opacity-95"
            >
              Done
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="min-h-[210px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6 text-center shadow-inner">
              <div className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                <BookOpen className="h-3 w-3" aria-hidden="true" />
                <span className="max-w-[260px] truncate">{bookTitle}</span>
                <span>· p. {activeCard.pageNumber}</span>
              </div>

              <p className="mt-6 font-serif text-3xl font-semibold capitalize tracking-tight">
                {activeCard.word}
              </p>
              {activeCard.phonetic && (
                <p className="mt-1 text-xs text-[var(--text-secondary)]">{activeCard.phonetic}</p>
              )}

              {revealed ? (
                <div className="mt-5 space-y-2 border-t border-[var(--border-subtle)] pt-4 text-left text-xs">
                  {activeCard.meanings.slice(0, 2).map((meaning, mIdx) => (
                    <div key={`${meaning.partOfSpeech}-${mIdx}`}>
                      <span className="inline-block rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-medium italic text-[var(--text-secondary)]">
                        {meaning.partOfSpeech}
                      </span>
                      <p className="mt-1 leading-relaxed text-[var(--text-primary)]">
                        {meaning.definitions[0]?.definition}
                      </p>
                      {meaning.definitions[0]?.example && (
                        <p className="mt-0.5 italic text-[var(--text-secondary)]">
                          “{meaning.definitions[0].example}”
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-6 text-xs text-[var(--text-secondary)]">
                  Try recalling the meaning, then reveal the answer.
                </p>
              )}
            </div>

            {!revealed ? (
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] py-2.5 text-xs font-medium text-white transition hover:opacity-95"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Show meaning (Space)</span>
              </button>
            ) : (
              <div className="grid grid-cols-4 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => handleRate('again')}
                  className="flex flex-col items-center rounded-xl border border-[var(--danger-border)] bg-[var(--danger-bg)] py-2 font-medium text-[var(--danger-text)] hover:opacity-90"
                >
                  <RotateCcw className="mb-0.5 h-3.5 w-3.5" aria-hidden="true" />
                  <span>Again</span>
                  <span className="text-[10px] opacity-75">10m · 1</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRate('hard')}
                  className="flex flex-col items-center rounded-xl border border-[var(--warn-border)] bg-[var(--warn-bg)] py-2 font-medium text-[var(--warn-text)] hover:opacity-90"
                >
                  <span>Hard</span>
                  <span className="text-[10px] opacity-75">Soon · 2</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRate('good')}
                  className="flex flex-col items-center rounded-xl border border-[var(--success-border)] bg-[var(--success-bg)] py-2 font-medium text-[var(--success-text)] hover:opacity-90"
                >
                  <span>Good</span>
                  <span className="text-[10px] opacity-75">Next · 3</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRate('easy')}
                  className="flex flex-col items-center rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] py-2 font-medium text-[var(--accent-primary)] hover:opacity-90"
                >
                  <span>Easy</span>
                  <span className="text-[10px] opacity-75">Later · 4</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
