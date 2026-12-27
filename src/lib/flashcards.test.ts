import { describe, expect, it } from 'vitest';
import { createInitialReviewState, getDueDefinitions, reviewCard } from './flashcards';
import type { WordDefinition } from '../types/domain';

describe('flashcards SM-2 scheduler', () => {
  const baseNow = new Date('2026-12-27T10:00:00Z');

  it('progresses intervals on good/easy and resets reps on again', () => {
    const init = createInitialReviewState('d1', baseNow);
    const first = reviewCard(init, 'good', baseNow);
    expect(first.reps).toBe(1);
    expect(first.intervalDays).toBe(1);

    const second = reviewCard(first, 'good', baseNow);
    expect(second.reps).toBe(2);
    expect(second.intervalDays).toBe(4);

    const easy = reviewCard(second, 'easy', baseNow);
    expect(easy.reps).toBe(3);
    expect(easy.intervalDays).toBeGreaterThan(8);
    expect(easy.easeFactor).toBeGreaterThan(init.easeFactor);

    const lapse = reviewCard(easy, 'again', baseNow);
    expect(lapse.reps).toBe(0);
    expect(lapse.lapses).toBe(1);
    expect(lapse.intervalDays).toBe(0);
  });

  it('filters and orders due cards before future cards', () => {
    const defs: WordDefinition[] = [
      { id: 'd1', userId: 'u1', bookId: 'b1', pageNumber: 1, word: 'zebra', meanings: [], rects: [], createdAt: '' },
      { id: 'd2', userId: 'u1', bookId: 'b1', pageNumber: 2, word: 'apple', meanings: [], rects: [], createdAt: '' },
      { id: 'd3', userId: 'u1', bookId: 'b1', pageNumber: 3, word: 'future', meanings: [], rects: [], createdAt: '' },
    ];
    const progress = {
      d3: {
        definitionId: 'd3',
        reps: 2,
        lapses: 0,
        intervalDays: 4,
        easeFactor: 2.5,
        dueAt: '2027-01-01T00:00:00Z',
        lastReviewedAt: '2026-12-27T00:00:00Z',
      },
    };
    expect(getDueDefinitions(defs, progress, baseNow).map((d) => d.word)).toEqual([
      'apple',
      'zebra',
    ]);
  });
});
